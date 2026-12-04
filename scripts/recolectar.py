#!/usr/bin/env python3
"""Recolector de titulares de Criterio.

Lee los feeds RSS y las portadas de scripts/titulares.json y escribe un único
archivo con los titulares recientes (título, enlace, fecha, entradilla y medio).
Sirve para que la tarea que escribe cada edición sepa qué hay sin gastar lecturas
web: los titulares son pistas, los datos se toman siempre del artículo leído.

Uso: python3 scripts/recolectar.py salida.json [--horas 36]

Solo usa la biblioteca estándar. Nunca lee un dominio de 'bloqueados' en fuentes.json.
"""
import json
import re
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html import unescape
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
UA = "CriterioBot/1.0 (+https://donjavier72.github.io/criterio/)"
MAX_POR_MEDIO = 60
TIMEOUT = 20
# Tramos de URL que no son noticias (juegos, autores, etiquetas, suscripciones…).
NO_NOTICIA = re.compile(r"/(juegos|autor|autores|author|temas|tag|tags|etiqueta|etiquetas|newsletter|newsletters|suscri\w*|podcasts?|videos?|horoscopo|loterias?|branded|patrocinado|servicios|tienda)(/|$)", re.I)


def dominio(url):
    partes = (urlparse(url).hostname or "").lower().split(".")
    return ".".join(partes[-2:])


def bloqueados():
    try:
        datos = json.loads((ROOT / "fuentes.json").read_text(encoding="utf-8"))
    except Exception:
        return set()
    return {dominio("https://" + b.split(" ")[0]) for b in datos.get("bloqueados", [])}


def descargar(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        datos = r.read(4_000_000)
        cs = r.headers.get_content_charset() or "utf-8"
    return datos, cs


def limpio(texto, n=300):
    t = re.sub(r"<[^>]+>", " ", unescape(texto or ""))
    t = re.sub(r"\s+", " ", t).strip()
    t = re.sub(r"^\d{1,2}:\d{2}\s*h?\s+", "", t)
    return t if len(t) <= n else t[: n - 1].rsplit(" ", 1)[0] + "…"


def fecha(texto):
    if not texto:
        return None
    texto = texto.strip()
    try:
        d = parsedate_to_datetime(texto)
    except Exception:
        try:
            d = datetime.fromisoformat(texto.replace("Z", "+00:00"))
        except Exception:
            return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d.astimezone(timezone.utc)


def hijo(el, *nombres):
    for n in nombres:
        for c in el:
            if c.tag.split("}")[-1] == n:
                return c
    return None


def leer_rss(datos):
    raiz = ET.fromstring(datos)
    entradas = [e for e in raiz.iter() if e.tag.split("}")[-1] in ("item", "entry")]
    out = []
    for e in entradas[:MAX_POR_MEDIO]:
        t = hijo(e, "title")
        l = hijo(e, "link")
        enlace = (l.text or "").strip() if l is not None and l.text else (l.get("href") if l is not None else "")
        d = hijo(e, "pubDate", "published", "updated", "date")
        s = hijo(e, "description", "summary")
        if t is None or not enlace:
            continue
        out.append({"titulo": limpio(t.text, 200), "url": enlace.strip(),
                    "fecha": fecha(d.text if d is not None else None),
                    "entradilla": limpio(s.text if s is not None else "")})
    return out


class Enlaces(HTMLParser):
    def __init__(self):
        super().__init__()
        self.pila, self.res = [], []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.pila.append([dict(attrs).get("href", ""), ""])

    def handle_data(self, data):
        if self.pila:
            self.pila[-1][1] += data

    def handle_endtag(self, tag):
        if tag == "a" and self.pila:
            self.res.append(self.pila.pop())


def leer_portada(datos, cs, base):
    p = Enlaces()
    p.feed(datos.decode(cs, "replace"))
    vistos, out = set(), []
    dom = dominio(base)
    for href, texto in p.res:
        texto = limpio(texto, 200)
        url = urljoin(base, href).split("#")[0]
        # Un titular: texto largo, mismo medio y ruta con varios tramos (no secciones ni menús).
        if len(texto) < 40 or dominio(url) != dom or url in vistos:
            continue
        if urlparse(url).path.count("/") < 2 and not re.search(r"\d{5,}", url):
            continue
        if NO_NOTICIA.search(urlparse(url).path):
            continue
        vistos.add(url)
        m = re.search(r"(20\d\d)[/-]?(\d\d)[/-]?(\d\d)", url)
        d = None
        if m:
            try:
                d = datetime(int(m[1]), int(m[2]), int(m[3]), tzinfo=timezone.utc)
            except ValueError:
                d = None
        out.append({"titulo": texto, "url": url, "fecha": d, "entradilla": "", "fecha_aprox": True})
        if len(out) >= MAX_POR_MEDIO:
            break
    return out


def main():
    args = sys.argv[1:]
    horas = 36
    if "--horas" in args:
        i = args.index("--horas")
        horas = int(args[i + 1])
        del args[i:i + 2]
    if len(args) != 1:
        print(__doc__)
        sys.exit(2)
    conf = json.loads((ROOT / "scripts" / "titulares.json").read_text(encoding="utf-8"))
    vetados = bloqueados()
    limite = datetime.now(timezone.utc) - timedelta(hours=horas)
    estados, items = [], []
    for f in conf["fuentes"]:
        estado = {"medio": f["medio"], "linea": f.get("linea", ""), "tipo": f["tipo"], "estado": "error", "n": 0}
        for url in f["urls"]:
            if dominio(url) in vetados:
                estado["estado"] = "bloqueado en fuentes.json"
                break
            try:
                datos, cs = descargar(url)
                res = leer_rss(datos) if f["tipo"] == "rss" else leer_portada(datos, cs, url)
            except Exception as e:
                estado["estado"] = f"error: {type(e).__name__} {getattr(e, 'code', '')}".strip()
                continue
            estado.update(url=url, estado="ok")
            for r in res:
                # En portadas la fecha sale de la URL (solo el día): se compara con un día de margen.
                margen = timedelta(days=1) if r.get("fecha_aprox") else timedelta(0)
                if r["fecha"] is not None and r["fecha"] + margen < limite:
                    continue
                r["fecha"] = r["fecha"].strftime("%Y-%m-%dT%H:%M:%SZ") if r["fecha"] else None
                items.append(dict(r, medio=f["medio"], linea=f.get("linea", "")))
                estado["n"] += 1
            break
        estados.append(estado)
        time.sleep(1)
    items.sort(key=lambda r: r["fecha"] or "", reverse=True)
    salida = {"generado": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
              "horas": horas, "fuentes": estados, "items": items}
    Path(args[0]).write_text(json.dumps(salida, ensure_ascii=False, indent=1), encoding="utf-8")
    ok = sum(1 for e in estados if e["estado"] == "ok")
    print(f"{len(items)} titulares de {ok}/{len(estados)} fuentes")
    for e in estados:
        print(f"  {e['medio']:<24} {e['estado']:<28} {e['n']}")


if __name__ == "__main__":
    main()
