(function () {
  "use strict";

  function parsePages(text) {
    return text.split(/\r?\n/).map(function (line) {
      return line.trim();
    }).filter(function (line) {
      return line && line.charAt(0) !== "#";
    }).map(function (line) {
      var match = line.match(/^File name\s*=\s*"([^"]+)"\s+Title\s*=\s*"([^"]+)"$/i);
      if (!match) return null;
      return { fileName: match[1], title: match[2] };
    }).filter(function (page) {
      return page && /^[A-Za-z0-9_-]+\.html$/i.test(page.fileName) &&
        page.fileName.toLowerCase() !== "index.html";
    });
  }

  function renderPages(pages, container) {
    container.textContent = "";
    if (!pages.length) {
      var empty = document.createElement("p");
      empty.className = "submit-note";
      empty.textContent = "No pages are currently listed.";
      container.appendChild(empty);
      return;
    }

    pages.forEach(function (page) {
      var link = document.createElement("a");
      link.className = "button";
      link.href = "/" + page.fileName;
      link.textContent = page.title;
      container.appendChild(link);
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    var container = document.getElementById("pageLinks");
    if (!container) return;

    fetch("/Pages.txt", { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) throw new Error("Pages list could not be loaded.");
        return response.text();
      })
      .then(function (text) {
        renderPages(parsePages(text), container);
      })
      .catch(function () {
        container.textContent = "";
        var error = document.createElement("p");
        error.className = "submit-note";
        error.textContent = "Pages could not be loaded. Please refresh the page.";
        container.appendChild(error);
      });
  });
})();
