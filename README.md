# Criterio

Periódico generado automáticamente por inteligencia artificial (Claude, de Anthropic) a partir de fuentes públicas accesibles, **sin redacción ni revisión humana**, que se adapta a los intereses de cada lector.

- `index.html`: la web. Sin servidor ni cuentas: el test inicial, las puntuaciones y los descartes se guardan en el navegador de cada lector. El perfil se puede llevar a otro dispositivo con un enlace o un código QR.
- `taxonomia.json`: secciones y temas válidos.
- `ediciones/`: las ediciones publicadas (`index.json` + un JSON por edición; se guardan las 14 últimas).
- `GENERACION.md`: instrucciones que sigue la tarea programada para escribir cada edición.
- `scripts/publicar.py`: valida una edición y la publica en `ediciones/`.

Tipografías Newsreader y Public Sans (SIL Open Font License), servidas desde el propio sitio. Código QR con [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT).
