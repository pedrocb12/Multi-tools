(function () {
  "use strict";

  window.MeuEspacoFeatures = window.MeuEspacoFeatures || {};
  window.MeuEspacoFeatures.character = function (context) {
    var moods = ["feliz", "neutro", "triste", "bravo", "extra"];
    var moodNames = { feliz: "Feliz", neutro: "Neutro", triste: "Triste", bravo: "Bravo", extra: "Extra" };
    var events = [
      ["bom_dia", "Bom dia"], ["boa_tarde", "Boa tarde"], ["boa_noite", "Boa noite"],
      ["pc_longo", "Muito tempo no computador"], ["anonimo", "Aba anônima"], ["steam", "Steam"],
      ["vscode", "VS Code"], ["bloco_notas", "Bloco de notas"], ["relogio", "Relógio"], ["relogio_aberto", "Abrir relógio"], ["relogio_fechado", "Fechar relógio"], ["minuto", "A cada minuto"],
      ["tarefas", "Tarefas"], ["galeria", "Galeria"], ["pdf", "Leitor de PDF"], ["senhas", "Gerador de senhas"],
      ["dados", "Dados de RPG"], ["navegador", "Navegador"], ["remover_fundo", "Remover fundo"],
      ["comparar", "Comparar códigos"], ["aparencia", "Aparência"], ["busca", "Busca"], ["atalhos", "Atalhos"]
    ];
    var eventKeys = events.map(function (item) { return item[0]; });
    var defaultState = { enabled: false, mood: "neutro", bubblePosition: "above", sprites: {}, phrases: {}, eventPhrases: {}, foods: [], touchPoints: [], externalConsent: false };
    var model = normalize(context.state.character);
    var reaction = null;
    var greetingKey = "";
    var lastExternalEvent = "";
    var computerStartedAt = 0;
    var computerReminderShown = false;
    var fallbackEventPhrases = { minuto: "Um minuto se passou. Continue no seu ritmo.", relogio_aberto: "O relógio foi aberto.", relogio_fechado: "O relógio foi fechado." };
    var activeTab = "appearance";
    var selectedPhraseMood = "neutro";
    var selectedPhraseEvent = "bom_dia";
    var brush = null;
    var activeSurface = null;
    var activeDetached = false;

    function clamp(value, min, max, fallback) {
      var number = Number(value);
      return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
    }
    function lines(value) {
      if (!Array.isArray(value)) return [];
      return value.filter(function (line) { return typeof line === "string" && line.trim(); }).map(function (line) { return line.trim(); });
    }
    function splitLines(value) {
      return String(value || "").split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean);
    }
    function normalize(value) {
      var source = value && typeof value === "object" ? value : {};
      var result = Object.assign({}, defaultState, source);
      result.sprites = source.sprites && typeof source.sprites === "object" ? source.sprites : {};
      result.phrases = source.phrases && typeof source.phrases === "object" ? source.phrases : {};
      result.eventPhrases = source.eventPhrases && typeof source.eventPhrases === "object" ? source.eventPhrases : {};
      result.foods = Array.isArray(source.foods) ? source.foods.filter(function (item) { return typeof item === "string" || item && item.src; }) : [];
      result.touchPoints = Array.isArray(source.touchPoints) ? source.touchPoints.filter(Boolean).map(function (point, index) {
        var path = Array.isArray(point.path) ? point.path.filter(function (entry) { return entry && Number.isFinite(Number(entry.x)) && Number.isFinite(Number(entry.y)); }).map(function (entry) { return { x: clamp(entry.x, 0, 100, 50), y: clamp(entry.y, 0, 100, 50) }; }) : [];
        if (!path.length) path = [{ x: clamp(point.x, 0, 100, 50), y: clamp(point.y, 0, 100, 50) }];
        return { id: point.id || String(index + 1), x: clamp(point.x, 0, 100, 50), y: clamp(point.y, 0, 100, 50), r: clamp(point.r, 2, 30, 7), path: path, phrase: String(point.phrase || "") };
      }) : [];
      return result;
    }
    function persist() { context.state.character = model; context.saveState(); render(); }
    function setReaction(key, phrase, mood) {
      var choices = typeof phrase === "string" ? splitLines(phrase) : lines(phrase || model.eventPhrases[key] || (fallbackEventPhrases[key] ? [fallbackEventPhrases[key]] : []));
      if (!choices.length) return;
      reaction = { key: key, text: choices[Math.floor(Math.random() * choices.length)], mood: mood || model.mood || "neutro", until: Date.now() + 12000 };
      if (activeSurface) renderSurface(activeSurface, activeDetached);
    }
    function currentPhrase() {
      if (reaction && reaction.until > Date.now()) return reaction.text;
      reaction = null;
      var choices = lines(model.phrases[model.mood || "neutro"]);
      return choices.length ? choices[Math.floor(Date.now() / 6000) % choices.length] : "";
    }
    function make(tag, className, text) {
      var element = document.createElement(tag);
      if (className) element.className = className;
      if (text !== undefined) element.textContent = text;
      return element;
    }
    function createSurface(detached) {
      var surface = make("div", detached ? "character-detached-surface" : "character-overlay");
      surface.setAttribute("aria-hidden", detached ? "true" : "false");
      surface.style.cssText = detached
        ? "position:fixed;z-index:9999;left:12px;right:12px;bottom:12px;width:auto;max-height:calc(100vh - 24px);display:none;text-align:center;pointer-events:auto;user-select:none;-webkit-app-region:drag"
        : "position:fixed;z-index:9999;right:18px;bottom:12px;width:min(340px,32vw);max-height:62vh;display:none;text-align:center;pointer-events:none;user-select:none";
      var image = make("img"); image.alt = "Personagem companheiro"; image.style.cssText = detached ? "display:block;width:100%;height:calc(100vh - 62px);max-height:calc(100vh - 62px);object-fit:contain;pointer-events:none;filter:drop-shadow(0 12px 18px #0008);-webkit-app-region:drag" : "display:block;width:100%;max-height:54vh;object-fit:contain;pointer-events:none;filter:drop-shadow(0 12px 18px #0008)";
      var bubble = make("div", "character-speech"); bubble.style.cssText = "display:inline-block;max-width:290px;margin:5px auto 0;padding:8px 13px;border-radius:15px;background:#171b25ed;color:#fff;font:13px sans-serif;box-shadow:0 6px 18px #0006;pointer-events:none";
      var favorites = make("div", "character-favorites"); favorites.style.cssText = "display:flex;justify-content:center;gap:5px;margin-top:5px;pointer-events:none";
      if (detached) {
        var close = make("button", "character-detached-close", "×"); close.type = "button"; close.title = "Fechar personagem"; close.setAttribute("aria-label", "Fechar personagem"); close.style.cssText = "position:absolute;z-index:20;top:4px;right:4px;width:30px;height:30px;border:0;border-radius:9px;background:#171b25cc;color:#fff;font-size:22px;line-height:1;cursor:pointer;pointer-events:auto;-webkit-app-region:no-drag"; close.addEventListener("click", function (event) { event.preventDefault(); event.stopPropagation(); if (context.desktop) context.desktop.closeWindow(); });
        var resize = make("div", "character-detached-resize"); resize.title = "Ajustar tamanho"; resize.setAttribute("aria-label", "Ajustar tamanho do personagem"); resize.style.cssText = "position:absolute;z-index:20;right:0;bottom:0;width:32px;height:32px;cursor:nwse-resize;pointer-events:auto;-webkit-app-region:no-drag";
        resize.addEventListener("pointerdown", function (event) { if (event.button !== 0 || !context.desktop) return; event.preventDefault(); resize.setPointerCapture(event.pointerId); var startX = event.screenX; var startY = event.screenY; var startWidth = window.innerWidth; var startHeight = window.innerHeight; function move(moveEvent) { context.desktop.resizeWindow(startWidth + moveEvent.screenX - startX, startHeight + moveEvent.screenY - startY); } function end(endEvent) { if (resize.hasPointerCapture(endEvent.pointerId)) resize.releasePointerCapture(endEvent.pointerId); resize.removeEventListener("pointermove", move); resize.removeEventListener("pointerup", end); } resize.addEventListener("pointermove", move); resize.addEventListener("pointerup", end); });
        surface.append(close, resize);
      }
      surface.append(image, bubble, favorites); document.body.appendChild(surface);
      return { surface: surface, image: image, bubble: bubble, favorites: favorites };
    }
    function renderSurface(target, detached) {
      if (!target) return;
      var activeMood = reaction && reaction.until > Date.now() ? reaction.mood : model.mood || "neutro";
      var source = model.sprites[activeMood] || model.sprites.neutro || "";
      target.surface.style.display = (detached || model.enabled) && source ? "block" : "none";
      target.image.src = source; target.image.hidden = !source;
      target.bubble.style.position = "absolute";
      target.bubble.style.left = ""; target.bubble.style.right = ""; target.bubble.style.top = ""; target.bubble.style.bottom = ""; target.bubble.style.transform = "";
      if (model.bubblePosition === "below") { target.bubble.style.left = "50%"; target.bubble.style.top = "100%"; target.bubble.style.transform = "translateX(-50%)"; }
      else if (model.bubblePosition === "left") { target.bubble.style.right = "100%"; target.bubble.style.top = "42%"; target.bubble.style.transform = "translateY(-50%)"; }
      else if (model.bubblePosition === "right") { target.bubble.style.left = "100%"; target.bubble.style.top = "42%"; target.bubble.style.transform = "translateY(-50%)"; }
      else { target.bubble.style.left = "50%"; target.bubble.style.top = "0"; target.bubble.style.transform = "translate(-50%, -105%)"; }
      target.bubble.textContent = currentPhrase(); target.bubble.hidden = !target.bubble.textContent;
      target.favorites.replaceChildren();
      model.foods.slice(0, 20).forEach(function (item) {
        var src = typeof item === "string" ? item : item.src;
        if (!src) return;
        var favorite = make("img"); favorite.src = src; favorite.alt = "Item favorito"; favorite.style.cssText = "width:28px;height:28px;object-fit:contain"; target.favorites.appendChild(favorite);
      });
      renderRuntimeTouchPoints(target);
    }
    function renderRuntimeTouchPoints(target) {
      target.surface.querySelectorAll(".character-touch-point").forEach(function (node) { node.remove(); });
      model.touchPoints.forEach(function (point) {
        var button = make("button", "character-touch-point", "•"); button.type = "button"; button.title = point.phrase || "Ponto de toque";
        var points = point.path || [{ x: point.x, y: point.y }]; var minX = Math.min.apply(null, points.map(function (entry) { return entry.x; })); var maxX = Math.max.apply(null, points.map(function (entry) { return entry.x; })); var minY = Math.min.apply(null, points.map(function (entry) { return entry.y; })); var maxY = Math.max.apply(null, points.map(function (entry) { return entry.y; }));
        button.style.cssText = "position:absolute;left:" + minX + "%;top:" + minY + "%;width:" + Math.max(3, maxX - minX) + "%;height:" + Math.max(3, maxY - minY) + "%;border:0;background:transparent;color:transparent;cursor:pointer;pointer-events:auto";
        button.style.zIndex = "15"; button.style.webkitAppRegion = "no-drag";
        button.addEventListener("click", function (event) { event.stopPropagation(); setReaction("toque_" + point.id, point.phrase, "feliz"); }); target.surface.appendChild(button);
      });
    }

    if (context.detachedWidget === "character") {
      document.getElementById("app").hidden = true;
      var detachedSurface = createSurface(true);
      activeSurface = detachedSurface; activeDetached = true;
      function renderDetached() { model = normalize(context.state.character); renderSurface(detachedSurface, true); }
      context.onStorage(renderDetached); renderDetached();
      if (context.desktop) context.desktop.onWidgetStatus(function (kind, detached) { if (kind === "clock") setReaction(detached ? "relogio_aberto" : "relogio_fechado"); });
      setInterval(function () { checkGreeting(); checkExternalActivity(); renderSurface(detachedSurface, true); }, 10000);
      setInterval(speakMinute, 60000); checkGreeting(); return;
    }
    if (!context.isControlPanel) return;

    var card = make("article", "widget"); card.id = "character-widget";
    var header = make("header", "widget-header");
    var title = make("div", "widget-title", "♡ Personagem companheiro");
    var headerActions = make("div", "widget-header-actions"); headerActions.append(make("span", "drag-label", "companheiro"));
    var popout = make("button", "widget-popout-toggle", "Destacar"); popout.type = "button"; popout.dataset.widget = "character"; headerActions.append(popout); header.append(title, headerActions);
    var content = make("div", "widget-content"); content.style.cssText = "padding:0;overflow:hidden";
    var intro = make("div"); intro.style.cssText = "padding:18px 18px 12px;background:linear-gradient(135deg,#202a3e,#161c2c);color:#dce7fa"; intro.append(make("strong", "", "Seu companheiro"), make("p", "", "Configure a aparência, as falas e as áreas de toque sem complicação."));
    var toolbar = make("div"); toolbar.style.cssText = "display:flex;gap:6px;padding:10px 12px;overflow:auto;border-bottom:1px solid var(--line);background:var(--panel)";
    var config = make("div"); config.id = "character-config"; config.style.cssText = "padding:14px;display:grid;gap:12px";
    content.append(intro, toolbar, config); card.append(header, content); context.allGrid.appendChild(card);
    var row = make("article", "feature-row"); row.innerHTML = '<div><div class="feature-row-name">♡ Personagem companheiro</div><p class="feature-row-description">Um companheiro configurável que não bloqueia seus cliques.</p></div><label class="feature-row-toggle"><input class="main-widget-toggle" type="checkbox" value="character"><span>Mostrar na aba principal</span></label><button class="widget-popout-toggle" data-widget="character" type="button">Destacar</button>'; document.querySelector(".feature-list").appendChild(row);
    var characterSurface = createSurface(false);
    activeSurface = characterSurface; activeDetached = false;
    var jsonInput = document.createElement("input"); jsonInput.type = "file"; jsonInput.accept = "application/json,.json"; jsonInput.hidden = true; card.appendChild(jsonInput);
    var tabs = [{ id: "appearance", label: "Aparência" }, { id: "phrases", label: "Falas" }, { id: "touch", label: "Pincel de toque" }, { id: "favorites", label: "Favoritos" }];
    tabs.forEach(function (tab) { var button = make("button", "character-tab", tab.label); button.type = "button"; button.style.cssText = "border:1px solid transparent;border-radius:9px;padding:8px 11px;background:transparent;color:var(--muted);white-space:nowrap;cursor:pointer"; button.addEventListener("click", function () { activeTab = tab.id; renderConfig(); }); toolbar.appendChild(button); });
    var tabButtons = toolbar.querySelectorAll("button");
    function fieldLabel(labelText, field) { var label = make("label"); label.style.cssText = "display:grid;gap:5px;color:var(--muted);font-size:12px"; label.append(make("span", "", labelText), field); return label; }
    function addButton(label, primary, action) { var button = make("button", "button" + (primary ? " primary" : ""), label); button.type = "button"; button.addEventListener("click", action); return button; }
    function renderAppearance() {
      config.append(make("h3", "", "Como ele aparece"), make("p", "", "Escolha um PNG para cada expressão. O personagem usa o estado selecionado e reage trocando temporariamente para outro estado."));
      var mood = document.createElement("select"); moods.forEach(function (item) { var option = document.createElement("option"); option.value = item; option.textContent = moodNames[item]; mood.appendChild(option); }); mood.value = model.mood; mood.addEventListener("change", function () { model.mood = mood.value; persist(); }); config.appendChild(fieldLabel("Estado inicial", mood));
      var bubblePosition = document.createElement("select"); [{ value: "above", label: "Acima do personagem" }, { value: "below", label: "Abaixo do personagem" }, { value: "left", label: "À esquerda" }, { value: "right", label: "À direita" }].forEach(function (item) { var option = document.createElement("option"); option.value = item.value; option.textContent = item.label; bubblePosition.appendChild(option); }); bubblePosition.value = model.bubblePosition || "above"; bubblePosition.addEventListener("change", function () { model.bubblePosition = bubblePosition.value; persist(); }); config.appendChild(fieldLabel("Posição do balão de fala", bubblePosition));
      var stateGrid = make("div"); stateGrid.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:9px";
      moods.forEach(function (item) { var box = make("div"); box.style.cssText = "display:grid;gap:7px;padding:9px;border:1px solid var(--line);border-radius:12px;background:var(--panel-alt,#ffffff08)"; var preview = make("img"); preview.alt = "Prévia " + moodNames[item]; preview.src = model.sprites[item] || ""; preview.style.cssText = "width:100%;height:90px;object-fit:contain;border-radius:8px;background:#0002"; var input = document.createElement("input"); input.type = "file"; input.accept = "image/png"; input.addEventListener("change", function () { var file = input.files && input.files[0]; if (!file) return; var reader = new FileReader(); reader.onload = function () { model.sprites[item] = reader.result; persist(); }; reader.readAsDataURL(file); }); box.append(make("strong", "", moodNames[item]), preview, input); stateGrid.appendChild(box); });
      config.appendChild(stateGrid); var toggle = document.createElement("button"); toggle.type = "button"; toggle.className = "button primary"; toggle.textContent = model.enabled ? "Personagem visível" : "Mostrar personagem"; toggle.addEventListener("click", function () { model.enabled = !model.enabled; persist(); }); config.appendChild(toggle);
      var permission = document.createElement("label"); permission.style.cssText = "display:flex;gap:8px;align-items:flex-start;color:var(--muted);font-size:12px"; var check = document.createElement("input"); check.type = "checkbox"; check.checked = Boolean(model.externalConsent); check.addEventListener("change", function () { model.externalConsent = check.checked; persist(); }); permission.append(check, document.createTextNode(" Permitir detectar Steam, VS Code, bloco de notas e abas anônimas no Windows.")); config.appendChild(permission);
    }
    function renderPhrases() {
      config.append(make("h3", "", "Falas do companheiro"), make("p", "", "Escreva uma fala por linha. A quantidade é ilimitada e o app escolhe uma fala diferente ao reagir."));
      var mood = document.createElement("select"); moods.forEach(function (item) { var option = document.createElement("option"); option.value = item; option.textContent = "Falas do estado " + moodNames[item]; mood.appendChild(option); }); mood.value = selectedPhraseMood; mood.addEventListener("change", function () { selectedPhraseMood = mood.value; renderConfig(); }); config.appendChild(fieldLabel("Falas por estado", mood));
      var moodText = document.createElement("textarea"); moodText.rows = 5; moodText.placeholder = "Ex.: Que bom te ver!\nVamos nessa?"; moodText.value = lines(model.phrases[selectedPhraseMood]).join("\n"); moodText.addEventListener("change", function () { model.phrases[selectedPhraseMood] = splitLines(moodText.value); persist(); }); config.appendChild(moodText);
      var event = document.createElement("select"); events.forEach(function (item) { var option = document.createElement("option"); option.value = item[0]; option.textContent = item[1]; event.appendChild(option); }); event.value = selectedPhraseEvent; event.addEventListener("change", function () { selectedPhraseEvent = event.value; renderConfig(); }); config.appendChild(fieldLabel("Falas para eventos", event));
      var eventText = document.createElement("textarea"); eventText.rows = 4; eventText.placeholder = "Ex.: Já faz um tempinho. Que tal uma pausa?"; eventText.value = lines(model.eventPhrases[selectedPhraseEvent]).join("\n"); eventText.addEventListener("change", function () { model.eventPhrases[selectedPhraseEvent] = splitLines(eventText.value); persist(); }); config.appendChild(eventText);
      var actions = make("div"); actions.style.cssText = "display:flex;gap:8px;flex-wrap:wrap"; actions.append(addButton("Importar JSON", false, function () { jsonInput.click(); }), addButton("Copiar modelo para IA", false, copyPrompt)); config.appendChild(actions);
    }
    function renderTouchStage() {
      var stage = make("div"); stage.style.cssText = "position:relative;min-height:240px;border-radius:16px;overflow:hidden;background:repeating-conic-gradient(#253047 0 25%,#1c2639 0 50%) 50% / 20px 20px;touch-action:none;cursor:crosshair";
      var image = make("img"); image.src = model.sprites[model.mood] || model.sprites.neutro || ""; image.alt = "Prévia para pintar áreas de toque"; image.style.cssText = "display:block;width:100%;height:100%;min-height:240px;object-fit:contain;pointer-events:none"; stage.appendChild(image);
      var overlay = make("div"); overlay.style.cssText = "position:absolute;inset:0;pointer-events:none"; stage.appendChild(overlay);
      function drawStroke(points, temporary) { if (!points || !points.length) return; var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("viewBox", "0 0 100 100"); svg.setAttribute("preserveAspectRatio", "none"); svg.style.cssText = "position:absolute;inset:0;width:100%;height:100%;overflow:visible"; var line = document.createElementNS("http://www.w3.org/2000/svg", "polyline"); line.setAttribute("points", points.map(function (entry) { return entry.x + "," + entry.y; }).join(" ")); line.setAttribute("fill", "none"); line.setAttribute("stroke", temporary ? "#fff" : "#b5ef65"); line.setAttribute("stroke-width", temporary ? "1.4" : "1.1"); line.setAttribute("stroke-linecap", "round"); line.setAttribute("stroke-linejoin", "round"); svg.appendChild(line); overlay.appendChild(svg); }
      model.touchPoints.forEach(function (point) { drawStroke(point.path || [{ x: point.x, y: point.y }], false); });
      function position(event) { var rect = stage.getBoundingClientRect(); return { x: clamp((event.clientX - rect.left) / rect.width * 100, 0, 100, 50), y: clamp((event.clientY - rect.top) / rect.height * 100, 0, 100, 50) }; }
      stage.addEventListener("pointerdown", function (event) { stage.setPointerCapture(event.pointerId); brush = { path: [position(event)] }; drawBrush(); });
      stage.addEventListener("pointermove", function (event) { if (!brush) return; var point = position(event); var last = brush.path[brush.path.length - 1]; if (Math.hypot(point.x - last.x, point.y - last.y) > 0.8) brush.path.push(point); drawBrush(); });
      stage.addEventListener("pointerup", function (event) { if (!brush) return; if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId); brush.preview = brush.path.slice(); drawBrush(); });
      stage.addEventListener("pointercancel", function () { if (brush) { brush = null; drawBrush(); } });
      function drawBrush() { overlay.replaceChildren(); model.touchPoints.forEach(function (point) { drawStroke(point.path || [{ x: point.x, y: point.y }], false); }); if (brush && brush.path.length) drawStroke(brush.preview || brush.path, true); }
      config.append(make("h3", "", "Pincel de toque"), make("p", "", "Pinte uma área sobre o personagem. Ao soltar, escreva a fala que deve aparecer quando essa área for tocada."), stage);
      var phrase = document.createElement("input"); phrase.type = "text"; phrase.placeholder = "Fala ao tocar nesta área"; config.appendChild(phrase);
      var save = addButton("Salvar área pintada", true, function () { if (!brush || !brush.preview || brush.preview.length < 2) { context.showToast("Passe o pincel sobre uma área da imagem primeiro."); return; } var center = brush.preview[Math.floor(brush.preview.length / 2)]; model.touchPoints.push({ id: String(Date.now()), x: center.x, y: center.y, path: brush.preview, phrase: phrase.value.trim() }); brush = null; persist(); });
      var clear = addButton("Limpar áreas", false, function () { model.touchPoints = []; brush = null; persist(); }); config.append(save, clear);
      model.touchPoints.forEach(function (point, index) { var item = make("div"); item.style.cssText = "display:flex;gap:8px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line);font-size:12px"; item.append(make("span", "", "Área " + (index + 1) + (point.phrase ? " — " + point.phrase : ""))); item.append(addButton("Remover", false, function () { model.touchPoints.splice(index, 1); persist(); })); config.appendChild(item); });
    }
    function renderFavorites() {
      config.append(make("h3", "", "Comidas e itens favoritos"), make("p", "", "Adicione PNGs para decorar a presença do companheiro. Eles ficam abaixo dele e não cobrem a tela."));
      var input = document.createElement("input"); input.type = "file"; input.accept = "image/png"; input.multiple = true; input.addEventListener("change", function () { Array.from(input.files || []).slice(0, 20 - model.foods.length).forEach(function (file) { var reader = new FileReader(); reader.onload = function () { model.foods.push({ src: reader.result, name: file.name }); persist(); }; reader.readAsDataURL(file); }); }); config.appendChild(input);
      var grid = make("div"); grid.style.cssText = "display:flex;flex-wrap:wrap;gap:8px"; model.foods.forEach(function (item, index) { var box = make("div"); box.style.cssText = "display:grid;gap:4px;justify-items:center;padding:6px;border:1px solid var(--line);border-radius:10px"; var image = make("img"); image.src = typeof item === "string" ? item : item.src; image.alt = "Item favorito"; image.style.cssText = "width:58px;height:58px;object-fit:contain"; box.append(image, addButton("Remover", false, function () { model.foods.splice(index, 1); persist(); })); grid.appendChild(box); }); config.appendChild(grid);
    }
    function renderConfig() {
      config.replaceChildren(); tabs.forEach(function (tab, index) { tabButtons[index].style.background = activeTab === tab.id ? "var(--accent)" : "transparent"; tabButtons[index].style.color = activeTab === tab.id ? "var(--accent-ink)" : "var(--muted)"; });
      if (activeTab === "appearance") renderAppearance(); else if (activeTab === "phrases") renderPhrases(); else if (activeTab === "touch") renderTouchStage(); else renderFavorites();
    }
    function copyPrompt() { var prompt = 'Responda somente JSON válido em português para um personagem de desktop. Formato: {"feliz":[],"neutro":[],"triste":[],"bravo":[],"extra":[],"eventPhrases":{"bom_dia":[],"boa_tarde":[],"boa_noite":[],"pc_longo":[],"anonimo":[],"steam":[],"vscode":[],"bloco_notas":[],"relogio":[],"relogio_aberto":[],"relogio_fechado":[],"minuto":[],"tarefas":[],"galeria":[],"pdf":[],"senhas":[],"dados":[],"navegador":[],"remover_fundo":[],"comparar":[],"aparencia":[],"busca":[],"atalhos":[]}}. Crie muitas falas curtas e não afirme detectar atividades sem consentimento.'; if (context.desktop) context.desktop.copyText(prompt).then(function () { context.showToast("Modelo copiado."); }); }
    jsonInput.addEventListener("change", function () { var file = jsonInput.files && jsonInput.files[0]; if (!file) return; var reader = new FileReader(); reader.onload = function () { try { var data = JSON.parse(reader.result); var payload = data.phrases || data; moods.forEach(function (mood) { if (Array.isArray(payload[mood])) model.phrases[mood] = lines(payload[mood]); }); var eventPayload = data.eventPhrases || data.eventos || data.events || {}; eventKeys.forEach(function (key) { if (Array.isArray(eventPayload[key])) model.eventPhrases[key] = lines(eventPayload[key]); }); persist(); context.showToast("Falas importadas com sucesso."); } catch (_) { context.showToast("JSON inválido. Use listas por estado e eventPhrases/eventos."); } }; reader.readAsText(file); jsonInput.value = ""; });
    var widgetEvents = { "clock-widget": "relogio", "note-widget": "bloco_notas", "tasks-widget": "tarefas", "media-widget": "galeria", "pdf-widget": "pdf", "password-widget": "senhas", "dice-widget": "dados", "browser-widget": "navegador", "background-removal-widget": "remover_fundo", "compare-widget": "comparar" };
    document.addEventListener("click", function (event) { var widget = event.target.closest && event.target.closest(".widget"); var key = widget && widgetEvents[widget.id]; if (key) setReaction(key); });
    function checkGreeting() { var hour = new Date().getHours(); var key = hour < 12 ? "bom_dia" : hour < 18 ? "boa_tarde" : "boa_noite"; if (key !== greetingKey) { greetingKey = key; setReaction(key); } }
    function speakMinute() { var choices = lines(model.eventPhrases.minuto); if (!choices.length) choices = lines(model.phrases[model.mood || "neutro"]); if (!choices.length) choices = [fallbackEventPhrases.minuto]; setReaction("minuto", choices, model.mood || "neutro"); }
    function checkExternalActivity() { if (!context.desktop || !model.externalConsent) return; context.desktop.getForegroundActivity().then(function (info) { if (!info) return; var name = String(info.name || "").toLowerCase(); var command = String(info.commandLine || "").toLowerCase(); var key = name === "steam.exe" ? "steam" : name === "code.exe" ? "vscode" : /notepad|bloco de notas/.test(name) ? "bloco_notas" : /chrome|msedge|firefox/.test(name) && /incognito|inprivate|private/.test(command) ? "anonimo" : ""; if (key && key !== lastExternalEvent) { lastExternalEvent = key; setReaction(key, null, key === "anonimo" ? "bravo" : "neutro"); } if (!key) lastExternalEvent = ""; if (name && name !== "mult-tools.exe" && name !== "electron.exe") { if (!computerStartedAt) computerStartedAt = Date.now(); if (!computerReminderShown && Date.now() - computerStartedAt > 45 * 60 * 1000) { computerReminderShown = true; setReaction("pc_longo", null, "triste"); } } }); }
    if (context.desktop) context.desktop.onWidgetStatus(function (kind, detached) { if (kind === "clock") setReaction(detached ? "relogio_aberto" : "relogio_fechado"); });
    function render() { model = normalize(context.state.character || model); renderSurface(characterSurface, false); renderConfig(); }
    context.onStorage(function () { model = normalize(context.state.character || model); render(); });
    setInterval(function () { checkGreeting(); checkExternalActivity(); renderSurface(characterSurface, false); }, 10000);
    setInterval(speakMinute, 60000);
    checkGreeting(); render();
  };
}());
