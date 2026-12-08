#!/usr/bin/env python3
"""Valida una edición de Criterio y la publica en ediciones/.

Uso: python3 scripts/publicar.py ruta/a/edicion.json
     python3 scripts/publicar.py --comprobar ruta/a/edicion.json   (solo informa, no publica)
     python3 scripts/publicar.py --paginas                         (solo regenera n/)

- Comprueba el formato contra taxonomia.json.
- Exige al menos 2 fuentes https de dominios distintos por noticia.
- Copia la edición a ediciones/<id>.json, actualiza ediciones/index.json
  y borra las ediciones que quedan fuera de las MAX_EDICIONES más recientes.
- Genera n/<id>.html por noticia: una página mínima con el titular y la entradilla
  (para la vista previa al compartir en WhatsApp, redes…) que redirige a la web.
Sale con código 1 y la lista de errores si algo no cuadra.
"""
import json
import re
import sys
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
EDICIONES = ROOT / "ediciones"
PAGINAS = ROOT / "n"
SITIO = "https://donjavier72.github.io/criterio/"
MAX_EDICIONES = 14
ID_RE = re.compile(r"^[a-z0-9-]+$")


def dominio(url):
    host = (urlparse(url).hostname or "").lower()
    partes = host.split(".")
    return ".".join(partes[-2:]) if len(partes) >= 2 else host


def validar(ed, tax):
    errores = []
    secciones = {s["id"] for s in tax["sections"]}
    temas = {t["id"] for t in tax["topics"]}
    for campo in ("id", "date", "slot", "label", "createdAt", "intro", "items"):
        if campo not in ed:
            errores.append(f"Falta el campo de edición «{campo}»")
    if errores:
        return errores
    if not ID_RE.match(ed["id"]):
        errores.append("El id de la edición solo admite minúsculas, números y guiones")
    if ed["slot"] not in ("manana", "mediodia", "tarde", "especial"):
        errores.append("slot debe ser manana, mediodia, tarde o especial")
    try:
        datetime.fromisoformat(ed["createdAt"].replace("Z", "+00:00"))
    except Exception:
        errores.append("createdAt no es una fecha ISO válida")
    items = ed["items"]
    if not isinstance(items, list) or not (25 <= len(items) <= 40):
        errores.append(f"La edición debe tener entre 25 y 40 noticias (tiene {len(items) if isinstance(items, list) else '?'})")
        if not isinstance(items, list):
            return errores
    # Amplitud: todas las secciones con al menos 1 noticia y las principales con al menos 2
    if isinstance(items, list):
        cuenta = {}
        for it in items:
            if isinstance(it, dict):
                cuenta[it.get("section")] = cuenta.get(it.get("section"), 0) + 1
        for sec in secciones:
            if cuenta.get(sec, 0) < 1:
                errores.append(f"Falta al menos una noticia de la sección «{sec}»")
        for sec in ("espana", "internacional", "economia", "tecnologia", "deportes", "madrid"):
            if sec in secciones and cuenta.get(sec, 0) < 2:
                errores.append(f"La sección «{sec}» necesita al menos 2 noticias (tiene {cuenta.get(sec, 0)})")
    vistos = set()
    for n, it in enumerate(items, 1):
        p = f"Noticia {n} ({it.get('id', 'sin id')})"
        for campo in ("id", "section", "tags", "title", "summary", "body", "keyPoints", "sources", "scope", "importance"):
            if campo not in it:
                errores.append(f"{p}: falta «{campo}»")
        if any(c not in it for c in ("id", "section", "tags", "sources", "body")):
            continue
        if not ID_RE.match(str(it["id"])):
            errores.append(f"{p}: id con caracteres no válidos")
        if it["id"] in vistos:
            errores.append(f"{p}: id repetido")
        vistos.add(it["id"])
        if it["section"] not in secciones:
            errores.append(f"{p}: sección desconocida «{it['section']}»")
        if not isinstance(it["tags"], list) or not it["tags"]:
            errores.append(f"{p}: tags debe ser una lista no vacía")
        else:
            for t in it["tags"]:
                if t not in temas:
                    errores.append(f"{p}: tema desconocido «{t}» (usa solo los de taxonomia.json)")
        if it.get("scope") not in ("espana", "internacional", "madrid"):
            errores.append(f"{p}: scope debe ser espana, internacional o madrid")
        if not isinstance(it.get("importance"), int) or not 1 <= it["importance"] <= 5:
            errores.append(f"{p}: importance debe ser un entero de 1 a 5")
        if not isinstance(it["body"], list) or not (2 <= len(it["body"]) <= 6):
            errores.append(f"{p}: body debe tener entre 2 y 6 párrafos")
        fuentes = it["sources"] if isinstance(it["sources"], list) else []
        urls = [s.get("url", "") for s in fuentes if isinstance(s, dict)]
        if any(not u.startswith("https://") for u in urls):
            errores.append(f"{p}: todas las fuentes deben ser URL https")
        if len({dominio(u) for u in urls if u}) < 2:
            errores.append(f"{p}: necesita al menos 2 fuentes de medios distintos")
        if len(str(it.get("title", ""))) > 140:
            errores.append(f"{p}: título demasiado largo")
    errores += equilibrio(items)
    errores += contraste(items)
    return errores


def recuento(items):
    """Citas por medio (sin fuentes oficiales) y por línea editorial."""
    from collections import Counter
    medios, bloques = Counter(), Counter()
    f = ROOT / "fuentes.json"
    if not f.exists():
        return medios, bloques
    datos = json.loads(f.read_text(encoding="utf-8"))
    lineas = datos.get("lineas_editoriales", {})
    oficiales = {d.split("/")[0] for d in datos.get("funcionan", {}).get("oficiales", [])}
    bloque_de = {d: b for b, ds in lineas.items() for d in ds}
    for it in items:
        for s in it.get("sources", []) if isinstance(it.get("sources"), list) else []:
            d = dominio(s.get("url", "")) if isinstance(s, dict) else ""
            if not d or any(d == o or o.endswith("." + d) or d.endswith(o) for o in oficiales) or d.endswith(".gob.es") or d.endswith("europa.eu"):
                continue
            medios[d] += 1
            if d in bloque_de:
                bloques[bloque_de[d]] += 1
    return medios, bloques


TEMAS_CONTRASTE = {"politica-nacional", "elecciones", "tribunales", "vivienda", "educacion", "sanidad",
                   "madrid-ciudad", "madrid-planes", "madrid-transporte"}
SECCIONES_CABECERA = {"espana", "internacional", "madrid", "sociedad"}


def contraste(items):
    """Contraste por noticia: en temas políticos o disputados (con importance 3 o más) y en las
    noticias de cabecera (importance 4-5) de España, Internacional, Madrid y Sociedad hace falta
    al menos una fuente progresista y una conservadora, o una fuente oficial. Si no se consigue,
    la noticia baja a importance 2 o se descarta."""
    f = ROOT / "fuentes.json"
    if not f.exists():
        return []
    datos = json.loads(f.read_text(encoding="utf-8"))
    bloque_de = {d: b for b, ds in datos.get("lineas_editoriales", {}).items() for d in ds}
    oficiales = {d.split("/")[0].split(" ")[0] for d in datos.get("funcionan", {}).get("oficiales", [])}
    errores = []
    for i, it in enumerate(items):
        imp = it.get("importance", 1)
        if not isinstance(imp, int):
            continue
        disputado = bool(TEMAS_CONTRASTE & set(it.get("tags", []))) and imp >= 3
        cabecera = imp >= 4 and it.get("section") in SECCIONES_CABECERA
        if not (disputado or cabecera):
            continue
        bloques, oficial = set(), False
        for s in it.get("sources", []):
            d = dominio(s.get("url", "")) if isinstance(s, dict) else ""
            if any(d == o or d.endswith("." + o) for o in oficiales) or d.endswith(".gob.es") or d.endswith("europa.eu"):
                oficial = True
            if d in bloque_de:
                bloques.add(bloque_de[d])
        if not oficial and not {"progresista", "conservadora"} <= bloques:
            errores.append(f"{it.get('id', i)}: sin contraste (fuentes de {', '.join(sorted(bloques)) or 'ninguna línea'} y sin fuente oficial). "
                           "Añade una fuente del bloque que falta u oficial, o baja importance a 2")
    return errores


def equilibrio(items):
    """Tope del 15% por medio y equilibrio entre líneas editoriales (ver GENERACION.md)."""
    medios, bloques = recuento(items)
    errores = []
    total = sum(medios.values())
    if total:
        for d, n in medios.items():
            if n / total > 0.15:
                errores.append(f"Equilibrio: {d} tiene {n} de {total} citas de medios ({n/total:.0%}); el máximo es 15%")
    pro, con = bloques.get("progresista", 0), bloques.get("conservadora", 0)
    if pro + con >= 6 and max(pro, con) > 1.25 * max(min(pro, con), 1):
        errores.append(f"Equilibrio: citas de línea progresista {pro} frente a conservadora {con}; ninguna puede superar a la otra en más de un 25%")
    return errores


MINIMOS = {"espana": 2, "internacional": 2, "economia": 2, "tecnologia": 2, "deportes": 2, "madrid": 2}


def comprobar(ed, tax):
    """Informe para ir ajustando la edición mientras se escribe. No publica nada."""
    from collections import Counter
    items = ed.get("items", []) if isinstance(ed.get("items"), list) else []
    medios, bloques = recuento(items)
    total = sum(medios.values())
    tope = int(total * 0.15)
    print(f"Noticias: {len(items)} (objetivo 25-30)")
    por_seccion = Counter(it.get("section") for it in items)
    faltan = []
    for s in tax["sections"]:
        n, minimo = por_seccion.get(s["id"], 0), MINIMOS.get(s["id"], 1)
        marca = "" if n >= minimo else f"   <- faltan {minimo - n}"
        if marca:
            faltan.append(s["id"])
        print(f"  {s['label']:<24} {n}{marca}")
    print(f"\nCitas de medios (sin oficiales): {total}. Máximo por medio: {tope}")
    for d, n in medios.most_common():
        print(f"  {d:<28} {n:>2}{'   <- pasa del 15%' if total and n / total > 0.15 else ''}")
    pro, con = bloques.get("progresista", 0), bloques.get("conservadora", 0)
    print(f"\nProgresista {pro} · conservadora {con}. Con {max(pro, con)} en un bloque, el otro necesita al menos {-(-max(pro, con) * 4 // 5)}.")
    errores = validar(ed, tax)
    print("\n" + ("Errores que impedirían publicar:\n - " + "\n - ".join(errores) if errores else "Sin errores: se puede publicar."))
    if faltan:
        print("Aviso: secciones por debajo del mínimo de GENERACION.md: " + ", ".join(faltan))
    sys.exit(1 if errores else 0)


PLANTILLA = """<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{t} · Criterio</title>
<meta name="description" content="{d}">
<meta name="robots" content="noindex">
<link rel="canonical" href="{u}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Criterio">
<meta property="og:locale" content="es_ES">
<meta property="og:title" content="{t}">
<meta property="og:description" content="{d}">
<meta property="og:url" content="{u}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="{t}">
<meta name="twitter:description" content="{d}">
<meta http-equiv="refresh" content="0; url=../#n/{id}">
<script>location.replace("../#n/{id}");</script>
</head>
<body style="font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px">
<p><a href="../#n/{id}">{t}</a></p>
<p>{d}</p>
<p><small>Texto generado por IA en Criterio, sin revisión humana.</small></p>
</body>
</html>
"""


def paginas():
    """Regenera n/ con una página por noticia de las ediciones guardadas y borra las demás."""
    from html import escape
    idx_path = EDICIONES / "index.json"
    eds = json.loads(idx_path.read_text(encoding="utf-8")).get("editions", []) if idx_path.exists() else []
    PAGINAS.mkdir(exist_ok=True)
    validas = set()
    for e in eds:
        f = ROOT / e["file"]
        if not f.exists():
            continue
        for it in json.loads(f.read_text(encoding="utf-8")).get("items", []):
            if not ID_RE.match(str(it.get("id", ""))):
                continue
            nombre = f"{it['id']}.html"
            validas.add(nombre)
            (PAGINAS / nombre).write_text(PLANTILLA.format(
                t=escape(it.get("title", "")), d=escape(it.get("summary", "")),
                u=f"{SITIO}n/{nombre}", id=it["id"]), encoding="utf-8")
    borradas = 0
    for f in PAGINAS.glob("*.html"):
        if f.name not in validas:
            f.unlink()
            borradas += 1
    return len(validas), borradas


def main():
    args = sys.argv[1:]
    if args == ["--paginas"]:
        n, b = paginas()
        print(f"Páginas de noticias: {n} (borradas {b})")
        return
    modo_comprobar = "--comprobar" in args
    args = [a for a in args if a != "--comprobar"]
    if len(args) != 1:
        print(__doc__)
        sys.exit(2)
    tax = json.loads((ROOT / "taxonomia.json").read_text(encoding="utf-8"))
    ed = json.loads(Path(args[0]).read_text(encoding="utf-8"))
    if modo_comprobar:
        comprobar(ed, tax)
    errores = validar(ed, tax)
    if errores:
        print("NO PUBLICADA. Errores:")
        for e in errores:
            print(" -", e)
        sys.exit(1)

    EDICIONES.mkdir(exist_ok=True)
    destino = EDICIONES / f"{ed['id']}.json"
    destino.write_text(json.dumps(ed, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    idx_path = EDICIONES / "index.json"
    idx = {"editions": []}
    if idx_path.exists():
        idx = json.loads(idx_path.read_text(encoding="utf-8"))
    lista = [e for e in idx.get("editions", []) if e["id"] != ed["id"]]
    lista.append({"id": ed["id"], "label": ed["label"], "createdAt": ed["createdAt"],
                  "file": f"ediciones/{ed['id']}.json", "count": len(ed["items"])})
    lista.sort(key=lambda e: e["createdAt"], reverse=True)
    conservar, sobran = lista[:MAX_EDICIONES], lista[MAX_EDICIONES:]
    for e in sobran:
        f = ROOT / e["file"]
        if f.exists():
            f.unlink()
    idx = {"updatedAt": ed["createdAt"], "editions": conservar}
    idx_path.write_text(json.dumps(idx, ensure_ascii=False, indent=1), encoding="utf-8")
    n, _ = paginas()
    print(f"Publicada {ed['id']}: {len(ed['items'])} noticias. Ediciones guardadas: {len(conservar)}. Borradas: {len(sobran)}. Páginas para compartir: {n}.")


if __name__ == "__main__":
    main()
