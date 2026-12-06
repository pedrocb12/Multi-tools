(function () {
  "use strict";

  window.MeuEspacoFeatures = window.MeuEspacoFeatures || {};
  window.MeuEspacoFeatures.notes = function (context) {
    var note = document.getElementById("note");
    var plainNote = document.getElementById("note-plain-text");
    var noteToolbar = document.querySelector(".note-toolbar");
    var noteEditor = document.getElementById("note-editor");
    var noteReturnToNote = document.getElementById("note-return-to-note");
    var notePreview = document.getElementById("note-preview");
    var notePreviewTitle = document.getElementById("note-preview-title");
    var notePreviewContent = document.getElementById("note-preview-content");
    var plainTextMode = false;
    var plainTextOriginal = "";
    var plainTextDirty = false;
    var allowedNoteTags = {
      A: true, B: true, BLOCKQUOTE: true, BR: true, CODE: true, DIV: true,
      EM: true, H2: true, H3: true, I: true, LI: true, OL: true, P: true,
      STRONG: true, SUB: true, SUP: true, TABLE: true, TBODY: true, TD: true,
      TH: true, THEAD: true, TR: true, U: true, UL: true
    };

    function sanitizeNoteHtml(html) {
      var template = document.createElement("template");
      template.innerHTML = html;
      function clean(parent) {
        Array.prototype.slice.call(parent.children).forEach(function (element) {
          if (!allowedNoteTags[element.tagName]) {
            while (element.firstChild) parent.insertBefore(element.firstChild, element);
            element.remove();
            return;
          }
          Array.prototype.slice.call(element.attributes).forEach(function (attribute) {
            element.removeAttribute(attribute.name);
          });
          clean(element);
        });
      }
      clean(template.content);
      return template.innerHTML;
    }

    function getNoteContent() {
      if (plainTextMode) return { text: plainNote.value, html: "" };
      var text = note.innerText.replace(/\u00a0/g, " ");
      return { text: text, html: text.trim() ? sanitizeNoteHtml(note.innerHTML) : "" };
    }

    function setNoteContent(html, text) {
      if (typeof html === "string" && html.trim()) note.innerHTML = sanitizeNoteHtml(html);
      else note.textContent = typeof text === "string" ? text : "";
      plainNote.value = typeof text === "string" ? text : "";
    }

    function setPlainTextMode(enabled, text) {
      plainTextMode = enabled;
      note.hidden = enabled;
      noteToolbar.hidden = enabled;
      plainNote.hidden = !enabled;
      noteReturnToNote.hidden = !enabled;
      plainTextOriginal = enabled && typeof text === "string" ? text : "";
      plainTextDirty = false;
      if (enabled) plainNote.value = plainTextOriginal;
    }

    function updateNoteState() {
      if (plainTextMode) {
        document.getElementById("save-state").textContent = plainTextDirty
          ? "Alterações não salvas · use Salvar se quiser gravá-las no arquivo"
          : "Arquivo aberto sem alterações";
        return;
      }
      var content = getNoteContent();
      context.state.note = content.text;
      context.state.noteHtml = content.html;
      context.saveState();
      document.getElementById("save-state").textContent = plainTextMode
        ? "Alterações guardadas no app · arquivo pendente de salvar"
        : "Salvo neste dispositivo · " +
          new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date());
    }

    setNoteContent(context.state.noteHtml, context.state.note);
    context.state.savedNotes = Array.isArray(context.state.savedNotes) ? context.state.savedNotes : [];
    var savedNoteList = document.getElementById("saved-note-list");
    var savedNoteCount = document.getElementById("saved-note-count");

    function renderSavedNotes() {
      savedNoteCount.textContent = String(context.state.savedNotes.length);
      savedNoteList.replaceChildren();
      if (!context.state.savedNotes.length) {
        var empty = document.createElement("span");
        empty.className = "saved-note-preview";
        empty.textContent = "As notas fechadas aparecerão aqui.";
        savedNoteList.appendChild(empty);
        return;
      }
      context.state.savedNotes.forEach(function (saved, index) {
        var row = document.createElement("div");
        row.className = "saved-note-row";
        var preview = document.createElement("span");
        preview.className = "saved-note-preview";
        preview.textContent = typeof saved.text === "string" ? saved.text : "";
        var open = document.createElement("button");
        open.className = "button saved-note-open";
        open.type = "button";
        open.textContent = "Abrir";
        open.setAttribute("aria-label", "Reabrir nota guardada");
        open.addEventListener("click", function () {
          var selected = context.state.savedNotes[index];
          if (!selected) return;
          var current = getNoteContent();
          context.state.savedNotes.splice(index, 1);
          if (!plainTextMode && current.text.trim()) {
            context.state.savedNotes.unshift({
              text: current.text,
              html: current.html,
              savedAt: new Date().toISOString()
            });
          }
          setPlainTextMode(false);
          setNoteContent(selected.html, selected.text);
          updateNoteState();
          renderSavedNotes();
        });
        row.append(preview, open);
        savedNoteList.appendChild(row);
      });
    }

    renderSavedNotes();
    note.addEventListener("input", updateNoteState);
    note.addEventListener("paste", function (event) {
      var pastedHtml = event.clipboardData && event.clipboardData.getData("text/html");
      if (!pastedHtml) return;
      event.preventDefault();
      document.execCommand("insertHTML", false, sanitizeNoteHtml(pastedHtml));
      updateNoteState();
    });
    noteToolbar.addEventListener("mousedown", function (event) {
      if (event.target.closest("button")) event.preventDefault();
    });
    noteToolbar.addEventListener("click", function (event) {
      var button = event.target.closest("[data-command]");
      if (!button) return;
      document.execCommand(button.dataset.command, false, button.dataset.value || null);
      note.focus();
      updateNoteState();
    });
    plainNote.addEventListener("input", function () {
      plainTextDirty = plainNote.value !== plainTextOriginal;
      updateNoteState();
    });

    var noteFileSave = document.getElementById("note-save-file");
    var noteFileSaveAs = document.getElementById("note-save-as");
    var noteOpenFile = document.getElementById("note-open-file");

    function returnToSavedNote() {
      setPlainTextMode(false);
      setNoteContent(context.state.noteHtml, context.state.note);
      updateNoteState();
    }

    noteReturnToNote.addEventListener("click", function () {
      if (plainTextDirty && !window.confirm("Descartar as alterações não salvas e voltar à nota?")) return;
      returnToSavedNote();
    });

    function closePreview() {
      notePreviewContent.replaceChildren();
      notePreview.hidden = true;
      noteEditor.hidden = false;
    }

    function showPreview(title, content) {
      notePreviewTitle.textContent = title;
      notePreviewContent.replaceChildren(content);
      noteEditor.hidden = true;
      notePreview.hidden = false;
    }

    document.getElementById("note-preview-close").addEventListener("click", closePreview);

    if (context.desktop) {
      function displayOpenedFile(result) {
        if (result.kind === "text") {
          closePreview();
          setPlainTextMode(true, result.content);
          updateNoteState();
          document.getElementById("save-state").textContent = "Arquivo aberto: " + result.fileName;
          return;
        }
        if (result.kind === "docx") {
          var documentContent = document.createElement("article");
          documentContent.className = "note-document-html";
          documentContent.innerHTML = sanitizeNoteHtml(result.html);
          showPreview(result.fileName, documentContent);
        }
      }

      function createNoteDocument() {
        var content = getNoteContent();
        if (plainTextMode) {
          var escapedText = content.text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
          return "<!doctype html><html lang=\"pt-BR\"><head><meta charset=\"utf-8\">" +
            "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
            "<title>Notas — Meu Espaço</title><style>body{max-width:760px;margin:40px auto;padding:0 20px;" +
            "font:14px/1.65 ui-monospace,monospace;color:#20242b}pre{white-space:pre-wrap;overflow-wrap:anywhere}" +
            "</style></head><body><pre>" + escapedText + "</pre></body></html>";
        }
        return "<!doctype html><html lang=\"pt-BR\"><head><meta charset=\"utf-8\">" +
          "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
          "<title>Notas — Meu Espaço</title><style>body{max-width:760px;margin:40px auto;padding:0 20px;" +
          "font:16px/1.65 system-ui,sans-serif;color:#20242b}h2,h3{line-height:1.3}" +
          "ul,ol{padding-left:24px}</style></head><body>" + content.html + "</body></html>";
      }

      function saveNoteFile(saveAs) {
        var buttons = [noteFileSave, noteFileSaveAs];
        buttons.forEach(function (button) { button.disabled = true; });
        var saving = plainTextMode
          ? context.desktop.saveOpenedNoteFile(plainNote.value, saveAs)
          : context.desktop.saveNoteFile(createNoteDocument(), saveAs);
        saving.then(function (result) {
          if (result.canceled) return;
          if (plainTextMode) {
            plainTextOriginal = plainNote.value;
            plainTextDirty = false;
          }
          var fileName = result.filePath.split(/[\\/]/).pop();
          document.getElementById("save-state").textContent = "Arquivo salvo: " + fileName;
          if (result.restoreWarning) {
            context.showToast("Arquivo salvo, mas não será reaberto automaticamente: " + result.restoreWarning);
          } else {
            context.showToast(plainTextMode ? "Arquivo salvo no computador." : "Nota salva no computador.");
          }
        }).catch(function (error) {
          context.showToast("Não foi possível salvar a nota: " + error.message);
        }).finally(function () {
          buttons.forEach(function (button) { button.disabled = false; });
        });
      }
      noteFileSave.addEventListener("click", function () { saveNoteFile(false); });
      noteFileSaveAs.addEventListener("click", function () { saveNoteFile(true); });

      noteOpenFile.addEventListener("click", function () {
        var discardDirtyText = plainTextMode && plainTextDirty;
        if (discardDirtyText &&
            !window.confirm("Descartar as alterações não salvas se você abrir outro arquivo?")) return;
        noteOpenFile.disabled = true;
        context.desktop.openNoteFile().then(function (result) {
          if (result.canceled) return;
          if (result.kind === "external") {
            context.showToast("O arquivo foi aberto no programa padrão do Windows.");
            return;
          }
          if (plainTextMode) returnToSavedNote();
          displayOpenedFile(result);
          if (result.kind === "text") {
            context.showToast("Arquivo aberto. Use Salvar para gravar alterações no computador.");
          }
        }).catch(function (error) {
          context.showToast("Não foi possível abrir o arquivo: " + error.message);
        }).finally(function () { noteOpenFile.disabled = false; });
      });

      if (context.isControlPanel || context.detachedWidget === "note") {
        context.desktop.getLastOpenedNoteFile().then(function (result) {
          if (result) displayOpenedFile(result);
        }).catch(function (error) {
          context.showToast("Não foi possível reabrir o último arquivo: " + error.message);
        });
      }

      window.addEventListener("beforeunload", function (event) {
        if (!plainTextMode || !plainTextDirty) return;
        event.preventDefault();
        event.returnValue = "";
      });
    } else {
      noteFileSave.hidden = true;
      noteFileSaveAs.hidden = true;
      noteOpenFile.hidden = true;
    }

    context.onStorage(function () {
      if (!plainTextMode) setNoteContent(context.state.noteHtml, context.state.note);
      context.state.savedNotes = Array.isArray(context.state.savedNotes) ? context.state.savedNotes : [];
      renderSavedNotes();
    });
    context.onBeforeUnload(function () {
      if (context.detachedWidget !== "note") return;
      if (plainTextMode) return;
      var content = getNoteContent();
      if (content.text.trim()) {
        context.state.savedNotes.unshift({
          text: content.text,
          html: content.html,
          savedAt: new Date().toISOString()
        });
      }
      context.state.note = "";
      context.state.noteHtml = "";
      context.saveState();
    });
  };
}());
