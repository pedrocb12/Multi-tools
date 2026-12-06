(function () {
  "use strict";

  window.MeuEspacoFeatures = window.MeuEspacoFeatures || {};
  window.MeuEspacoFeatures.codeCompare = function (context) {
    var openFilesButton = document.getElementById("code-compare-open");
    var compareTextsButton = document.getElementById("code-compare-texts");
    var countPicker = document.getElementById("code-compare-count");
    var thirdSource = document.getElementById("code-compare-third-source");
    var pairPicker = document.getElementById("code-compare-pair");
    var status = document.getElementById("code-compare-status");
    var empty = document.getElementById("code-compare-empty");
    var output = document.getElementById("code-compare-output");
    var files = [];
    var comparisons = [];

    function splitLines(value) {
      var lines = value.replace(/\r\n/g, "\n").split("\n");
      if (lines[lines.length - 1] === "") lines.pop();
      return lines;
    }

    function createRow(leftText, rightText, leftClass, rightClass) {
      var row = document.createElement("div");
      row.className = "code-compare-row";
      var left = document.createElement("div");
      left.className = "code-compare-cell" + (leftClass ? " " + leftClass : "");
      left.textContent = leftText || " ";
      var right = document.createElement("div");
      right.className = "code-compare-cell" + (rightClass ? " " + rightClass : "");
      right.textContent = rightText || " ";
      row.append(left, right);
      return row;
    }

    function renderComparison() {
      if (!files.length || !comparisons.length) return;
      var pair = pairPicker.value.split(":").map(Number);
      var comparison = comparisons.find(function (item) {
        return item.leftIndex === pair[0] && item.rightIndex === pair[1];
      });
      if (!comparison) return;

      var grid = document.createElement("div");
      grid.className = "code-compare-grid";
      grid.appendChild(createRow(
        files[comparison.leftIndex],
        files[comparison.rightIndex],
        "code-compare-header",
        "code-compare-header"
      ));

      var changes = comparison.changes;
      var index = 0;
      while (index < changes.length) {
        if (!changes[index].added && !changes[index].removed) {
          splitLines(changes[index].value).forEach(function (line) {
            grid.appendChild(createRow(line, line, "", ""));
          });
          index += 1;
          continue;
        }

        var removed = [];
        var added = [];
        while (index < changes.length && changes[index].removed) {
          removed = removed.concat(splitLines(changes[index].value));
          index += 1;
        }
        while (index < changes.length && changes[index].added) {
          added = added.concat(splitLines(changes[index].value));
          index += 1;
        }
        for (var row = 0; row < Math.max(removed.length, added.length); row += 1) {
          grid.appendChild(createRow(
            row < removed.length ? removed[row] : "",
            row < added.length ? added[row] : "",
            row < removed.length ? "removed" : "",
            row < added.length ? "added" : ""
          ));
        }
      }

      output.replaceChildren(grid);
      output.hidden = false;
      empty.hidden = true;
    }

    function displayComparisons(result) {
      files = result.files;
      comparisons = result.comparisons;
      pairPicker.replaceChildren();
      comparisons.forEach(function (comparison) {
        var option = document.createElement("option");
        option.value = comparison.leftIndex + ":" + comparison.rightIndex;
        option.textContent = (comparison.leftIndex + 1) + ": " +
          files[comparison.leftIndex] + " ↔ " + (comparison.rightIndex + 1) + ": " +
          files[comparison.rightIndex];
        pairPicker.appendChild(option);
      });
      pairPicker.hidden = comparisons.length < 2;
      status.textContent = files.length + " textos/arquivos recebidos. Escolha o par que deseja comparar.";
      renderComparison();
    }

    function updateTextCount() {
      thirdSource.hidden = countPicker.value !== "3";
    }

    if (!context.desktop) {
      openFilesButton.disabled = true;
      compareTextsButton.disabled = true;
      status.textContent = "O comparador está disponível no aplicativo para Windows.";
      return;
    }

    countPicker.addEventListener("change", updateTextCount);
    updateTextCount();
    pairPicker.addEventListener("change", renderComparison);
    openFilesButton.addEventListener("click", function () {
      openFilesButton.disabled = true;
      context.desktop.compareCodeFiles().then(function (result) {
        if (result.canceled) return;
        displayComparisons(result);
      }).catch(function (error) {
        context.showToast("Não foi possível comparar os arquivos: " + error.message);
      }).finally(function () {
        openFilesButton.disabled = false;
      });
    });

    compareTextsButton.addEventListener("click", function () {
      compareTextsButton.disabled = true;
      var count = Number(countPicker.value);
      var filesToCompare = [];
      for (var index = 1; index <= count; index += 1) {
        filesToCompare.push({
          name: document.getElementById("code-compare-name-" + index).value,
          content: document.getElementById("code-compare-text-" + index).value
        });
      }
      context.desktop.compareCodeTexts(filesToCompare).then(displayComparisons).catch(function (error) {
        context.showToast("Não foi possível comparar os textos: " + error.message);
      }).finally(function () {
        compareTextsButton.disabled = false;
      });
    });
  };
}());
