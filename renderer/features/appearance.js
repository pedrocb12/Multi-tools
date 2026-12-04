(function () {
  "use strict";

  window.MeuEspacoFeatures = window.MeuEspacoFeatures || {};
  window.MeuEspacoFeatures.appearance = function (context) {
    var appElement = context.appElement;
    var backgroundToggle = document.getElementById("background-toggle");
    var themeToggle = document.getElementById("theme-toggle");
    var transparencyToggle = document.getElementById("transparency-toggle");
    var backgroundImageChoose = document.getElementById("background-image-choose");
    var backgroundImageClear = document.getElementById("background-image-clear");
    var backgroundImageInput = document.getElementById("background-image-input");
    var backgroundImageStatus = document.getElementById("background-image-status");
    var backgroundFit = document.getElementById("background-fit");
    var backgroundShade = document.getElementById("background-shade");
    var accentColor = document.getElementById("accent-color");

    function getBackgroundImageUrl(value) {
      if (typeof value !== "string" || value.length > 4 * 1024 * 1024) return "";
      if (/^file:\/\/\/[^\s"\\]+$/i.test(value)) return value;
      if (/^data:image\/(?:png|jpeg|gif|webp|bmp);base64,[a-z0-9+/=]+$/i.test(value)) return value;
      return "";
    }

    function applyPreferences() {
      var state = context.state;
      appElement.classList.toggle("no-background", Boolean(state.noBackground));
      document.body.classList.toggle("light", Boolean(state.lightTheme));
      document.body.classList.toggle("transparent-widgets", Boolean(state.transparentWidgets));
      transparencyToggle.checked = Boolean(state.transparentWidgets);
      backgroundToggle.textContent = state.noBackground ? "◐ Fundo desligado" : "◐ Fundo ligado";
      backgroundToggle.setAttribute("aria-pressed", String(Boolean(state.noBackground)));
      themeToggle.textContent = state.lightTheme ? "☾ Tema escuro" : "☼ Tema claro";
      themeToggle.setAttribute("aria-pressed", String(Boolean(state.lightTheme)));
      var imageUrl = getBackgroundImageUrl(state.backgroundImage);
      appElement.classList.toggle("has-wallpaper", Boolean(imageUrl));
      if (imageUrl) appElement.style.setProperty("--wallpaper-image", "url(\"" + imageUrl + "\")");
      else appElement.style.removeProperty("--wallpaper-image");
      var fit = ["cover", "contain", "tile"].indexOf(state.backgroundFit) !== -1
        ? state.backgroundFit
        : "cover";
      appElement.style.setProperty("--wallpaper-size", fit === "tile" ? "auto" : fit);
      appElement.style.setProperty("--wallpaper-repeat", fit === "tile" ? "repeat" : "no-repeat");
      backgroundFit.value = fit;
      var shade = Number.isFinite(Number(state.backgroundShade))
        ? Math.max(0, Math.min(70, Number(state.backgroundShade)))
        : 25;
      appElement.style.setProperty("--wallpaper-shade", String(shade / 100));
      backgroundShade.value = String(shade);
      var savedAccent = /^#[0-9a-f]{6}$/i.test(state.accentColor || "") ? state.accentColor : "";
      accentColor.value = savedAccent || (state.lightTheme ? "#b1dd54" : "#c4f06b");
      if (savedAccent) {
        var red = parseInt(savedAccent.slice(1, 3), 16);
        var green = parseInt(savedAccent.slice(3, 5), 16);
        var blue = parseInt(savedAccent.slice(5, 7), 16);
        var brightness = (red * 299 + green * 587 + blue * 114) / 1000;
        document.body.style.setProperty("--accent", savedAccent);
        document.body.style.setProperty("--accent-ink", brightness > 145 ? "#17200b" : "#ffffff");
      } else {
        document.body.style.removeProperty("--accent");
        document.body.style.removeProperty("--accent-ink");
      }
      backgroundImageStatus.textContent = imageUrl
        ? "Imagem escolhida: " + (state.backgroundImageName || "plano de fundo")
        : "Nenhuma imagem escolhida.";
      backgroundImageClear.disabled = !imageUrl;
    }

    function setBackgroundImage(url, name) {
      context.state.backgroundImage = url;
      context.state.backgroundImageName = name;
      context.saveState();
      applyPreferences();
    }

    backgroundImageChoose.addEventListener("click", function () {
      if (!context.desktop) {
        backgroundImageInput.click();
        return;
      }
      backgroundImageChoose.disabled = true;
      context.desktop.chooseBackgroundImage().then(function (result) {
        if (!result || result.canceled) return;
        setBackgroundImage(result.fileUrl, result.fileName);
        context.showToast("Imagem de fundo aplicada.");
      }).catch(function (error) {
        context.showToast("Não foi possível escolher a imagem: " + error.message);
      }).finally(function () {
        backgroundImageChoose.disabled = false;
      });
    });

    backgroundImageInput.addEventListener("change", function () {
      var file = backgroundImageInput.files && backgroundImageInput.files[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        context.showToast("Escolha uma imagem menor que 2 MB para usar no navegador.");
        backgroundImageInput.value = "";
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        if (typeof reader.result !== "string" || !getBackgroundImageUrl(reader.result)) {
          context.showToast("Não foi possível ler essa imagem.");
          return;
        }
        setBackgroundImage(reader.result, file.name);
        context.showToast("Imagem de fundo aplicada.");
      };
      reader.onerror = function () { context.showToast("Não foi possível ler essa imagem."); };
      reader.readAsDataURL(file);
      backgroundImageInput.value = "";
    });

    backgroundImageClear.addEventListener("click", function () {
      setBackgroundImage("", "");
      context.showToast("Imagem de fundo removida.");
    });
    backgroundFit.addEventListener("change", function () {
      context.state.backgroundFit = backgroundFit.value;
      context.saveState();
      applyPreferences();
    });
    backgroundShade.addEventListener("input", function () {
      context.state.backgroundShade = Number(backgroundShade.value);
      context.saveState();
      applyPreferences();
    });
    accentColor.addEventListener("input", function () {
      context.state.accentColor = accentColor.value;
      context.saveState();
      applyPreferences();
    });
    backgroundToggle.addEventListener("click", function () {
      context.state.noBackground = !context.state.noBackground;
      applyPreferences();
      context.saveState();
    });
    themeToggle.addEventListener("click", function () {
      context.state.lightTheme = !context.state.lightTheme;
      applyPreferences();
      context.saveState();
    });
    applyPreferences();
    context.onStorage(applyPreferences);

    return {
      applyPreferences: applyPreferences,
      transparencyToggle: transparencyToggle
    };
  };
}());
