// Registra el service worker de la web construida. Un fallo nunca debe romper la página.
(function () {
  "use strict";
  try {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const actual = document.currentScript;
    if (!actual || !actual.src) return;
    const url = new URL("sw.js", actual.src);
    const scope = new URL("./", url);
    navigator.serviceWorker.register(url.href, { scope: scope.href, updateViaCache: "none" }).catch(function () {});
  } catch (error) {}
})();
