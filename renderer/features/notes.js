(function () {
  "use strict";

  window.MeuEspacoFeatures = window.MeuEspacoFeatures || {};
  window.MeuEspacoFeatures.notes = function (context) {
    var note = document.getElementById("note");
    var noteToolbar = document.querySelector(".note-toolbar");
    var allowedNoteTags = {
      B: true, BR: true, DIV: true, EM: true, H2: true, H3: true, I: true,
      LI: true, OL: true, P: true, STRONG: true, U: true, UL: true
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
      var text = note.innerText.replace(/\u00a0/g, " ");
      return { text: text, html: text.trim() ? sanitizeNoteHtml(note.innerHTML) : "" };
    }

    function setNoteContent(html, text) {
      if (typeof html === "string") note.innerHTML = sanitizeNoteHtml(html);
      else note.textContent = typeof text === "string" ? text : "";
    }

    function updateNoteState() {
      var content = getNoteContent();
      context.state.note = content.text;
      context.state.noteHtml = content.html;
      context.saveState();
      document.getElementById("save-state").textContent = "Salvo neste dispositivo · " +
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
          if (current.text.trim()) {
            context.state.savedNotes.unshift({
              text: current.text,
              html: current.html,
              savedAt: new Date().toISOString()
            });
          }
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

    var noteFileSave = document.getElementById("note-save-file");
    var noteFileSaveAs = document.getElementById("note-save-as");
    if (context.desktop) {
      function createNoteDocument() {
        var content = getNoteContent();
        return "<!doctype html><html lang=\"pt-BR\"><head><meta charset=\"utf-8\">" +
          "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
          "<title>Notas — Meu Espaço</title><style>body{max-width:760px;margin:40px auto;padding:0 20px;" +
          "font:16px/1.65 system-ui,sans-serif;color:#20242b}h2,h3{line-height:1.3}" +
          "ul,ol{padding-left:24px}</style></head><body>" + content.html + "</body></html>";
      }

      function saveNoteFile(saveAs) {
        var buttons = [noteFileSave, noteFileSaveAs];
        buttons.forEach(function (button) { button.disabled = true; });
        context.desktop.saveNoteFile(createNoteDocument(), saveAs).then(function (result) {
          if (result.canceled) return;
          var fileName = result.filePath.split(/[\\/]/).pop();
          document.getElementById("save-state").textContent = "Arquivo salvo: " + fileName;
          context.showToast("Nota salva no computador.");
        }).catch(function (error) {
          context.showToast("Não foi possível salvar a nota: " + error.message);
        }).finally(function () {
          buttons.forEach(function (button) { button.disabled = false; });
        });
      }
      noteFileSave.addEventListener("click", function () { saveNoteFile(false); });
      noteFileSaveAs.addEventListener("click", function () { saveNoteFile(true); });
    } else {
      noteFileSave.hidden = true;
      noteFileSaveAs.hidden = true;
    }

    context.onStorage(function () {
      setNoteContent(context.state.noteHtml, context.state.note);
      context.state.savedNotes = Array.isArray(context.state.savedNotes) ? context.state.savedNotes : [];
      renderSavedNotes();
    });
    context.onBeforeUnload(function () {
      if (context.detachedWidget !== "note") return;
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
