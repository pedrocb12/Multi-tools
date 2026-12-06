(function () {
  "use strict";

  window.MeuEspacoFeatures = window.MeuEspacoFeatures || {};
  window.MeuEspacoFeatures.pdf = function (context) {
    var openButton = document.getElementById("pdf-open-file");
    var frame = document.getElementById("pdf-frame");
    var empty = document.getElementById("pdf-empty");
    var title = document.getElementById("pdf-file-name");
    var status = document.getElementById("pdf-status");

    function displayPdf(file) {
      title.textContent = file.fileName;
      frame.title = "Visualização do PDF " + file.fileName;
      frame.src = file.fileUrl;
      frame.hidden = false;
      empty.hidden = true;
      status.textContent = "Arquivo aberto do computador; nenhuma cópia é salva no aplicativo.";
    }

    if (!context.desktop) {
      openButton.disabled = true;
      status.textContent = "O leitor de PDF está disponível no aplicativo para Windows.";
      return;
    }

    openButton.addEventListener("click", function () {
      openButton.disabled = true;
      context.desktop.openPdfFile().then(function (file) {
        if (file.canceled) return;
        displayPdf(file);
      }).catch(function (error) {
        context.showToast("Não foi possível abrir o PDF: " + error.message);
      }).finally(function () {
        openButton.disabled = false;
      });
    });

    if (context.isControlPanel || context.detachedWidget === "pdf") {
      context.desktop.getLastOpenedPdfFile().then(function (file) {
        if (file) displayPdf(file);
      }).catch(function (error) {
        context.showToast("Não foi possível reabrir o último PDF: " + error.message);
      });
    }
  };
}());
