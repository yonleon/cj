(function () {
  "use strict";

  var TARGET_URL = "https://www.blaircap.org/meet-the-team";

  var target = new URL(TARGET_URL);

  if (
    location.hostname === target.hostname &&
    location.pathname === target.pathname
  ) return;

  location.replace(target.href);
})();
