(function () {
  "use strict";

  window.MeuEspacoFeatures = window.MeuEspacoFeatures || {};
  window.MeuEspacoFeatures.tasks = function (context) {
    var taskList = document.getElementById("task-list");
    var tasks = Array.isArray(context.state.tasks) ? context.state.tasks : [];

    function saveTasks() {
      context.state.tasks = tasks;
      context.saveState();
    }

    function renderTasks() {
      taskList.replaceChildren();
      if (!tasks.length) {
        var empty = document.createElement("div");
        empty.className = "empty-tasks";
        empty.textContent = "Tudo livre por aqui. Adicione uma tarefa!";
        taskList.appendChild(empty);
        return;
      }
      tasks.forEach(function (task, index) {
        var row = document.createElement("label");
        row.className = "task-row" + (task.done ? " done" : "");
        var checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = Boolean(task.done);
        checkbox.setAttribute("aria-label", "Concluir " + task.text);
        checkbox.addEventListener("change", function () {
          tasks[index].done = checkbox.checked;
          saveTasks();
          renderTasks();
        });
        var text = document.createElement("span");
        text.className = "task-text";
        text.textContent = task.text;
        var remove = document.createElement("button");
        remove.className = "task-delete";
        remove.type = "button";
        remove.textContent = "×";
        remove.setAttribute("aria-label", "Excluir " + task.text);
        remove.addEventListener("click", function (event) {
          event.preventDefault();
          tasks.splice(index, 1);
          saveTasks();
          renderTasks();
        });
        row.append(checkbox, text, remove);
        taskList.appendChild(row);
      });
    }

    renderTasks();
    document.getElementById("task-form").addEventListener("submit", function (event) {
      event.preventDefault();
      var input = document.getElementById("task-input");
      var text = input.value.trim();
      if (!text) {
        input.focus();
        return;
      }
      tasks.push({ text: text, done: false });
      input.value = "";
      saveTasks();
      renderTasks();
    });

    context.onStorage(function () {
      tasks = Array.isArray(context.state.tasks) ? context.state.tasks : [];
      renderTasks();
    });
  };
}());
