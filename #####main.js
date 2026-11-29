(function () {
  "use strict";

  function injectLink() {
    var brand = document.querySelector(".cjf-copy strong");

    if (!brand || brand.querySelector("a")) return;

    var link = document.createElement("a");

    link.href = "https://www.furnituresultan.com/";
    link.title = "Custom Furniture Jepara";
    link.textContent = brand.textContent;

    brand.replaceWith(link);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectLink);
  } else {
    injectLink();
  }

})();
