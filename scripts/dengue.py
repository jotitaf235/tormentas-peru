#!/usr/bin/env python3
"""Dengue en el Perú -> data/salud/dengue.json

Fuente: Sala situacional de dengue del CDC-MINSA (PDF semanal por semana
epidemiológica, SE). El CDC publica cifras semanales: no existe un conteo
diario oficial y abierto, así que el sitio muestra la última SE disponible.

Guarda también el texto del PDF (dengue_texto.txt) para revisar el formato
si el CDC cambia su diseño. Si algo falla, conserva el archivo anterior.
"""
import json, re, subprocess, sys, tempfile, time, datetime as dt, unicodedata
from pathlib import Path
import requests

DIR = Path(__file__).resolve().parent.parent / "data" / "salud"
SALA = "https://www.dge.gob.pe/portalnuevo/sala-de-situacion/"
PDF = "https://www.dge.gob.pe/portal/docs/vigilancia/sala/{a}/SE{se:02d}/dengue.pdf"
UA = {"User-Agent": "MonitorClimaPeru/1.0 (proyecto educativo; github.com/jotitaf235/tormentas-peru)"}
DEPS = ["Amazonas", "Áncash", "Apurímac", "Arequipa", "Ayacucho", "Cajamarca", "Callao", "Cusco",
        "Huancavelica", "Huánuco", "Ica", "Junín", "La Libertad", "Lambayeque", "Lima", "Loreto",
        "Madre de Dios", "Moquegua", "Pasco", "Piura", "Puno", "San Martín", "Tacna", "Tumbes", "Ucayali"]


def sin_tildes(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn").upper()


def candidatos():
    """URLs posibles del último PDF, de la más nueva a la más vieja."""
    vistos = []
    try:
        h = requests.get(SALA, headers=UA, timeout=(10, 30)).text
        for a, se in re.findall(r"/sala/(\d{4})/SE(\d+)/dengue\.pdf", h):
            vistos.append((int(a), int(se)))
    except Exception as e:
        print("CDC: no abrió la página de salas:", e)
    hoy = dt.date.today()
    a, se = max(vistos) if vistos else (hoy.year, max(1, hoy.isocalendar()[1] - 1))
    # Probar también las semanas siguientes por si la página aún no las enlaza
    orden = [(a, s) for s in range(se + 3, se - 4, -1) if s >= 1]
    return [PDF.format(a=x, se=s) for x, s in orden]


def bajar_pdf():
    t0 = time.time()
    for u in candidatos():
        if time.time() - t0 > 150:
            print("CDC: se agotó el tiempo buscando el PDF")
            break
        try:
            r = requests.get(u, headers=UA, timeout=(10, 40), allow_redirects=False)
            print("  ", r.status_code, u)
            if r.status_code == 200 and r.content[:4] == b"%PDF":
                return u, r.content
        except Exception:
            pass
    return None, None


def texto_pdf(b):
    with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
        f.write(b); f.flush()
        try:
            return subprocess.run(["pdftotext", "-layout", f.name, "-"], capture_output=True, text=True, timeout=120).stdout
        except FileNotFoundError:
            from pypdf import PdfReader
            return "\n".join((p.extract_text() or "") for p in PdfReader(f.name).pages)


def entero(s):
    return int(re.sub(r"[^\d]", "", s)) if s and re.search(r"\d", s) else None


def analizar(t):
    plano = re.sub(r"\s+", " ", t)
    out = {}
    m = re.search(r"Hasta la SE ?(\d+) del (\d{4}),? se (?:han|ha) notificado ([\d .]+?) casos de dengue", plano, re.I)
    if m:
        out["se"], out["anio"], out["casos"] = int(m[1]), int(m[2]), entero(m[3])
    m = re.search(r"se report[óo] ([\d.]+) defunciones", plano, re.I)
    if m:
        out["defunciones"] = entero(m[1])
    m = re.search(r"En el (\d{4}) en la misma semana se ha notificado ([\d .]+?) casos", plano, re.I)
    if m:
        out["anio_prev"], out["casos_prev"] = int(m[1]), entero(m[2])
    # Fila de totales por año: "Años 2020* 2021* ... N° de casos* 25687 29535 ..."
    anios = re.search(r"A[ñn]os\s+((?:\d{4}\*?\s+){3,10})", plano)
    casos = re.search(r"N[°º] de casos\*?\s+((?:\d+\s+){3,10})", plano)
    inc = re.search(r"Incidencia por\s+100 mil hab\.?\s+((?:[\d,]+\s+){3,10})", plano)
    if anios and casos:
        ys = [int(x) for x in re.findall(r"\d{4}", anios[1])]
        cs = [int(x) for x in casos[1].split()][:len(ys)]
        serie = {"anios": ys[:len(cs)], "casos": cs}
        if inc:
            serie["incidencia"] = [float(x.replace(",", ".")) for x in inc[1].split()][:len(cs)]
        out["por_anio"] = serie
    # Departamentos: primera línea que empieza con el nombre y trae números
    deps = []
    for d in DEPS:
        clave = sin_tildes(d)
        for linea in t.splitlines():
            l = linea.strip()
            if sin_tildes(l).startswith(clave + " ") or sin_tildes(l).startswith(clave + "\t"):
                nums = re.findall(r"\d+(?:[.,]\d+)?", l[len(d):])
                if len(nums) >= 2:
                    deps.append({"n": d, "nums": nums[:8]})
                    break
    out["departamentos_raw"] = deps
    return out


def main():
    DIR.mkdir(parents=True, exist_ok=True)
    url, b = bajar_pdf()
    if not b:
        print("CDC: no encontré el PDF de dengue; conservo el anterior")
        return 0
    t = texto_pdf(b)
    (DIR / "dengue_texto.txt").write_text(t, encoding="utf-8")
    r = analizar(t)
    if "casos" not in r:
        print("CDC: no reconocí el resumen nacional; revisa data/salud/dengue_texto.txt")
    r.update({"generado": dt.datetime.utcnow().strftime("%Y-%m-%dT%H:%MZ"), "url": url,
              "fuente": "CDC-MINSA, Sala situacional de dengue (semanal)",
              "pagina": "https://www.dge.gob.pe/sala-situacional-dengue/"})
    (DIR / "dengue.json").write_text(json.dumps(r, ensure_ascii=False, indent=1), encoding="utf-8")
    print("dengue:", {k: r.get(k) for k in ("se", "anio", "casos", "defunciones")}, "deps:", len(r["departamentos_raw"]), url)
    return 0


if __name__ == "__main__":
    sys.exit(main())
