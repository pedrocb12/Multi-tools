(function () {
  "use strict";

  window.MeuEspacoFeatures = window.MeuEspacoFeatures || {};
  window.MeuEspacoFeatures.password = function (context) {
    var passwordOutput = document.getElementById("password-output");

    document.getElementById("password-generate").addEventListener("click", function () {
      var length = Number(document.getElementById("password-length").value);
      if (!Number.isInteger(length) || length < 8 || length > 128) {
        context.showToast("Escolha um comprimento entre 8 e 128 caracteres.");
        return;
      }
      var groups = [];
      if (document.getElementById("password-lowercase").checked) groups.push("abcdefghijklmnopqrstuvwxyz");
      if (document.getElementById("password-uppercase").checked) groups.push("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
      if (document.getElementById("password-numbers").checked) groups.push("0123456789");
      if (document.getElementById("password-symbols").checked) groups.push("!@#$%^&*()-_=+[]{};:,.?");
      if (!groups.length) {
        context.showToast("Selecione ao menos um tipo de caractere.");
        return;
      }
      try {
        var pool = groups.join("");
        var characters = groups.map(function (group) {
          return group[context.secureRandomInt(group.length)];
        });
        while (characters.length < length) characters.push(pool[context.secureRandomInt(pool.length)]);
        for (var index = characters.length - 1; index > 0; index -= 1) {
          var swapIndex = context.secureRandomInt(index + 1);
          var temporary = characters[index];
          characters[index] = characters[swapIndex];
          characters[swapIndex] = temporary;
        }
        passwordOutput.textContent = characters.join("");
      } catch (error) {
        context.showToast("Não foi possível gerar a senha: " + error.message);
      }
    });

    document.getElementById("password-copy").addEventListener("click", function () {
      var password = passwordOutput.textContent;
      if (!password || password === "Sua senha aparecerá aqui.") {
        context.showToast("Gere uma senha antes de copiar.");
        return;
      }
      var operation = context.desktop
        ? context.desktop.copyText(password)
        : window.navigator.clipboard
          ? window.navigator.clipboard.writeText(password)
          : Promise.reject(new Error("A área de transferência não está disponível."));
      operation.then(function () {
        context.showToast("Senha copiada.");
      }).catch(function (error) {
        context.showToast("Não foi possível copiar a senha: " + error.message);
      });
    });
  };
}());
