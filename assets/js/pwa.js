// Criterio como app: registra el service worker y ofrece instalarla.
// - Android/Chrome: botón «Instalar» con el aviso nativo del navegador.
// - iPhone/iPad (Safari): explica cómo añadirla a la pantalla de inicio.
// Si el lector cierra el aviso, no se vuelve a mostrar en 30 días.
(function () {
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    });
  }

  var KEY = "criterio.instalar.cerrado";
  var standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  if (standalone) return;

  function cerradoReciente() {
    try { var t = +localStorage.getItem(KEY); return t && Date.now() - t < 30 * 86400000; } catch (e) { return false; }
  }
  function marcarCerrado() { try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {} }
  if (cerradoReciente()) return;

  var css = document.createElement("style");
  css.textContent =
    ".instalar{position:fixed; left:12px; right:12px; bottom:calc(12px + env(safe-area-inset-bottom)); max-width:460px; margin:0 auto; z-index:15;" +
    " display:flex; gap:12px; align-items:center; background:var(--surface); color:var(--ink); border:1px solid var(--rule); border-radius:12px;" +
    " padding:12px 12px 12px 14px; box-shadow:0 6px 24px rgba(0,0,0,.18); font-family:var(--body); font-size:14px; line-height:1.4}" +
    ".instalar img{flex:none; width:40px; height:40px; border-radius:9px}" +
    ".instalar p{margin:0; flex:1}" +
    ".instalar b{font-weight:700}" +
    ".instalar .x{flex:none; background:none; border:0; color:var(--muted); font-size:22px; line-height:1; padding:4px 6px; cursor:pointer}" +
    ".instalar .btn{padding:8px 14px; font-size:14px}" +
    ".instalar svg{width:16px; height:16px; vertical-align:-3px}";
  document.head.appendChild(css);

  function mostrar(html, conBoton, alInstalar) {
    var d = document.createElement("div");
    d.className = "instalar";
    d.setAttribute("role", "dialog");
    d.setAttribute("aria-label", "Instalar Criterio");
    d.innerHTML = '<img src="assets/icons/icon-192.png" alt=""><p>' + html + "</p>" +
      (conBoton ? '<button class="btn" type="button">Instalar</button>' : "") +
      '<button class="x" type="button" aria-label="Cerrar">×</button>';
    d.querySelector(".x").onclick = function () { marcarCerrado(); d.remove(); };
    if (conBoton) d.querySelector(".btn").onclick = function () { d.remove(); alInstalar(); };
    document.body.appendChild(d);
    return d;
  }

  // Android, Chrome y Edge
  var aviso = null;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    if (aviso) return;
    aviso = mostrar("<b>Instala Criterio</b> en tu móvil y ábrelo como una app más.", true, function () {
      e.prompt();
      e.userChoice.then(function (r) { if (r.outcome !== "accepted") marcarCerrado(); });
    });
  });
  window.addEventListener("appinstalled", function () { if (aviso) aviso.remove(); });

  // iPhone y iPad en Safari (no tienen aviso propio)
  var ua = navigator.userAgent;
  var ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA|Instagram|FBAN|FBAV/.test(ua);
  if (ios && safari) {
    var compartir = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M6 11v9h12v-9"/></svg>';
    setTimeout(function () {
      mostrar("<b>Instala Criterio</b>: toca " + compartir + " Compartir y luego «Añadir a pantalla de inicio».", false);
    }, 1500);
  }
})();
