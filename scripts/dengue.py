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


DEPS_PDF = {sin_tildes(d): d for d in DEPS}


def limpiar(t):
    """Quita las marcas de agua (MINSA, CDC) que el PDF intercala en el texto."""
    t = re.sub(r"(MINSA|CDC)", " ", t)
    return re.sub(r"\bSA\b", " ", t)


def analizar(t):
    t = limpiar(t)
    plano = re.sub(r"[\s.]+", " ", t)
    out = {}
    m = re.search(r"Hasta la SE ?(\d+) del (\d{4}),? se (?:han|ha) notificado (\d+) casos", plano, re.I)
    if m:
        out["se"], out["anio"], out["casos"] = int(m[1]), int(m[2]), int(m[3])
    m = re.search(r"se report[óo] (\d+) defunciones", plano, re.I)
    if m:
        out["defunciones"] = int(m[1])
    m = re.search(r"En el (\d{4}) .{0,40}?ha notificado (\d+)", plano, re.I)
    if m:
        out["anio_prev"], out["casos_prev"] = int(m[1]), int(m[2])
    # Fila "N° de casos*" con los totales a la misma semana de cada año: la que termina en el total actual
    for m in re.finditer(r"N[°º] de casos\*? ((?:\d+ ){4,10})", plano):
        cs = [int(x) for x in m[1].split()]
        if out.get("casos") in cs:
            cs = cs[:cs.index(out["casos"]) + 1]
            out["por_anio"] = {"anios": list(range(out["anio"] - len(cs) + 1, out["anio"] + 1)), "casos": cs}
            break
    # Casos acumulados del año por departamento (tabla "Curso de vida / Tipo de diagnóstico")
    st = sin_tildes(t)
    i = st.find("TIPO DE DIAGNOSTICO")
    seg = re.sub(r"[\s.]+", " ", st[i:i + 25000]) if i >= 0 else ""
    deps = []
    for clave, nombre in DEPS_PDF.items():
        pat = r"\b" + clave.replace(" ", r"\s+")
        m = re.search(pat + r" (\d+) (\d+,\d+)", seg) or re.search(pat + r" (\d+) ", seg)
        if m:
            deps.append({"n": nombre, "casos": int(m[1]), "pct": float(m[2].replace(",", ".")) if m.lastindex and m.lastindex > 1 else None})
    if deps and out.get("casos") and sum(d["casos"] for d in deps) <= out["casos"] * 1.05:
        out["departamentos"] = sorted(deps, key=lambda d: -d["casos"])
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
    print("dengue:", {k: r.get(k) for k in ("se", "anio", "casos", "defunciones", "casos_prev")}, "deps:", len(r.get("departamentos", [])), url)
    return 0


if __name__ == "__main__":
    sys.exit(main())
