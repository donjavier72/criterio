/**
 * Criterio · sincronización anónima de perfiles con código de lector (Cloudflare Worker + D1).
 * Se despliega solo desde este repositorio (Workers Builds, carpeta servidor/).
 * Enlace D1: DB. Variables en el panel de Cloudflare: TELEGRAM_TOKEN (secreto) y TELEGRAM_CHAT
 * para avisar de cada sugerencia; ORIGENES opcional; CLAVE_ESTADISTICAS (secreto, 12+ caracteres)
 * para consultar el recuento de lectores en ?accion=estadisticas&clave=…. Las sugerencias se leen en la consola de D1:
 * SELECT * FROM opiniones ORDER BY id DESC
 */
const ALFABETO = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; 
const LONGITUD = 4;
const MAX_BYTES = 40000;
const VERSIONES = 15;
const DIAS_CADUCIDAD = 365;
const LIMITES = { total: 600, fallos: 30, altas: 20, opiniones: 5 }; // por hora y conexión
const PATRON = /^[2-9A-HJKMNP-Z]{4,6}$/;

const ESQUEMA = [
"CREATE TABLE IF NOT EXISTS perfiles (codigo TEXT PRIMARY KEY, datos TEXT NOT NULL, rev INTEGER NOT NULL, creado INTEGER NOT NULL, actualizado INTEGER NOT NULL, accedido INTEGER NOT NULL)",
"CREATE TABLE IF NOT EXISTS versiones (id INTEGER PRIMARY KEY AUTOINCREMENT, codigo TEXT NOT NULL, rev INTEGER NOT NULL, datos TEXT NOT NULL, guardado INTEGER NOT NULL)",
"CREATE INDEX IF NOT EXISTS ix_versiones ON versiones (codigo, rev)",
"CREATE TABLE IF NOT EXISTS limites (clave TEXT PRIMARY KEY, n INTEGER NOT NULL, ventana INTEGER NOT NULL)",
"CREATE TABLE IF NOT EXISTS opiniones (id INTEGER PRIMARY KEY AUTOINCREMENT, mensaje TEXT NOT NULL, contacto TEXT, pagina TEXT, recibido INTEGER NOT NULL)",
"CREATE TABLE IF NOT EXISTS ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL)"
];
let esquemaListo = false;

class Respuesta extends Error { constructor(status, body) { super("r"); this.status = status; this.body = body; } }
const fallar = (status, error, extra) => { throw new Respuesta(status, Object.assign({ error }, extra || {})); };
const ahora = () => Math.floor(Date.now() / 1000);

async function sha256(t) {
const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function cuerpo(req, max) {
const raw = await req.text();
if (raw.length > max) fallar(413, "demasiado_grande");
try { const j = JSON.parse(raw); if (j && typeof j === "object" && !Array.isArray(j)) return j; } catch (e) {}
fallar(400, "json_invalido");
}
function datosValidos(d) {
return d && typeof d === "object" && d.p && typeof d.p === "object" && d.p.v === 1 &&
d.p.t && Array.isArray(d.p.t.s) && (d.r === undefined || (typeof d.r === "object" && !Array.isArray(d.r)));
}

async function asegurarEsquema(db) {
if (!esquemaListo) { await db.batch(ESQUEMA.map((s) => db.prepare(s))); esquemaListo = true; }
}

async function telegram(env, texto) {
if (!env.TELEGRAM_TOKEN || !env.TELEGRAM_CHAT) return false;
const r = await fetch("https://api.telegram.org/bot" + env.TELEGRAM_TOKEN + "/sendMessage", {
method: "POST",
headers: { "Content-Type": "application/json" },
body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT, text: texto })
});
return r.ok;
}

// Cifras agregadas de uso (sin datos de ningún lector concreto)
async function cifras(db) {
const t = ahora(), dia = 86400;
const uno = (sql, ...args) => db.prepare(sql).bind(...args).first("n");
return {
activos1: await uno("SELECT COUNT(*) AS n FROM perfiles WHERE accedido >= ?", t - dia),
activos7: await uno("SELECT COUNT(*) AS n FROM perfiles WHERE accedido >= ?", t - 7 * dia),
activos30: await uno("SELECT COUNT(*) AS n FROM perfiles WHERE accedido >= ?", t - 30 * dia),
nuevos: await uno("SELECT COUNT(*) AS n FROM perfiles WHERE creado >= ?", t - dia),
nuevos7: await uno("SELECT COUNT(*) AS n FROM perfiles WHERE creado >= ?", t - 7 * dia),
total: await uno("SELECT COUNT(*) AS n FROM perfiles WHERE creado >= ?", 0),
sugerencias: await uno("SELECT COUNT(*) AS n FROM opiniones WHERE recibido >= ?", t - dia)
};
}

// Resumen diario de uso, enviado por Telegram (programado en wrangler.toml)
async function resumenDiario(env) {
const db = env.DB;
await asegurarEsquema(db);
const { activos1, activos7, activos30, nuevos, total, sugerencias } = await cifras(db);
const salto = String.fromCharCode(10);
const texto = [
"Criterio · últimas 24 horas",
"Lectores activos: " + activos1 + " (7 días: " + activos7 + " · 30 días: " + activos30 + ")",
"Nuevos: " + nuevos + " · Total: " + total,
"Sugerencias: " + sugerencias
].join(salto);
return telegram(env, texto);
}

// Hora y fecha en Madrid, para enviar el resumen a las 7:30 todo el año (Cloudflare programa en UTC).
function madrid(fecha) {
const p = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(fecha);
const v = (t) => (p.find((x) => x.type === t) || {}).value;
return { hora: Number(v("hour")), dia: v("year") + "-" + v("month") + "-" + v("day") };
}

export default {
async scheduled(event, env, ctx) {
const m = madrid(new Date(event.scheduledTime));
// Normal: a las 7:30 de Madrid (una de las dos ejecuciones cae a las 7 en invierno y la otra en verano).
// Excepción puntual: el 4-12-2026 se envía al desplegar, a las 8:25, porque se cambió el horario esa mañana.
if (m.hora === 7 || (m.dia === "2026-12-04" && m.hora === 8)) ctx.waitUntil(resumenDiario(env));
},
async fetch(req, env, ctx) {
const origenes = (env.ORIGENES || "https://donjavier72.github.io").split(",").map((s) => s.trim());
const origen = req.headers.get("Origin") || "";
const cors = {};
if (origenes.includes(origen)) {
Object.assign(cors, { "Access-Control-Allow-Origin": origen, "Vary": "Origin", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" });
}
if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: Object.assign({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, cors) });
try {
return json(200, await manejar(req, env, ctx));
} catch (e) {
if (e instanceof Respuesta) return json(e.status, e.body);
return json(500, { error: "error_interno" });
}
}
};

async function manejar(req, env, ctx) {
const db = env.DB;
if (!db) fallar(500, "sin_base_de_datos");
await asegurarEsquema(db);

const url = new URL(req.url);
const accion = url.searchParams.get("accion") || "";
const codigo = (url.searchParams.get("codigo") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const post = req.method === "POST";

// Límites de uso: resumen de la IP con sal, por hora; se borra a las dos horas.
let sal = await db.prepare("SELECT valor FROM ajustes WHERE clave = 'sal'").first("valor");
if (!sal) { sal = crypto.randomUUID(); await db.prepare("INSERT OR IGNORE INTO ajustes (clave, valor) VALUES ('sal', ?)").bind(sal).run(); }
const ventana = Math.floor(Date.now() / 3600000);
const ip = req.headers.get("CF-Connecting-IP") || "0";
const claveLimite = (tipo) => sha256(sal + "|" + ip + "|" + ventana + "|" + tipo);
async function contar(tipo, max) {
const k = await claveLimite(tipo);
const n = await db.prepare("INSERT INTO limites (clave, n, ventana) VALUES (?, 1, ?) ON CONFLICT(clave) DO UPDATE SET n = n + 1 RETURNING n").bind(k, ventana).first("n");
if (n > max) fallar(429, "demasiadas_peticiones");
}
async function yaExcedido(tipo, max) {
const n = await db.prepare("SELECT n FROM limites WHERE clave = ?").bind(await claveLimite(tipo)).first("n");
return (n || 0) >= max;
}
await contar("total", LIMITES.total);

if (Math.random() < 0.02) {
const limite = ahora() - DIAS_CADUCIDAD * 86400;
await ctxLimpiar(db, ventana, limite);
}

const exigirCodigo = () => { if (!PATRON.test(codigo)) fallar(400, "codigo_invalido"); };
const leer = () => db.prepare("SELECT datos, rev, actualizado FROM perfiles WHERE codigo = ?").bind(codigo).first();
const versionStmts = (c, rev, datos) => [
db.prepare("INSERT INTO versiones (codigo, rev, datos, guardado) VALUES (?, ?, ?, ?)").bind(c, rev, datos, ahora()),
db.prepare("DELETE FROM versiones WHERE codigo = ? AND id NOT IN (SELECT id FROM versiones WHERE codigo = ? ORDER BY rev DESC LIMIT " + VERSIONES + ")").bind(c, c)
];

if (accion === "estado") return { ok: true, servicio: "criterio-sync", version: 1 };

// Recuento de lectores para el responsable: ?accion=estadisticas&clave=… (variable CLAVE_ESTADISTICAS).
// Sin la variable definida, no existe.
if (accion === "estadisticas") {
const clave = url.searchParams.get("clave") || "";
if (!env.CLAVE_ESTADISTICAS || env.CLAVE_ESTADISTICAS.length < 12) fallar(404, "no_existe");
if ((await sha256(clave)) !== (await sha256(env.CLAVE_ESTADISTICAS))) { await contar("fallos", LIMITES.fallos); fallar(403, "clave_incorrecta"); }
return Object.assign({ ok: true, generado: new Date().toISOString() }, await cifras(db));
}

if (accion === "crear" && post) {
await contar("altas", LIMITES.altas);
const c = await cuerpo(req, MAX_BYTES);
if (!datosValidos(c.datos)) fallar(400, "datos_invalidos");
const datos = JSON.stringify(c.datos), t = ahora();
for (let intento = 0; intento < 40; intento++) {
const len = LONGITUD + (intento >= 30 ? 1 : 0);
const r = crypto.getRandomValues(new Uint32Array(len));
const nuevo = [...r].map((x) => ALFABETO[x % ALFABETO.length]).join("");
const ins = await db.prepare("INSERT OR IGNORE INTO perfiles (codigo, datos, rev, creado, actualizado, accedido) VALUES (?, ?, 1, ?, ?, ?)").bind(nuevo, datos, t, t, t).run();
if (ins.meta.changes === 1) {
await db.batch(versionStmts(nuevo, 1, datos));
throw new Respuesta(201, { codigo: nuevo, rev: 1 });
}
}
fallar(503, "sin_codigos_libres");
}

if (accion === "leer") {
exigirCodigo();
if (await yaExcedido("fallos", LIMITES.fallos)) fallar(429, "demasiados_intentos");
const p = await leer();
if (!p) { await contar("fallos", LIMITES.fallos + 1); fallar(404, "no_existe"); }
await db.prepare("UPDATE perfiles SET accedido = ? WHERE codigo = ?").bind(ahora(), codigo).run();
return { codigo, rev: p.rev, actualizado: p.actualizado, datos: JSON.parse(p.datos) };
}

if (accion === "guardar" && post) {
exigirCodigo();
const c = await cuerpo(req, MAX_BYTES);
if (!datosValidos(c.datos) || c.rev === undefined) fallar(400, "datos_invalidos");
const datos = JSON.stringify(c.datos), t = ahora(), rev = Number(c.rev) + 1;
// Actualización condicional: solo si la revisión no ha cambiado (evita pisar cambios de otro dispositivo)
const up = await db.prepare("UPDATE perfiles SET datos = ?, rev = ?, actualizado = ?, accedido = ? WHERE codigo = ? AND rev = ?").bind(datos, rev, t, t, codigo, Number(c.rev)).run();
if (up.meta.changes !== 1) {
const p = await leer();
if (!p) fallar(404, "no_existe");
fallar(409, "conflicto", { rev: p.rev, datos: JSON.parse(p.datos) });
}
await db.batch(versionStmts(codigo, rev, datos));
return { rev };
}

if (accion === "historial") {
exigirCodigo();
if (!(await leer())) fallar(404, "no_existe");
const r = await db.prepare("SELECT rev, guardado FROM versiones WHERE codigo = ? ORDER BY rev DESC").bind(codigo).all();
return { versiones: r.results.map((f) => ({ rev: f.rev, guardado: f.guardado })) };
}

if (accion === "restaurar" && post) {
exigirCodigo();
const c = await cuerpo(req, 1000);
const p = await leer();
if (!p) fallar(404, "no_existe");
const v = await db.prepare("SELECT datos FROM versiones WHERE codigo = ? AND rev = ?").bind(codigo, Number(c.rev)).first("datos");
if (!v) fallar(404, "version_no_existe");
const rev = p.rev + 1, t = ahora();
await db.batch([db.prepare("UPDATE perfiles SET datos = ?, rev = ?, actualizado = ?, accedido = ? WHERE codigo = ?").bind(v, rev, t, t, codigo)].concat(versionStmts(codigo, rev, v)));
return { rev, datos: JSON.parse(v) };
}

if (accion === "borrar" && post) {
exigirCodigo();
await db.batch([db.prepare("DELETE FROM versiones WHERE codigo = ?").bind(codigo), db.prepare("DELETE FROM perfiles WHERE codigo = ?").bind(codigo)]);
return { borrado: true };
}

if (accion === "opinion" && post) {
await contar("opiniones", LIMITES.opiniones);
const c = await cuerpo(req, 8000);
if (c.web) return { ok: true }; // campo trampa para robots
const msg = String(c.mensaje || "").trim(), contacto = String(c.contacto || "").trim();
const OK = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_#=./-";
const pagina = String(c.pagina || "").split("").filter((ch) => OK.includes(ch)).join("").slice(0, 80);
if (msg.length < 3 || msg.length > 2000) fallar(400, "mensaje_invalido");
const at = contacto.indexOf("@");
if (contacto && (contacto.length > 120 || at < 1 || contacto.includes(" ") || contacto.lastIndexOf(".") < at + 2)) fallar(400, "correo_invalido");
await db.prepare("INSERT INTO opiniones (mensaje, contacto, pagina, recibido) VALUES (?, ?, ?, ?)").bind(msg, contacto, pagina, ahora()).run();
try {
await telegram(env, "Criterio: nueva sugerencia" + String.fromCharCode(10, 10) + msg + String.fromCharCode(10, 10) + (contacto ? "Contacto: " + contacto : "Anónima") + (pagina ? " · " + pagina : ""));
} catch (e) {}
return { ok: true };
}

fallar(400, "accion_desconocida");
}

function ctxLimpiar(db, ventana, limite) {
return db.batch([
db.prepare("DELETE FROM limites WHERE ventana < ?").bind(ventana - 2),
db.prepare("DELETE FROM versiones WHERE codigo IN (SELECT codigo FROM perfiles WHERE accedido < ?)").bind(limite),
db.prepare("DELETE FROM perfiles WHERE accedido < ?").bind(limite)
]).catch(() => {});
}
