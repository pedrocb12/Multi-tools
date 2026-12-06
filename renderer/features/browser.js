(function () {
  "use strict";

  var desktop = window.meuEspacoDesktop;
  var form = document.getElementById("browser-form");
  var address = document.getElementById("address");
  var status = document.getElementById("status");
  var back = document.getElementById("back");
  var forward = document.getElementById("forward");
  var tabs = document.getElementById("tabs");
  var newTab = document.getElementById("new-tab");
  var openSitesButton = document.getElementById("open-sites");
  var sitesDialog = document.getElementById("sites-dialog");
  var siteForm = document.getElementById("site-form");
  var siteName = document.getElementById("site-name");
  var siteUrl = document.getElementById("site-url");
  var siteOpenOnStart = document.getElementById("site-open-on-start");
  var siteShortcut = document.getElementById("site-shortcut");
  var siteShortcutClear = document.getElementById("site-shortcut-clear");
  var siteList = document.getElementById("site-list");
  var siteFormStatus = document.getElementById("site-form-status");
  var sitesStatus = document.getElementById("sites-status");
  var sites = [];
  var editingSiteId = "";
  var draftShortcut = "";
  var navigationFailed = false;
  var sitesSaving = false;
  var floatingBubble = document.getElementById("floating-bubble");
  var bubblePointer = null;
  var bubbleDragged = false;
  var bubbleMovePending = false;

  desktop.onFloatingBubbleState(function (visible) {
    document.body.classList.toggle("floating-bubble-mode", visible);
    floatingBubble.hidden = !visible;
  });
  floatingBubble.addEventListener("pointerdown", function (event) {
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
    floatingBubble.setPointerCapture(event.pointerId);
  });
  floatingBubble.addEventListener("pointermove", function (event) {
    if (!bubblePointer || event.pointerId !== bubblePointer.id) return;
    var deltaX = event.screenX - bubblePointer.startX;
    var deltaY = event.screenY - bubblePointer.startY;
    if (Math.abs(deltaX) > 5 || Math.abs(deltaY) > 5) bubbleDragged = true;
    if (!bubbleDragged || bubbleMovePending) return;
    bubbleMovePending = true;
    desktop.moveFloatingBubble(event.screenX - bubblePointer.offsetX, event.screenY - bubblePointer.offsetY)
      .catch(function (error) { status.textContent = "Não foi possível mover a bolinha: " + error.message; })
      .finally(function () { bubbleMovePending = false; });
  });
  floatingBubble.addEventListener("pointerup", function (event) {
    if (bubblePointer && event.pointerId === bubblePointer.id) {
      bubblePointer = null;
      if (bubbleDragged) window.setTimeout(function () { bubbleDragged = false; }, 0);
    }
  });
  floatingBubble.addEventListener("pointercancel", function () { bubblePointer = null; });
  floatingBubble.addEventListener("click", function () {
    if (bubbleDragged) {
      bubbleDragged = false;
      return;
    }
    desktop.restoreFloatingWindow().catch(function (error) {
      status.textContent = "Não foi possível reabrir o navegador: " + error.message;
    });
  });

  function addressToUrl(value) {
    var text = value.trim();
    if (!text) throw new Error("Digite um endereço ou termo para pesquisar.");
    var candidate;
    if (/^https?:\/\//i.test(text)) candidate = text;
    else if (/^[a-z][a-z0-9+.-]*:/i.test(text)) candidate = text;
    else if (/[\s]/.test(text) || !text.includes(".")) {
      candidate = "https://www.google.com/search?q=" + encodeURIComponent(text);
    } else candidate = "https://" + text;
    var url = new URL(candidate);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
      throw new Error("Use um endereço HTTP ou HTTPS sem credenciais.");
    }
    return url.href;
  }

  function formatAccelerator(accelerator) {
    if (!accelerator) return "Atalho: nenhum";
    return "Atalho: " + accelerator.split("+").map(function (part) {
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

  function setStatus(element, message, isError) {
    element.textContent = message;
    element.classList.toggle("error", Boolean(isError));
  }

  function renderTabs(state) {
    tabs.replaceChildren(newTab);
    (state.tabs || []).forEach(function (tab) {
      var wrapper = document.createElement("div");
      wrapper.className = "browser-tab-wrap";
      wrapper.setAttribute("role", "presentation");
      var select = document.createElement("button");
      select.className = "browser-tab";
      select.type = "button";
      select.textContent = tab.title || tab.url || "Nova aba";
      select.title = tab.url || "";
      select.setAttribute("role", "tab");
      select.setAttribute("aria-selected", String(tab.id === state.activeTabId));
      select.addEventListener("click", function () {
        desktop.selectBrowserTab(tab.id).catch(function (error) {
          status.textContent = error.message;
        });
      });
      var close = document.createElement("button");
      close.className = "browser-tab-close";
      close.type = "button";
      close.textContent = "×";
      close.setAttribute("aria-label", "Fechar aba " + (tab.title || tab.url || ""));
      close.addEventListener("click", function () {
        desktop.closeBrowserTab(tab.id).catch(function (error) {
          status.textContent = error.message;
        });
      });
      wrapper.append(select, close);
      tabs.insertBefore(wrapper, newTab);
    });
  }

  function updateBrowserState(state) {
    if (state.url && document.activeElement !== address) address.value = state.url;
    back.disabled = !state.canGoBack;
    forward.disabled = !state.canGoForward;
    renderTabs(state);
    if (!navigationFailed) status.textContent = state.title || state.url || "";
  }

  function resetSiteForm() {
    editingSiteId = "";
    draftShortcut = "";
    siteForm.reset();
    siteOpenOnStart.checked = true;
    siteShortcut.textContent = formatAccelerator("");
    document.getElementById("site-save").textContent = "Salvar site";
    document.getElementById("site-cancel-edit").hidden = true;
    setStatus(siteFormStatus, "", false);
  }

  function saveSites(nextSites) {
    if (sitesSaving) {
      var busyError = new Error("Aguarde a conclusão do salvamento atual.");
      setStatus(sitesStatus, busyError.message, true);
      return Promise.reject(busyError);
    }
    sitesSaving = true;
    setStatus(sitesStatus, "Salvando sites e registrando atalhos...", false);
    return desktop.saveBrowserSites(nextSites).then(function (savedSites) {
      sites = savedSites;
      renderSites();
      setStatus(sitesStatus, "Sites salvos.", false);
    }).catch(function (error) {
      setStatus(sitesStatus, "Não foi possível salvar: " + error.message, true);
      throw error;
    }).finally(function () {
      sitesSaving = false;
    });
  }

  function renderSites() {
    siteList.replaceChildren();
    if (!sites.length) {
      var empty = document.createElement("div");
      empty.className = "dialog-status";
      empty.textContent = "Nenhum site salvo. Use o formulário acima para adicionar um.";
      siteList.appendChild(empty);
      return;
    }
    sites.forEach(function (site) {
      var row = document.createElement("div");
      row.className = "site-row";
      var main = document.createElement("div");
      main.className = "site-row-main";
      var name = document.createElement("div");
      name.className = "site-row-name";
      name.textContent = site.name;
      var url = document.createElement("div");
      url.className = "site-row-url";
      url.textContent = site.url;
      var meta = document.createElement("div");
      meta.className = "site-row-meta";
      meta.textContent = [
        site.openOnBrowserOpen ? "Abre ao iniciar o navegador" : "Somente manual/atalho",
        site.accelerator ? formatAccelerator(site.accelerator).replace(/^Atalho: /, "") : "Sem atalho"
      ].join(" · ");
      main.append(name, url, meta);

      var actions = document.createElement("div");
      actions.className = "site-row-actions";
      var open = document.createElement("button");
      open.type = "button";
      open.textContent = "Abrir";
      open.addEventListener("click", function () {
        desktop.openBrowserTab(site.url).catch(function (error) { status.textContent = error.message; });
        sitesDialog.close();
      });
      var edit = document.createElement("button");
      edit.type = "button";
      edit.textContent = "Editar";
      edit.addEventListener("click", function () {
        editingSiteId = site.id;
        draftShortcut = site.accelerator || "";
        siteName.value = site.name;
        siteUrl.value = site.url;
        siteOpenOnStart.checked = Boolean(site.openOnBrowserOpen);
        siteShortcut.textContent = formatAccelerator(draftShortcut);
        document.getElementById("site-save").textContent = "Salvar alterações";
        document.getElementById("site-cancel-edit").hidden = false;
        setStatus(siteFormStatus, "Editando " + site.name + ".", false);
        siteName.focus();
      });
      var remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remover";
      remove.addEventListener("click", function () {
        saveSites(sites.filter(function (entry) { return entry.id !== site.id; })).then(function () {
          if (editingSiteId === site.id) resetSiteForm();
        }).catch(function () {});
      });
      actions.append(open, edit, remove);
      row.append(main, actions);
      siteList.appendChild(row);
    });
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    try {
      var name = siteName.value.trim();
      if (!name || name.length > 60) throw new Error("Informe um nome com até 60 caracteres.");
      var normalizedUrl = addressToUrl(siteUrl.value);
      var updatedSite = {
        id: editingSiteId || (Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8)),
        name: name,
        url: normalizedUrl,
        openOnBrowserOpen: siteOpenOnStart.checked,
        accelerator: draftShortcut
      };
      var nextSites = editingSiteId
        ? sites.map(function (site) { return site.id === editingSiteId ? updatedSite : site; })
        : sites.concat(updatedSite);
      if (nextSites.length > 20) throw new Error("Você já salvou o máximo de 20 sites.");
      saveSites(nextSites).then(function () {
        resetSiteForm();
      }).catch(function () {});
    } catch (error) {
      setStatus(siteFormStatus, error.message, true);
    }
  });

  document.getElementById("site-shortcut").addEventListener("keydown", function (event) {
    event.preventDefault();
    if (event.repeat) return;
    var accelerator = keyToAccelerator(event);
    if (!accelerator) {
      setStatus(siteFormStatus, "Use Ctrl, Alt, Shift ou Win junto com outra tecla.", true);
      return;
    }
    draftShortcut = accelerator;
    siteShortcut.textContent = formatAccelerator(draftShortcut);
    setStatus(siteFormStatus, "Atalho definido. Salve o site para ativá-lo.", false);
  });
  siteShortcutClear.addEventListener("click", function () {
    draftShortcut = "";
    siteShortcut.textContent = formatAccelerator("");
  });
  document.getElementById("site-cancel-edit").addEventListener("click", resetSiteForm);
  openSitesButton.disabled = true;
  openSitesButton.addEventListener("click", function () {
    setStatus(sitesStatus, "", false);
    desktop.setBrowserOverlay(true).catch(function (error) {
      setStatus(sitesStatus, "Não foi possível abrir o gerenciador: " + error.message, true);
    }).finally(function () {
      sitesDialog.showModal();
    });
  });
  document.getElementById("sites-close").addEventListener("click", function () {
    sitesDialog.close();
  });
  sitesDialog.addEventListener("close", function () {
    desktop.setBrowserOverlay(false).catch(function (error) {
      status.textContent = "Não foi possível restaurar a página: " + error.message;
    });
  });
  newTab.addEventListener("click", function () {
    desktop.openBrowserTab("https://www.google.com/").catch(function (error) {
      status.textContent = error.message;
    });
  });

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    try {
      var url = addressToUrl(address.value);
      navigationFailed = false;
      status.textContent = "Abrindo página...";
      desktop.navigateBrowser(url).catch(function (error) {
        navigationFailed = true;
        status.textContent = error.message;
      });
    } catch (error) {
      navigationFailed = true;
      status.textContent = error.message;
    }
  });
  back.addEventListener("click", function () {
    desktop.browserBack().catch(function (error) { status.textContent = error.message; });
  });
  forward.addEventListener("click", function () {
    desktop.browserForward().catch(function (error) { status.textContent = error.message; });
  });
  document.getElementById("reload").addEventListener("click", function () {
    desktop.browserReload().catch(function (error) { status.textContent = error.message; });
  });
  document.getElementById("minimize").addEventListener("click", function () {
    desktop.minimizeWindow().catch(function (error) { status.textContent = error.message; });
  });
  document.getElementById("close").addEventListener("click", function () { desktop.closeWindow(); });
  desktop.onBrowserState(updateBrowserState);
  desktop.onBrowserError(function (message) {
    navigationFailed = true;
    status.textContent = message;
  });
  desktop.getBrowserSites().then(function (savedSites) {
    sites = savedSites;
    renderSites();
    openSitesButton.disabled = false;
  }).catch(function (error) {
    var message = "Não foi possível carregar os sites salvos: " + error.message;
    setStatus(sitesStatus, message, true);
    status.textContent = message;
  });
  desktop.getBrowserState().then(updateBrowserState).catch(function (error) {
    status.textContent = error.message;
  });
}());
