const { app, BrowserWindow, WebContentsView, clipboard, dialog, globalShortcut, ipcMain, screen } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const windows = new Map();
const browserSessions = new Map();
const widgetKinds = ["clock", "note", "tasks", "media", "password", "dice", "browser"];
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

const windowOptions = {
  clock: { width: 340, height: 230, minWidth: 260, minHeight: 175, title: "Relógio" },
  note: { width: 390, height: 400, minWidth: 310, minHeight: 260, title: "Bloco de notas" },
  tasks: { width: 360, height: 380, minWidth: 300, minHeight: 280, title: "Para hoje" },
  media: { width: 480, height: 500, minWidth: 360, minHeight: 300, title: "Minha galeria" },
  password: { width: 390, height: 390, minWidth: 320, minHeight: 300, title: "Gerador de senhas" },
  dice: { width: 360, height: 350, minWidth: 300, minHeight: 280, title: "Dados de RPG" },
  image: { width: 380, height: 420, minWidth: 180, minHeight: 100, title: "Mídia flutuante" }
};

function notifyWidgetStatus(kind, detached) {
  if (!widgetKinds.includes(kind) || !mainWindow || mainWindow.isDestroyed() ||
      mainWindow.webContents.isDestroyed()) return;
  mainWindow.webContents.send("desktop:widget-status", kind, detached);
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
      action: () => Array.from(windows.values()).forEach((window) => {
        if (!window.isDestroyed()) window.close();
      })
    });
  }
  featureShortcutEntries.forEach((entry) => {
    definitions.push({
      accelerator: entry.accelerator,
      action: () => openWidgetWindow(entry.kind)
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
    title: "Meu Espaço",
    autoHideMenuBar: true,
    alwaysOnTop: true,
    show: false,
    webPreferences: webPreferences()
  });

  mainWindow = window;
  window.loadFile(path.join(__dirname, "index.html"));
  window.once("ready-to-show", () => window.show());
  window.on("closed", () => {
    if (mainWindow === window) mainWindow = null;
  });
  return window;
}

function createDetachedWindow(key, kind, query) {
  const isMediaWindow = key.startsWith("media:");
  const existing = windows.get(key);
  if (existing && !existing.isDestroyed()) {
    if (isMediaWindow) existing.setAlwaysOnTop(true, "screen-saver");
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
    notifyWidgetStatus(kind, true);
    return existing;
  }

  const options = windowOptions[kind];
  const area = screen.getPrimaryDisplay().workArea;
  const offset = (windows.size % 5) * 34;
  const x = Math.max(area.x, Math.min(
    area.x + Math.round((area.width - options.width) / 2) + offset,
    area.x + area.width - options.width
  ));
  const y = Math.max(area.y, Math.min(
    area.y + Math.round((area.height - options.height) / 2) + offset,
    area.y + area.height - options.height
  ));
  const window = new BrowserWindow({
    x,
    y,
    width: options.width,
    height: options.height,
    minWidth: options.minWidth,
    minHeight: options.minHeight,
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

  if (isMediaWindow) window.setAlwaysOnTop(true, "screen-saver");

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
      notifyWidgetStatus(kind, false);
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
  const window = new BrowserWindow({
    x: Math.max(area.x, area.x + Math.round((area.width - 900) / 2)),
    y: Math.max(area.y, area.y + Math.round((area.height - 680) / 2)),
    width: 900,
    height: 680,
    minWidth: 520,
    minHeight: 360,
    title: "Meu Espaço — Navegador",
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
  window.setTitle(title ? `${title} — Meu Espaço` : "Meu Espaço — Navegador");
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
  window.minimize();
  return true;
});

ipcMain.handle("desktop:open-media-window", (event, mediaId) => {
  if (!BrowserWindow.fromWebContents(event.sender)) throw new Error("Janela de origem inválida.");
  const id = Number(mediaId);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("Identificador de mídia inválido.");
  createDetachedWindow(`media:${id}`, "image", { media: String(id) });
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
  const maxWidth = Math.max(minWidth, workArea.width - (isSticker ? 0 : 24));
  const maxHeight = Math.max(minHeight, workArea.height - (isSticker ? 0 : 60));
  const scale = Math.min(1, maxWidth / naturalWidth, maxHeight / naturalHeight);
  const width = Math.min(workArea.width, Math.max(minWidth, Math.ceil(naturalWidth * scale) + (isSticker ? 0 : 18)));
  const height = Math.min(workArea.height, Math.max(minHeight, Math.ceil(naturalHeight * scale) + (isSticker ? 0 : 58)));
  window.setMinimumSize(minWidth, minHeight);
  const bounds = window.getBounds();
  const x = Math.max(workArea.x, Math.min(bounds.x, workArea.x + workArea.width - width));
  const y = Math.max(workArea.y, Math.min(bounds.y, workArea.y + workArea.height - height));
  window.setBounds({ x, y, width, height });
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

  const area = screen.getDisplayMatching(window.getBounds()).workArea;
  const minimum = window.getMinimumSize();
  const width = Math.max(minimum[0], Math.min(area.width, Math.round(requestedWidth)));
  const height = Math.max(minimum[1], Math.min(area.height, Math.round(requestedHeight)));
  const bounds = window.getBounds();
  const x = Math.max(area.x, Math.min(bounds.x, area.x + area.width - width));
  const y = Math.max(area.y, Math.min(bounds.y, area.y + area.height - height));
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
});
