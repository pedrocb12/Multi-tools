(function () {
  "use strict";

  window.MeuEspacoFeatures = window.MeuEspacoFeatures || {};
  window.MeuEspacoFeatures.media = function (context) {
    var stage = context.stage;
    var desktop = context.desktop;
    var detachedMediaId = context.detachedMediaId;
    var detachedMediaBody = context.detachedMediaBody;
    var detachedMediaView = context.detachedMediaView;
    var mediaGrid = document.getElementById("media-grid");
    var mediaInput = document.getElementById("media-input");
    context.state.mediaFiles = Array.isArray(context.state.mediaFiles) ? context.state.mediaFiles : [];
    context.state.mediaPopouts = Array.isArray(context.state.mediaPopouts)
      ? context.state.mediaPopouts.filter(function (id) { return Number.isSafeInteger(id) && id > 0; })
      : [];
    var mediaFiles = context.state.mediaFiles.slice();
    var sessionMediaFiles = [];
    var openedDesktopPopouts = new Set();
    var mediaPopoutUrls = [];
    var mediaDb;
    var mediaUrls = [];
    var gifPreview;
    context.state.looseMedia = Array.isArray(context.state.looseMedia) ? context.state.looseMedia : [];

    if (detachedMediaId) {
      var id = Number(detachedMediaId);
      var file = Number.isSafeInteger(id) && id > 0
        ? context.state.mediaFiles.find(function (entry) { return entry.id === id; })
        : null;
      if (file || !Number.isSafeInteger(id) || id < 1) {
        renderDetachedMedia(file);
      } else {
        openMediaDb().then(function () {
          return mediaDb ? mediaTransaction("readonly", function (store) { return store.get(id); }) : null;
        }).then(renderDetachedMedia).catch(function (error) {
          detachedMediaBody.textContent = error.message;
        });
      }
      return;
    }

    function closeGifPreview() {
      if (!gifPreview) return;
      gifPreview.image.removeAttribute("src");
      if (gifPreview.objectUrl) URL.revokeObjectURL(gifPreview.objectUrl);
      gifPreview.button.textContent = "Ver GIF";
      gifPreview.button.setAttribute("aria-pressed", "false");
      gifPreview = null;
    }

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) closeGifPreview();
    });

    function openMediaDb() {
      return new Promise(function (resolve, reject) {
        if (!("indexedDB" in window)) {
          resolve(null);
          return;
        }
        var request = indexedDB.open("MeuEspacoMedia", 1);
        request.onupgradeneeded = function () {
          var db = request.result;
          if (!db.objectStoreNames.contains("files")) db.createObjectStore("files", { keyPath: "id", autoIncrement: true });
        };
        request.onsuccess = function () { mediaDb = request.result; resolve(mediaDb); };
        request.onerror = function () { reject(request.error || new Error("Falha ao abrir a galeria.")); };
      });
    }

    function mediaTransaction(mode, action) {
      return new Promise(function (resolve, reject) {
        var transaction = mediaDb.transaction("files", mode);
        var request = action(transaction.objectStore("files"));
        request.onsuccess = function () { resolve(request.result); };
        request.onerror = function () { reject(request.error || new Error("Falha ao acessar a galeria.")); };
      });
    }

    function getMediaFiles() {
      var storedFiles = mediaDb
        ? mediaTransaction("readonly", function (store) { return store.getAll(); })
        : Promise.resolve([]);
      return storedFiles.catch(function (error) {
        if (!context.state.mediaFiles.length) throw error;
        console.error("Could not read the legacy media database:", error);
        context.showToast("As mídias antigas não puderam ser lidas; os novos arquivos continuam disponíveis.");
        return [];
      }).then(function (files) {
        return files.map(function (file) {
          file.legacyStored = true;
          return file;
        }).concat(context.state.mediaFiles, sessionMediaFiles);
      });
    }

    function renderMedia(files) {
      closeGifPreview();
      mediaUrls.forEach(function (url) { URL.revokeObjectURL(url); });
      mediaUrls = [];
      mediaGrid.replaceChildren();
      if (!files.length) {
        var empty = document.createElement("div");
        empty.className = "media-empty";
        empty.textContent = "Sua galeria está vazia. Adicione imagens, GIFs ou vídeos para deixar aqui.";
        mediaGrid.appendChild(empty);
        return;
      }
      files.forEach(function (file) {
        var item = document.createElement("div");
        item.className = "media-item";
        item.setAttribute("data-media-id", String(file.id));
        item.draggable = true;
        item.addEventListener("dragstart", function (event) {
          event.dataTransfer.setData("application/x-meu-espaco-media-id", String(file.id));
          event.dataTransfer.effectAllowed = "copy";
        });
        var preview;
        if (desktop && file.type === "image/gif") {
          preview = document.createElement("button");
          preview.type = "button";
          preview.className = "button media-gif-placeholder";
          preview.textContent = "Ver GIF";
          preview.setAttribute("aria-label", "Prévia de " + file.name);
          preview.setAttribute("aria-pressed", "false");
          preview.addEventListener("click", function () {
            if (gifPreview && gifPreview.button === preview) {
              closeGifPreview();
              return;
            }
            try {
              closeGifPreview();
              var image = document.createElement("img");
              image.alt = file.name;
              var objectUrl = !file.fileUrl && file.blob ? URL.createObjectURL(file.blob) : null;
              gifPreview = { button: preview, image: image, objectUrl: objectUrl };
              image.addEventListener("error", function () {
                if (gifPreview && gifPreview.image === image) closeGifPreview();
                context.showToast("Não foi possível carregar o GIF.");
              }, { once: true });
              preview.replaceChildren(image);
              preview.setAttribute("aria-pressed", "true");
              image.src = file.fileUrl || objectUrl;
            } catch (error) {
              context.showToast(error.message);
            }
          });
        } else {
          var url = file.fileUrl;
          if (!url && file.blob) {
            url = URL.createObjectURL(file.blob);
            mediaUrls.push(url);
          }
          preview = document.createElement(file.type.indexOf("video/") === 0 ? "video" : "img");
          if (preview.tagName === "VIDEO") {
            preview.controls = true;
            preview.preload = "metadata";
          } else {
            preview.alt = file.name;
            preview.loading = "lazy";
          }
          preview.src = url;
        }
        var name = document.createElement("div");
        name.className = "media-name";
        name.textContent = file.name;
        var popout = document.createElement("button");
        popout.className = "media-popout";
        popout.type = "button";
        popout.textContent = "↗";
        popout.setAttribute("aria-label", "Soltar " + file.name + " em uma janela flutuante");
        popout.title = "Soltar como janela flutuante";
        popout.addEventListener("click", function () { createMediaPopout(file); });
        var remove = document.createElement("button");
        remove.className = "media-remove";
        remove.type = "button";
        remove.textContent = "×";
        remove.setAttribute("aria-label", "Remover " + file.name);
        remove.addEventListener("click", function () {
          var removal;
          var reloadMedia = true;
          context.state.mediaPopouts = context.state.mediaPopouts.filter(function (id) {
            return id !== file.id;
          });
          if (desktop) {
            desktop.closeMediaWindow(file.id).catch(function (error) {
              context.showToast("Não foi possível fechar a janela da mídia: " + error.message);
            });
          }
          if (file.filePath) {
            context.state.mediaFiles = context.state.mediaFiles.filter(function (entry) { return entry.id !== file.id; });
            removal = Promise.resolve();
          } else if (file.legacyStored && mediaDb) {
            removal = mediaTransaction("readwrite", function (store) { return store.delete(file.id); });
          } else {
            mediaFiles = mediaFiles.filter(function (entry) { return entry.id !== file.id; });
            sessionMediaFiles = sessionMediaFiles.filter(function (entry) { return entry.id !== file.id; });
            removal = Promise.resolve();
            reloadMedia = false;
          }
          context.state.looseMedia = context.state.looseMedia.filter(function (entry) { return entry.id !== file.id; });
          context.saveState();
          removal.then(function () {
            if (reloadMedia) return loadMedia();
            renderMedia(mediaFiles);
            if (!desktop) renderMediaPopouts(mediaFiles);
          }).catch(function () {
            context.showToast("Não foi possível remover este arquivo.");
          });
        });
        item.append(preview, name, popout, remove);
        mediaGrid.appendChild(item);
      });
    }

    function renderMediaPopouts(files) {
      mediaPopoutUrls.forEach(function (url) { URL.revokeObjectURL(url); });
      mediaPopoutUrls = [];
      Array.prototype.forEach.call(stage.querySelectorAll(".floating-media"), function (popup) { popup.remove(); });
      var existingIds = files.map(function (file) { return file.id; });
      var validPopouts = context.state.looseMedia.filter(function (entry) {
        return existingIds.indexOf(entry.id) !== -1;
      });
      if (validPopouts.length !== context.state.looseMedia.length) {
        context.state.looseMedia = validPopouts;
        context.saveState();
      }

      validPopouts.forEach(function (entry) {
        var file = files.find(function (item) { return item.id === entry.id; });
        if (!file) return;
        var popup = document.createElement("article");
        popup.className = "floating-media";
        popup.setAttribute("data-media-id", String(entry.id));
        var left = Number.isFinite(entry.left) ? entry.left : Math.max(8, (stage.clientWidth - 300) / 2);
        var top = Number.isFinite(entry.top) ? entry.top : Math.max(8, (stage.clientHeight - 260) / 2);
        popup.style.left = Math.max(0, Math.min(left, stage.clientWidth - 280)) + "px";
        popup.style.top = Math.max(0, Math.min(top, stage.clientHeight - 100)) + "px";

        var header = document.createElement("header");
        header.className = "floating-media-header";
        var title = document.createElement("span");
        title.className = "floating-media-title";
        title.textContent = file.name;
        var close = document.createElement("button");
        close.className = "floating-media-close";
        close.type = "button";
        close.textContent = "×";
        close.setAttribute("aria-label", "Fechar janela flutuante; manter na galeria");
        close.title = "Fechar; a mídia continua na galeria";
        close.addEventListener("click", function () {
          context.state.looseMedia = context.state.looseMedia.filter(function (item) { return item.id !== entry.id; });
          context.saveState();
          renderMediaPopouts(mediaFiles);
        });
        header.append(title, close);

        var body = document.createElement("div");
        body.className = "floating-media-body";
        var url = file.fileUrl;
        if (!url && file.blob) {
          url = URL.createObjectURL(file.blob);
          mediaPopoutUrls.push(url);
        }
        var preview = document.createElement(file.type.indexOf("video/") === 0 ? "video" : "img");
        var isSticker = preview.tagName === "IMG";
        if (isSticker) popup.classList.add("sticker-media");
        preview.src = url;
        if (preview.tagName === "VIDEO") {
          preview.controls = true;
          preview.preload = "metadata";
        } else {
          preview.alt = file.name;
        }
        body.appendChild(preview);
        popup.append(header, body);
        stage.appendChild(popup);

        function fitBrowserPopup() {
          var naturalWidth = preview.naturalWidth || preview.videoWidth;
          var naturalHeight = preview.naturalHeight || preview.videoHeight;
          if (!naturalWidth || !naturalHeight) return;
          if (isSticker) {
            var stickerMaxWidth = Math.max(80, stage.clientWidth - 24);
            var stickerMaxHeight = Math.max(80, stage.clientHeight - 24);
            var stickerScale = Math.min(1, stickerMaxWidth / naturalWidth, stickerMaxHeight / naturalHeight);
            popup.style.width = Math.ceil(naturalWidth * stickerScale) + "px";
            popup.style.left = Math.max(0, Math.min(parseFloat(popup.style.left) || 0,
              stage.clientWidth - popup.offsetWidth)) + "px";
            popup.style.top = Math.max(0, Math.min(parseFloat(popup.style.top) || 0,
              stage.clientHeight - popup.offsetHeight)) + "px";
            return;
          }
          if (!desktop) return;
          var maxWidth = Math.max(160, Math.min(700, stage.clientWidth - 24));
          var maxHeight = Math.max(120, Math.min(520, stage.clientHeight - 80));
          var scale = Math.min(1, maxWidth / naturalWidth, maxHeight / naturalHeight);
          popup.style.width = Math.max(160, Math.ceil(naturalWidth * scale) + 14) + "px";
          popup.style.left = Math.max(0, Math.min(parseFloat(popup.style.left) || 0,
            stage.clientWidth - popup.offsetWidth)) + "px";
        }

        preview.addEventListener(preview.tagName === "VIDEO" ? "loadedmetadata" : "load", fitBrowserPopup);
        preview.src = url;
        if (preview.tagName === "IMG" && preview.complete) fitBrowserPopup();
        makeDraggable(popup, isSticker ? popup : header, function (newLeft, newTop) {
          entry.left = newLeft;
          entry.top = newTop;
          context.saveState();
        });
      });
    }

    function createMediaPopout(file, left, top) {
      if (desktop) {
        if (context.state.mediaPopouts.indexOf(file.id) === -1) {
          context.state.mediaPopouts.push(file.id);
          context.saveState();
        }
        openedDesktopPopouts.add(file.id);
        desktop.openMediaWindow(file.id, file.type === "image/gif").catch(function () {
          openedDesktopPopouts.delete(file.id);
          context.showToast("Não foi possível abrir esta mídia em uma janela própria.");
        });
        return;
      }
      var existing = context.state.looseMedia.find(function (entry) { return entry.id === file.id; });
      if (existing) {
        context.showToast("Essa mídia já está aberta como janela flutuante.");
        return;
      }
      var defaultLeft = Math.max(8, (stage.clientWidth - 280) / 2);
      var defaultTop = Math.max(8, (stage.clientHeight - 240) / 2);
      context.state.looseMedia.push({
        id: file.id,
        left: Number.isFinite(left) ? left : defaultLeft,
        top: Number.isFinite(top) ? top : defaultTop
      });
      context.saveState();
      renderMediaPopouts(mediaFiles);
    }

    stage.addEventListener("dragover", function (event) {
      if (Array.prototype.indexOf.call(event.dataTransfer.types, "application/x-meu-espaco-media-id") === -1) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      stage.classList.add("drop-active");
    });
    stage.addEventListener("dragleave", function (event) {
      if (!stage.contains(event.relatedTarget)) stage.classList.remove("drop-active");
    });
    stage.addEventListener("drop", function (event) {
      var id = event.dataTransfer.getData("application/x-meu-espaco-media-id");
      if (!id) return;
      event.preventDefault();
      stage.classList.remove("drop-active");
      var file = mediaFiles.find(function (item) { return String(item.id) === id; });
      if (!file) return;
      var rect = stage.getBoundingClientRect();
      createMediaPopout(file, event.clientX - rect.left - 140, event.clientY - rect.top - 20);
    });

    function loadMedia() {
      return getMediaFiles().then(function (files) {
        mediaFiles = files;
        renderMedia(files);
        if (!desktop) renderMediaPopouts(files);
        else if (context.isControlPanel) restoreDesktopMediaPopouts(files);
      });
    }

    function restoreDesktopMediaPopouts(files) {
      var fileIds = new Set(files.map(function (file) { return file.id; }));
      var validIds = [];
      context.state.mediaPopouts.forEach(function (id) {
        if (fileIds.has(id) && validIds.indexOf(id) === -1) validIds.push(id);
      });
      if (validIds.length !== context.state.mediaPopouts.length) {
        context.state.mediaPopouts = validIds;
        context.saveState();
      }
      validIds.forEach(function (id) {
        if (openedDesktopPopouts.has(id)) return;
        var file = files.find(function (entry) { return entry.id === id; });
        openedDesktopPopouts.add(id);
        desktop.openMediaWindow(id, file.type === "image/gif").catch(function (error) {
          openedDesktopPopouts.delete(id);
          context.showToast("Não foi possível reabrir uma mídia salva: " + error.message);
        });
      });
    }

    function renderDetachedMedia(file) {
      detachedMediaBody.replaceChildren();
      if (!file) {
        detachedMediaBody.textContent = "Esta mídia não está mais na galeria.";
        return;
      }
      var title = document.querySelector(".detached-media-title");
      title.textContent = file.name;
      var url = file.fileUrl;
      if (!url && file.blob) {
        url = URL.createObjectURL(file.blob);
        mediaPopoutUrls.push(url);
      }
      var preview = document.createElement(file.type.indexOf("video/") === 0 ? "video" : "img");
      if (preview.tagName === "VIDEO") {
        preview.controls = true;
        preview.autoplay = false;
        preview.preload = "metadata";
      } else {
        preview.alt = file.name;
      }
      if (file.type === "image/gif") {
        detachedMediaView.classList.add("gif-media-view");

        var gifMenu = document.createElement("div");
        gifMenu.className = "gif-context-menu";
        gifMenu.hidden = true;
        var gifCloseButton = document.createElement("button");
        gifCloseButton.type = "button";
        gifCloseButton.textContent = "Fechar";
        gifMenu.append(gifCloseButton);
        detachedMediaView.appendChild(gifMenu);
        gifCloseButton.addEventListener("click", function () { desktop.closeWindow(); });
        detachedMediaView.addEventListener("contextmenu", function (event) {
          event.preventDefault();
          gifMenu.hidden = false;
          gifMenu.style.left = Math.max(0, Math.min(event.clientX, window.innerWidth - gifMenu.offsetWidth)) + "px";
          gifMenu.style.top = Math.max(0, Math.min(event.clientY, window.innerHeight - gifMenu.offsetHeight)) + "px";
        });
        document.addEventListener("pointerdown", function (event) {
          if (!gifMenu.contains(event.target)) gifMenu.hidden = true;
        });
        preview.draggable = false;
        preview.tabIndex = 0;
        preview.setAttribute("role", "button");
        preview.setAttribute("aria-label", file.name);

        var drag = null;
        var queuedDeltaX = 0;
        var queuedDeltaY = 0;
        var moveScheduled = false;
        function sendWindowMove() {
          moveScheduled = false;
          var deltaX = queuedDeltaX;
          var deltaY = queuedDeltaY;
          queuedDeltaX = 0;
          queuedDeltaY = 0;
          if (!deltaX && !deltaY) return;
          desktop.moveMediaWindowBy(deltaX, deltaY).catch(function (error) {
            console.error("Não foi possível mover a janela do GIF:", error);
          });
        }

        preview.addEventListener("pointerdown", function (event) {
          if (event.button !== 0) return;
          event.preventDefault();
          drag = {
            pointerId: event.pointerId,
            startX: event.screenX,
            startY: event.screenY,
            lastX: event.screenX,
            lastY: event.screenY,
            moved: false
          };
          preview.setPointerCapture(event.pointerId);
        });
        preview.addEventListener("pointermove", function (event) {
          if (!drag || event.pointerId !== drag.pointerId) return;
          var deltaX = event.screenX - drag.lastX;
          var deltaY = event.screenY - drag.lastY;
          drag.lastX = event.screenX;
          drag.lastY = event.screenY;
          if (!drag.moved) {
            deltaX = event.screenX - drag.startX;
            deltaY = event.screenY - drag.startY;
            if (Math.hypot(deltaX, deltaY) < 3) return;
            // Keep the GIF's rendered size stable if Windows rounds the window bounds during a move.
            var size = preview.getBoundingClientRect();
            preview.style.setProperty("--gif-width", size.width + "px");
            preview.style.setProperty("--gif-height", size.height + "px");
          }
          drag.moved = true;
          queuedDeltaX += deltaX;
          queuedDeltaY += deltaY;
          if (!moveScheduled) {
            moveScheduled = true;
            window.requestAnimationFrame(sendWindowMove);
          }
        });
        function finishGifDrag(event) {
          if (!drag || event.pointerId !== drag.pointerId) return;
          drag = null;
          preview.style.removeProperty("--gif-width");
          preview.style.removeProperty("--gif-height");
        }
        preview.addEventListener("pointerup", finishGifDrag);
        preview.addEventListener("pointercancel", finishGifDrag);
        preview.addEventListener("lostpointercapture", finishGifDrag);
        document.addEventListener("keydown", function (event) {
          if (event.key === "Escape") desktop.closeWindow();
        });
      }
      preview.addEventListener(preview.tagName === "VIDEO" ? "loadedmetadata" : "load", function () {
        var naturalWidth = preview.naturalWidth || preview.videoWidth;
        var naturalHeight = preview.naturalHeight || preview.videoHeight;
        if (!naturalWidth || !naturalHeight) return;
        var isSticker = preview.tagName === "IMG";
        if (isSticker) detachedMediaView.classList.add("sticker-media-view");
        desktop.resizeMediaWindow(naturalWidth, naturalHeight, isSticker).catch(function (error) {
          var status = document.createElement("span");
          status.className = "saved-note-preview";
          status.textContent = "Não foi possível ajustar o tamanho: " + error.message;
          detachedMediaBody.appendChild(status);
        });
      });
      preview.src = url;
      detachedMediaBody.appendChild(preview);
    }

    function makeDraggable(element, handle, onStop) {
      var startX, startY, originX, originY, dragging = false;
      handle.addEventListener("pointerdown", function (event) {
        if (window.matchMedia("(max-width: 760px)").matches || event.button !== 0 ||
            (event.target.closest && event.target.closest("button"))) return;
        dragging = true;
        var stageRect = stage.getBoundingClientRect();
        var rect = element.getBoundingClientRect();
        startX = event.clientX;
        startY = event.clientY;
        originX = rect.left - stageRect.left;
        originY = rect.top - stageRect.top;
        element.style.left = originX + "px";
        element.style.top = originY + "px";
        element.style.right = "auto";
        element.style.bottom = "auto";
        element.style.zIndex = "20";
        handle.setPointerCapture(event.pointerId);
      });
      handle.addEventListener("pointermove", function (event) {
        if (!dragging) return;
        var left = Math.max(0, Math.min(originX + event.clientX - startX, stage.clientWidth - element.offsetWidth));
        var top = Math.max(0, Math.min(originY + event.clientY - startY, stage.clientHeight - element.offsetHeight));
        element.style.left = left + "px";
        element.style.top = top + "px";
      });
      function stopDragging() {
        if (!dragging) return;
        dragging = false;
        element.style.zIndex = "";
        onStop(parseFloat(element.style.left), parseFloat(element.style.top));
      }
      handle.addEventListener("pointerup", stopDragging);
      handle.addEventListener("pointercancel", stopDragging);
    }

    function positionWidgets() {
      Array.prototype.forEach.call(stage.querySelectorAll(".floating-media"), function (popup) {
        var saved = (context.state.looseMedia || []).find(function (entry) {
          return String(entry.id) === popup.getAttribute("data-media-id");
        });
        if (!saved) return;
        popup.style.left = Math.max(0, Math.min(saved.left, stage.clientWidth - popup.offsetWidth)) + "px";
        popup.style.top = Math.max(0, Math.min(saved.top, stage.clientHeight - popup.offsetHeight)) + "px";
      });
    }
    positionWidgets();
    window.addEventListener("resize", positionWidgets);

    context.onStorage(function () {
      context.state.mediaFiles = Array.isArray(context.state.mediaFiles) ? context.state.mediaFiles : [];
      context.state.mediaPopouts = Array.isArray(context.state.mediaPopouts) ? context.state.mediaPopouts : [];
      context.state.looseMedia = Array.isArray(context.state.looseMedia) ? context.state.looseMedia : [];
      getMediaFiles().then(function (files) {
        mediaFiles = files;
        renderMedia(files);
        if (!desktop) renderMediaPopouts(files);
      }).catch(function (error) {
        context.showToast("Não foi possível atualizar a galeria: " + error.message);
      });
    });

    if (desktop && context.isControlPanel) {
      desktop.onMediaWindowClosed(function (mediaId) {
        openedDesktopPopouts.delete(mediaId);
        var savedPopouts = context.state.mediaPopouts || [];
        var remaining = savedPopouts.filter(function (id) { return id !== mediaId; });
        if (remaining.length === savedPopouts.length) return;
        context.state.mediaPopouts = remaining;
        context.saveState();
      });
    }

    function nextMediaId() {
      var id = Date.now();
      while (mediaFiles.some(function (file) { return file.id === id; })) id += 1;
      return id;
    }

    document.getElementById("add-media").addEventListener("click", function () {
      if (!desktop) {
        mediaInput.click();
        return;
      }
      var addMediaButton = document.getElementById("add-media");
      addMediaButton.disabled = true;
      desktop.chooseMediaFiles().then(function (result) {
        if (result.canceled) return;
        var existingPaths = new Set(context.state.mediaFiles.map(function (file) { return file.filePath; }));
        var nextId = nextMediaId();
        var selected = result.files.filter(function (file) {
          if (existingPaths.has(file.filePath)) return false;
          existingPaths.add(file.filePath);
          return true;
        }).map(function (file) {
          var entry = Object.assign({}, file, { id: nextId, addedAt: Date.now() });
          nextId += 1;
          return entry;
        });
        if (!selected.length) {
          context.showToast("Os arquivos escolhidos já estão na galeria.");
          return;
        }
        context.state.mediaFiles = context.state.mediaFiles.concat(selected);
        context.saveState();
        return loadMedia().then(function () {
          context.showToast("Arquivos adicionados sem copiar a mídia para o app.");
        });
      }).catch(function (error) {
        context.showToast("Não foi possível carregar os arquivos: " + error.message);
      }).finally(function () {
        addMediaButton.disabled = false;
      });
    });

    mediaInput.addEventListener("change", function () {
      var selected = Array.prototype.slice.call(mediaInput.files || []);
      var valid = selected.filter(function (file) {
        return file.type.indexOf("image/") === 0 || file.type.indexOf("video/") === 0;
      });
      if (valid.length !== selected.length) context.showToast("Alguns arquivos não eram imagens nem vídeos e foram ignorados.");
      if (!valid.length) return;
      var nextId = nextMediaId();
      var selectedMedia = valid.map(function (file) {
        var entry = { id: nextId, name: file.name, type: file.type, blob: file, addedAt: Date.now() };
        nextId += 1;
        return entry;
      });
      sessionMediaFiles = sessionMediaFiles.concat(selectedMedia);
      mediaFiles = mediaFiles.concat(selectedMedia);
      renderMedia(mediaFiles);
      mediaInput.value = "";
    });

    openMediaDb().catch(function (error) {
      mediaDb = null;
      console.error("Could not open the legacy media database:", error);
      context.showToast("Não foi possível ler mídias antigas: " + error.message);
    }).then(loadMedia).catch(function (error) {
      mediaGrid.innerHTML = "";
      var message = document.createElement("div");
      message.className = "media-empty";
      message.textContent = error.message + " Seus outros widgets continuam funcionando.";
      mediaGrid.appendChild(message);
    });
  };
}());
