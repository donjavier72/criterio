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

  var ua = navigator.userAgent;
  var ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA|Instagram|FBAN|FBAV/.test(ua);

  // En iPhone la app instalada no comparte datos con Safari. Para que herede el código de lector,
  // se lleva en la dirección (?c=CÓDIGO), tanto en la página como en el manifest: según la versión de iOS
  // se usa una u otra al «Añadir a pantalla de inicio». En Android no hace falta: comparten datos.
  if (ios) {
    var puesto = null;
    var ponerCodigo = function () {
      var code = null;
      try { var s = JSON.parse(localStorage.getItem("criterio.sync.v1") || "null"); code = s && s.code; } catch (e) {}
      if (!code) {
        // Sin código propio: no conservar el de un enlace ajeno, para no instalar con el perfil de otro.
        if (/[?&]c=/.test(location.search)) history.replaceState(history.state, "", location.pathname + location.hash);
        return;
      }
      if (code === puesto) return;
      puesto = code;
      var q = "?c=" + encodeURIComponent(code);
      if (location.search !== q) history.replaceState(history.state, "", location.pathname + q + location.hash);
      var link = document.querySelector('link[rel="manifest"]');
      if (link) {
        fetch("manifest.json").then(function (r) { return r.json(); }).then(function (m) {
          var base = new URL("./", location.href).href;
          m.start_url = base + q; m.id = base; m.scope = base;
          m.icons.forEach(function (i) { i.src = new URL(i.src, base).href; });
          link.href = "data:application/manifest+json;charset=utf-8," + encodeURIComponent(JSON.stringify(m));
        }).catch(function () {});
      }
    };
    ponerCodigo();
    window.addEventListener("hashchange", ponerCodigo);
    setInterval(ponerCodigo, 4000);
  }

  function cerradoReciente() {
    try { var t = +localStorage.getItem(KEY); return t && Date.now() - t < 30 * 86400000; } catch (e) { return false; }
  }
  function marcarCerrado() { try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {} }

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

  var aviso = null;
  function quitar() { if (aviso) { aviso.remove(); aviso = null; } }
  function mostrar(html, conBoton, alInstalar) {
    quitar();
    var d = document.createElement("div");
    d.className = "instalar";
    d.setAttribute("role", "dialog");
    d.setAttribute("aria-label", "Instalar Criterio");
    d.innerHTML = '<img src="assets/icons/icon-192.png" alt=""><p>' + html + "</p>" +
      (conBoton ? '<button class="btn" type="button">Instalar</button>' : "") +
      '<button class="x" type="button" aria-label="Cerrar">×</button>';
    d.querySelector(".x").onclick = function () { marcarCerrado(); quitar(); };
    if (conBoton) d.querySelector(".btn").onclick = function () { quitar(); alInstalar(); };
    document.body.appendChild(d);
    aviso = d;
  }

  var compartir = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M6 11v9h12v-9"/></svg>';
  var evento = null; // aviso nativo de instalación (Android, Chrome, Edge)

  function instalarNativo() {
    var e = evento; evento = null;
    e.prompt();
    e.userChoice.then(function (r) { if (r.outcome !== "accepted") marcarCerrado(); });
  }
  // Muestra el aviso adecuado para este navegador. Lo usan el aviso automático y el enlace del pie.
  function ofrecer(desdeEnlace) {
    if (evento) return mostrar("<b>Instala Criterio</b> en tu móvil y ábrelo como una app más.", true, instalarNativo);
    if (ios && safari) return mostrar("<b>Instala Criterio</b>: toca " + compartir + " Compartir y luego «Añadir a pantalla de inicio».", false);
    if (ios) return mostrar("<b>Instala Criterio</b>: abre esta página en <b>Safari</b>, toca " + compartir + " Compartir y luego «Añadir a pantalla de inicio».", false);
    if (desdeEnlace) mostrar("<b>Instala Criterio</b>: en el menú del navegador (⋮), elige «Instalar app» o «Añadir a pantalla de inicio».", false);
  }

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    evento = e;
    if (!cerradoReciente()) ofrecer(false);
  });
  window.addEventListener("appinstalled", function () { evento = null; quitar(); var l = document.getElementById("instlink"); if (l) l.hidden = true; });

  // Enlace permanente «Instalar como app» en el pie, por si el lector cerró el aviso
  function enlazar() {
    var l = document.getElementById("instlink");
    if (!l) return;
    l.hidden = false;
    l.addEventListener("click", function (ev) { ev.preventDefault(); ev.stopPropagation(); ofrecer(true); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", enlazar); else enlazar();

  // iPhone y iPad en Safari no tienen aviso propio: se muestra el nuestro
  if (ios && safari && !cerradoReciente()) setTimeout(function () { if (!aviso) ofrecer(false); }, 1500);
})();
