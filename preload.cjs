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
  openMediaWindow: (mediaId, isGif) => ipcRenderer.invoke("desktop:open-media-window", mediaId, isGif),
  getMemoryStatus: () => ipcRenderer.invoke("desktop:get-memory-status"),
  getGifOverlay: () => ipcRenderer.invoke("desktop:get-gif-overlay"),
  onGifOverlayState: (callback) => {
    if (typeof callback !== "function") throw new TypeError("Callback de GIF inválido.");
    ipcRenderer.on("desktop:gif-overlay-state", (_event, items) => callback(items));
  },
  updateGifBounds: (id, bounds, save) => ipcRenderer.send("desktop:update-gif-bounds", id, bounds, save),
  beginGifDrag: (id) => ipcRenderer.send("desktop:begin-gif-drag", id),
  removeOverlayGif: (id) => ipcRenderer.send("desktop:remove-overlay-gif", id),
  resizeMediaWindow: (width, height, isSticker) =>
    ipcRenderer.invoke("desktop:resize-media-window", width, height, isSticker),
  moveMediaWindowBy: (deltaX, deltaY) =>
    ipcRenderer.invoke("desktop:move-media-window-by", deltaX, deltaY),
  chooseMediaFiles: () => ipcRenderer.invoke("desktop:choose-media-files"),
  chooseBackgroundImage: () => ipcRenderer.invoke("desktop:choose-background-image"),
  openNoteFile: () => ipcRenderer.invoke("desktop:open-note-file"),
  getLastOpenedNoteFile: () => ipcRenderer.invoke("desktop:get-last-opened-note-file"),
  openPdfFile: () => ipcRenderer.invoke("desktop:open-pdf-file"),
  getLastOpenedPdfFile: () => ipcRenderer.invoke("desktop:get-last-opened-pdf-file"),
  chooseBackgroundRemovalFile: () => ipcRenderer.invoke("desktop:choose-background-removal-file"),
  sampleBackgroundRemovalColor: (filePath, x, y) =>
    ipcRenderer.invoke("desktop:sample-background-removal-color", filePath, x, y),
  previewImageBackground: (filePath, color, tolerance, editsByFrame) =>
    ipcRenderer.invoke("desktop:preview-image-background", filePath, color, tolerance, editsByFrame),
  getBackgroundRemovalFrames: (token) =>
    ipcRenderer.invoke("desktop:get-background-removal-frames", token),
  getBackgroundRemovalFrame: (token, frameIndex) =>
    ipcRenderer.invoke("desktop:get-background-removal-frame", token, frameIndex),
  saveBackgroundRemovalPreview: (token, suggestedPath) =>
    ipcRenderer.invoke("desktop:save-background-removal-preview", token, suggestedPath),
  discardBackgroundRemovalPreview: (token) =>
    ipcRenderer.invoke("desktop:discard-background-removal-preview", token),
  saveNoteFile: (html, saveAs) => ipcRenderer.invoke("desktop:save-note-file", html, saveAs),
  saveOpenedNoteFile: (content, saveAs) => ipcRenderer.invoke("desktop:save-open-note-file", content, saveAs),
  compareCodeFiles: () => ipcRenderer.invoke("desktop:compare-code-files"),
  compareCodeTexts: (files) => ipcRenderer.invoke("desktop:compare-code-texts", files),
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
  restoreFloatingWindow: () => ipcRenderer.invoke("desktop:restore-floating-window"),
  moveFloatingBubble: (x, y) => ipcRenderer.invoke("desktop:move-floating-bubble", x, y),
  onFloatingBubbleState: (callback) => {
    if (typeof callback !== "function") throw new TypeError("Callback da bolinha inválido.");
    ipcRenderer.on("desktop:floating-bubble-state", (_event, visible) => callback(visible));
  },
  closeMediaWindow: (mediaId) => ipcRenderer.invoke("desktop:close-media-window", mediaId),
  onMediaWindowClosed: (callback) => {
    if (typeof callback !== "function") throw new TypeError("Callback de mídia inválido.");
    ipcRenderer.on("desktop:media-window-closed", (_event, mediaId) => callback(mediaId));
  },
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
  getForegroundActivity: () => ipcRenderer.invoke("desktop:get-foreground-activity"),
  setCloseShortcut: (accelerator) => ipcRenderer.invoke("desktop:set-close-shortcut", accelerator),
  closeWindow: () => ipcRenderer.send("desktop:close-window")
});
