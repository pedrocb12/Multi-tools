(function () {
  "use strict";
  window.MeuEspacoFeatures.memory = function (context) {
    if (!context.desktop || !context.isControlPanel) return;
    const panel = document.getElementById("memory-panel");
    const mixer = document.getElementById("memory-mixer");
    const feedback = document.getElementById("memory-feedback");
    const groups = {
      total: "Mult-tools", gifs: "GIFs flutuantes", panel: "Painel principal", shared: "Processos compartilhados",
      browser: "Navegador", media: "Galeria e outras mídias", pdf: "Leitor de PDF", note: "Bloco de notas",
      compare: "Comparador", "background-removal": "Remover fundo", character: "Personagem",
      clock: "Relógio", tasks: "Tarefas", password: "Senhas", dice: "Dados de RPG"
    };
    let status;

    function target(key) {
      const value = context.state.memoryTargets?.[key];
      return Number.isSafeInteger(value) && value >= 0 ? value : 0;
    }

    const channels = Object.entries(groups).map(([key, name]) => {
      const channel = document.createElement("section");
      channel.className = "memory-channel";
      const title = document.createElement("h2");
      title.textContent = name;
      const usage = document.createElement("output");
      const slider = document.createElement("input");
      slider.type = "range";
      slider.min = "0";
      slider.setAttribute("aria-label", "Meta de RAM de " + name);
      const number = document.createElement("input");
      number.type = "number";
      number.min = "0";
      number.step = "1";
      number.setAttribute("aria-label", "Meta em MiB de " + name);
      const unit = document.createElement("small");
      unit.textContent = "Meta em MiB";
      channel.append(title, usage, slider, number, unit);
      mixer.append(channel);

      function syncTarget() {
        const saved = target(key);
        slider.max = String(Math.max(1024, saved));
        slider.value = String(saved);
        number.value = String(saved);
      }

      function updateUsage() {
        const value = key === "total" ? status?.total : status?.groups[key];
        const exceeded = Number.isFinite(value) && target(key) > 0 && value >= target(key);
        channel.dataset.exceeded = String(exceeded);
        usage.textContent = Number.isFinite(value)
          ? Math.ceil(value) + " MiB" + (exceeded ? " · meta atingida" : "")
          : "Sem medição separada";
      }

      function save(value) {
        if (Number.isSafeInteger(value) && value >= 0) {
          context.state.memoryTargets = { ...context.state.memoryTargets, [key]: value };
          context.saveState();
        }
        syncTarget();
        updateUsage();
      }

      slider.addEventListener("input", () => { number.value = slider.value; });
      slider.addEventListener("change", () => save(slider.valueAsNumber));
      number.addEventListener("change", () => save(number.valueAsNumber));
      syncTarget();
      updateUsage();
      return { syncTarget, updateUsage };
    });

    async function refresh() {
      if (panel.hidden || document.hidden) return;
      try {
        status = await context.desktop.getMemoryStatus();
        feedback.hidden = true;
      } catch (error) {
        feedback.textContent = error.message;
        feedback.hidden = false;
      }
      channels.forEach(channel => channel.updateUsage());
    }

    new MutationObserver(refresh).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    const timer = setInterval(refresh, 2000);
    context.onBeforeUnload(() => clearInterval(timer));
    context.onStorage(() => channels.forEach(channel => {
      channel.syncTarget();
      channel.updateUsage();
    }));
  };
}());
