(function () {
  "use strict";
  const desktop = window.meuEspacoDesktop;
  const tiles = new Map();
  let mediaDb;
  let topTile = 0;

  function readGif(id) {
    const state = JSON.parse(localStorage.getItem("meu-espaco-v1") || "{}");
    const file = Array.isArray(state.mediaFiles) && state.mediaFiles.find(entry => entry.id === id);
    if (file) return Promise.resolve(file);
    mediaDb ||= new Promise((resolve, reject) => {
      const request = indexedDB.open("MeuEspacoMedia", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("files", { keyPath: "id", autoIncrement: true });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return mediaDb.then(db => new Promise((resolve, reject) => {
      const request = db.transaction("files").objectStore("files").get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }));
  }

  function place(tile, bounds) {
    tile.bounds = bounds;
    Object.assign(tile.element.style, {
      left: bounds.x + "px", top: bounds.y + "px", width: bounds.width + "px", height: bounds.height + "px"
    });
  }

  function createTile(item) {
    const element = document.createElement("div");
    element.className = "gif-tile";
    element.tabIndex = 0;
    element.dataset.gifId = item.id;
    const image = document.createElement("img");
    const resize = document.createElement("button");
    resize.className = "gif-resize";
    resize.setAttribute("aria-label", "Redimensionar GIF");
    const close = document.createElement("button");
    close.className = "gif-close";
    close.textContent = "Fechar GIF";
    close.hidden = true;
    const tile = { element, fitted: item.fitted };
    place(tile, item.bounds);
    element.append(image, resize, close);
    document.body.append(element);
    tiles.set(item.id, tile);

    close.addEventListener("click", () => desktop.removeOverlayGif(item.id));
    element.addEventListener("contextmenu", event => {
      event.preventDefault();
      close.hidden = false;
      close.focus();
    });
    element.addEventListener("keydown", event => {
      if (event.key === "Escape") close.hidden = true;
      if (event.key === "Delete") desktop.removeOverlayGif(item.id);
    });
    element.addEventListener("focusout", event => {
      if (!element.contains(event.relatedTarget)) close.hidden = true;
    });

    let drag;
    let frame;
    element.addEventListener("pointerdown", event => {
      if (event.button !== 0 || event.target === close) return;
      close.hidden = true;
      element.style.zIndex = String(++topTile);
      drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, bounds: tile.bounds, resize: event.target === resize };
      tile.dragging = true;
      element.setPointerCapture(event.pointerId);
      desktop.beginGifDrag(item.id);
      document.addEventListener("pointermove", moveDrag, true);
      document.addEventListener("pointerup", finishDrag, true);
      document.addEventListener("pointercancel", finishDrag, true);
    });
    function moveDrag(event) {
      if (!drag || drag.pointerId !== event.pointerId) return;
      const dx = Math.round(event.clientX - drag.x);
      const dy = Math.round(event.clientY - drag.y);
      const bounds = drag.bounds;
      place(tile, drag.resize
        ? { ...bounds, width: Math.max(16, bounds.width + dx), height: Math.max(16, bounds.height + dy) }
        : { ...bounds, x: bounds.x + dx, y: bounds.y + dy });
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        desktop.updateGifBounds(item.id, tile.bounds, false);
      });
    }
    function finishDrag(event) {
      if (!drag || drag.pointerId !== event.pointerId) return;
      cancelAnimationFrame(frame);
      frame = 0;
      drag = null;
      tile.dragging = false;
      document.removeEventListener("pointermove", moveDrag, true);
      document.removeEventListener("pointerup", finishDrag, true);
      document.removeEventListener("pointercancel", finishDrag, true);
      desktop.updateGifBounds(item.id, tile.bounds, true);
    }
    element.addEventListener("lostpointercapture", finishDrag);

    function fail() {
      image.hidden = true;
      const message = document.createElement("p");
      message.className = "gif-error";
      message.textContent = "GIF indisponível";
      element.prepend(message);
    }
    image.addEventListener("error", fail, { once: true });
    image.addEventListener("load", () => {
      if (tile.fitted || tile.dragging) return;
      const scale = Math.min(1, 480 / Math.max(image.naturalWidth, image.naturalHeight));
      desktop.updateGifBounds(item.id, {
        ...tile.bounds, width: Math.round(image.naturalWidth * scale), height: Math.round(image.naturalHeight * scale)
      }, true);
    }, { once: true });
    readGif(item.id).then(file => {
      if (!element.isConnected) return;
      if (file?.type !== "image/gif") return fail();
      image.alt = file.name;
      tile.objectUrl = file.blob ? URL.createObjectURL(file.blob) : null;
      image.src = file.fileUrl || tile.objectUrl;
    }).catch(fail);
  }

  function render(items) {
    const ids = new Set(items.map(item => item.id));
    for (const [id, tile] of tiles) {
      if (ids.has(id)) continue;
      tile.element.remove();
      if (tile.objectUrl) URL.revokeObjectURL(tile.objectUrl);
      tiles.delete(id);
    }
    for (const item of items) {
      const tile = tiles.get(item.id);
      if (!tile) createTile(item);
      else if (!tile.dragging) {
        tile.fitted = item.fitted;
        place(tile, item.bounds);
      }
    }
  }

  desktop.onGifOverlayState(render);
  desktop.getGifOverlay().then(render);
}());
