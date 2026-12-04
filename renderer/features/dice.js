(function () {
  "use strict";

  window.MeuEspacoFeatures = window.MeuEspacoFeatures || {};
  window.MeuEspacoFeatures.dice = function (context) {
    document.getElementById("dice-roll").addEventListener("click", function () {
      var sides = Number(document.getElementById("dice-sides").value);
      var count = Number(document.getElementById("dice-count").value);
      if (![4, 6, 8, 10, 12, 20, 100].includes(sides) ||
          !Number.isInteger(count) || count < 1 || count > 20) {
        context.showToast("Escolha um dado válido e uma quantidade entre 1 e 20.");
        return;
      }
      try {
        var rolls = [];
        for (var index = 0; index < count; index += 1) {
          rolls.push(context.secureRandomInt(sides) + 1);
        }
        var total = rolls.reduce(function (sum, roll) { return sum + roll; }, 0);
        document.getElementById("dice-total").textContent = String(total);
        document.getElementById("dice-rolls").textContent =
          count + "d" + sides + ": " + rolls.join(" + ");
      } catch (error) {
        context.showToast("Não foi possível rolar os dados: " + error.message);
      }
    });
  };
}());
