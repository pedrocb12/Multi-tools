const { app, BrowserWindow, WebContentsView, clipboard, dialog, globalShortcut, ipcMain, screen } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const windows = new Map();
const browserViews = new Map();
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
let closeShortcut;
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
  const view = source && browserViews.get(source);
  if (!source || !view || source.webContents !== event.sender) {
    throw new Error("Somente a janela do navegador pode controlar a navegação.");
  }
  return { window: source, view };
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

function sendBrowserState(window, view) {
  if (window.isDestroyed() || window.webContents.isDestroyed() || view.webContents.isDestroyed()) return;
  window.webContents.send("browser:state", {
    url: view.webContents.getURL(),
    title: view.webContents.getTitle(),
    canGoBack: view.webContents.canGoBack(),
    canGoForward: view.webContents.canGoForward()
  });
}

function sendBrowserError(window, message) {
  if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
    window.webContents.send("browser:error", message);
  }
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

function createBrowserWindow() {
  const key = "widget:browser";
  const existing = windows.get(key);
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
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
  const view = new WebContentsView({
    webPreferences: {
      partition: "persist:meu-espaco-browser",
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  windows.set(key, window);
  browserViews.set(window, view);
  window.contentView.addChildView(view);

  function resizeBrowserView() {
    const [width, height] = window.getContentSize();
    view.setBounds({ x: 0, y: 58, width, height: Math.max(0, height - 58) });
  }

  function navigatePopup(url) {
    try {
      view.webContents.loadURL(normalizeBrowserUrl(url)).catch((error) => {
        sendBrowserError(window, `Não foi possível abrir o endereço: ${error.message}`);
      });
    } catch (error) {
      sendBrowserError(window, error.message);
    }
  }

  view.webContents.setWindowOpenHandler(({ url }) => {
    navigatePopup(url);
    return { action: "deny" };
  });
  view.webContents.on("will-navigate", (event, url) => {
    try {
      normalizeBrowserUrl(url);
    } catch (error) {
      event.preventDefault();
      sendBrowserError(window, error.message);
    }
  });
  view.webContents.on("will-redirect", (event, url) => {
    try {
      normalizeBrowserUrl(url);
    } catch (error) {
      event.preventDefault();
      sendBrowserError(window, error.message);
    }
  });
  view.webContents.on("did-navigate", () => sendBrowserState(window, view));
  view.webContents.on("did-navigate-in-page", () => sendBrowserState(window, view));
  view.webContents.on("page-title-updated", (_event, title) => {
    window.setTitle(title ? `${title} — Meu Espaço` : "Meu Espaço — Navegador");
    sendBrowserState(window, view);
  });
  view.webContents.on("did-fail-load", (_event, errorCode, description, _url, isMainFrame) => {
    if (isMainFrame && errorCode !== -3) sendBrowserError(window, `Falha ao carregar a página: ${description}`);
  });
  window.on("resize", resizeBrowserView);
  window.on("closed", () => {
    browserViews.delete(window);
    if (windows.get(key) === window) {
      windows.delete(key);
      notifyWidgetStatus("browser", false);
    }
  });

  resizeBrowserView();
  notifyWidgetStatus("browser", true);
  window.loadFile(path.join(__dirname, "browser.html"));
  window.once("ready-to-show", () => {
    window.show();
    window.focus();
    navigatePopup("https://www.google.com/");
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

ipcMain.handle("desktop:browser-navigate", async (event, url) => {
  const { view } = requireBrowserWindow(event);
  await view.webContents.loadURL(normalizeBrowserUrl(url));
  return true;
});

ipcMain.handle("desktop:browser-back", (event) => {
  const { view } = requireBrowserWindow(event);
  if (view.webContents.canGoBack()) view.webContents.goBack();
  return true;
});

ipcMain.handle("desktop:browser-forward", (event) => {
  const { view } = requireBrowserWindow(event);
  if (view.webContents.canGoForward()) view.webContents.goForward();
  return true;
});

ipcMain.handle("desktop:browser-reload", (event) => {
  const { view } = requireBrowserWindow(event);
  view.webContents.reload();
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

ipcMain.handle("desktop:set-close-shortcut", (event, accelerator) => {
  if (!BrowserWindow.fromWebContents(event.sender)) throw new Error("Janela de origem inválida.");
  if (typeof accelerator !== "string" || accelerator.length > 80) {
    throw new Error("Atalho inválido.");
  }
  if (accelerator === closeShortcut) return true;

  const registered = globalShortcut.register(accelerator, () => {
    Array.from(windows.values()).forEach((window) => {
      if (!window.isDestroyed()) window.close();
    });
  });
  if (!registered) throw new Error("Esse atalho já está em uso por outro aplicativo.");

  if (closeShortcut) globalShortcut.unregister(closeShortcut);
  closeShortcut = accelerator;
  return true;
});

ipcMain.on("desktop:close-window", (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (window && windows.size && Array.from(windows.values()).includes(window)) window.close();
});

app.whenReady().then(() => {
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
