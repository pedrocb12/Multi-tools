(function () {
  "use strict";

  var appElement = document.getElementById("app");
  var stage = document.getElementById("stage");
  var toast = document.getElementById("toast");
  var mainGrid = document.getElementById("main-widget-grid");
  var allGrid = document.getElementById("all-widget-grid");
  var mainPanel = document.getElementById("main-panel");
  var allPanel = document.getElementById("all-panel");
  var mainTab = document.getElementById("main-tab");
  var allTab = document.getElementById("all-tab");
  var noteMiniBubble = document.getElementById("note-mini-bubble");
  var desktop = window.meuEspacoDesktop;
  var query = new URLSearchParams(window.location.search);
  var detachedWidget = query.get("widget");
  var detachedMediaId = query.get("media");
  if ((detachedMediaId || detachedWidget === "character") && noteMiniBubble) {
    noteMiniBubble.remove();
    noteMiniBubble = null;
  }
  var isControlPanel = !detachedWidget && !detachedMediaId;
  var detachedMediaBody = null;
  var detachedMediaView = null;
  var toastTimer;
  var storageKey = "meu-espaco-v1";
  var storageHandlers = [];
  var beforeUnloadHandlers = [];

  function makeWindowResizable(handle) {
    if (!desktop || !handle) return;
    var startX, startY, startWidth, startHeight;
    handle.addEventListener("pointerdown", function (event) {
      if (event.button !== 0) return;
      event.preventDefault();
      startX = event.clientX;
      startY = event.clientY;
      startWidth = window.innerWidth;
      startHeight = window.innerHeight;
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener("pointermove", function (event) {
      if (!handle.hasPointerCapture(event.pointerId)) return;
      desktop.resizeWindow(startWidth + event.clientX - startX, startHeight + event.clientY - startY);
    });
  }

  if (detachedWidget || detachedMediaId) {
    document.body.classList.add("detached-page");
    if (detachedMediaId) {
      appElement.hidden = true;
      detachedMediaView = document.createElement("main");
      detachedMediaView.className = "detached-media-view";
      var detachedMediaHeader = document.createElement("header");
      detachedMediaHeader.className = "detached-media-header";
      var detachedMediaTitle = document.createElement("span");
      detachedMediaTitle.className = "detached-media-title";
      detachedMediaTitle.textContent = "Mídia flutuante";
      var detachedMediaClose = document.createElement("button");
      detachedMediaClose.className = "detached-window-close";
      detachedMediaClose.type = "button";
      detachedMediaClose.textContent = "×";
      detachedMediaClose.setAttribute("aria-label", "Fechar janela de mídia");
      detachedMediaClose.addEventListener("click", function () {
        if (desktop) desktop.closeWindow();
      });
      var detachedMediaMinimize = document.createElement("button");
      detachedMediaMinimize.className = "detached-window-minimize";
      detachedMediaMinimize.type = "button";
      detachedMediaMinimize.textContent = "−";
      detachedMediaMinimize.setAttribute("aria-label", "Minimizar janela de mídia");
      detachedMediaMinimize.addEventListener("click", function () {
        desktop.minimizeWindow().catch(function (error) {
          console.error("Não foi possível minimizar a janela de mídia:", error);
        });
      });
      detachedMediaHeader.append(detachedMediaTitle, detachedMediaMinimize, detachedMediaClose);
      detachedMediaBody = document.createElement("div");
      detachedMediaBody.className = "detached-media-body";
      var mediaResizeHandle = document.createElement("div");
      mediaResizeHandle.className = "window-resize-handle";
      mediaResizeHandle.setAttribute("aria-label", "Redimensionar janela");
      detachedMediaView.append(detachedMediaHeader, detachedMediaBody, mediaResizeHandle);
      document.body.appendChild(detachedMediaView);
      makeWindowResizable(mediaResizeHandle);
    } else {
      var detachedContent = document.getElementById(detachedWidget + "-widget");
      if (detachedContent) {
        detachedContent.classList.add("detached-content");
        detachedContent.querySelector(".drag-label").textContent = "arraste para mover";
        mainGrid.appendChild(detachedContent);
        var detachedMinimize = document.createElement("button");
        detachedMinimize.className = "detached-window-minimize";
        detachedMinimize.type = "button";
        detachedMinimize.textContent = "−";
        detachedMinimize.setAttribute("aria-label", "Minimizar janela flutuante");
        detachedMinimize.addEventListener("click", function () {
          desktop.minimizeWindow().catch(function (error) {
            console.error("Não foi possível minimizar a janela flutuante:", error);
          });
        });
        var detachedClose = document.createElement("button");
        detachedClose.className = "detached-window-close";
        detachedClose.type = "button";
        detachedClose.textContent = "×";
        detachedClose.setAttribute("aria-label", "Fechar janela flutuante");
        detachedClose.addEventListener("click", function () {
          if (desktop) desktop.closeWindow();
        });
        detachedContent.querySelector(".widget-header").append(detachedMinimize, detachedClose);
        var resizeHandle = document.createElement("div");
        resizeHandle.className = "window-resize-handle";
        resizeHandle.setAttribute("aria-label", "Redimensionar janela");
        detachedContent.appendChild(resizeHandle);
        makeWindowResizable(resizeHandle);
      }
    }
  }

  if (desktop && (detachedWidget || detachedMediaId) && noteMiniBubble && detachedWidget !== "character") {
    var bubblePointer = null;
    var bubbleDragged = false;
    var bubbleMovePending = false;
    var bubbleKinds = {
      clock: ["◷", "Relógio"],
      note: ["▤", "Bloco de notas"],
      tasks: ["✓", "Tarefas"],
      media: ["▧", "Galeria"],
      password: ["⚿", "Gerador de senhas"],
      dice: ["⚄", "Dados de RPG"],
      pdf: ["▣", "Leitor de PDF"],
      compare: ["<>", "Comparar códigos"],
      browser: ["◎", "Navegador"],
      "background-removal": ["✂", "Remover fundo"],
      image: ["▧", "Mídia"]
    };
    var bubbleKind = detachedMediaId ? "image" : detachedWidget;
    var bubbleDetails = bubbleKinds[bubbleKind] || ["•", "Funcionalidade"];
    noteMiniBubble.textContent = bubbleDetails[0];
    noteMiniBubble.setAttribute("aria-label", "Reabrir " + bubbleDetails[1].toLowerCase());
    noteMiniBubble.title = "Reabrir " + bubbleDetails[1].toLowerCase();
    desktop.onFloatingBubbleState(function (visible) {
      if (detachedMediaId) {
        document.body.classList.remove("floating-bubble-mode");
        noteMiniBubble.hidden = true;
        return;
      }
      document.body.classList.toggle("floating-bubble-mode", visible);
      noteMiniBubble.hidden = !visible;
    });
    noteMiniBubble.addEventListener("pointerdown", function (event) {
      if (event.button !== 0) return;
      event.preventDefault();
      bubblePointer = {
        id: event.pointerId,
        startX: event.screenX,
        startY: event.screenY,
        offsetX: event.screenX - window.screenX,
        offsetY: event.screenY - window.screenY
      };
      bubbleDragged = false;
      noteMiniBubble.setPointerCapture(event.pointerId);
    });
    noteMiniBubble.addEventListener("pointermove", function (event) {
      if (!bubblePointer || event.pointerId !== bubblePointer.id) return;
      var deltaX = event.screenX - bubblePointer.startX;
      var deltaY = event.screenY - bubblePointer.startY;
      if (Math.abs(deltaX) > 5 || Math.abs(deltaY) > 5) bubbleDragged = true;
      if (!bubbleDragged || bubbleMovePending) return;
      bubbleMovePending = true;
      desktop.moveFloatingBubble(event.screenX - bubblePointer.offsetX, event.screenY - bubblePointer.offsetY)
        .catch(function (error) {
          console.error("Não foi possível mover a bolinha da janela:", error);
        })
        .finally(function () { bubbleMovePending = false; });
    });
    noteMiniBubble.addEventListener("pointerup", function (event) {
      if (bubblePointer && event.pointerId === bubblePointer.id) {
        bubblePointer = null;
        if (bubbleDragged) window.setTimeout(function () { bubbleDragged = false; }, 0);
      }
    });
    noteMiniBubble.addEventListener("pointercancel", function () { bubblePointer = null; });
    noteMiniBubble.addEventListener("click", function () {
      if (bubbleDragged) {
        bubbleDragged = false;
        return;
      }
      desktop.restoreFloatingWindow().catch(function (error) {
        console.error("Não foi possível reabrir a janela flutuante:", error);
        showToast("Não foi possível reabrir a janela: " + error.message);
      });
    });
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toast.classList.remove("show"); }, 2800);
  }

  function readState() {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || "{}");
    } catch (error) {
      showToast("Não foi possível carregar os dados salvos neste navegador.");
      return {};
    }
  }

  var state = readState();
  function saveState() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch (error) {
      showToast("Não foi possível salvar. Verifique o espaço disponível no navegador.");
    }
  }

  function secureRandomInt(maxExclusive) {
    if (!window.crypto || !window.crypto.getRandomValues) {
      throw new Error("Este dispositivo não oferece um gerador aleatório seguro.");
    }
    var cutoff = Math.floor(256 / maxExclusive) * maxExclusive;
    var bytes = new Uint8Array(64);
    while (true) {
      window.crypto.getRandomValues(bytes);
      for (var index = 0; index < bytes.length; index += 1) {
        if (bytes[index] < cutoff) return bytes[index] % maxExclusive;
      }
    }
  }

  var context = {
    appElement: appElement,
    stage: stage,
    desktop: desktop,
    detachedWidget: detachedWidget,
    detachedMediaId: detachedMediaId,
    detachedMediaBody: detachedMediaBody,
    detachedMediaView: detachedMediaView,
    isControlPanel: isControlPanel,
    mainGrid: mainGrid,
    allGrid: allGrid,
    mainPanel: mainPanel,
    allPanel: allPanel,
    mainTab: mainTab,
    allTab: allTab,
    showToast: showToast,
    saveState: saveState,
    secureRandomInt: secureRandomInt,
    onStorage: function (handler) { storageHandlers.push(handler); },
    onBeforeUnload: function (handler) { beforeUnloadHandlers.push(handler); }
  };
  Object.defineProperty(context, "state", {
    enumerable: true,
    get: function () { return state; }
  });

  var features = window.MeuEspacoFeatures;
  features.clock(context);
  features.notes(context);
  features.tasks(context);
  features.password(context);
  features.dice(context);
  var appearance = features.appearance(context);
  context.applyPreferences = appearance.applyPreferences;
  context.transparencyToggle = appearance.transparencyToggle;
  features.character(context);
  features.dashboard(context);
  features.media(context);
  features.pdf(context);
  features.codeCompare(context);
  features.backgroundRemoval(context);
  features.featureSearch(context);
  features.shortcuts(context);

  window.addEventListener("storage", function (event) {
    if (event.key !== storageKey || !event.newValue) return;
    try {
      var nextState = JSON.parse(event.newValue);
      if (!nextState || typeof nextState !== "object" || Array.isArray(nextState)) {
        throw new Error("Formato dos dados sincronizados inválido.");
      }
      state = nextState;
      storageHandlers.forEach(function (handler) {
        try {
          handler();
        } catch (error) {
          console.error("Could not synchronize a feature:", error);
          showToast("Não foi possível sincronizar uma funcionalidade: " + error.message);
        }
      });
    } catch (error) {
      showToast("Não foi possível sincronizar os dados entre as janelas: " + error.message);
    }
  });

  window.addEventListener("beforeunload", function () {
    beforeUnloadHandlers.forEach(function (handler) {
      try {
        handler();
      } catch (error) {
        console.error("Could not run a feature cleanup:", error);
      }
    });
  });
}());
