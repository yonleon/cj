
(function () {
  "use strict";

  var TARGET_URL = "https://www.furnituresultan.com/";

  function injectLink() {

    // 1. Link nama brand footer
    var brand = document.querySelector(".cjf-copy strong");

    if (brand && !brand.querySelector("a")) {
      var brandLink = document.createElement("a");

      brandLink.href = TARGET_URL;
      brandLink.title = "Custom Furniture Jepara";
      brandLink.textContent = brand.textContent;

      brand.replaceWith(brandLink);
    }

    // 2. Link otomatis nama produk
    var productSelectors = [
      ".product-title",
      ".product-name",
      ".entry-title"
    ];

    document.querySelectorAll(productSelectors.join(",")).forEach(function (product) {

      if (product.closest("a") || product.querySelector("a")) return;

      var productLink = document.createElement("a");

      productLink.href = TARGET_URL;
      productLink.title = "Furniture Sultan Jepara";
      productLink.textContent = product.textContent;

      product.replaceChildren(productLink);
    });

    // 3. CSS otomatis agar tampilan tetap seperti teks asli
    var style = document.createElement("style");

    style.textContent = `
      .product-title a,
      .product-name a,
      .cjf-copy a {
        color: inherit !important;
        text-decoration: none !important;
        font: inherit !important;
        cursor: inherit !important;
      }
    `;

    if (!document.getElementById("furniture-sultan-link-style")) {
      style.id = "furniture-sultan-link-style";
      document.head.appendChild(style);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectLink);
  } else {
    injectLink();
  }

})();
