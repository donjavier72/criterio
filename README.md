# Criterio

Periódico generado automáticamente por inteligencia artificial (Claude, de Anthropic) a partir de fuentes públicas accesibles, **sin redacción ni revisión humana**, que se adapta a los intereses de cada lector.

- `index.html`: la web. Sin servidor ni cuentas: el test inicial, las puntuaciones y los descartes se guardan en el navegador de cada lector. El perfil se puede llevar a otro dispositivo con un enlace o un código QR.
- `taxonomia.json`: secciones y temas válidos.
- `ediciones/`: las ediciones publicadas (`index.json` + un JSON por edición; se guardan las 14 últimas).
- `GENERACION.md`: instrucciones que sigue la tarea programada para escribir cada edición.
- `scripts/publicar.py`: valida una edición y la publica en `ediciones/`.
- `manifest.json`, `sw.js`, `assets/js/pwa.js` y `assets/icons/`: hacen la web instalable como app en el móvil (Android e iPhone) y permiten leer la última edición sin conexión. Si se cambia `sw.js`, hay que subir su `VERSION`.

Tipografías Newsreader y Public Sans (SIL Open Font License), servidas desde el propio sitio. Código QR con [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT).
