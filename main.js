
(function () {
  "use strict";

  var TARGET_URL = "https://www.furnituresultan.com/";
  var STYLE_ID = "fs-link-style";

  function addStyle() {
    if (document.getElementById(STYLE_ID)) return;

    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      .fs-auto-link {
        color: inherit !important;
        font: inherit !important;
        text-decoration: none !important;
        cursor: pointer;
      }

      .fs-auto-link:hover,
      .fs-auto-link:focus {
        color: inherit !important;
        text-decoration: none !important;
      }
    `;

    document.head.appendChild(style);
  }

  function makeLink(element) {
    if (!element || element.closest("a")) return;

    var link = document.createElement("a");
    link.href = TARGET_URL;
    link.className = "fs-auto-link";
    link.setAttribute("aria-label", "Kunjungi Furniture Sultan");

    while (element.firstChild) {
      link.appendChild(element.firstChild);
    }

    element.appendChild(link);
  }

  function injectLinks() {
    addStyle();

    // Judul utama artikel atau produk
    document.querySelectorAll(".entry-title").forEach(makeLink);

    // Judul produk pada kartu katalog
    document.querySelectorAll(".item-title").forEach(makeLink);

    // Brand pada bagian copyright footer
    document.querySelectorAll(".cjf-copy strong").forEach(makeLink);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectLinks);
  } else {
    injectLinks();
  }
})();
