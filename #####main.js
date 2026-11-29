
(function () {
  "use strict";

  var REFERENCES = [
    {
      url: "https://furnituresultan.com/",
      name: "Furniture Sultan"
    },
    {
      url: "https://www.liputankabarkota.com/",
      name: "Liputan Kabar Kota"
    }
  ];

  function addReferences() {
    if (!document.body) return;

    if (document.getElementById("site-reference-links")) return;

    var section = document.createElement("div");
    section.id = "site-reference-links";

    section.style.cssText = [
      "margin:24px auto",
      "padding:12px 16px",
      "max-width:1100px",
      "text-align:center",
      "font-size:13px",
      "line-height:1.8"
    ].join(";");

    var title = document.createElement("span");
    title.textContent = "Situs Rujukan: ";
    section.appendChild(title);

    REFERENCES.forEach(function (item, index) {
      var link = document.createElement("a");

      link.href = item.url;
      link.textContent = item.name;
      link.setAttribute("target", "_blank");

      section.appendChild(link);

      if (index < REFERENCES.length - 1) {
        section.appendChild(
          document.createTextNode(" | ")
        );
      }
    });

    document.body.appendChild(section);
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      addReferences
    );
  } else {
    addReferences();
  }

})();
