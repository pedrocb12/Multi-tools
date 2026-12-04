(function () {
  "use strict";

  window.MeuEspacoFeatures = window.MeuEspacoFeatures || {};
  window.MeuEspacoFeatures.featureSearch = function (context) {
    var input = document.getElementById("feature-search-input");
    var clearButton = document.getElementById("feature-search-clear");
    var status = document.getElementById("feature-search-status");
    var rows = Array.prototype.slice.call(document.querySelectorAll(".feature-row"));

    function normalize(value) {
      return value.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    }

    function filterFeatures() {
      var query = normalize(input.value.trim());
      var visibleCount = 0;
      rows.forEach(function (row) {
        var matches = !query || normalize(row.textContent).includes(query);
        row.hidden = !matches;
        if (matches) visibleCount += 1;
      });
      clearButton.hidden = !query;
      status.textContent = query
        ? visibleCount + (visibleCount === 1 ? " funcionalidade encontrada." : " funcionalidades encontradas.")
        : "";
    }

    input.addEventListener("input", filterFeatures);
    clearButton.addEventListener("click", function () {
      input.value = "";
      filterFeatures();
      input.focus();
    });
    context.allTab.addEventListener("click", function () {
      if (context.isControlPanel) input.focus();
    });
  };
}());
