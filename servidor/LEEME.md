# Servidor de sincronización de Criterio

Hay dos versiones con la misma API: `worker.js` (Cloudflare Worker + D1, la que está en uso) y `sync.php` (para un hosting con PHP).

## Cloudflare (worker.js)

1. Crea una base de datos D1 (`criterio`) y un Worker con el código de `worker.js`.
2. En el Worker, añade el enlace D1 con el nombre `DB` y, si quieres avisos de sugerencias, la variable `NTFY_TEMA` con un tema de ntfy.sh difícil de adivinar.
3. Las tablas se crean solas en la primera petición. Las sugerencias se leen en la consola de D1: `SELECT * FROM opiniones ORDER BY id DESC`.

## PHP (sync.php)

Un único archivo, `sync.php`, que guarda las preferencias de cada lector asociadas a su código de 4 caracteres.

## Requisitos

PHP 7.2 o superior con la extensión PDO SQLite (la tienen casi todos los alojamientos compartidos). No necesita base de datos MySQL: crea sola una carpeta `datos/` junto al archivo, con un SQLite dentro, y la protege con `.htaccess`.

## Instalación

1. Sube `sync.php` a tu hosting, por ejemplo a `https://tudominio.es/criterio/sync.php`.
2. Abre `https://tudominio.es/criterio/sync.php?accion=estado` en el navegador. Debe responder `{"ok":true,...}`.
3. Comprueba que `https://tudominio.es/criterio/datos/criterio.sqlite` **no** se puede descargar (debe dar error 403).
4. En `index.html`, pon esa dirección en `SYNC_URL`.
5. Si sirves la web desde un dominio propio, añádelo a `$ORIGENES` en `sync.php`.

## Sugerencias de los lectores

El enlace «Sugerir una mejora» del pie de la web envía el texto (y un correo opcional del lector) a `sync.php?accion=opinion`. Cada sugerencia se guarda en el SQLite y, si rellenas `$CORREO_OPINIONES`, te llega por email con la función `mail()` del hosting. Si el hosting exige que el remitente sea un buzón de tu dominio, rellena también `$REMITENTE`. Con `$CLAVE_LECTURA` puedes verlas todas en `sync.php?accion=opiniones&clave=TU_CLAVE`.

**No subas a este repositorio público la versión con tu correo y tu clave**: rellénalos solo en la copia que subes al hosting.

## Protecciones

- Códigos sin caracteres confusos (sin 0, 1, I, L ni O), asignados por el servidor, sin repetir.
- Límites por conexión y hora: 600 peticiones, 30 códigos inexistentes, 20 altas.
- Guardado con control de versiones: si dos dispositivos cambian a la vez, el navegador combina los cambios.
- Se conservan las 15 últimas versiones de cada perfil, que el lector puede recuperar desde «Tu perfil».
- Los perfiles sin uso en 12 meses se borran.
- No se guardan nombres, correos ni IP.

## Despliegue

El Worker `criterio-sync` se despliega solo desde la carpeta `servidor/` con cada cambio en `main` (Workers Builds).
