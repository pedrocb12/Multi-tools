const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("meuEspacoDesktop", {
  detachWidgets: () => ipcRenderer.invoke("desktop:detach-widgets"),
  detachWidget: (kind) => ipcRenderer.invoke("desktop:detach-widget", kind),
  showWidget: (kind) => ipcRenderer.invoke("desktop:show-widget", kind),
  returnWidget: (kind) => ipcRenderer.invoke("desktop:return-widget", kind),
  returnWidgets: () => ipcRenderer.invoke("desktop:return-widgets"),
  getDetachedWidgets: () => ipcRenderer.invoke("desktop:get-detached-widgets"),
  onWidgetStatus: (callback) => {
    if (typeof callback !== "function") throw new TypeError("Callback de estado inválido.");
    ipcRenderer.on("desktop:widget-status", (_event, kind, detached) => callback(kind, detached));
  },
  openMediaWindow: (mediaId) => ipcRenderer.invoke("desktop:open-media-window", mediaId),
  resizeMediaWindow: (width, height, isSticker) =>
    ipcRenderer.invoke("desktop:resize-media-window", width, height, isSticker),
  chooseMediaFiles: () => ipcRenderer.invoke("desktop:choose-media-files"),
  chooseBackgroundImage: () => ipcRenderer.invoke("desktop:choose-background-image"),
  saveNoteFile: (html, saveAs) => ipcRenderer.invoke("desktop:save-note-file", html, saveAs),
  copyText: (text) => ipcRenderer.invoke("desktop:copy-text", text),
  navigateBrowser: (url) => ipcRenderer.invoke("desktop:browser-navigate", url),
  browserBack: () => ipcRenderer.invoke("desktop:browser-back"),
  browserForward: () => ipcRenderer.invoke("desktop:browser-forward"),
  browserReload: () => ipcRenderer.invoke("desktop:browser-reload"),
  getBrowserState: () => ipcRenderer.invoke("desktop:get-browser-state"),
  setBrowserOverlay: (visible) => ipcRenderer.invoke("desktop:set-browser-overlay", visible),
  openBrowserTab: (url) => ipcRenderer.invoke("desktop:browser-open-tab", url),
  selectBrowserTab: (tabId) => ipcRenderer.invoke("desktop:browser-select-tab", tabId),
  closeBrowserTab: (tabId) => ipcRenderer.invoke("desktop:browser-close-tab", tabId),
  getBrowserSites: () => ipcRenderer.invoke("desktop:get-browser-sites"),
  saveBrowserSites: (sites) => ipcRenderer.invoke("desktop:save-browser-sites", sites),
  minimizeWindow: () => ipcRenderer.invoke("desktop:minimize-window"),
  onBrowserState: (callback) => {
    if (typeof callback !== "function") throw new TypeError("Callback do navegador inválido.");
    ipcRenderer.on("browser:state", (_event, state) => callback(state));
  },
  onBrowserError: (callback) => {
    if (typeof callback !== "function") throw new TypeError("Callback de erro do navegador inválido.");
    ipcRenderer.on("browser:error", (_event, message) => callback(message));
  },
  resizeWindow: (width, height) => ipcRenderer.send("desktop:resize-window", width, height),
  setFeatureShortcuts: (shortcuts) => ipcRenderer.invoke("desktop:set-feature-shortcuts", shortcuts),
  setCloseShortcut: (accelerator) => ipcRenderer.invoke("desktop:set-close-shortcut", accelerator),
  closeWindow: () => ipcRenderer.send("desktop:close-window")
});
