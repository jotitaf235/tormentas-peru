#!/usr/bin/env python3
"""
mar.py: temperatura del mar frente al Perú, para el mapa de Tormentas Perú.

Fuentes:
  1. IMARPE (Instituto del Mar del Perú): Boletín Diario Oceanográfico, del repositorio
     institucional (repositorio.imarpe.gob.pe). Se lee la Tabla 1: temperatura y anomalía
     diarias en sus estaciones costeras (Tumbes a Ilo), y el diagnóstico del día.
  2. NOAA OISST v2.1 (análisis diario de temperatura del mar y su anomalía, 0.25°),
     vía ERDDAP de NOAA CoastWatch. Se usa para las isotermas y los puntos calientes.
     Si no responde, el mapa usa la temperatura del mar de Open-Meteo de data/latest.json.

Escribe data/mar.json. Los datos son diarios: si mar.json tiene menos de --min-horas,
no vuelve a descargar.

Uso:
    pip install requests pypdf
    python scripts/mar.py
"""
import argparse, io, json, os, re, shutil, subprocess, sys, tempfile, time, unicodedata
from datetime import datetime, timezone

import requests

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
SALIDA = os.path.join(BASE, "mar.json")
HEADERS = {"User-Agent": "tormentas-peru (proyecto educativo)"}
DSPACE = "https://repositorio.imarpe.gob.pe/server/api"
ERDDAPS = ["https://coastwatch.pfeg.noaa.gov/erddap", "https://upwell.pfeg.noaa.gov/erddap"]
OISST = "ncdcOisst21NrtAgg_LonPM180"
CAJA = (-19.0, 1.0, -86.0, -70.0)   # lat min, lat max, lon min, lon max

ESTACIONES = ["Tumbes", "Paita", "San Jose", "Chicama", "Huanchaco", "Chimbote", "Huacho",
              "Callao", "Pisco", "Chala", "Matarani", "Ilo"]
NOMBRE = {"San Jose": "San José"}


def limpiar(t):
    """Une las tildes que el PDF separa ("Jos ´ e") y quita marcas diacríticas."""
    t = re.sub(r"\s*[´`˜¨]\s*", "", t)
    t = unicodedata.normalize("NFKD", t)
    t = "".join(c for c in t if not unicodedata.combining(c))
    return t.replace("−", "-").replace("◦", "°").replace("º", "°")


def tildes(t):
    """Arregla tildes partidas por el PDF ("m ´ aximo" -> "máximo") sin quitar las demás."""
    mapa = {"a": "á", "e": "é", "i": "í", "ı": "í", "o": "ó", "u": "ú", "A": "Á", "E": "É", "I": "Í", "O": "Ó", "U": "Ú"}
    t = re.sub(r"\s*´\s*([aeiouıAEIOU])", lambda m: mapa[m.group(1)], t)
    t = re.sub(r"\s*˜\s*n", "ñ", t)
    return t


def num(s):
    return float(s.replace(",", ".").replace("+", ""))


def parsear_boletin(texto):
    t = limpiar(texto)
    est = []
    for n in ESTACIONES:
        m = re.search(n + r"\s+(\d{1,2}[,.]\d+)\s*°?\s*S\s+(\d{2}[,.]\d+)\s*°?\s*W\s+"
                          r"(?:(\d{1,2}[,.]\d)\s+([+-]?\d{1,2}[,.]\d)|\(1\)|sd|s/d|-)", t)
        if not m:
            continue
        e = {"n": NOMBRE.get(n, n), "la": -num(m.group(1)), "lo": -num(m.group(2)),
             "t": num(m.group(3)) if m.group(3) else None, "dt": num(m.group(4)) if m.group(4) else None}
        est.append(e)
    fecha = None
    m = re.search(r"estaciones costeras del IMARPE\s+para el\s+(\d{1,2})\s+de\s+([a-z]+)\s+de\s+(\d{4})", t, re.I)
    meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre",
             "octubre", "noviembre", "diciembre"]
    if m:
        mes = m.group(2).lower().replace("septiembre", "setiembre")
        if mes in meses:
            fecha = f"{m.group(3)}-{meses.index(mes) + 1:02d}-{int(m.group(1)):02d}"
    diag = None
    t2 = tildes(texto)
    m = re.search(r"DIAGN\S*STICO\s+(.+?)(?:\s+I\.\s+CONDICIONES|\s+Figura 1)", t2, re.S)
    if m:
        diag = re.sub(r"\s+", " ", m.group(1)).strip()[:700]
    return est, fecha, diag


def texto_pdf(datos):
    if shutil.which("pdftotext"):
        with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
            f.write(datos)
            f.flush()
            r = subprocess.run(["pdftotext", "-layout", f.name, "-"], capture_output=True, text=True, timeout=120)
            if r.returncode == 0 and "Tumbes" in r.stdout:
                return r.stdout
    from pypdf import PdfReader
    return "\n".join((p.extract_text() or "") for p in PdfReader(io.BytesIO(datos)).pages)


def imarpe():
    hoy = datetime.now(timezone.utc).date().isoformat()
    r = requests.get(f"{DSPACE}/discover/search/objects", headers=HEADERS, timeout=60,
                     params={"query": "Boletin Diario Oceanografico", "sort": "dc.date.issued,DESC", "size": 10})
    r.raise_for_status()
    objs = r.json()["_embedded"]["searchResult"]["_embedded"]["objects"]
    cands = []
    for o in objs:
        it = o["_embedded"]["indexableObject"]
        md = it.get("metadata", {})
        titulo = (md.get("dc.title") or [{}])[0].get("value", "")
        fecha = (md.get("dc.date.issued") or [{}])[0].get("value", "")
        if "Diario Oceanogr" in titulo and fecha and fecha[:10] <= hoy:
            cands.append((fecha[:10], titulo, it["uuid"]))
    cands.sort(reverse=True)
    for fecha, titulo, uuid in cands[:3]:
        try:
            b = requests.get(f"{DSPACE}/core/items/{uuid}/bundles", headers=HEADERS, timeout=60).json()
            orig = next(x for x in b["_embedded"]["bundles"] if x["name"] == "ORIGINAL")
            bs = requests.get(orig["_links"]["bitstreams"]["href"], headers=HEADERS, timeout=60).json()
            pdf = next(x for x in bs["_embedded"]["bitstreams"] if x["name"].lower().endswith(".pdf"))
            url = pdf["_links"]["content"]["href"]
            datos = requests.get(url, headers=HEADERS, timeout=180).content
            est, fdatos, diag = parsear_boletin(texto_pdf(datos))
            if len([e for e in est if e["t"] is not None]) >= 4:
                return {"boletin": titulo, "publicado": fecha, "fecha_datos": fdatos, "url": url,
                        "pagina": f"https://repositorio.imarpe.gob.pe/items/{uuid}",
                        "diagnostico": diag, "estaciones": est}
            print(f"Aviso: no se encontró la tabla en {titulo}", file=sys.stderr)
        except Exception as e:
            print(f"Aviso: falló {titulo} ({e})", file=sys.stderr)
    return None


def oisst():
    la0, la1, lo0, lo1 = CAJA
    sel = f"[(last)][(0.0)][({la0}):1:({la1})][({lo0}):1:({lo1})]"
    q = f"sst{sel},anom{sel}"
    for base in ERDDAPS:
        try:
            r = requests.get(f"{base}/griddap/{OISST}.json?{q}", headers=HEADERS, timeout=120)
            r.raise_for_status()
            tab = r.json()["table"]
            c = {n: i for i, n in enumerate(tab["columnNames"])}
            filas = tab["rows"]
            lats = sorted({f[c["latitude"]] for f in filas})
            lons = sorted({f[c["longitude"]] for f in filas})
            il = {v: i for i, v in enumerate(lats)}
            io_ = {v: i for i, v in enumerate(lons)}
            sst = [None] * (len(lats) * len(lons))
            anom = [None] * (len(lats) * len(lons))
            for f in filas:
                k = il[f[c["latitude"]]] * len(lons) + io_[f[c["longitude"]]]
                s, a = f[c["sst"]], f[c["anom"]]
                sst[k] = None if s is None else round(s, 2)
                anom[k] = None if a is None else round(a, 2)
            return {"fuente": "NOAA OISST v2.1 (ERDDAP " + base.split("//")[1].split("/")[0] + ")",
                    "fecha": filas[0][c["time"]][:10], "la0": lats[0], "lo0": lons[0],
                    "d": round(lats[1] - lats[0], 4), "nla": len(lats), "nlo": len(lons), "sst": sst, "anom": anom}
        except Exception as e:
            print(f"Aviso: OISST no disponible en {base} ({e})", file=sys.stderr)
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--min-horas", type=float, default=11)
    a = ap.parse_args()
    previo = {}
    if os.path.exists(SALIDA):
        with open(SALIDA, encoding="utf-8") as f:
            previo = json.load(f)
        try:
            gen = datetime.strptime(previo["generado"], "%Y-%m-%dT%H:%MZ").replace(tzinfo=timezone.utc)
            edad = (datetime.now(timezone.utc) - gen).total_seconds() / 3600
            if edad < a.min_horas and previo.get("imarpe") and previo.get("oisst"):
                print(f"SIN_DESCARGA: mar.json tiene {edad:.1f} h.", file=sys.stderr)
                return
        except Exception:
            pass
    im = oi = None
    for intento in range(3):
        try:
            im = imarpe()
            break
        except Exception as e:
            print(f"Aviso: IMARPE no respondió (intento {intento + 1}): {e}", file=sys.stderr)
            time.sleep(20)
    try:
        oi = oisst()
    except Exception as e:
        print(f"Aviso: OISST falló: {e}", file=sys.stderr)
    im = im or previo.get("imarpe")
    oi = oi or previo.get("oisst")
    out = {"generado": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "imarpe": im, "oisst": oi}
    os.makedirs(BASE, exist_ok=True)
    with open(SALIDA + ".tmp", "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(SALIDA + ".tmp", SALIDA)
    print(json.dumps({"imarpe": bool(im), "estaciones": len((im or {}).get("estaciones", [])),
                      "fecha_imarpe": (im or {}).get("fecha_datos"), "oisst": bool(oi),
                      "fecha_oisst": (oi or {}).get("fecha")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
