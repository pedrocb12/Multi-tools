(function () {
  "use strict";

  window.MeuEspacoFeatures = window.MeuEspacoFeatures || {};
  window.MeuEspacoFeatures.clock = function () {
    function updateClock() {
      var now = new Date();
      document.getElementById("clock-time").textContent = new Intl.DateTimeFormat("pt-BR", {
        hour: "2-digit", minute: "2-digit", second: "2-digit"
      }).format(now);
      document.getElementById("clock-date").textContent = new Intl.DateTimeFormat("pt-BR", {
        weekday: "long", day: "numeric", month: "long", year: "numeric"
      }).format(now);
      document.getElementById("timezone").textContent = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    }

    updateClock();
    window.setInterval(updateClock, 1000);
  };
}());
