(function () {
  "use strict";

  window.MeuEspacoFeatures = window.MeuEspacoFeatures || {};
  window.MeuEspacoFeatures.backgroundRemoval = function (context) {
    var openButton = document.getElementById("background-removal-open");
    var removeImageButton = document.getElementById("background-removal-remove-image");
    var processButton = document.getElementById("background-removal-process");
    var saveButton = document.getElementById("background-removal-save");
    var editButton = document.getElementById("background-removal-edit");
    var backButton = document.getElementById("background-removal-back");
    var undoButton = document.getElementById("background-removal-undo");
    var clearFrameButton = document.getElementById("background-removal-clear-frame");
    var previewArea = document.getElementById("background-removal-preview");
    var editorPanel = document.getElementById("background-removal-editor-panel");
    var sourcePreview = document.getElementById("background-removal-source");
    var resultPreview = document.getElementById("background-removal-result");
    var frameGallery = document.getElementById("background-removal-frame-gallery");
    var frameImage = document.getElementById("background-removal-frame-image");
    var canvas = document.getElementById("background-removal-editor");
    var brushMode = document.getElementById("background-removal-brush-mode");
    var brushSize = document.getElementById("background-removal-brush-size");
    var sourceName = document.getElementById("background-removal-source-name");
    var resultName = document.getElementById("background-removal-result-name");
    var frameName = document.getElementById("background-removal-frame-name");
    var colorInput = document.getElementById("background-removal-color");
    var toleranceInput = document.getElementById("background-removal-tolerance");
    var toleranceValue = document.getElementById("background-removal-tolerance-value");
    var status = document.getElementById("background-removal-status");
    var source = null;
    var previewToken = null;
    var suggestedSavePath = null;
    var frames = [];
    var strokesByFrame = [];
    var selectedFrame = 0;
    var activeStroke = null;
    var activePointerId = null;
    var frameLoadSequence = 0;
    var sampling = false;
    var processing = false;
    var editorOpen = false;
    var hasUnsavedEdits = false;
    var canvasContext = canvas.getContext("2d");
    var maxCanvasDimension = 1600;

    function setStatus(message, isError) {
      status.textContent = message;
      status.classList.toggle("error", Boolean(isError));
    }

    function currentStrokes() {
      return strokesByFrame[selectedFrame] || [];
    }

    function getEditCounts() {
      return strokesByFrame.reduce(function (counts, strokes) {
        counts.strokes += strokes.length;
        counts.points += strokes.reduce(function (total, stroke) {
          return total + stroke.points.length;
        }, 0);
        return counts;
      }, { strokes: 0, points: 0 });
    }

    function updateControls() {
      var hasPreview = Boolean(previewToken);
      openButton.disabled = processing;
      removeImageButton.disabled = processing;
      removeImageButton.hidden = !source;
      processButton.disabled = processing || !source;
      processButton.textContent = editorOpen && hasUnsavedEdits
        ? "Ver prévia editada"
        : hasPreview
          ? "Atualizar prévia"
          : "Pré-visualizar remoção";
      saveButton.disabled = processing || !hasPreview || hasUnsavedEdits;
      editButton.disabled = processing || !hasPreview;
      editButton.hidden = !hasPreview || editorOpen;
      backButton.disabled = processing;
      brushMode.disabled = processing || !editorOpen;
      brushSize.disabled = processing || !editorOpen;
      undoButton.disabled = processing || !currentStrokes().length;
      clearFrameButton.disabled = processing || !currentStrokes().length;
      canvas.style.pointerEvents = processing || !editorOpen ? "none" : "auto";
      Array.prototype.forEach.call(frameGallery.querySelectorAll("button"), function (button) {
        button.disabled = processing;
      });
    }

    function setProcessing(isBusy) {
      processing = isBusy;
      updateControls();
    }

    function markPreviewDirty() {
      if (!previewToken) return;
      hasUnsavedEdits = true;
      updateControls();
      setStatus(
        "Há alterações sem prévia. Clique em \"" + processButton.textContent +
          "\" para conferir o resultado antes de salvar.",
        false
      );
    }

    function clearCanvas() {
      canvasContext.setTransform(1, 0, 0, 1, 0, 0);
      canvasContext.clearRect(0, 0, canvas.width, canvas.height);
    }

    function discardCurrentPreview() {
      var token = previewToken;
      previewToken = null;
      if (token && context.desktop) {
        context.desktop.discardBackgroundRemovalPreview(token).catch(function (error) {
          console.error("Could not discard the temporary image preview:", error);
        });
      }
    }

    function removeSelectedImage() {
      if (!source || processing) return;
      discardCurrentPreview();
      source = null;
      suggestedSavePath = null;
      hasUnsavedEdits = false;
      frames = [];
      strokesByFrame = [];
      selectedFrame = 0;
      activeStroke = null;
      activePointerId = null;
      frameLoadSequence += 1;
      editorOpen = false;
      sourcePreview.hidden = true;
      sourcePreview.removeAttribute("src");
      resultPreview.hidden = true;
      resultPreview.removeAttribute("src");
      frameImage.removeAttribute("src");
      previewArea.hidden = false;
      editorPanel.hidden = true;
      frameGallery.replaceChildren();
      sourceName.textContent = "Original";
      resultName.textContent = "Prévia do resultado";
      frameName.textContent = "Escolha um quadro para editar";
      clearCanvas();
      updateControls();
      setStatus("Imagem retirada da tela. O arquivo original continua no computador.", false);
    }

    function showPreview(result) {
      previewToken = result.token;
      hasUnsavedEdits = false;
      editButton.textContent = result.isGif ? "Editar quadro a quadro" : "Editar imagem";
      resultPreview.onload = null;
      resultPreview.src = result.fileUrl + "?preview=" + encodeURIComponent(result.token);
      resultPreview.hidden = false;
      resultName.textContent = result.isGif
        ? "Prévia animada · " + result.pages + " quadros"
        : "Prévia do resultado";
      previewArea.hidden = false;
      editorPanel.hidden = true;
      editorOpen = false;
      frames = [];
      frameGallery.replaceChildren();
      clearCanvas();
      updateControls();
    }

    function selectImage() {
      openButton.disabled = true;
      context.desktop.chooseBackgroundRemovalFile().then(function (result) {
        if (result.canceled) return;
        discardCurrentPreview();
        source = result;
        suggestedSavePath = null;
        hasUnsavedEdits = false;
        frames = [];
        strokesByFrame = Array.from({ length: source.pages }, function () { return []; });
        selectedFrame = 0;
        activeStroke = null;
        activePointerId = null;
        editorOpen = false;
        sourcePreview.src = result.fileUrl;
        sourcePreview.hidden = false;
        sourceName.textContent = result.fileName + (result.isGif
          ? " · GIF animado, " + result.pages + " quadro(s)"
          : " · " + result.width + " × " + result.height);
        resultPreview.hidden = true;
        resultPreview.removeAttribute("src");
        previewArea.hidden = false;
        editorPanel.hidden = true;
        editButton.hidden = true;
        resultName.textContent = "Prévia do resultado";
        frameGallery.replaceChildren();
        clearCanvas();
        updateControls();
        setStatus("Clique na imagem para escolher a cor do fundo e gere uma prévia. Nada será salvo até você confirmar.", false);
      }).catch(function (error) {
        setStatus("Não foi possível abrir a imagem: " + error.message, true);
      }).finally(function () {
        updateControls();
      });
    }

    function sampleColor(event) {
      if (!source || sampling || !context.desktop) return;
      var bounds = sourcePreview.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      var relativeX = event.clientX === undefined ? 0.5 : (event.clientX - bounds.left) / bounds.width;
      var relativeY = event.clientY === undefined ? 0.5 : (event.clientY - bounds.top) / bounds.height;
      var x = Math.max(0, Math.min(source.width - 1, Math.floor(relativeX * source.width)));
      var y = Math.max(0, Math.min(source.height - 1, Math.floor(relativeY * source.height)));
      sampling = true;
      setStatus("Lendo a cor selecionada...", false);
      context.desktop.sampleBackgroundRemovalColor(source.filePath, x, y).then(function (color) {
        colorInput.value = color;
        markPreviewDirty();
        setStatus("Cor selecionada: " + color + ". Gere uma prévia para conferir o resultado.", false);
      }).catch(function (error) {
        setStatus("Não foi possível capturar a cor: " + error.message, true);
      }).finally(function () { sampling = false; });
    }

    async function populateFrameGallery(preferredIndex) {
      frames = await context.desktop.getBackgroundRemovalFrames(previewToken);
      frameGallery.replaceChildren();
      frames.forEach(function (frame) {
        var button = document.createElement("button");
        var image = document.createElement("img");
        var label = document.createElement("span");
        button.type = "button";
        button.className = "background-removal-frame-button";
        button.setAttribute("aria-label", "Editar quadro " + (frame.index + 1));
        button.setAttribute("aria-pressed", "false");
        image.src = frame.fileUrl;
        image.alt = "";
        label.textContent = "Quadro " + (frame.index + 1);
        button.appendChild(image);
        button.appendChild(label);
        button.addEventListener("click", function () {
          selectFrame(frame.index);
        });
        frameGallery.appendChild(button);
      });
      var index = Math.max(0, Math.min(preferredIndex || 0, frames.length - 1));
      if (frames.length) await selectFrame(index);
      updateControls();
    }

    function selectFrame(index) {
      if (!Number.isSafeInteger(index) || index < 0 || index >= frames.length) return Promise.resolve();
      selectedFrame = index;
      var request = ++frameLoadSequence;
      Array.prototype.forEach.call(frameGallery.querySelectorAll("button"), function (button, buttonIndex) {
        button.setAttribute("aria-pressed", buttonIndex === index ? "true" : "false");
        button.classList.toggle("selected", buttonIndex === index);
      });
      frameName.textContent = "Editando quadro " + (index + 1) + " de " + frames.length;
      updateControls();
      return context.desktop.getBackgroundRemovalFrame(previewToken, index).then(function (fileUrl) {
        return new Promise(function (resolve, reject) {
          if (request !== frameLoadSequence) {
            resolve();
            return;
          }
          frameImage.onload = function () {
            if (request === frameLoadSequence) configureEditor();
            resolve();
          };
          frameImage.onerror = function () {
            reject(new Error("Não foi possível carregar o quadro selecionado."));
          };
          frameImage.src = fileUrl + "?frame=" + Date.now();
        });
      }).catch(function (error) {
        if (request === frameLoadSequence) setStatus(error.message, true);
        throw error;
      });
    }

    function configureEditor() {
      if (!source || !frameImage.naturalWidth) return;
      var scale = Math.min(
        1,
        maxCanvasDimension / frameImage.naturalWidth,
        maxCanvasDimension / frameImage.naturalHeight
      );
      canvas.width = Math.max(1, Math.round(frameImage.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(frameImage.naturalHeight * scale));
      canvas.hidden = false;
      redrawCanvas();
    }

    async function enterEditor() {
      if (!previewToken || processing) return;
      editorOpen = true;
      previewArea.hidden = true;
      editorPanel.hidden = false;
      setProcessing(true);
      setStatus("Carregando os quadros para edição...", false);
      try {
        await populateFrameGallery(selectedFrame);
        setStatus(
          "Escolha um quadro na faixa acima. As pinceladas afetam somente o quadro selecionado.",
          false
        );
      } catch (error) {
        editorOpen = false;
        editorPanel.hidden = true;
        previewArea.hidden = false;
        setStatus("Não foi possível abrir os quadros para edição: " + error.message, true);
      } finally {
        setProcessing(false);
      }
    }

    async function processImage() {
      if (!source || processing) return;
      setProcessing(true);
      setStatus("Gerando a prévia localmente. Nenhum arquivo será salvo ainda...", false);
      try {
        var editsByFrame = strokesByFrame.length
          ? strokesByFrame
          : Array.from({ length: source.pages }, function () { return []; });
        var result = await context.desktop.previewImageBackground(
          source.filePath,
          colorInput.value,
          Number(toleranceInput.value),
          editsByFrame
        );
        showPreview(result);
        setStatus(
          "Prévia atualizada com as edições. Confira o resultado real e salve quando estiver satisfeito.",
          false
        );
      } catch (error) {
        setStatus("Não foi possível gerar a prévia: " + error.message, true);
      } finally {
        setProcessing(false);
      }
    }

    async function savePreview() {
      if (!previewToken || processing) return;
      setProcessing(true);
      setStatus("Escolha onde salvar a imagem...", false);
      try {
        var result = await context.desktop.saveBackgroundRemovalPreview(previewToken, suggestedSavePath);
        if (result.canceled) {
          setStatus("Salvamento cancelado. A prévia continua disponível para edição.", false);
          return;
        }
        suggestedSavePath = result.filePath;
        setStatus("Imagem salva em " + result.filePath, false);
      } catch (error) {
        setStatus("Não foi possível salvar a prévia: " + error.message, true);
      } finally {
        setProcessing(false);
      }
    }

    function pointFromEvent(event) {
      var bounds = canvas.getBoundingClientRect();
      var x = (event.clientX - bounds.left) * frameImage.naturalWidth / bounds.width;
      var y = (event.clientY - bounds.top) * frameImage.naturalHeight / bounds.height;
      return {
        x: Math.max(0, Math.min(frameImage.naturalWidth, x)),
        y: Math.max(0, Math.min(frameImage.naturalHeight, y))
      };
    }

    function drawStroke(stroke) {
      if (!stroke.points.length) return;
      var scaleX = canvas.width / frameImage.naturalWidth;
      var scaleY = canvas.height / frameImage.naturalHeight;
      canvasContext.save();
      canvasContext.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      canvasContext.globalAlpha = 0.36;
      canvasContext.strokeStyle = stroke.mode === "erase" ? "#ff3434" : "#21d879";
      canvasContext.fillStyle = canvasContext.strokeStyle;
      canvasContext.lineWidth = stroke.size;
      canvasContext.lineCap = "round";
      canvasContext.lineJoin = "round";
      if (stroke.points.length === 1) {
        canvasContext.beginPath();
        canvasContext.arc(stroke.points[0].x, stroke.points[0].y, stroke.size / 2, 0, Math.PI * 2);
        canvasContext.fill();
      } else {
        canvasContext.beginPath();
        canvasContext.moveTo(stroke.points[0].x, stroke.points[0].y);
        stroke.points.slice(1).forEach(function (point) {
          canvasContext.lineTo(point.x, point.y);
        });
        canvasContext.stroke();
      }
      canvasContext.restore();
    }

    function redrawCanvas() {
      if (!frameImage.naturalWidth || !canvas.width || !canvas.height) return;
      clearCanvas();
      currentStrokes().forEach(drawStroke);
      if (activeStroke) drawStroke(activeStroke);
    }

    function beginStroke(event) {
      if (!editorOpen || processing || event.button !== 0 || !frameImage.naturalWidth) return;
      var counts = getEditCounts();
      if (counts.strokes >= 500) {
        setStatus("A edição atingiu o limite de pinceladas. Remova algumas para continuar.", true);
        return;
      }
      event.preventDefault();
      var bounds = canvas.getBoundingClientRect();
      if (!bounds.width) return;
      activeStroke = {
        mode: brushMode.value,
        size: Math.max(1, Number(brushSize.value) * frameImage.naturalWidth / bounds.width),
        points: [pointFromEvent(event)]
      };
      activePointerId = event.pointerId;
      canvas.setPointerCapture(event.pointerId);
      redrawCanvas();
    }

    function appendPointerPoint(event) {
      if (!activeStroke || event.pointerId !== activePointerId) return;
      var point = pointFromEvent(event);
      var previous = activeStroke.points[activeStroke.points.length - 1];
      if (Math.hypot(point.x - previous.x, point.y - previous.y) < 0.25) return;
      if (getEditCounts().points + activeStroke.points.length >= 10000) {
        setStatus("A edição atingiu o limite de pontos. Solte o pincel para continuar em outro traço.", true);
        return;
      }
      activeStroke.points.push(point);
    }

    function continueStroke(event) {
      if (!activeStroke || event.pointerId !== activePointerId) return;
      var coalescedEvents = typeof event.getCoalescedEvents === "function"
        ? event.getCoalescedEvents()
        : [event];
      coalescedEvents.forEach(appendPointerPoint);
      redrawCanvas();
    }

    function finishStroke(event) {
      if (!activeStroke || event.pointerId !== activePointerId) return;
      appendPointerPoint(event);
      strokesByFrame[selectedFrame].push(activeStroke);
      activeStroke = null;
      activePointerId = null;
      markPreviewDirty();
      redrawCanvas();
      updateControls();
    }

    toleranceInput.addEventListener("input", function () {
      toleranceValue.textContent = toleranceInput.value;
      markPreviewDirty();
    });
    colorInput.addEventListener("input", markPreviewDirty);
    sourcePreview.addEventListener("click", sampleColor);
    sourcePreview.addEventListener("keydown", function (event) {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      sampleColor({});
    });
    canvas.addEventListener("pointerdown", beginStroke);
    canvas.addEventListener("pointermove", continueStroke);
    canvas.addEventListener("pointerup", finishStroke);
    canvas.addEventListener("pointercancel", finishStroke);
    openButton.addEventListener("click", selectImage);
    removeImageButton.addEventListener("click", removeSelectedImage);
    processButton.addEventListener("click", processImage);
    saveButton.addEventListener("click", savePreview);
    editButton.addEventListener("click", enterEditor);
    backButton.addEventListener("click", function () {
      editorOpen = false;
      editorPanel.hidden = true;
      previewArea.hidden = false;
      updateControls();
    });
    undoButton.addEventListener("click", function () {
      if (currentStrokes().pop()) markPreviewDirty();
      redrawCanvas();
      updateControls();
    });
    clearFrameButton.addEventListener("click", function () {
      if (!currentStrokes().length) return;
      strokesByFrame[selectedFrame] = [];
      markPreviewDirty();
      redrawCanvas();
      updateControls();
      setStatus("Pinceladas removidas somente do quadro " + (selectedFrame + 1) + ".", false);
    });

    if (!context.desktop) {
      openButton.disabled = true;
      processButton.disabled = true;
      setStatus("O removedor de fundo está disponível no aplicativo para Windows.", false);
    }
  };
}());
