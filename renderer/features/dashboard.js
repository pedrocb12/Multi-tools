(function () {
  "use strict";

  window.MeuEspacoFeatures = window.MeuEspacoFeatures || {};
  window.MeuEspacoFeatures.dashboard = function (context) {
    var detachButton = document.getElementById("detach-widgets");
    var settingsButton = document.getElementById("settings-open");
    var settingsDialog = document.getElementById("settings-dialog");
    var shortcutCapture = document.getElementById("shortcut-capture");
    var shortcutStatus = document.getElementById("shortcut-status");
    var transparencyToggle = context.transparencyToggle;
    var defaultShortcut = "Control+Alt+W";
    var pendingShortcut = context.state.closeShortcut || defaultShortcut;
    var widgetKinds = ["clock", "note", "tasks", "media", "password", "dice", "pdf", "compare", "browser", "background-removal", "character"];
    var widgetNames = {
      clock: "relógio",
      note: "bloco de notas",
      tasks: "tarefas",
      media: "galeria",
      password: "gerador de senhas",
      dice: "dados de RPG",
      pdf: "leitor de PDF",
      compare: "comparador de códigos",
      browser: "navegador",
      "background-removal": "removedor de fundo",
      character: "personagem de tela"
    };
    var selectedMainWidgets = Array.isArray(context.state.mainWidgets)
      ? widgetKinds.filter(function (kind) { return context.state.mainWidgets.indexOf(kind) !== -1; })
      : ["clock", "tasks"];
    var activePage = "main";
    var detachedWidgets = Object.create(null);
    var widgetPopoutButtons = Array.prototype.slice.call(document.querySelectorAll(".widget-popout-toggle"));

    function syncWidgetVisibilityControls() {
      document.querySelectorAll(".main-widget-toggle").forEach(function (toggle) {
        toggle.checked = selectedMainWidgets.indexOf(toggle.value) !== -1;
      });
    }

    function renderMainWidgets() {
      widgetKinds.forEach(function (kind) {
        var widget = document.getElementById(kind + "-widget");
        if (!widget) throw new Error("Não foi possível encontrar o componente " + kind + ".");
        var target = selectedMainWidgets.indexOf(kind) !== -1 ? context.mainGrid : context.allGrid;
        target.appendChild(widget);
      });
    }

    var tabs = [
      { page: "main", button: context.mainTab, panel: context.mainPanel },
      { page: "all", button: context.allTab, panel: context.allPanel }
    ];
    if (context.desktop && context.isControlPanel) {
      var memoryTab = document.getElementById("memory-tab");
      memoryTab.hidden = false;
      tabs.push({ page: "memory", button: memoryTab, panel: document.getElementById("memory-panel") });
    }

    function renderFeatureLayout(page) {
      activePage = page;
      tabs.forEach(function (tab) {
        var selected = tab.page === page;
        tab.button.setAttribute("aria-selected", String(selected));
        tab.button.tabIndex = selected ? 0 : -1;
        tab.panel.hidden = !selected;
      });
      if (context.isControlPanel) renderMainWidgets();
      syncWidgetVisibilityControls();
    }

    function formatShortcut(accelerator) {
      return accelerator.split("+").map(function (part) {
        if (part === "Control") return "Ctrl";
        if (part === "Super") return "Win";
        return part;
      }).join(" + ");
    }

    function showPendingShortcut() {
      shortcutCapture.textContent = formatShortcut(pendingShortcut);
    }

    function updateDetachButton() {
      var allDetached = widgetKinds.every(function (kind) { return detachedWidgets[kind]; });
      detachButton.textContent = allDetached ? "⤡ Voltar todas" : "⤢ Destacar todas";
      detachButton.title = allDetached
        ? "Trazer todos os componentes de volta ao painel"
        : "Destacar todos os componentes em janelas flutuantes";
    }

    function setWidgetDetached(kind, detached) {
      if (widgetKinds.indexOf(kind) === -1) return;
      detachedWidgets[kind] = Boolean(detached);
      widgetPopoutButtons.forEach(function (button) {
        if (button.dataset.widget !== kind) return;
        if (kind === "browser") {
          button.textContent = detached ? "Mostrar" : "Abrir";
          button.setAttribute("aria-label", detached ? "Mostrar o navegador flutuante" : "Abrir o navegador flutuante");
          button.title = detached ? "Trazer o navegador flutuante para frente" : "Abrir o navegador flutuante";
        } else {
          button.textContent = detached ? "Mostrar" : "Destacar";
          button.setAttribute("aria-label", (detached ? "Mostrar " : "Destacar ") + widgetNames[kind]);
          button.title = detached ? "Trazer a janela flutuante para frente" : "Abrir em uma janela flutuante";
        }
        button.setAttribute("aria-pressed", String(Boolean(detached)));
      });
      if (!detachButton.disabled) updateDetachButton();
    }

    function syncDetachedWidgets(kinds) {
      widgetKinds.forEach(function (kind) {
        setWidgetDetached(kind, kinds.indexOf(kind) !== -1);
      });
    }

    showPendingShortcut();
    tabs.forEach(function (tab, index) {
      tab.button.addEventListener("click", function () { renderFeatureLayout(tab.page); });
      tab.button.addEventListener("keydown", function (event) {
        var step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        var target = tabs[(index + step + tabs.length) % tabs.length];
        renderFeatureLayout(target.page);
        target.button.focus();
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll(".main-widget-toggle"), function (toggle) {
      toggle.addEventListener("change", function () {
        var isVisible = selectedMainWidgets.indexOf(toggle.value) !== -1;
        selectedMainWidgets = isVisible
          ? selectedMainWidgets.filter(function (selected) { return selected !== toggle.value; })
          : selectedMainWidgets.concat(toggle.value);
        context.state.mainWidgets = selectedMainWidgets.slice();
        context.saveState();
        renderFeatureLayout(activePage);
        context.showToast(isVisible
          ? widgetNames[toggle.value] + " removido da aba principal."
          : widgetNames[toggle.value] + " ativado na aba principal.");
      });
    });

    if (!context.desktop) {
      detachButton.hidden = true;
      document.getElementById("desktop-settings").hidden = true;
      document.getElementById("shortcut-reset").hidden = true;
      widgetPopoutButtons.forEach(function (button) { button.hidden = true; });
    } else {
      if (context.isControlPanel) {
        widgetPopoutButtons.forEach(function (button) {
          button.addEventListener("click", function () {
            var kind = button.dataset.widget;
            var shouldShow = Boolean(detachedWidgets[kind]);
            button.disabled = true;
            var operation = shouldShow ? context.desktop.showWidget(kind) : context.desktop.detachWidget(kind);
            operation.then(function () {
              context.showToast(shouldShow ? "Janela trazida para frente." : "Componente aberto em uma janela flutuante.");
            }).catch(function (error) {
              context.showToast("Não foi possível " + (shouldShow ? "mostrar" : "destacar") + " o componente: " + error.message);
            }).finally(function () {
              button.disabled = false;
            });
          });
        });

        context.desktop.onWidgetStatus(function (kind, detached) {
          setWidgetDetached(kind, detached);
        });
        context.desktop.getDetachedWidgets().then(syncDetachedWidgets).catch(function (error) {
          context.showToast("Não foi possível consultar as janelas flutuantes: " + error.message);
        });
        detachButton.addEventListener("click", function () {
          var shouldReturnAll = widgetKinds.every(function (kind) { return detachedWidgets[kind]; });
          detachButton.disabled = true;
          detachButton.textContent = shouldReturnAll ? "Recolhendo janelas..." : "Abrindo janelas...";
          var operation = shouldReturnAll ? context.desktop.returnWidgets() : context.desktop.detachWidgets();
          operation.then(function () {
            context.showToast(shouldReturnAll
              ? "Componentes devolvidos ao painel."
              : "Janelas abertas; o painel continua disponível como controle.");
          }).catch(function (error) {
            context.showToast("Não foi possível " + (shouldReturnAll ? "devolver" : "destacar") +
              " os componentes: " + error.message);
          }).finally(function () {
            detachButton.disabled = false;
            updateDetachButton();
          });
        });
      } else {
        detachButton.hidden = true;
        settingsButton.hidden = true;
      }
      if (context.isControlPanel) {
        context.desktop.setCloseShortcut(pendingShortcut).catch(function (error) {
          context.showToast("Não foi possível registrar o atalho: " + error.message);
        });
      }
    }

    if (context.isControlPanel) renderFeatureLayout("main");
    else {
      context.mainPanel.hidden = false;
      context.allPanel.hidden = true;
    }

    settingsButton.addEventListener("click", function () {
      pendingShortcut = context.state.closeShortcut || defaultShortcut;
      showPendingShortcut();
      transparencyToggle.checked = Boolean(context.state.transparentWidgets);
      shortcutStatus.textContent = "Clique no campo e pressione a combinação desejada.";
      shortcutStatus.classList.remove("error");
      settingsDialog.showModal();
    });
    document.getElementById("settings-close").addEventListener("click", function () { settingsDialog.close(); });
    document.getElementById("settings-cancel").addEventListener("click", function () { settingsDialog.close(); });
    document.getElementById("shortcut-reset").addEventListener("click", function () {
      pendingShortcut = defaultShortcut;
      showPendingShortcut();
      shortcutStatus.textContent = "Atalho padrão selecionado.";
      shortcutStatus.classList.remove("error");
    });
    transparencyToggle.addEventListener("change", function () {
      context.state.transparentWidgets = transparencyToggle.checked;
      context.applyPreferences();
      context.saveState();
    });
    shortcutCapture.addEventListener("keydown", function (event) {
      event.preventDefault();
      if (event.repeat) return;
      var keyNames = {
        " ": "Space", Escape: "Esc", Enter: "Return", Backspace: "Backspace",
        Delete: "Delete", Insert: "Insert", Home: "Home", End: "End",
        PageUp: "PageUp", PageDown: "PageDown", Tab: "Tab",
        ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right",
        "+": "Plus", "-": "Minus", "=": "Equal"
      };
      var key = keyNames[event.key] ||
        (/^F(?:[1-9]|1\d|2[0-4])$/.test(event.key) ? event.key :
          (event.key.length === 1 ? event.key.toUpperCase() : ""));
      if (!key || ["Control", "Alt", "Shift", "Meta"].indexOf(event.key) !== -1) {
        shortcutStatus.textContent = "Pressione pelo menos uma tecla modificadora e uma tecla principal.";
        shortcutStatus.classList.add("error");
        return;
      }
      var modifiers = [];
      if (event.ctrlKey) modifiers.push("Control");
      if (event.altKey) modifiers.push("Alt");
      if (event.shiftKey) modifiers.push("Shift");
      if (event.metaKey) modifiers.push("Super");
      if (!modifiers.length) {
        shortcutStatus.textContent = "Inclua Ctrl, Alt, Shift ou a tecla Windows na combinação.";
        shortcutStatus.classList.add("error");
        return;
      }
      pendingShortcut = modifiers.concat(key).join("+");
      showPendingShortcut();
      shortcutStatus.textContent = "Nova combinação selecionada.";
      shortcutStatus.classList.remove("error");
    });
    document.getElementById("shortcut-save").addEventListener("click", function () {
      var saveButton = document.getElementById("shortcut-save");
      if (!context.desktop) {
        context.saveState();
        settingsDialog.close();
        return;
      }
      saveButton.disabled = true;
      context.desktop.setCloseShortcut(pendingShortcut).then(function () {
        context.state.closeShortcut = pendingShortcut;
        context.saveState();
        settingsDialog.close();
      }).catch(function (error) {
        shortcutStatus.textContent = error.message || "Não foi possível registrar esse atalho.";
        shortcutStatus.classList.add("error");
      }).finally(function () {
        saveButton.disabled = false;
      });
    });

    context.onStorage(function () {
      selectedMainWidgets = Array.isArray(context.state.mainWidgets)
        ? widgetKinds.filter(function (kind) { return context.state.mainWidgets.indexOf(kind) !== -1; })
        : ["clock", "tasks"];
      if (context.isControlPanel) renderMainWidgets();
      syncWidgetVisibilityControls();
    });
  };
}());
