(function () {
  "use strict";

  window.MeuEspacoFeatures = window.MeuEspacoFeatures || {};
  window.MeuEspacoFeatures.shortcuts = function (context) {
    var widgetKinds = ["clock", "note", "tasks", "media", "password", "dice", "pdf", "compare", "browser", "background-removal", "character"];
    var widgetNames = {
      clock: "Relógio",
      note: "Bloco de notas",
      tasks: "Para hoje",
      media: "Mostrar ou ocultar GIFs flutuantes",
      password: "Gerador de senhas",
      dice: "Dados de RPG",
      pdf: "Leitor de PDF",
      compare: "Comparar códigos",
      browser: "Navegador",
      "background-removal": "Remover fundo",
      character: "Personagem de tela"
    };
    var list = document.getElementById("feature-shortcut-list");
    var status = document.getElementById("feature-shortcut-status");
    var saveButton = document.getElementById("feature-shortcuts-save");
    var draft = {};

    if (!context.desktop) return;
    if (!context.isControlPanel) return;

    function normalizeAccelerator(value) {
      return String(value || "").toLowerCase().split("+").sort().join("+");
    }

    function formatAccelerator(accelerator) {
      if (!accelerator) return "Sem atalho";
      return accelerator.split("+").map(function (part) {
        if (part === "Control") return "Ctrl";
        if (part === "Super") return "Win";
        return part;
      }).join(" + ");
    }

    function keyToAccelerator(event) {
      var keyNames = {
        " ": "Space", Escape: "Esc", Enter: "Return", Backspace: "Backspace",
        Delete: "Delete", Insert: "Insert", Home: "Home", End: "End",
        PageUp: "PageUp", PageDown: "PageDown", Tab: "Tab",
        ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right",
        "+": "Plus", "-": "Minus", "=": "Equal"
      };
      if (["Control", "Alt", "Shift", "Meta"].indexOf(event.key) !== -1) return "";
      var key = keyNames[event.key] ||
        (/^F(?:[1-9]|1\d|2[0-4])$/.test(event.key) ? event.key :
          (event.key.length === 1 ? event.key.toUpperCase() : ""));
      if (!key) return "";
      var modifiers = [];
      if (event.ctrlKey) modifiers.push("Control");
      if (event.altKey) modifiers.push("Alt");
      if (event.shiftKey) modifiers.push("Shift");
      if (event.metaKey) modifiers.push("Super");
      if (!modifiers.length) return "";
      return modifiers.concat(key).join("+");
    }

    function readSavedShortcuts() {
      var saved = context.state.featureShortcuts;
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) saved = {};
      draft = {};
      widgetKinds.forEach(function (kind) {
        draft[kind] = typeof saved[kind] === "string" ? saved[kind] : "";
      });
    }

    function getConfiguredShortcuts() {
      var configured = {};
      widgetKinds.forEach(function (kind) {
        if (draft[kind]) configured[kind] = draft[kind];
      });
      return configured;
    }

    function setStatus(message, isError) {
      status.textContent = message;
      status.classList.toggle("error", Boolean(isError));
    }

    function render() {
      list.replaceChildren();
      widgetKinds.forEach(function (kind) {
        var row = document.createElement("div");
        row.className = "feature-shortcut-row";
        var label = document.createElement("span");
        label.className = "feature-shortcut-name";
        label.textContent = widgetNames[kind];
        var capture = document.createElement("button");
        capture.className = "shortcut-capture";
        capture.type = "button";
        capture.textContent = formatAccelerator(draft[kind]);
        capture.setAttribute("aria-label", "Definir atalho global para " + widgetNames[kind]);
        capture.addEventListener("keydown", function (event) {
          event.preventDefault();
          if (event.repeat) return;
          var accelerator = keyToAccelerator(event);
          if (!accelerator) {
            setStatus("Use pelo menos uma tecla modificadora, como Ctrl, Alt, Shift ou Win, junto com outra tecla.", true);
            return;
          }
          draft[kind] = accelerator;
          capture.textContent = formatAccelerator(accelerator);
          setStatus("Atalho alterado. Clique em Salvar atalhos para aplicar.", false);
        });
        var clear = document.createElement("button");
        clear.className = "button feature-shortcut-clear";
        clear.type = "button";
        clear.textContent = "Limpar";
        clear.setAttribute("aria-label", "Remover atalho de " + widgetNames[kind]);
        clear.addEventListener("click", function () {
          draft[kind] = "";
          capture.textContent = formatAccelerator("");
          setStatus("Atalho removido. Clique em Salvar atalhos para aplicar.", false);
        });
        row.append(label, capture, clear);
        list.appendChild(row);
      });
    }

    function save() {
      var normalized = Object.create(null);
      var values = {};
      widgetKinds.forEach(function (kind) {
        var accelerator = draft[kind].trim();
        if (!accelerator) return;
        var identity = normalizeAccelerator(accelerator);
        if (normalized[identity]) {
          throw new Error("A mesma combinação não pode ser usada para mais de uma funcionalidade.");
        }
        normalized[identity] = true;
        values[kind] = accelerator;
      });
      var closeShortcut = context.state.closeShortcut || "Control+Alt+W";
      if (closeShortcut) {
        var closeIdentity = normalizeAccelerator(closeShortcut);
        if (normalized[closeIdentity]) {
          throw new Error("Esse atalho já está reservado para fechar as janelas flutuantes.");
        }
      }

      saveButton.disabled = true;
      setStatus("Registrando atalhos globais...", false);
      context.desktop.setFeatureShortcuts(values).then(function () {
        context.state.featureShortcuts = values;
        context.saveState();
        setStatus("Atalhos salvos e ativos.", false);
      }).catch(function (error) {
        setStatus("Não foi possível registrar os atalhos: " + error.message, true);
      }).finally(function () {
        saveButton.disabled = false;
      });
    }

    readSavedShortcuts();
    render();
    context.desktop.setFeatureShortcuts(getConfiguredShortcuts()).catch(function (error) {
      setStatus("Não foi possível restaurar os atalhos: " + error.message, true);
    });
    saveButton.addEventListener("click", function () {
      try {
        save();
      } catch (error) {
        setStatus(error.message, true);
      }
    });
    context.onStorage(function () {
      readSavedShortcuts();
      render();
      context.desktop.setFeatureShortcuts(getConfiguredShortcuts()).catch(function (error) {
        setStatus("Não foi possível sincronizar os atalhos: " + error.message, true);
      });
    });
  };
}());
