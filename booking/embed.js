(function () {
  var script = document.currentScript;
  if (!script) return;
  var origin = new URL(script.src, location.href).origin;

  function frame(path) {
    var iframe = document.createElement("iframe");
    var join = path.indexOf("?") >= 0 ? "&" : "?";
    iframe.src = origin + path + join + "embed=1";
    iframe.title = "Book a visit";
    iframe.style.width = "100%";
    iframe.style.border = "0";
    iframe.style.minHeight = "640px";
    iframe.style.background = "#fdfaf8";
    iframe.setAttribute("loading", "lazy");
    return iframe;
  }

  document.querySelectorAll(".suite-book-inline").forEach(function (el) {
    var path = el.getAttribute("data-path");
    if (path) el.appendChild(frame(path));
  });

  window.addEventListener("message", function (event) {
    if (!event.data || event.data.type !== "suite-book-height") return;
    var height = Math.max(520, Number(event.data.height) || 640);
    document.querySelectorAll(".suite-book-inline iframe").forEach(function (iframe) {
      if (iframe.contentWindow === event.source) iframe.style.height = height + "px";
    });
  });

  document.querySelectorAll("[data-suite-book-popup]").forEach(function (button) {
    button.addEventListener("click", function () {
      var path = button.getAttribute("data-suite-book-popup");
      if (!path) return;
      var dialog = document.createElement("dialog");
      dialog.setAttribute("aria-label", "Book a visit");
      dialog.style.width = "min(480px, calc(100% - 16px))";
      dialog.style.maxHeight = "92vh";
      dialog.style.border = "0";
      dialog.style.padding = "0";
      dialog.style.borderRadius = "16px";
      var close = document.createElement("button");
      close.type = "button";
      close.textContent = "Close";
      close.style.minHeight = "44px";
      close.style.width = "100%";
      close.addEventListener("click", function () {
        dialog.close();
        dialog.remove();
      });
      var iframe = frame(path);
      iframe.style.height = "78vh";
      dialog.appendChild(close);
      dialog.appendChild(iframe);
      document.body.appendChild(dialog);
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    });
  });
})();
