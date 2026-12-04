(function () {
  "use strict";

  var desktop = window.meuEspacoDesktop;
  var form = document.getElementById("browser-form");
  var address = document.getElementById("address");
  var status = document.getElementById("status");
  var back = document.getElementById("back");
  var forward = document.getElementById("forward");
  var navigationFailed = false;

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
  back.addEventListener("click", function () { desktop.browserBack(); });
  forward.addEventListener("click", function () { desktop.browserForward(); });
  document.getElementById("reload").addEventListener("click", function () { desktop.browserReload(); });
  document.getElementById("minimize").addEventListener("click", function () {
    desktop.minimizeWindow().catch(function (error) { status.textContent = error.message; });
  });
  document.getElementById("close").addEventListener("click", function () { desktop.closeWindow(); });
  desktop.onBrowserState(function (state) {
    if (state.url && document.activeElement !== address) address.value = state.url;
    back.disabled = !state.canGoBack;
    forward.disabled = !state.canGoForward;
    if (!navigationFailed) status.textContent = state.title || state.url || "";
  });
  desktop.onBrowserError(function (message) {
    navigationFailed = true;
    status.textContent = message;
  });
}());
