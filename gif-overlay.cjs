const path = require("node:path");
const { BrowserWindow, ipcMain, screen } = require("electron");

module.exports = function createGifOverlay({ webPreferences, readBounds, saveBounds, onClosed }) {
  const items = new Map();
  let window;
  let hidden = false;
  let ready = false;
  let dragTimer;

  function constrain(bounds) {
    const area = screen.getDisplayMatching(bounds).workArea;
    const width = Math.min(Math.max(16, bounds.width), Math.floor(area.width * 0.65));
    const height = Math.min(Math.max(16, bounds.height), Math.floor(area.height * 0.65));
    return {
      x: Math.max(area.x, Math.min(bounds.x, area.x + area.width - width)),
      y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - height)),
      width,
      height
    };
  }

  function desktopBounds() {
    const areas = screen.getAllDisplays().map(display => display.workArea);
    const x = Math.min(...areas.map(area => area.x));
    const y = Math.min(...areas.map(area => area.y));
    return {
      x, y,
      width: Math.max(...areas.map(area => area.x + area.width)) - x,
      height: Math.max(...areas.map(area => area.y + area.height)) - y
    };
  }

  function snapshot() {
    const origin = window.getBounds();
    return Array.from(items, ([id, item]) => ({
      id, fitted: item.fitted,
      bounds: { ...item.bounds, x: item.bounds.x - origin.x, y: item.bounds.y - origin.y }
    }));
  }

  function updateShape() {
    if (!window || window.isDestroyed() || !items.size || dragTimer) return;
    window.setShape(snapshot().map(item => item.bounds));
  }

  function publish() {
    updateShape();
    if (window && !window.isDestroyed() && !window.webContents.isLoadingMainFrame()) {
      window.webContents.send("desktop:gif-overlay-state", snapshot());
    }
  }

  function updateDisplays() {
    if (!window || window.isDestroyed()) return;
    window.setBounds(desktopBounds());
    for (const item of items.values()) item.bounds = constrain(item.bounds);
    publish();
  }

  function show() {
    if (window && !window.isDestroyed()) {
      if (ready && !hidden) window.showInactive();
      return;
    }
    const overlay = new BrowserWindow({
      ...desktopBounds(), frame: false, transparent: true, backgroundColor: "#00000000",
      hasShadow: false, show: false, skipTaskbar: true, resizable: false, alwaysOnTop: true,
      webPreferences: { ...webPreferences(), backgroundThrottling: false }
    });
    window = overlay;
    overlay.setAlwaysOnTop(true, "screen-saver");
    overlay.webContents.on("did-finish-load", publish);
    overlay.once("ready-to-show", () => {
      if (window !== overlay) return;
      ready = true;
      if (!hidden && items.size) overlay.showInactive();
    });
    overlay.on("closed", () => {
      if (window !== overlay) return;
      window = null;
      hidden = false;
      ready = false;
      clearTimeout(dragTimer);
      dragTimer = undefined;
      for (const id of items.keys()) onClosed(id);
      items.clear();
    });
    overlay.loadFile(path.join(__dirname, "gif-overlay.html")).catch(console.error);
  }

  function open(id) {
    if (!items.has(id)) {
      const saved = readBounds(id);
      const area = screen.getPrimaryDisplay().workArea;
      const offset = (items.size % 8) * 28;
      const bounds = saved || { x: area.x + 40 + offset, y: area.y + 40 + offset, width: 250, height: 180 };
      items.set(id, { bounds: constrain(bounds), fitted: Boolean(saved) });
    }
    hidden = false;
    show();
    publish();
    return true;
  }

  function remove(id) {
    if (!items.delete(id)) return;
    onClosed(id);
    if (!items.size) window?.close();
    else publish();
  }

  function requireOverlay(event) {
    if (!window || window.isDestroyed() || event.sender !== window.webContents) {
      throw new Error("Janela de origem inválida.");
    }
  }

  ipcMain.handle("desktop:get-gif-overlay", (event) => {
    requireOverlay(event);
    return snapshot();
  });
  ipcMain.on("desktop:begin-gif-drag", (event, id) => {
    if (!window || window.isDestroyed() || event.sender !== window.webContents || !items.has(id)) return;
    window.setShape([]);
    clearTimeout(dragTimer);
    dragTimer = setTimeout(() => {
      dragTimer = undefined;
      updateShape();
    }, 15000);
  });
  ipcMain.on("desktop:update-gif-bounds", (event, id, bounds, save) => {
    if (!window || window.isDestroyed() || event.sender !== window.webContents) return;
    const item = items.get(id);
    if (!item || !bounds || ![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isSafeInteger)) return;
    const origin = window.getBounds();
    item.bounds = constrain({ ...bounds, x: bounds.x + origin.x, y: bounds.y + origin.y });
    item.fitted = true;
    if (save) {
      clearTimeout(dragTimer);
      dragTimer = undefined;
      saveBounds(id, item.bounds);
      publish();
    }
  });
  ipcMain.on("desktop:remove-overlay-gif", (event, id) => {
    if (window && !window.isDestroyed() && event.sender === window.webContents) remove(id);
  });
  for (const event of ["display-added", "display-removed", "display-metrics-changed"]) screen.on(event, updateDisplays);

  return {
    open, remove,
    close: () => window?.close(),
    getContents: () => window?.webContents,
    toggle() {
      if (!window || window.isDestroyed()) return;
      hidden = !hidden;
      if (hidden) window.hide();
      else if (ready) window.showInactive();
    }
  };
};
