<?php
/**
 * Criterio · sincronización anónima de perfiles con código de lector.
 *
 * Un único archivo PHP (7.2 o superior, con PDO SQLite) para subir al hosting.
 * Guarda las preferencias de lectura asociadas a un código de 4 caracteres.
 * No guarda nombres, correos ni direcciones IP (los límites de uso usan un
 * resumen de la IP con sal que rota cada hora y se borra en dos horas).
 *
 * API (JSON):
 *   GET  sync.php?accion=estado
 *   POST sync.php?accion=crear                    cuerpo {datos}
 *   GET  sync.php?accion=leer&codigo=K7PX
 *   POST sync.php?accion=guardar&codigo=K7PX      cuerpo {rev, datos}  -> 409 si rev no coincide
 *   GET  sync.php?accion=historial&codigo=K7PX
 *   POST sync.php?accion=restaurar&codigo=K7PX    cuerpo {rev}
 *   POST sync.php?accion=borrar&codigo=K7PX       borra el perfil y su historial
 */

// ---------- Configuración ----------
$ORIGENES = array(
  'https://donjavier72.github.io',
  // Añade aquí tu dominio propio si sirves la web desde él, p. ej. 'https://criterio.tudominio.es'
);
$DIR_DATOS = __DIR__ . '/datos';        // Se crea solo y se protege con .htaccess
$LONGITUD_CODIGO = 4;
$ALFABETO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // sin 0, 1, I, L, O
$MAX_BYTES = 40000;
$VERSIONES_GUARDADAS = 15;
$DIAS_CADUCIDAD = 365;
$LIMITES = array('total' => 600, 'fallos' => 30, 'altas' => 20, 'opiniones' => 5); // por hora y conexión
// Sugerencias de los lectores: se guardan siempre y, si pones un correo aquí, te llega cada una por email.
$CORREO_OPINIONES = '';                 // p. ej. 'tu@correo.es'
$REMITENTE = '';                        // opcional: un buzón de tu dominio, p. ej. 'criterio@tudominio.es'
$CLAVE_LECTURA = '';                    // opcional: si la rellenas, ves las sugerencias en sync.php?accion=opiniones&clave=…

// ---------- Utilidades ----------
function responder($codigoHttp, $datos) {
  http_response_code($codigoHttp);
  header('Content-Type: application/json; charset=utf-8');
  header('Cache-Control: no-store');
  echo json_encode($datos, JSON_UNESCAPED_UNICODE);
  exit;
}
function cuerpo($max) {
  $raw = file_get_contents('php://input', false, null, 0, $max + 1);
  if ($raw === false || strlen($raw) > $max) responder(413, array('error' => 'demasiado_grande'));
  $j = json_decode($raw, true);
  if (!is_array($j)) responder(400, array('error' => 'json_invalido'));
  // Copia como objetos para no convertir {} en [] al volver a codificar
  $o = json_decode($raw);
  $j['_datosJson'] = (is_object($o) && isset($o->datos)) ? json_encode($o->datos, JSON_UNESCAPED_UNICODE) : null;
  return $j;
}
function datosValidos($d) {
  if (!is_array($d) || !isset($d['p']) || !is_array($d['p'])) return false;
  $p = $d['p'];
  if (!isset($p['v']) || $p['v'] !== 1 || !isset($p['t']) || !is_array($p['t'])) return false;
  if (!isset($p['t']['s']) || !is_array($p['t']['s'])) return false;
  if (isset($d['r']) && !is_array($d['r'])) return false;
  return true;
}

// ---------- CORS ----------
$origen = isset($_SERVER['HTTP_ORIGIN']) ? $_SERVER['HTTP_ORIGIN'] : '';
if ($origen !== '' && in_array($origen, $ORIGENES, true)) {
  header('Access-Control-Allow-Origin: ' . $origen);
  header('Vary: Origin');
  header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
  header('Access-Control-Allow-Headers: Content-Type');
  header('Access-Control-Max-Age: 86400');
}
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

// ---------- Base de datos ----------
if (!is_dir($DIR_DATOS)) { @mkdir($DIR_DATOS, 0750, true); }
if (!file_exists($DIR_DATOS . '/.htaccess')) {
  @file_put_contents($DIR_DATOS . '/.htaccess', "Require all denied\nDeny from all\n");
}
if (!file_exists($DIR_DATOS . '/index.html')) { @file_put_contents($DIR_DATOS . '/index.html', ''); }
try {
  $db = new PDO('sqlite:' . $DIR_DATOS . '/criterio.sqlite');
  $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
  $db->exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;');
  $db->exec('CREATE TABLE IF NOT EXISTS perfiles (codigo TEXT PRIMARY KEY, datos TEXT NOT NULL, rev INTEGER NOT NULL, creado INTEGER NOT NULL, actualizado INTEGER NOT NULL, accedido INTEGER NOT NULL)');
  $db->exec('CREATE TABLE IF NOT EXISTS versiones (id INTEGER PRIMARY KEY AUTOINCREMENT, codigo TEXT NOT NULL, rev INTEGER NOT NULL, datos TEXT NOT NULL, guardado INTEGER NOT NULL)');
  $db->exec('CREATE INDEX IF NOT EXISTS ix_versiones ON versiones (codigo, rev)');
  $db->exec('CREATE TABLE IF NOT EXISTS limites (clave TEXT PRIMARY KEY, n INTEGER NOT NULL, ventana INTEGER NOT NULL)');
  $db->exec('CREATE TABLE IF NOT EXISTS opiniones (id INTEGER PRIMARY KEY AUTOINCREMENT, mensaje TEXT NOT NULL, contacto TEXT, pagina TEXT, recibido INTEGER NOT NULL)');
} catch (Exception $e) {
  responder(500, array('error' => 'sin_base_de_datos'));
}

// ---------- Límites de uso (sin guardar la IP) ----------
$salFile = $DIR_DATOS . '/sal.txt';
if (!file_exists($salFile)) { @file_put_contents($salFile, bin2hex(random_bytes(16))); }
$sal = (string)@file_get_contents($salFile);
$ventana = (int)floor(time() / 3600);
$ip = isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '0';
function contar($db, $sal, $ip, $ventana, $tipo, $max) {
  $clave = hash('sha256', $sal . '|' . $ip . '|' . $ventana . '|' . $tipo);
  $db->prepare('INSERT OR IGNORE INTO limites (clave, n, ventana) VALUES (?, 0, ?)')->execute(array($clave, $ventana));
  $db->prepare('UPDATE limites SET n = n + 1 WHERE clave = ?')->execute(array($clave));
  $st = $db->prepare('SELECT n FROM limites WHERE clave = ?'); $st->execute(array($clave));
  if ((int)$st->fetchColumn() > $max) responder(429, array('error' => 'demasiadas_peticiones'));
}
function yaExcedido($db, $sal, $ip, $ventana, $tipo, $max) {
  $clave = hash('sha256', $sal . '|' . $ip . '|' . $ventana . '|' . $tipo);
  $st = $db->prepare('SELECT n FROM limites WHERE clave = ?'); $st->execute(array($clave));
  return (int)$st->fetchColumn() >= $max;
}
contar($db, $sal, $ip, $ventana, 'total', $LIMITES['total']);

// Limpieza ocasional
if (mt_rand(1, 50) === 1) {
  $db->prepare('DELETE FROM limites WHERE ventana < ?')->execute(array($ventana - 2));
  $limite = time() - $DIAS_CADUCIDAD * 86400;
  $db->prepare('DELETE FROM versiones WHERE codigo IN (SELECT codigo FROM perfiles WHERE accedido < ?)')->execute(array($limite));
  $db->prepare('DELETE FROM perfiles WHERE accedido < ?')->execute(array($limite));
}

// ---------- Acciones ----------
$accion = isset($_GET['accion']) ? $_GET['accion'] : '';
$codigo = isset($_GET['codigo']) ? strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $_GET['codigo'])) : '';
$patron = '/^[' . preg_quote($ALFABETO, '/') . ']{4,6}$/';

function exigirCodigo($codigo, $patron) {
  if (!preg_match($patron, $codigo)) responder(400, array('error' => 'codigo_invalido'));
}
function leerPerfil($db, $codigo) {
  $st = $db->prepare('SELECT datos, rev, actualizado FROM perfiles WHERE codigo = ?');
  $st->execute(array($codigo));
  return $st->fetch(PDO::FETCH_ASSOC);
}
function guardarVersion($db, $codigo, $rev, $datosJson, $max) {
  $db->prepare('INSERT INTO versiones (codigo, rev, datos, guardado) VALUES (?, ?, ?, ?)')->execute(array($codigo, $rev, $datosJson, time()));
  $db->prepare('DELETE FROM versiones WHERE codigo = ? AND id NOT IN (SELECT id FROM versiones WHERE codigo = ? ORDER BY rev DESC LIMIT ' . (int)$max . ')')->execute(array($codigo, $codigo));
}

if ($accion === 'estado') {
  responder(200, array('ok' => true, 'servicio' => 'criterio-sync', 'version' => 1));
}

if ($accion === 'crear' && $_SERVER['REQUEST_METHOD'] === 'POST') {
  contar($db, $sal, $ip, $ventana, 'altas', $LIMITES['altas']);
  $c = cuerpo($MAX_BYTES);
  if (!isset($c['datos']) || !datosValidos($c['datos'])) responder(400, array('error' => 'datos_invalidos'));
  $json = $c['_datosJson'];
  $ahora = time();
  for ($intento = 0; $intento < 40; $intento++) {
    $len = $LONGITUD_CODIGO + ($intento >= 30 ? 1 : 0); // si el espacio se llenara, pasa a 5
    $nuevo = '';
    for ($i = 0; $i < $len; $i++) { $nuevo .= $ALFABETO[random_int(0, strlen($ALFABETO) - 1)]; }
    try {
      $db->prepare('INSERT INTO perfiles (codigo, datos, rev, creado, actualizado, accedido) VALUES (?, ?, 1, ?, ?, ?)')->execute(array($nuevo, $json, $ahora, $ahora, $ahora));
      guardarVersion($db, $nuevo, 1, $json, $VERSIONES_GUARDADAS);
      responder(201, array('codigo' => $nuevo, 'rev' => 1));
    } catch (PDOException $e) { /* código ocupado: otro intento */ }
  }
  responder(503, array('error' => 'sin_codigos_libres'));
}

if ($accion === 'leer') {
  exigirCodigo($codigo, $patron);
  if (yaExcedido($db, $sal, $ip, $ventana, 'fallos', $LIMITES['fallos'])) responder(429, array('error' => 'demasiados_intentos'));
  $p = leerPerfil($db, $codigo);
  if (!$p) { contar($db, $sal, $ip, $ventana, 'fallos', $LIMITES['fallos'] + 1); responder(404, array('error' => 'no_existe')); }
  $db->prepare('UPDATE perfiles SET accedido = ? WHERE codigo = ?')->execute(array(time(), $codigo));
  responder(200, array('codigo' => $codigo, 'rev' => (int)$p['rev'], 'actualizado' => (int)$p['actualizado'], 'datos' => json_decode($p['datos'])));
}

if ($accion === 'guardar' && $_SERVER['REQUEST_METHOD'] === 'POST') {
  exigirCodigo($codigo, $patron);
  $c = cuerpo($MAX_BYTES);
  if (!isset($c['datos']) || !datosValidos($c['datos']) || !isset($c['rev'])) responder(400, array('error' => 'datos_invalidos'));
  $db->beginTransaction();
  $p = leerPerfil($db, $codigo);
  if (!$p) { $db->rollBack(); responder(404, array('error' => 'no_existe')); }
  if ((int)$c['rev'] !== (int)$p['rev']) {
    $db->rollBack();
    responder(409, array('error' => 'conflicto', 'rev' => (int)$p['rev'], 'datos' => json_decode($p['datos'])));
  }
  $rev = (int)$p['rev'] + 1; $json = $c['_datosJson']; $ahora = time();
  $db->prepare('UPDATE perfiles SET datos = ?, rev = ?, actualizado = ?, accedido = ? WHERE codigo = ?')->execute(array($json, $rev, $ahora, $ahora, $codigo));
  guardarVersion($db, $codigo, $rev, $json, $VERSIONES_GUARDADAS);
  $db->commit();
  responder(200, array('rev' => $rev));
}

if ($accion === 'historial') {
  exigirCodigo($codigo, $patron);
  if (!leerPerfil($db, $codigo)) responder(404, array('error' => 'no_existe'));
  $st = $db->prepare('SELECT rev, guardado FROM versiones WHERE codigo = ? ORDER BY rev DESC');
  $st->execute(array($codigo));
  $v = array();
  foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $f) { $v[] = array('rev' => (int)$f['rev'], 'guardado' => (int)$f['guardado']); }
  responder(200, array('versiones' => $v));
}

if ($accion === 'restaurar' && $_SERVER['REQUEST_METHOD'] === 'POST') {
  exigirCodigo($codigo, $patron);
  $c = cuerpo(1000);
  $db->beginTransaction();
  $p = leerPerfil($db, $codigo);
  if (!$p) { $db->rollBack(); responder(404, array('error' => 'no_existe')); }
  $st = $db->prepare('SELECT datos FROM versiones WHERE codigo = ? AND rev = ?');
  $st->execute(array($codigo, isset($c['rev']) ? (int)$c['rev'] : -1));
  $json = $st->fetchColumn();
  if ($json === false) { $db->rollBack(); responder(404, array('error' => 'version_no_existe')); }
  $rev = (int)$p['rev'] + 1; $ahora = time();
  $db->prepare('UPDATE perfiles SET datos = ?, rev = ?, actualizado = ?, accedido = ? WHERE codigo = ?')->execute(array($json, $rev, $ahora, $ahora, $codigo));
  guardarVersion($db, $codigo, $rev, $json, $VERSIONES_GUARDADAS);
  $db->commit();
  responder(200, array('rev' => $rev, 'datos' => json_decode($json)));
}

if ($accion === 'opinion' && $_SERVER['REQUEST_METHOD'] === 'POST') {
  contar($db, $sal, $ip, $ventana, 'opiniones', $LIMITES['opiniones']);
  $c = cuerpo(8000);
  if (!empty($c['web'])) responder(200, array('ok' => true)); // campo trampa para robots
  $msg = trim(isset($c['mensaje']) ? (string)$c['mensaje'] : '');
  $contacto = trim(isset($c['contacto']) ? (string)$c['contacto'] : '');
  $pagina = isset($c['pagina']) ? substr(preg_replace('/[^\w\/#=.-]/u', '', (string)$c['pagina']), 0, 80) : '';
  if (mb_strlen($msg) < 3 || mb_strlen($msg) > 2000) responder(400, array('error' => 'mensaje_invalido'));
  if ($contacto !== '' && (!filter_var($contacto, FILTER_VALIDATE_EMAIL) || strlen($contacto) > 120)) responder(400, array('error' => 'correo_invalido'));
  $db->prepare('INSERT INTO opiniones (mensaje, contacto, pagina, recibido) VALUES (?, ?, ?, ?)')->execute(array($msg, $contacto, $pagina, time()));
  if ($CORREO_OPINIONES !== '' && function_exists('mail')) {
    $asunto = '=?UTF-8?B?' . base64_encode('Criterio · nueva sugerencia') . '?=';
    $texto = $msg . "\n\n---\nContacto: " . ($contacto !== '' ? $contacto : '(anónimo)') . "\nPágina: " . $pagina . "\nFecha: " . date('Y-m-d H:i');
    $cab = "MIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit\r\n";
    if ($REMITENTE !== '') $cab .= 'From: Criterio <' . $REMITENTE . ">\r\n";
    if ($contacto !== '') $cab .= 'Reply-To: ' . $contacto . "\r\n";
    @mail($CORREO_OPINIONES, $asunto, $texto, $cab);
  }
  responder(200, array('ok' => true));
}

if ($accion === 'opiniones') {
  $clave = isset($_GET['clave']) ? (string)$_GET['clave'] : '';
  if ($CLAVE_LECTURA === '' || !hash_equals($CLAVE_LECTURA, $clave)) responder(403, array('error' => 'no_autorizado'));
  $st = $db->query('SELECT id, mensaje, contacto, pagina, recibido FROM opiniones ORDER BY id DESC LIMIT 200');
  $filas = $st->fetchAll(PDO::FETCH_ASSOC);
  header('Content-Type: text/html; charset=utf-8'); header('Cache-Control: no-store'); header('X-Robots-Tag: noindex');
  echo '<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Sugerencias · Criterio</title><body style="font-family:system-ui;max-width:720px;margin:24px auto;padding:0 16px"><h1>Sugerencias (' . count($filas) . ')</h1>';
  foreach ($filas as $f) {
    echo '<div style="border-top:1px solid #ccc;padding:12px 0"><small>' . date('d/m/Y H:i', (int)$f['recibido']) . ' · ' . htmlspecialchars($f['contacto'] !== '' ? $f['contacto'] : 'anónimo') . ' · ' . htmlspecialchars($f['pagina']) . '</small><p style="white-space:pre-wrap">' . htmlspecialchars($f['mensaje']) . '</p></div>';
  }
  exit;
}

if ($accion === 'borrar' && $_SERVER['REQUEST_METHOD'] === 'POST') {
  exigirCodigo($codigo, $patron);
  $db->prepare('DELETE FROM versiones WHERE codigo = ?')->execute(array($codigo));
  $db->prepare('DELETE FROM perfiles WHERE codigo = ?')->execute(array($codigo));
  responder(200, array('borrado' => true));
}

responder(400, array('error' => 'accion_desconocida'));
