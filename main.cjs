const { app, BrowserWindow, WebContentsView, clipboard, dialog, globalShortcut, ipcMain, screen, shell } = require("electron");
const fs = require("node:fs/promises");
const { readFileSync, writeFileSync, renameSync } = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const { randomUUID } = require("node:crypto");
const createGifOverlay = require("./gif-overlay.cjs");
const windows = new Map();
let gifOverlay;
const browserSessions = new Map();
const noteFilePaths = new WeakMap();
const noteFileLineEndings = new WeakMap();
const floatingBubbleRestoreBounds = new WeakMap();
const initializedMediaWindows = new WeakSet();
const mediaMoveSizes = new WeakMap();
const backgroundRemovalPreviews = new Map();
const widgetKinds = ["clock", "note", "tasks", "media", "password", "dice", "pdf", "compare", "browser", "background-removal", "character"];
const noteTextExtensions = new Set([
  ".txt", ".md", ".markdown", ".csv", ".json", ".xml", ".yaml", ".yml",
  ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".html", ".htm", ".css",
  ".scss", ".sass", ".less", ".py", ".java", ".c", ".h", ".cc", ".cpp",
  ".hpp", ".cs", ".go", ".rs", ".php", ".sql", ".sh", ".bash", ".ps1",
  ".bat", ".cmd", ".ini", ".toml", ".properties", ".env", ".log", ".config",
  ".gradle", ".kt", ".swift", ".rb", ".vue", ".svelte"
]);
const noteTextExtensionsList = Array.from(noteTextExtensions, (extension) => extension.slice(1));
const maxCodeFileBytes = 5 * 1024 * 1024;
const floatingBubbleSize = 72;
const mediaTypes = {
  ".apng": "image/apng",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".avi": "video/x-msvideo",
  ".m4v": "video/mp4",
  ".mkv": "video/x-matroska",
  ".mov": "video/quicktime",
  ".mp4": "video/mp4",
  ".mpeg": "video/mpeg",
  ".mpg": "video/mpeg",
  ".webm": "video/webm",
  ".wmv": "video/x-ms-wmv"
};
let mainWindow;
let closeShortcut = "Control+Alt+W";
let featureShortcutEntries = [];
let browserSites = [];
let registeredGlobalShortcuts = new Map();
let lastNoteFilePath;
let noteFilePathLoadPromise;

async function copyMissingUserData(sourceDirectory, targetDirectory) {
  const transientNames = new Set(["SingletonLock", "SingletonSocket", "SingletonCookie", "lockfile", "Cache", "Code Cache", "GPUCache", "DawnGraphiteCache", "DawnWebGPUCache"]);
  let entries;
  try {
    entries = await fs.readdir(sourceDirectory, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
  await fs.mkdir(targetDirectory, { recursive: true });
  for (const entry of entries) {
    if (transientNames.has(entry.name)) continue;
    const sourcePath = path.join(sourceDirectory, entry.name);
    const targetPath = path.join(targetDirectory, entry.name);
    if (entry.isDirectory()) {
      await copyMissingUserData(sourcePath, targetPath);
      continue;
    }
    try {
      await fs.copyFile(sourcePath, targetPath, fs.constants.COPYFILE_EXCL);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
  return true;
}

async function migrateLegacyUserData() {
  const currentUserData = path.resolve(app.getPath("userData"));
  const appData = app.getPath("appData");
  const legacyDirectories = [
    path.join(appData, "meu-espaco"),
    path.join(appData, "Meu Espaço"),
    path.join(appData, "Meu Espaco")
  ].filter((directory, index, directories) =>
    path.resolve(directory) !== currentUserData && directories.indexOf(directory) === index
  );
  for (const legacyDirectory of legacyDirectories) {
    try {
      const copied = await copyMissingUserData(legacyDirectory, currentUserData);
      if (copied) console.info(`Legacy user data merged from ${legacyDirectory}.`);
    } catch (error) {
      console.error(`Could not migrate legacy user data from ${legacyDirectory}:`, error);
    }
  }
}

const windowOptions = {
  clock: { width: 340, height: 230, minWidth: 260, minHeight: 175, title: "Relógio" },
  note: { width: 390, height: 400, minWidth: 310, minHeight: 260, title: "Bloco de notas" },
  tasks: { width: 360, height: 380, minWidth: 300, minHeight: 280, title: "Para hoje" },
  media: { width: 480, height: 500, minWidth: 360, minHeight: 300, title: "Minha galeria" },
  password: { width: 390, height: 390, minWidth: 320, minHeight: 300, title: "Gerador de senhas" },
  dice: { width: 360, height: 350, minWidth: 300, minHeight: 280, title: "Dados de RPG" },
  pdf: { width: 680, height: 520, minWidth: 420, minHeight: 320, title: "Leitor de PDF" },
  compare: { width: 760, height: 620, minWidth: 520, minHeight: 460, title: "Comparar códigos" },
  "background-removal": { width: 920, height: 740, minWidth: 560, minHeight: 440, title: "Remover fundo" },
  character: { width: 520, height: 620, minWidth: 280, minHeight: 320, title: "Personagem — Mult-tools" },
  image: { width: 380, height: 420, minWidth: 180, minHeight: 100, title: "Mídia flutuante" }
};

function notifyWidgetStatus(kind, detached) {
  if (!widgetKinds.includes(kind)) return;
  const targets = [mainWindow, ...windows.values()];
  targets.forEach((target) => {
    if (!target || target.isDestroyed() || target.webContents.isDestroyed()) return;
    target.webContents.send("desktop:widget-status", kind, detached);
  });
}

function requireMainWindow(event) {
  const source = BrowserWindow.fromWebContents(event.sender);
  if (!source || source !== mainWindow) throw new Error("Somente o painel principal pode gerenciar os widgets.");
  return source;
}

function requireBrowserWindow(event) {
  const source = BrowserWindow.fromWebContents(event.sender);
  const session = source && browserSessions.get(source);
  if (!source || !session || source.webContents !== event.sender) {
    throw new Error("Somente a janela do navegador pode controlar a navegação.");
  }
  return { window: source, session, tab: getActiveBrowserTab(session) };
}

function requireNoteWindow(event) {
  const source = BrowserWindow.fromWebContents(event.sender);
  if (!source || (source !== mainWindow && source !== windows.get("widget:note"))) {
    throw new Error("Somente o bloco de notas pode salvar arquivos.");
  }
  return source;
}

function requirePdfWindow(event) {
  const source = BrowserWindow.fromWebContents(event.sender);
  if (!source || (source !== mainWindow && source !== windows.get("widget:pdf"))) {
    throw new Error("Somente o leitor de PDF pode abrir arquivos.");
  }
  return source;
}

function requireCodeCompareWindow(event) {
  const source = BrowserWindow.fromWebContents(event.sender);
  if (!source || (source !== mainWindow && source !== windows.get("widget:compare"))) {
    throw new Error("Somente o comparador de códigos pode abrir arquivos.");
  }
  return source;
}

function requireBackgroundRemovalWindow(event) {
  const source = BrowserWindow.fromWebContents(event.sender);
  if (!source || (source !== mainWindow && source !== windows.get("widget:background-removal"))) {
    throw new Error("Somente o removedor de fundo pode processar imagens.");
  }
  return source;
}

async function discardBackgroundRemovalPreview(windowId) {
  const preview = backgroundRemovalPreviews.get(windowId);
  if (!preview) return;
  backgroundRemovalPreviews.delete(windowId);
  await fs.rm(preview.directory, { recursive: true, force: true });
}

function requireBackgroundRemovalPreview(event, token) {
  const source = requireBackgroundRemovalWindow(event);
  const preview = backgroundRemovalPreviews.get(source.id);
  if (typeof token !== "string" || !preview || preview.token !== token) {
    throw new Error("A prévia não existe mais. Processe a imagem novamente.");
  }
  return { source, preview };
}

async function createBackgroundRemovalPreview(source, image, buffer) {
  const root = path.join(app.getPath("temp"), "meu-espaco-background-removal");
  await fs.mkdir(root, { recursive: true });
  const directory = path.join(root, randomUUID());
  await fs.mkdir(directory);
  const extension = image.isGif ? ".gif" : ".png";
  const previewPath = path.join(directory, "preview" + extension);
  try {
    await fs.writeFile(previewPath, buffer, { flag: "wx" });
    await discardBackgroundRemovalPreview(source.id);
    const preview = {
      token: randomUUID(),
      sourcePath: image.filePath,
      sourceName: path.basename(image.filePath),
      directory,
      previewPath,
      extension,
      isGif: image.isGif,
      pages: image.pages,
      width: image.width,
      height: image.height,
      frames: null,
      extractedFrames: new Map()
    };
    backgroundRemovalPreviews.set(source.id, preview);
    return {
      token: preview.token,
      fileUrl: pathToFileURL(previewPath).href,
      fileName: path.basename(previewPath),
      isGif: preview.isGif,
      pages: preview.pages,
      width: preview.width,
      height: preview.height
    };
  } catch (error) {
    await fs.rm(directory, { recursive: true, force: true });
    throw error;
  }
}

function requireAppWindow(event) {
  const source = BrowserWindow.fromWebContents(event.sender);
  if (!source || (source !== mainWindow && !Array.from(windows.values()).includes(source))) {
    throw new Error("Janela de origem inválida.");
  }
  return source;
}

function normalizeBrowserUrl(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 2048) {
    throw new Error("Endereço inválido.");
  }
  const url = new URL(value.trim());
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("Use um endereço HTTP ou HTTPS sem credenciais.");
  }
  return url.href;
}

function getActiveBrowserTab(session) {
  return session.tabs.find((tab) => tab.id === session.activeTabId) || null;
}

function resizeBrowserViews(window) {
  const session = browserSessions.get(window);
  if (!session || window.isDestroyed()) return;
  const [width, height] = window.getContentSize();
  session.tabs.forEach((tab) => {
    tab.view.setBounds(session.contentVisible !== false && tab.id === session.activeTabId
      ? { x: 0, y: 92, width, height: Math.max(0, height - 92) }
      : { x: 0, y: 92, width: 0, height: 0 });
  });
}

function sendBrowserState(window) {
  const session = browserSessions.get(window);
  if (!session || window.isDestroyed() || window.webContents.isDestroyed()) return;
  const activeTab = getActiveBrowserTab(session);
  window.webContents.send("browser:state", {
    url: activeTab ? activeTab.view.webContents.getURL() : "",
    title: activeTab ? activeTab.view.webContents.getTitle() : "",
    canGoBack: Boolean(activeTab && activeTab.view.webContents.canGoBack()),
    canGoForward: Boolean(activeTab && activeTab.view.webContents.canGoForward()),
    activeTabId: session.activeTabId,
    tabs: session.tabs.map((tab) => ({
      id: tab.id,
      url: tab.view.webContents.getURL(),
      title: tab.view.webContents.getTitle()
    }))
  });
}

function sendBrowserError(window, message) {
  if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
    window.webContents.send("browser:error", message);
  }
}

function createBrowserTab(window, value) {
  const session = browserSessions.get(window);
  if (!session) throw new Error("A janela do navegador não está pronta.");
  const url = normalizeBrowserUrl(value);
  const view = new WebContentsView({
    webPreferences: {
      partition: "persist:meu-espaco-browser",
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  const tab = { id: String(session.nextTabId++), view };
  session.tabs.push(tab);
  window.contentView.addChildView(view);
  session.activeTabId = tab.id;
  resizeBrowserViews(window);

  function navigatePopup(popupUrl) {
    try {
      createBrowserTab(window, popupUrl);
    } catch (error) {
      sendBrowserError(window, error.message);
    }
  }

  view.webContents.setWindowOpenHandler(({ url: popupUrl }) => {
    navigatePopup(popupUrl);
    return { action: "deny" };
  });
  view.webContents.on("will-navigate", (event, nextUrl) => {
    try {
      normalizeBrowserUrl(nextUrl);
    } catch (error) {
      event.preventDefault();
      sendBrowserError(window, error.message);
    }
  });
  view.webContents.on("will-redirect", (event, nextUrl) => {
    try {
      normalizeBrowserUrl(nextUrl);
    } catch (error) {
      event.preventDefault();
      sendBrowserError(window, error.message);
    }
  });
  view.webContents.on("did-navigate", () => sendBrowserState(window));
  view.webContents.on("did-navigate-in-page", () => sendBrowserState(window));
  view.webContents.on("page-title-updated", () => {
    sendBrowserState(window);
    const activeTab = getActiveBrowserTab(session);
    if (activeTab === tab) {
      const title = view.webContents.getTitle();
      window.setTitle(title ? `${title} — Meu Espaço` : "Meu Espaço — Navegador");
    }
  });
  view.webContents.on("did-fail-load", (_event, errorCode, description, _url, isMainFrame) => {
    if (isMainFrame && errorCode !== -3) sendBrowserError(window, `Falha ao carregar a página: ${description}`);
  });
  view.webContents.loadURL(url).catch((error) => {
    sendBrowserError(window, `Não foi possível abrir o endereço: ${error.message}`);
  });
  sendBrowserState(window);
  return tab;
}

function openBrowserSite(value) {
  const url = normalizeBrowserUrl(value);
  return createBrowserWindow(url);
}

function shortcutIdentity(accelerator) {
  return accelerator.toLowerCase().split("+").sort().join("+");
}

function getGlobalShortcutDefinitions() {
  const definitions = [];
  if (closeShortcut) {
    definitions.push({
      accelerator: closeShortcut,
      action: () => {
        gifOverlay.close();
        Array.from(windows.values()).forEach((window) => {
          if (!window.isDestroyed()) window.close();
        });
      }
    });
  }
  featureShortcutEntries.forEach((entry) => {
    definitions.push({
      accelerator: entry.accelerator,
      action: () => entry.kind === "media" ? gifOverlay.toggle() : openWidgetWindow(entry.kind)
    });
  });
  browserSites.forEach((site) => {
    if (site.accelerator) {
      definitions.push({
        accelerator: site.accelerator,
        action: () => openBrowserSite(site.url)
      });
    }
  });

  const identities = new Set();
  definitions.forEach((definition) => {
    const identity = shortcutIdentity(definition.accelerator);
    if (identities.has(identity)) {
      throw new Error(`O atalho ${definition.accelerator} está atribuído a mais de uma ação.`);
    }
    identities.add(identity);
  });
  return definitions;
}

function registerGlobalShortcuts() {
  const definitions = getGlobalShortcutDefinitions();
  const previous = registeredGlobalShortcuts;
  previous.forEach((_action, accelerator) => globalShortcut.unregister(accelerator));
  registeredGlobalShortcuts = new Map();

  try {
    definitions.forEach((definition) => {
      let registered;
      try {
        registered = globalShortcut.register(definition.accelerator, definition.action);
      } catch (error) {
        throw new Error(`O atalho "${definition.accelerator}" é inválido: ${error.message}`);
      }
      if (!registered) {
        throw new Error(`O atalho "${definition.accelerator}" já está em uso ou não pôde ser registrado.`);
      }
      registeredGlobalShortcuts.set(definition.accelerator, definition.action);
    });
  } catch (error) {
    registeredGlobalShortcuts.forEach((_action, accelerator) => globalShortcut.unregister(accelerator));
    registeredGlobalShortcuts = new Map();
    previous.forEach((action, accelerator) => {
      if (globalShortcut.register(accelerator, action)) {
        registeredGlobalShortcuts.set(accelerator, action);
      } else {
        console.error(`Could not restore the global shortcut "${accelerator}".`);
      }
    });
    throw error;
  }
}

function normalizeBrowserSites(value) {
  if (!Array.isArray(value) || value.length > 20) {
    throw new Error("A lista precisa conter no máximo 20 sites.");
  }
  const ids = new Set();
  return value.map((site) => {
    if (!site || typeof site !== "object" || Array.isArray(site)) {
      throw new Error("Um dos sites salvos tem dados inválidos.");
    }
    const id = typeof site.id === "string" ? site.id : "";
    const name = typeof site.name === "string" ? site.name.trim() : "";
    if (typeof site.openOnBrowserOpen !== "boolean" ||
        typeof site.accelerator !== "string") {
      throw new Error("As opções de abertura ou atalho de um site são inválidas.");
    }
    const accelerator = site.accelerator.trim();
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id) || ids.has(id)) {
      throw new Error("Um dos sites tem um identificador inválido ou repetido.");
    }
    if (!name || name.length > 60) throw new Error("O nome de cada site deve ter entre 1 e 60 caracteres.");
    if (accelerator.length > 80) throw new Error("Um dos atalhos de site é muito longo.");
    ids.add(id);
    return {
      id,
      name,
      url: normalizeBrowserUrl(site.url),
      openOnBrowserOpen: site.openOnBrowserOpen,
      accelerator
    };
  });
}

async function loadBrowserSites() {
  const sitesPath = path.join(app.getPath("userData"), "browser-sites.json");
  try {
    browserSites = normalizeBrowserSites(JSON.parse(await fs.readFile(sitesPath, "utf8")));
  } catch (error) {
    if (error.code === "ENOENT") return;
    browserSites = [];
    console.error("Could not load saved browser sites:", error);
  }
}

async function persistBrowserSites(sites) {
  const sitesPath = path.join(app.getPath("userData"), "browser-sites.json");
  const temporaryPath = sitesPath + ".tmp";
  await fs.writeFile(temporaryPath, JSON.stringify(sites, null, 2), "utf8");
  await fs.rename(temporaryPath, sitesPath);
}

function openWidgetWindow(kind) {
  if (kind === "browser") return createBrowserWindow();
  return createDetachedWindow(`widget:${kind}`, kind, { widget: kind });
}

function detachedWidgetKinds() {
  return widgetKinds.filter((kind) => {
    const window = windows.get(`widget:${kind}`);
    return window && !window.isDestroyed();
  });
}

function restoreFloatingBubble(window) {
  const savedState = floatingBubbleRestoreBounds.get(window);
  if (!savedState) return false;
  const area = screen.getDisplayMatching(savedState.bounds).workArea;
  const bounds = {
    ...savedState.bounds,
    x: Math.max(area.x, Math.min(savedState.bounds.x, area.x + area.width - savedState.bounds.width)),
    y: Math.max(area.y, Math.min(savedState.bounds.y, area.y + area.height - savedState.bounds.height))
  };
  floatingBubbleRestoreBounds.delete(window);
  window.setMinimumSize(savedState.minimum[0], savedState.minimum[1]);
  if (initializedMediaWindows.has(window)) setMediaBounds(window, bounds);
  else window.setBounds(bounds);
  window.webContents.send("desktop:floating-bubble-state", false);
  return true;
}

function webPreferences() {
  return {
    preload: path.join(__dirname, "preload.cjs"),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true
  };
}

function createMainWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 360,
    minHeight: 520,
    title: "Mult-tools",
    autoHideMenuBar: true,
    alwaysOnTop: true,
    show: false,
    webPreferences: webPreferences()
  });

  mainWindow = window;
  window.loadFile(path.join(__dirname, "index.html"));
  window.once("ready-to-show", () => window.show());
  window.on("closed", () => {
    if (mainWindow === window) {
      mainWindow = null;
      discardBackgroundRemovalPreview(window.id).catch((error) => {
        console.error("Could not remove temporary background-removal previews:", error);
      });
    }
  });
  return window;
}

function mediaBoundsPath(key) {
  return path.join(app.getPath("userData"), `media-window-${key.slice("media:".length)}.json`);
}

function readMediaBounds(key) {
  try {
    const bounds = JSON.parse(readFileSync(mediaBoundsPath(key), "utf8"));
    if (bounds && [bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isSafeInteger) &&
        bounds.width > 0 && bounds.height > 0) return bounds;
  } catch (error) {
    if (error.code !== "ENOENT") console.error("Could not read media window bounds:", error);
  }
  return null;
}

function saveMediaBounds(key, window) {
  if (!initializedMediaWindows.has(window)) return;
  const bounds = floatingBubbleRestoreBounds.get(window)?.bounds ?? window.getBounds();
  const size = mediaMoveSizes.get(window);
  persistMediaBounds(key, { ...bounds, ...size });
}

function persistMediaBounds(key, bounds) {
  const filePath = mediaBoundsPath(key);
  try {
    writeFileSync(filePath + ".tmp", JSON.stringify(bounds), "utf8");
    renameSync(filePath + ".tmp", filePath);
  } catch (error) {
    console.error("Could not save media window bounds:", error);
  }
}

function setMediaBounds(window, bounds) {
  window.setBounds(bounds);
  const actual = window.getBounds();
  const widthError = actual.width - bounds.width;
  const heightError = actual.height - bounds.height;
  // Windows can round the converted window edges outward at fractional DPI.
  if (widthError || heightError) {
    window.setSize(bounds.width - widthError, bounds.height - heightError);
  }
}

function openMediaWindow(id, isGif) {
  if (isGif) return gifOverlay.open(id);
  createDetachedWindow(`media:${id}`, "image", { media: String(id) });
  return true;
}

function notifyMediaClosed(id) {
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
    mainWindow.webContents.send("desktop:media-window-closed", id);
  }
}

function readMemoryStatus() {
  const owners = new Map();
  function track(contents, group) {
    if (!contents || contents.isDestroyed()) return;
    const pid = contents.getOSProcessId();
    if (!pid) return;
    if (!owners.has(pid)) owners.set(pid, new Set());
    owners.get(pid).add(group);
  }
  track(mainWindow?.webContents, "panel");
  track(gifOverlay.getContents(), "gifs");
  for (const [key, window] of windows) {
    if (!window.isDestroyed()) track(window.webContents, key.startsWith("media:") ? "media" : key.replace(/^widget:/, ""));
  }
  for (const session of browserSessions.values()) {
    for (const tab of session.tabs) track(tab.view.webContents, "browser");
  }
  const groups = {};
  let total = 0;
  for (const process of app.getAppMetrics()) {
    const categories = owners.get(process.pid);
    const group = categories?.size === 1 ? categories.values().next().value : "shared";
    const usage = process.memory.workingSetSize / 1024;
    groups[group] = (groups[group] ?? 0) + usage;
    total += usage;
  }
  return { total, groups };
}

function createDetachedWindow(key, kind, query) {
  const isMediaWindow = key.startsWith("media:");
  const existing = windows.get(key);
  if (existing && !existing.isDestroyed()) {
    restoreFloatingBubble(existing);
    if (isMediaWindow) existing.setAlwaysOnTop(true, "screen-saver");
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
    notifyWidgetStatus(kind, true);
    return existing;
  }

  const options = windowOptions[kind];
  const savedBounds = isMediaWindow ? readMediaBounds(key) : null;
  const area = (savedBounds ? screen.getDisplayMatching(savedBounds) : screen.getPrimaryDisplay()).workArea;
  const maxWidth = Math.floor(area.width * 0.65);
  const maxHeight = Math.floor(area.height * 0.65);
  const width = Math.min(savedBounds?.width ?? options.width, maxWidth);
  const height = Math.min(savedBounds?.height ?? options.height, maxHeight);
  const minWidth = Math.min(savedBounds ? 80 : options.minWidth, width);
  const minHeight = Math.min(savedBounds ? 60 : options.minHeight, height);
  const offset = (windows.size % 5) * 34;
  const x = Math.max(area.x, Math.min(
    savedBounds?.x ?? area.x + Math.round((area.width - width) / 2) + offset,
    area.x + area.width - width
  ));
  const y = Math.max(area.y, Math.min(
    savedBounds?.y ?? area.y + Math.round((area.height - height) / 2) + offset,
    area.y + area.height - height
  ));
  const window = new BrowserWindow({
    x,
    y,
    width,
    height,
    minWidth,
    minHeight,
    maxWidth,
    maxHeight,
    title: options.title,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    show: false,
    webPreferences: webPreferences()
  });

  if (isMediaWindow) {
    window.setAlwaysOnTop(true, "screen-saver");
    if (savedBounds) {
      initializedMediaWindows.add(window);
      setMediaBounds(window, { x, y, width, height });
      mediaMoveSizes.set(window, { width, height });
    }
    window.on("will-resize", () => mediaMoveSizes.delete(window));
    window.on("close", () => saveMediaBounds(key, window));
  }
  if (kind === "character") {
    window.setAlwaysOnTop(true, "screen-saver");
  }

  windows.set(key, window);
  notifyWidgetStatus(kind, true);
  window.loadFile(path.join(__dirname, "index.html"), { query });
  window.once("ready-to-show", () => {
    window.show();
    window.focus();
  });
  window.on("closed", () => {
    if (windows.get(key) === window) {
      windows.delete(key);
      if (kind === "background-removal") {
        discardBackgroundRemovalPreview(window.id).catch((error) => {
          console.error("Could not remove temporary background-removal previews:", error);
        });
      }
      if (isMediaWindow) {
        const mediaId = Number(key.slice("media:".length));
        if (Number.isSafeInteger(mediaId)) notifyMediaClosed(mediaId);
      } else {
        notifyWidgetStatus(kind, false);
      }
    }
  });
  return window;
}

function createBrowserWindow(initialUrl) {
  const key = "widget:browser";
  const existing = windows.get(key);
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
    if (initialUrl) createBrowserTab(existing, initialUrl);
    notifyWidgetStatus("browser", true);
    return existing;
  }

  const area = screen.getPrimaryDisplay().workArea;
  const maxWidth = Math.floor(area.width * 0.65);
  const maxHeight = Math.floor(area.height * 0.65);
  const width = Math.min(900, maxWidth);
  const height = Math.min(680, maxHeight);
  const window = new BrowserWindow({
    x: Math.max(area.x, area.x + Math.round((area.width - width) / 2)),
    y: Math.max(area.y, area.y + Math.round((area.height - height) / 2)),
    width,
    height,
    minWidth: Math.min(520, width),
    minHeight: Math.min(360, height),
    maxWidth,
    maxHeight,
    title: "Mult-tools — Navegador",
    frame: false,
    transparent: false,
    backgroundColor: "#10141d",
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    show: false,
    webPreferences: webPreferences()
  });
  browserSessions.set(window, { tabs: [], activeTabId: null, nextTabId: 1, contentVisible: true });
  windows.set(key, window);
  window.on("resize", () => resizeBrowserViews(window));
  window.on("closed", () => {
    const session = browserSessions.get(window);
    if (session) session.tabs.forEach((tab) => {
      if (!tab.view.webContents.isDestroyed()) tab.view.webContents.destroy();
    });
    browserSessions.delete(window);
    if (windows.get(key) === window) {
      windows.delete(key);
      notifyWidgetStatus("browser", false);
    }
  });

  notifyWidgetStatus("browser", true);
  window.loadFile(path.join(__dirname, "browser.html"));
  window.once("ready-to-show", () => {
    const defaultUrls = initialUrl
      ? [initialUrl]
      : browserSites.filter((site) => site.openOnBrowserOpen).map((site) => site.url);
    const startupTabs = (defaultUrls.length ? defaultUrls : ["https://www.google.com/"]).map((url) => {
      return createBrowserTab(window, url);
    });
    const session = browserSessions.get(window);
    if (startupTabs.length && session) {
      session.activeTabId = startupTabs[0].id;
      resizeBrowserViews(window);
      sendBrowserState(window);
    }
    window.show();
    window.focus();
  });
  return window;
}

ipcMain.handle("desktop:detach-widgets", (event) => {
  requireMainWindow(event);
  widgetKinds.forEach((kind) => {
    openWidgetWindow(kind);
  });
  return true;
});

ipcMain.handle("desktop:detach-widget", (event, kind) => {
  requireMainWindow(event);
  if (!widgetKinds.includes(kind)) throw new Error("Componente inválido.");
  openWidgetWindow(kind);
  return true;
});

ipcMain.handle("desktop:return-widget", (event, kind) => {
  requireMainWindow(event);
  if (!widgetKinds.includes(kind)) throw new Error("Componente inválido.");
  const window = windows.get(`widget:${kind}`);
  if (window && !window.isDestroyed()) window.close();
  else notifyWidgetStatus(kind, false);
  return true;
});

ipcMain.handle("desktop:show-widget", (event, kind) => {
  requireMainWindow(event);
  if (!widgetKinds.includes(kind)) throw new Error("Componente inválido.");
  const window = windows.get(`widget:${kind}`);
  if (!window || window.isDestroyed()) throw new Error("A janela flutuante não está aberta.");
  restoreFloatingBubble(window);
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
  return true;
});

ipcMain.handle("desktop:return-widgets", (event) => {
  requireMainWindow(event);
  widgetKinds.forEach((kind) => {
    const window = windows.get(`widget:${kind}`);
    if (window && !window.isDestroyed()) window.close();
    else notifyWidgetStatus(kind, false);
  });
  return true;
});

ipcMain.handle("desktop:get-detached-widgets", (event) => {
  requireMainWindow(event);
  return detachedWidgetKinds();
});

function isRestorableNotePath(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  return noteTextExtensions.has(extension) || extension === ".docx";
}

async function openNoteFilePath(filePath, source) {
  const extension = path.extname(filePath).toLowerCase();
  const fileName = path.basename(filePath);
  if (noteTextExtensions.has(extension)) {
    const rawContent = await fs.readFile(filePath, "utf8");
    const lineEnding = rawContent.includes("\r\n") ? "\r\n" : "\n";
    noteFilePaths.set(source.webContents, filePath);
    noteFileLineEndings.set(source.webContents, lineEnding);
    return {
      canceled: false,
      kind: "text",
      content: rawContent.replace(/^\uFEFF/, ""),
      fileName
    };
  }
  if (extension === ".docx") {
    const { value } = await require("mammoth").convertToHtml({ path: filePath });
    return { canceled: false, kind: "docx", html: value, fileName };
  }
  throw new Error("Este arquivo não pode ser visualizado pelo bloco de notas.");
}

async function loadRememberedFilePath(fileName) {
  const preferencePath = path.join(app.getPath("userData"), fileName);
  let content;
  try {
    content = await fs.readFile(preferencePath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  const preference = JSON.parse(content);
  if (!preference || typeof preference.filePath !== "string" || !path.isAbsolute(preference.filePath)) {
    throw new Error("O caminho do arquivo lembrado está inválido.");
  }
  return preference.filePath;
}

async function rememberFilePathForStartup(fileName, filePath) {
  const preferencePath = path.join(app.getPath("userData"), fileName);
  const temporaryPath = preferencePath + ".tmp";
  await fs.writeFile(temporaryPath, JSON.stringify({ filePath }), "utf8");
  await fs.rename(temporaryPath, preferencePath);
}

async function loadRememberedNoteFilePath() {
  const filePath = await loadRememberedFilePath("last-opened-note-file.json");
  return filePath && isRestorableNotePath(filePath) ? filePath : null;
}

function isPdfPath(filePath) {
  return path.extname(filePath).toLowerCase() === ".pdf";
}

async function openPdfFilePath(filePath) {
  if (!isPdfPath(filePath)) throw new Error("Selecione um arquivo PDF.");
  await fs.access(filePath);
  return { canceled: false, fileUrl: pathToFileURL(filePath).href, fileName: path.basename(filePath) };
}

async function rememberNoteFilePathForStartup(filePath) {
  await rememberFilePathForStartup("last-opened-note-file.json", filePath);
}

async function rememberPdfFilePathForStartup(filePath) {
  await rememberFilePathForStartup("last-opened-pdf-file.json", filePath);
}

ipcMain.handle("desktop:open-note-file", async (event) => {
  const source = requireNoteWindow(event);
  const result = await dialog.showOpenDialog(source, {
    title: "Abrir arquivo",
    properties: ["openFile"],
    filters: [
      { name: "Textos e códigos", extensions: noteTextExtensionsList },
      { name: "Word", extensions: ["docx"] },
      { name: "Todos os arquivos", extensions: ["*"] }
    ]
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };

  const filePath = result.filePaths[0];
  if (isRestorableNotePath(filePath)) {
    const openedFile = await openNoteFilePath(filePath, source);
    await rememberNoteFilePathForStartup(filePath);
    return openedFile;
  }

  const openError = await shell.openPath(filePath);
  if (openError) throw new Error(`Não foi possível abrir o arquivo: ${openError}`);
  return { canceled: false, kind: "external", fileName: path.basename(filePath) };
});

ipcMain.handle("desktop:get-last-opened-note-file", async (event) => {
  const source = requireNoteWindow(event);
  const filePath = await loadRememberedNoteFilePath();
  return filePath ? openNoteFilePath(filePath, source) : null;
});

ipcMain.handle("desktop:open-pdf-file", async (event) => {
  const source = requirePdfWindow(event);
  const result = await dialog.showOpenDialog(source, {
    title: "Abrir PDF",
    properties: ["openFile"],
    filters: [
      { name: "Arquivos PDF", extensions: ["pdf"] },
      { name: "Todos os arquivos", extensions: ["*"] }
    ]
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  const filePath = result.filePaths[0];
  const openedFile = await openPdfFilePath(filePath);
  await rememberPdfFilePathForStartup(filePath);
  return openedFile;
});

ipcMain.handle("desktop:get-last-opened-pdf-file", async (event) => {
  requirePdfWindow(event);
  let filePath = await loadRememberedFilePath("last-opened-pdf-file.json");
  if (filePath && !isPdfPath(filePath)) throw new Error("O caminho do último PDF está inválido.");
  if (!filePath) {
    const previousNotePath = await loadRememberedFilePath("last-opened-note-file.json");
    if (!previousNotePath || !isPdfPath(previousNotePath)) return null;
    filePath = previousNotePath;
    await rememberPdfFilePathForStartup(filePath);
  }
  return openPdfFilePath(filePath);
});

ipcMain.handle("desktop:save-open-note-file", async (event, content, saveAs) => {
  const source = requireNoteWindow(event);
  if (typeof content !== "string") throw new Error("O conteúdo do arquivo de texto é inválido.");
  if (typeof saveAs !== "boolean") throw new Error("A opção de salvamento é inválida.");

  let filePath = saveAs ? null : noteFilePaths.get(source.webContents);
  if (!filePath) {
    const result = await dialog.showSaveDialog(source, {
      title: "Salvar arquivo de texto",
      defaultPath: path.join(app.getPath("documents"), "novo-arquivo.txt"),
      filters: [{ name: "Textos e códigos", extensions: noteTextExtensionsList }]
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    filePath = result.filePath;
    if (!path.extname(filePath)) filePath += ".txt";
    if (!noteTextExtensions.has(path.extname(filePath).toLowerCase())) {
      throw new Error("Escolha uma extensão de texto ou código compatível.");
    }
  }

  const lineEnding = noteFileLineEndings.get(source.webContents) || "\n";
  const fileContent = content.replace(/\r\n/g, "\n").replace(/\n/g, lineEnding);
  await fs.writeFile(filePath, fileContent, "utf8");
  noteFilePaths.set(source.webContents, filePath);
  let restoreWarning;
  try {
    await rememberNoteFilePathForStartup(filePath);
  } catch (error) {
    console.error("The text file was saved, but its path could not be remembered:", error);
    restoreWarning = error.message;
  }
  return { canceled: false, filePath, restoreWarning };
});

function buildCodeComparisons(files) {
  const comparisons = [];
  for (let leftIndex = 0; leftIndex < files.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < files.length; rightIndex += 1) {
      const changes = require("diff").diffLines(files[leftIndex].content, files[rightIndex].content)
        .map(({ value, added, removed }) => ({
          value,
          added: Boolean(added),
          removed: Boolean(removed)
        }));
      comparisons.push({ leftIndex, rightIndex, changes });
    }
  }
  return comparisons;
}

ipcMain.handle("desktop:compare-code-files", async (event) => {
  const source = requireCodeCompareWindow(event);
  const result = await dialog.showOpenDialog(source, {
    title: "Selecione dois ou três arquivos de texto ou código",
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "Textos e códigos", extensions: noteTextExtensionsList }]
  });
  if (result.canceled) return { canceled: true };
  if (result.filePaths.length < 2 || result.filePaths.length > 3) {
    throw new Error("Selecione dois ou três arquivos para comparar.");
  }

  const stats = await Promise.all(result.filePaths.map((filePath) => fs.stat(filePath)));
  if (stats.some((stat) => !stat.isFile() || stat.size > maxCodeFileBytes)) {
    throw new Error("Cada arquivo para comparação deve ser um arquivo de até 5 MB.");
  }
  const files = await Promise.all(result.filePaths.map(async (filePath) => ({
    name: path.basename(filePath),
    content: await fs.readFile(filePath, "utf8")
  })));
  return {
    canceled: false,
    files: files.map(({ name }) => name),
    comparisons: buildCodeComparisons(files)
  };
});

ipcMain.handle("desktop:compare-code-texts", (event, sourceFiles) => {
  requireCodeCompareWindow(event);
  if (!Array.isArray(sourceFiles) || sourceFiles.length < 2 || sourceFiles.length > 3) {
    throw new Error("Informe dois ou três textos para comparar.");
  }
  const files = sourceFiles.map((file, index) => {
    if (!file || typeof file.name !== "string" || typeof file.content !== "string") {
      throw new Error("Os textos para comparação são inválidos.");
    }
    const name = file.name.trim() || `Texto ${index + 1}`;
    if (name.length > 80) throw new Error("O nome de cada texto deve ter no máximo 80 caracteres.");
    if (Buffer.byteLength(file.content, "utf8") > maxCodeFileBytes) {
      throw new Error("Cada texto para comparação deve ter no máximo 5 MB.");
    }
    return { name, content: file.content };
  });
  return {
    files: files.map(({ name }) => name),
    comparisons: buildCodeComparisons(files)
  };
});

function loadLastNoteFilePath() {
  if (!noteFilePathLoadPromise) {
    const preferencePath = path.join(app.getPath("userData"), "note-file.json");
    noteFilePathLoadPromise = fs.readFile(preferencePath, "utf8").then((content) => {
      const preference = JSON.parse(content);
      if (typeof preference.filePath === "string" && path.isAbsolute(preference.filePath) &&
          [".html", ".htm"].includes(path.extname(preference.filePath).toLowerCase())) {
        lastNoteFilePath = preference.filePath;
      } else {
        console.error("The saved note path is invalid.");
      }
    }).catch((error) => {
      if (error.code !== "ENOENT") console.error("Could not read the saved note path:", error);
    });
  }
  return noteFilePathLoadPromise.then(() => lastNoteFilePath);
}

async function rememberNoteFilePath(filePath) {
  const preferencePath = path.join(app.getPath("userData"), "note-file.json");
  await fs.writeFile(preferencePath, JSON.stringify({ filePath }), "utf8");
  lastNoteFilePath = filePath;
}

ipcMain.handle("desktop:choose-background-image", async (event) => {
  const source = requireMainWindow(event);
  const result = await dialog.showOpenDialog(source, {
    title: "Escolher imagem de fundo",
    properties: ["openFile"],
    filters: [{ name: "Imagens", extensions: ["png", "jpg", "jpeg", "gif", "webp", "bmp"] }]
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  const filePath = result.filePaths[0];
  return { canceled: false, fileUrl: pathToFileURL(filePath).href, fileName: path.basename(filePath) };
});

ipcMain.handle("desktop:choose-media-files", async (event) => {
  const source = requireAppWindow(event);
  const result = await dialog.showOpenDialog(source, {
    title: "Escolher imagens, GIFs ou vídeos",
    properties: ["openFile", "multiSelections"],
    filters: [{
      name: "Imagens e vídeos",
      extensions: Object.keys(mediaTypes).map((extension) => extension.slice(1))
    }]
  });
  if (result.canceled) return { canceled: true, files: [] };
  return {
    canceled: false,
    files: result.filePaths.map((filePath) => {
      const extension = path.extname(filePath).toLowerCase();
      const type = mediaTypes[extension];
      if (!type) throw new Error("O formato deste arquivo não é compatível.");
      return {
        filePath,
        fileUrl: pathToFileURL(filePath).href,
        name: path.basename(filePath),
        type
      };
    })
  };
});

ipcMain.handle("desktop:choose-background-removal-file", async (event) => {
  const source = requireBackgroundRemovalWindow(event);
  const result = await dialog.showOpenDialog(source, {
    title: "Escolher imagem ou GIF",
    properties: ["openFile"],
    filters: [{
      name: "Imagens",
      extensions: ["png", "jpg", "jpeg", "gif", "webp", "bmp"]
    }]
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };

  const filePath = result.filePaths[0];
  const image = await require("./background-removal.cjs").inspectImage(filePath);
  return {
    canceled: false,
    filePath,
    fileUrl: pathToFileURL(filePath).href,
    fileName: path.basename(filePath),
    width: image.width,
    height: image.height,
    pages: image.pages,
    isGif: image.isGif
  };
});

ipcMain.handle("desktop:sample-background-removal-color", async (event, filePath, x, y) => {
  requireBackgroundRemovalWindow(event);
  return require("./background-removal.cjs").sampleColor(filePath, x, y);
});

ipcMain.handle("desktop:preview-image-background", async (event, filePath, color, tolerance, editsByFrame) => {
  const source = requireBackgroundRemovalWindow(event);
  const { validateRemovalSettings, validateManualEdits, inspectImage, removeBackground } = require("./background-removal.cjs");
  validateRemovalSettings(color, tolerance);
  const image = await inspectImage(filePath);
  validateManualEdits(editsByFrame, image.width, image.height, image.pages);
  const processed = await removeBackground(image.filePath, color, tolerance, editsByFrame);
  return createBackgroundRemovalPreview(source, image, processed.buffer);
});

ipcMain.handle("desktop:get-background-removal-frames", async (event, token) => {
  const { preview } = requireBackgroundRemovalPreview(event, token);
  if (!preview.frames) {
    const frames = [];
    for (let index = 0; index < preview.pages; index += 1) {
      const thumbnailPath = path.join(preview.directory, "thumbnail-" + index + ".png");
      const thumbnail = await require("./background-removal.cjs").extractFrame(preview.previewPath, index, true);
      await fs.writeFile(thumbnailPath, thumbnail);
      frames.push({
        index,
        fileUrl: pathToFileURL(thumbnailPath).href
      });
    }
    preview.frames = frames;
  }
  return preview.frames;
});

ipcMain.handle("desktop:get-background-removal-frame", async (event, token, frameIndex) => {
  const { preview } = requireBackgroundRemovalPreview(event, token);
  if (!Number.isSafeInteger(frameIndex) || frameIndex < 0 || frameIndex >= preview.pages) {
    throw new Error("O quadro selecionado não existe.");
  }
  let framePath = preview.extractedFrames.get(frameIndex);
  if (!framePath) {
    framePath = path.join(preview.directory, "frame-" + frameIndex + ".png");
    const frame = await require("./background-removal.cjs").extractFrame(preview.previewPath, frameIndex);
    await fs.writeFile(framePath, frame, { flag: "wx" });
    preview.extractedFrames.set(frameIndex, framePath);
  }
  return pathToFileURL(framePath).href;
});

ipcMain.handle("desktop:save-background-removal-preview", async (event, token, suggestedPath) => {
  const { source, preview } = requireBackgroundRemovalPreview(event, token);
  if (suggestedPath !== undefined && suggestedPath !== null &&
      (typeof suggestedPath !== "string" || !path.isAbsolute(suggestedPath) ||
       path.extname(suggestedPath).toLowerCase() !== preview.extension)) {
    throw new Error("O caminho sugerido para salvar a prévia é inválido.");
  }
  const defaultName = path.parse(preview.sourcePath).name + "_sem-fundo" + preview.extension;
  const defaultPath = suggestedPath || path.join(path.dirname(preview.sourcePath), defaultName);
  if (path.resolve(defaultPath).toLowerCase() === preview.sourcePath.toLowerCase()) {
    throw new Error("Escolha outro nome para manter o arquivo original intacto.");
  }
  const saveResult = await dialog.showSaveDialog(source, {
    title: "Salvar imagem sem fundo",
    defaultPath,
    filters: [{
      name: preview.isGif ? "GIF animado transparente" : "Imagem PNG transparente",
      extensions: [preview.extension.slice(1)]
    }]
  });
  if (saveResult.canceled || !saveResult.filePath) return { canceled: true };
  if (path.resolve(saveResult.filePath).toLowerCase() === preview.sourcePath.toLowerCase()) {
    throw new Error("Escolha outro nome para manter o arquivo original intacto.");
  }
  if (path.extname(saveResult.filePath).toLowerCase() !== preview.extension) {
    throw new Error("O resultado precisa ser salvo como " + preview.extension + ".");
  }

  const temporaryPath = path.join(
    path.dirname(saveResult.filePath),
    "." + path.basename(saveResult.filePath) + "." + randomUUID() + ".tmp"
  );
  try {
    await fs.copyFile(preview.previewPath, temporaryPath);
    await fs.rename(temporaryPath, saveResult.filePath);
  } finally {
    await fs.rm(temporaryPath, { force: true });
  }

  return {
    canceled: false,
    filePath: saveResult.filePath,
    fileName: path.basename(saveResult.filePath)
  };
});

ipcMain.handle("desktop:discard-background-removal-preview", async (event, token) => {
  const source = requireBackgroundRemovalWindow(event);
  const preview = backgroundRemovalPreviews.get(source.id);
  if (!preview || preview.token !== token) return false;
  await discardBackgroundRemovalPreview(source.id);
  return true;
});

ipcMain.handle("desktop:save-note-file", async (event, html, saveAs) => {
  const source = requireNoteWindow(event);
  if (typeof html !== "string" || Buffer.byteLength(html, "utf8") > 2 * 1024 * 1024) {
    throw new Error("O conteúdo da nota é inválido ou grande demais.");
  }
  if (typeof saveAs !== "boolean") throw new Error("A opção de salvamento é inválida.");

  let filePath = saveAs ? null : await loadLastNoteFilePath();
  if (!filePath) {
    const result = await dialog.showSaveDialog(source, {
      title: saveAs ? "Salvar nota como" : "Salvar bloco de notas",
      defaultPath: lastNoteFilePath || path.join(app.getPath("documents"), "Meu Espaço - Notas.html"),
      filters: [{ name: "Documento HTML", extensions: ["html", "htm"] }]
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    filePath = result.filePath;
  }
  if (filePath !== lastNoteFilePath) await rememberNoteFilePath(filePath);
  await fs.writeFile(filePath, html, { encoding: "utf8", flag: "w" });
  return { canceled: false, filePath };
});

ipcMain.handle("desktop:copy-text", (event, text) => {
  requireAppWindow(event);
  if (typeof text !== "string" || text.length > 4096) throw new Error("Texto inválido para copiar.");
  clipboard.writeText(text);
  return true;
});

ipcMain.handle("desktop:get-browser-sites", (event) => {
  requireBrowserWindow(event);
  return browserSites;
});

ipcMain.handle("desktop:save-browser-sites", async (event, sites) => {
  requireBrowserWindow(event);
  const updatedSites = normalizeBrowserSites(sites);
  const previousSites = browserSites;
  browserSites = updatedSites;
  try {
    registerGlobalShortcuts();
    await persistBrowserSites(updatedSites);
  } catch (error) {
    browserSites = previousSites;
    try {
      registerGlobalShortcuts();
    } catch (restoreError) {
      console.error("Could not restore the previous browser shortcuts:", restoreError);
    }
    throw error;
  }
  return browserSites;
});

ipcMain.handle("desktop:get-browser-state", (event) => {
  const { window, session } = requireBrowserWindow(event);
  const activeTab = getActiveBrowserTab(session);
  return {
    url: activeTab ? activeTab.view.webContents.getURL() : "",
    title: activeTab ? activeTab.view.webContents.getTitle() : "",
    canGoBack: Boolean(activeTab && activeTab.view.webContents.canGoBack()),
    canGoForward: Boolean(activeTab && activeTab.view.webContents.canGoForward()),
    activeTabId: session.activeTabId,
    tabs: session.tabs.map((tab) => ({
      id: tab.id,
      url: tab.view.webContents.getURL(),
      title: tab.view.webContents.getTitle()
    }))
  };
});

ipcMain.handle("desktop:set-browser-overlay", (event, visible) => {
  const { window, session } = requireBrowserWindow(event);
  if (typeof visible !== "boolean") throw new Error("O estado do painel de sites é inválido.");
  session.contentVisible = !visible;
  resizeBrowserViews(window);
  return true;
});

ipcMain.handle("desktop:browser-open-tab", (event, url) => {
  const { window } = requireBrowserWindow(event);
  const tab = createBrowserTab(window, url);
  window.show();
  window.focus();
  return tab.id;
});

ipcMain.handle("desktop:browser-select-tab", (event, tabId) => {
  const { window, session } = requireBrowserWindow(event);
  if (typeof tabId !== "string" || !session.tabs.some((tab) => tab.id === tabId)) {
    throw new Error("Aba inválida.");
  }
  session.activeTabId = tabId;
  const activeTab = getActiveBrowserTab(session);
  const title = activeTab.view.webContents.getTitle();
  window.setTitle(title ? `${title} — Mult-tools` : "Mult-tools — Navegador");
  resizeBrowserViews(window);
  sendBrowserState(window);
  return true;
});

ipcMain.handle("desktop:browser-close-tab", (event, tabId) => {
  const { window, session } = requireBrowserWindow(event);
  const index = session.tabs.findIndex((tab) => tab.id === tabId);
  if (index < 0) throw new Error("Aba inválida.");
  if (session.tabs.length === 1) throw new Error("Mantenha pelo menos uma aba aberta.");
  const [tab] = session.tabs.splice(index, 1);
  window.contentView.removeChildView(tab.view);
  tab.view.webContents.destroy();
  if (session.activeTabId === tab.id) {
    session.activeTabId = session.tabs[Math.max(0, index - 1)].id;
  }
  resizeBrowserViews(window);
  sendBrowserState(window);
  return true;
});

ipcMain.handle("desktop:browser-navigate", async (event, url) => {
  const { tab } = requireBrowserWindow(event);
  if (!tab) throw new Error("Abra uma aba antes de navegar.");
  await tab.view.webContents.loadURL(normalizeBrowserUrl(url));
  return true;
});

ipcMain.handle("desktop:browser-back", (event) => {
  const { tab } = requireBrowserWindow(event);
  if (tab && tab.view.webContents.canGoBack()) tab.view.webContents.goBack();
  return true;
});

ipcMain.handle("desktop:browser-forward", (event) => {
  const { tab } = requireBrowserWindow(event);
  if (tab && tab.view.webContents.canGoForward()) tab.view.webContents.goForward();
  return true;
});

ipcMain.handle("desktop:browser-reload", (event) => {
  const { tab } = requireBrowserWindow(event);
  if (tab) tab.view.webContents.reload();
  return true;
});

ipcMain.handle("desktop:minimize-window", (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window || !Array.from(windows.values()).includes(window)) {
    throw new Error("Somente uma janela flutuante pode ser minimizada.");
  }
  if (Array.from(windows.entries()).some(([key, candidate]) =>
    key.startsWith("media:") && candidate === window
  )) return false;
  if (floatingBubbleRestoreBounds.has(window)) return true;
  floatingBubbleRestoreBounds.set(window, {
    bounds: window.getBounds(),
    minimum: window.getMinimumSize()
  });
  const area = screen.getDisplayMatching(window.getBounds()).workArea;
  window.setAlwaysOnTop(true);
  window.setMinimumSize(floatingBubbleSize, floatingBubbleSize);
  window.setBounds({
    x: area.x + area.width - floatingBubbleSize - 12,
    y: area.y + area.height - floatingBubbleSize - 12,
    width: floatingBubbleSize,
    height: floatingBubbleSize
  });
  window.webContents.send("desktop:floating-bubble-state", true);
  return true;
});

ipcMain.handle("desktop:restore-floating-window", (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window || !Array.from(windows.values()).includes(window)) {
    throw new Error("Somente uma janela flutuante pode ser reaberta.");
  }
  if (!restoreFloatingBubble(window)) return false;
  window.show();
  window.focus();
  return true;
});

ipcMain.handle("desktop:move-floating-bubble", (event, x, y) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window || !Array.from(windows.values()).includes(window) ||
      !floatingBubbleRestoreBounds.has(window)) {
    throw new Error("A janela flutuante não está minimizada como bolinha.");
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("Posição da bolinha inválida.");
  const area = screen.getDisplayNearestPoint({
    x: Math.round(x + floatingBubbleSize / 2),
    y: Math.round(y + floatingBubbleSize / 2)
  }).workArea;
  const nextX = Math.max(area.x, Math.min(Math.round(x), area.x + area.width - floatingBubbleSize));
  const nextY = Math.max(area.y, Math.min(Math.round(y), area.y + area.height - floatingBubbleSize));
  window.setPosition(nextX, nextY);
  return true;
});

ipcMain.handle("desktop:open-media-window", (event, mediaId, isGif) => {
  requireAppWindow(event);
  const id = Number(mediaId);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("Identificador de mídia inválido.");
  if (typeof isGif !== "boolean") throw new Error("Tipo de mídia inválido.");
  return openMediaWindow(id, isGif);
});

ipcMain.handle("desktop:get-memory-status", (event) => {
  if (requireAppWindow(event) !== mainWindow) throw new Error("Janela de origem inválida.");
  return readMemoryStatus();
});

ipcMain.handle("desktop:close-media-window", (event, mediaId) => {
  requireAppWindow(event);
  const id = Number(mediaId);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("Identificador de mídia inválido.");
  gifOverlay.remove(id);
  const window = windows.get(`media:${id}`);
  if (window && !window.isDestroyed()) window.close();
  return true;
});

ipcMain.handle("desktop:move-media-window-by", (event, deltaX, deltaY) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  const isMediaWindow = Array.from(windows.entries()).some(([key, candidate]) =>
    key.startsWith("media:") && candidate === window
  );
  if (!isMediaWindow) throw new Error("Apenas janelas de mídia podem ser movidas.");
  if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY) ||
      Math.abs(deltaX) > 5000 || Math.abs(deltaY) > 5000) {
    throw new Error("Deslocamento da janela de mídia inválido.");
  }
  const bounds = window.getBounds();
  if (floatingBubbleRestoreBounds.has(window)) return false;
  const x = bounds.x + Math.round(deltaX);
  const y = bounds.y + Math.round(deltaY);
  const size = mediaMoveSizes.get(window) ?? { width: bounds.width, height: bounds.height };
  mediaMoveSizes.set(window, size);
  setMediaBounds(window, { x, y, ...size });
  return true;
});

ipcMain.handle("desktop:resize-media-window", (event, naturalWidth, naturalHeight, isSticker) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  const isMediaWindow = Array.from(windows.entries()).some(([key, candidate]) =>
    key.startsWith("media:") && candidate === window
  );
  if (!isMediaWindow) throw new Error("Apenas janelas de mídia podem solicitar redimensionamento.");
  if (!Number.isFinite(naturalWidth) || !Number.isFinite(naturalHeight) ||
      naturalWidth < 1 || naturalHeight < 1) {
    throw new Error("Dimensões de mídia inválidas.");
  }
  if (typeof isSticker !== "boolean") throw new Error("Tipo de mídia inválido.");

  const workArea = screen.getDisplayMatching(window.getBounds()).workArea;
  const minWidth = isSticker ? 80 : 180;
  const minHeight = isSticker ? 60 : 100;
  if (floatingBubbleRestoreBounds.has(window)) return window.getBounds();
  window.setMinimumSize(minWidth, minHeight);
  if (initializedMediaWindows.has(window)) return window.getBounds();
  const maxWidth = Math.max(minWidth, Math.floor(workArea.width * 0.65));
  const maxHeight = Math.max(minHeight, Math.floor(workArea.height * 0.65));
  const scale = Math.min(1, maxWidth / naturalWidth, maxHeight / naturalHeight);
  const width = Math.min(workArea.width, maxWidth, Math.max(minWidth, Math.ceil(naturalWidth * scale) + (isSticker ? 0 : 18)));
  const height = Math.min(workArea.height, maxHeight, Math.max(minHeight, Math.ceil(naturalHeight * scale) + (isSticker ? 0 : 58)));
  const bounds = window.getBounds();
  const x = Math.max(workArea.x, Math.min(bounds.x, workArea.x + workArea.width - width));
  const y = Math.max(workArea.y, Math.min(bounds.y, workArea.y + workArea.height - height));
  window.setBounds({ x, y, width, height });
  initializedMediaWindows.add(window);
  return { width, height };
});

ipcMain.on("desktop:resize-window", (event, requestedWidth, requestedHeight) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window || !Array.from(windows.values()).includes(window)) {
    console.error("A non-floating window requested a resize.");
    return;
  }
  if (!Number.isFinite(requestedWidth) || !Number.isFinite(requestedHeight)) {
    console.error("A floating window requested invalid dimensions.");
    return;
  }
  if (floatingBubbleRestoreBounds.has(window)) return;

  const area = screen.getDisplayMatching(window.getBounds()).workArea;
  const minimum = window.getMinimumSize();
  const maxWidth = Math.max(minimum[0], Math.min(area.width, Math.floor(area.width * 0.65)));
  const maxHeight = Math.max(minimum[1], Math.min(area.height, Math.floor(area.height * 0.65)));
  const width = Math.max(minimum[0], Math.min(maxWidth, Math.round(requestedWidth)));
  const height = Math.max(minimum[1], Math.min(maxHeight, Math.round(requestedHeight)));
  const bounds = window.getBounds();
  const x = Math.max(area.x, Math.min(bounds.x, area.x + area.width - width));
  const y = Math.max(area.y, Math.min(bounds.y, area.y + area.height - height));
  mediaMoveSizes.delete(window);
  window.setBounds({ x, y, width, height });
});

ipcMain.handle("desktop:set-feature-shortcuts", (event, shortcuts) => {
  requireMainWindow(event);
  if (!shortcuts || typeof shortcuts !== "object" || Array.isArray(shortcuts)) {
    throw new Error("A lista de atalhos das funcionalidades é inválida.");
  }
  const updatedEntries = Object.entries(shortcuts).reduce((entries, [kind, accelerator]) => {
    if (!widgetKinds.includes(kind)) throw new Error("Funcionalidade inválida para atalho.");
    if (typeof accelerator !== "string" || accelerator.length > 80) {
      throw new Error(`O atalho de ${kind} é inválido.`);
    }
    const value = accelerator.trim();
    if (value) entries.push({ kind, accelerator: value });
    return entries;
  }, []);
  const previousEntries = featureShortcutEntries;
  featureShortcutEntries = updatedEntries;
  try {
    registerGlobalShortcuts();
  } catch (error) {
    featureShortcutEntries = previousEntries;
    try {
      registerGlobalShortcuts();
    } catch (restoreError) {
      console.error("Could not restore the previous feature shortcuts:", restoreError);
    }
    throw error;
  }
  return true;
});

ipcMain.handle("desktop:get-foreground-activity", (event) => {
  const source = BrowserWindow.fromWebContents(event.sender);
  if (!source || (source !== mainWindow && !Array.from(windows.values()).includes(source))) throw new Error("Janela nÃ£o autorizada.");
  return new Promise((resolve) => {
    const script = "$sig='[DllImport(\"user32.dll\")]public static extern IntPtr GetForegroundWindow();[DllImport(\"user32.dll\")]public static extern uint GetWindowThreadProcessId(IntPtr hWnd,out uint p);'; Add-Type -MemberDefinition $sig -Name W -Namespace N; $id=0; [N.W]::GetWindowThreadProcessId([N.W]::GetForegroundWindow(),[ref]$id)|Out-Null; Get-CimInstance Win32_Process -Filter \"ProcessId=$id\" | Select-Object -First 1 Name,CommandLine | ConvertTo-Json -Compress";
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { timeout: 2500, windowsHide: true, maxBuffer: 4096 }, (error, stdout) => {
      if (error || !stdout.trim()) return resolve(null);
      try { const item = JSON.parse(stdout); resolve({ name: String(item.Name || ""), commandLine: String(item.CommandLine || "") }); }
      catch (_) { resolve(null); }
    });
  });
});

ipcMain.handle("desktop:set-close-shortcut", (event, accelerator) => {
  requireMainWindow(event);
  if (typeof accelerator !== "string" || accelerator.length > 80) {
    throw new Error("Atalho inválido.");
  }
  const previousShortcut = closeShortcut;
  closeShortcut = accelerator;
  try {
    registerGlobalShortcuts();
  } catch (error) {
    closeShortcut = previousShortcut;
    try {
      registerGlobalShortcuts();
    } catch (restoreError) {
      console.error("Could not restore the previous close shortcut:", restoreError);
    }
    throw error;
  }
  return true;
});

ipcMain.on("desktop:close-window", (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (window && windows.size && Array.from(windows.values()).includes(window)) window.close();
});

app.whenReady().then(async () => {
  await migrateLegacyUserData();
  gifOverlay = createGifOverlay({
    webPreferences,
    readBounds: id => readMediaBounds(`media:${id}`),
    saveBounds: (id, bounds) => persistMediaBounds(`media:${id}`, bounds),
    onClosed: notifyMediaClosed
  });
  await loadBrowserSites();
  try {
    registerGlobalShortcuts();
  } catch (error) {
    console.error("Could not register the saved global shortcuts:", error);
  }
  createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  backgroundRemovalPreviews.forEach((preview) => {
    fs.rm(preview.directory, { recursive: true, force: true }).catch((error) => {
      console.error("Could not remove a temporary background-removal preview:", error);
    });
  });
});
