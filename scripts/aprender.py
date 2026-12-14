#!/usr/bin/env python3
"""
aprender.py: el ciclo de aprendizaje de Tormentas Perú.

En cada corrida, después de actualizar_datos.py:
  1. Descarga los METAR (observaciones reales) de 23 aeropuertos del Perú (aviationweather.gov).
  2. Verifica los pronósticos pendientes cuya hora ya pasó: ¿llovió?, ¿hubo tormenta?
  3. Guarda cada caso verificado como muestra de entrenamiento.
  4. Registra como pendientes los pronósticos nuevos (a ~6 h y ~24 h) para esos aeropuertos.
  5. Reentrena una regresión logística propia para "lluvia" y "tormenta", y la evalúa
     contra el modelo GFS, contra el índice de reglas y contra la climatología.
     El modelo solo se marca "activo" si en datos que no vio le gana a GFS.
  6. Escribe estado.json (lo lee el mapa) y casos.json (los peores fallos, para revisarlos).

No usa avisos ni pronósticos oficiales como entrada: solo el modelo GFS y observaciones.

Uso:
    python scripts/aprender.py                 # ciclo normal
    python scripts/aprender.py --nota "texto"  # agrega una nota a la bitácora
"""
import argparse, json, math, os, re, sys, time
from datetime import datetime, timedelta, timezone

import numpy as np
import requests

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
DIR = os.path.join(BASE, "aprendizaje")
METAR_URL = "https://aviationweather.gov/api/data/metar"
HEADERS = {"User-Agent": "tormentas-peru (proyecto educativo)"}

# Aeropuertos con METAR (código OACI, nombre, lat, lon)
ESTACIONES = [
    ("SPME", "Tumbes", -3.55, -80.38), ("SPYL", "Talara", -4.58, -81.25),
    ("SPUR", "Piura", -5.21, -80.62), ("SPHI", "Chiclayo", -6.79, -79.83),
    ("SPJR", "Cajamarca", -7.14, -78.49), ("SPRU", "Trujillo", -8.08, -79.11),
    ("SPEO", "Chimbote", -9.15, -78.52), ("SPHZ", "Huaraz", -9.35, -77.60),
    ("SPJC", "Lima", -12.02, -77.11), ("SPSO", "Pisco", -13.74, -76.22),
    ("SPZA", "Nazca", -14.85, -74.96), ("SPQU", "Arequipa", -16.34, -71.58),
    ("SPTN", "Tacna", -18.05, -70.28), ("SPJJ", "Jauja", -11.78, -75.47),
    ("SPHO", "Ayacucho", -13.15, -74.20), ("SPZO", "Cusco", -13.54, -71.94),
    ("SPJL", "Juliaca", -15.47, -70.16), ("SPNC", "Huánuco", -9.88, -76.20),
    ("SPST", "Tarapoto", -6.51, -76.37), ("SPJA", "Rioja", -6.07, -77.16),
    ("SPQT", "Iquitos", -3.78, -73.31), ("SPCL", "Pucallpa", -8.38, -74.57),
    ("SPTU", "Puerto Maldonado", -12.61, -69.23),
]
LEADS = [(6, 4.5, 7.5), (24, 22.5, 25.5)]   # plazo objetivo y ventana en horas
VENTANA_OBS = 1.5                            # horas a cada lado de la hora pronosticada
MAX_DIAS_MUESTRAS = 45
MIN_MUESTRAS = 200

# ---------- mismas reglas que el mapa ----------
AX = [(-3.3, -79.7), (-5, -79.4), (-6.5, -78.6), (-8, -77.9), (-9.5, -77.3), (-11, -76.4), (-12.5, -75.6),
      (-14, -74), (-15, -72.6), (-16, -71), (-17.5, -69.9), (-18.6, -69.6)]


def axis(la):
    if la >= AX[0][0]:
        return AX[0][1]
    for i in range(1, len(AX)):
        if la >= AX[i][0]:
            a, b = AX[i - 1], AX[i]
            t = (la - a[0]) / (b[0] - a[0])
            return a[1] + t * (b[1] - a[1])
    return AX[-1][1]


def region(la, lo, el):
    if el is not None and el >= 2000:
        return "sierra"
    return "costa" if lo < axis(la) else "selva"


tsmN = lambda la: 17 + (la + 18.3) * 0.55
T = {  # indicador: grupo, {region: (normal, alerta)}
    "anom": ("mar", {"costa": (0, 2), "sierra": (0, 2), "selva": (0, 2)}),
    "tsm": ("mar", {"costa": (25, 27.5)}),   # umbral de convección costera ~26 °C (Woodman 1999; Takahashi 2004)
    "pw": ("hum", {"costa": (18, 40), "sierra": (10, 22), "selva": (45, 60)}),
    "hr5": ("hum", {"costa": (30, 70), "sierra": (50, 80), "selva": (60, 85)}),
    "cape": ("ins", {"costa": (100, 1000), "sierra": (200, 1000), "selva": (1000, 2500)}),
    "li": ("ins", {"costa": (4, -2), "sierra": (2, -2), "selva": (0, -4)}),
    "k": ("ins", {"costa": (20, 35), "sierra": (26, 36), "selva": (32, 40)}),
    "inv": ("tapa", {"costa": (6, 1)}),
    "cin": ("tapa", {"costa": (150, 25), "sierra": (60, 5), "selva": (40, 5)}),
    "u3": ("dis", {"costa": (5, -10), "sierra": (0, -12), "selva": (5, -8)}),
    "div": ("dis", {"costa": (0, 2.5), "sierra": (0, 2.5), "selva": (0, 3)}),
}


def reglas(v, reg, la):
    g = {}
    for k, (grp, th) in T.items():
        t = th.get(reg)
        x = v.get(k)
        if t is None or x is None:
            continue
        s = min(max((x - t[0]) / (t[1] - t[0]), 0), 1)
        g.setdefault(grp, []).append(s)
    m = {k: (sum(a) / len(a)) for k, a in g.items()}
    for k in ("mar", "hum", "ins", "dis"):
        m.setdefault(k, 0.0)
    m.setdefault("tapa", 0.5)
    fm = 0.6 + 0.4 * m["mar"] if reg == "costa" else 0.9 + 0.1 * m["mar"]
    geo = lambda a: math.prod(max(x, 0.02) for x in a) ** (1 / len(a))
    lluvia = min(1, geo([m["hum"], m["tapa"], m["dis"]]) * fm)
    tormenta = min(1, geo([m["hum"], m["ins"], m["tapa"], m["dis"]]) * fm)
    return lluvia, tormenta


# ---------- variables del modelo aprendido (el mapa usa exactamente estas) ----------
NOMBRES = ["intercepto", "CAPE", "Lifted Index", "CIN", "Agua precipitable", "Humedad 500 hPa", "Índice K",
           "Inversión", "Sin dato de inversión", "Viento 300 hPa", "Divergencia 200 hPa", "Sin dato de divergencia",
           "Prob. de lluvia GFS", "Lluvia GFS (log)", "Costa", "Sierra", "Hora (seno)", "Hora (coseno)",
           "Plazo del pronóstico", "Mar caliente (Niño 1+2)",
           "Potencial de rayos CAPE×P (log)", "Mar sobre 26 °C (costa)", "Ascenso en 500 hPa",
           "Humedad en columna × en altura", "Tarde en sierra y selva"]


def rasgos(v, reg, hora_local, lead_h, mar, tsm=None):
    z = lambda k, d=0.0: d if v.get(k) is None else v[k]
    d16 = ((hora_local - 16 + 12) % 24) - 12            # horas desde las 4 p. m.
    tarde = math.exp(-d16 ** 2 / 18) if reg != "costa" else 0.0
    sstx = min(max((tsm - 26.0) if tsm is not None else 0.0, 0.0), 2.5) if reg == "costa" else 0.0
    return [1.0,
            z("cape") / 1000, z("li") / 5, z("cin") / 100, z("pw") / 30, z("hr5") / 50, z("k") / 20,
            z("inv") / 5, 1.0 if v.get("inv") is None else 0.0, z("u3") / 10, z("div") / 3,
            1.0 if v.get("div") is None else 0.0, z("pp") / 100, math.log1p(max(z("pr"), 0)),
            1.0 if reg == "costa" else 0.0, 1.0 if reg == "sierra" else 0.0,
            math.sin(2 * math.pi * hora_local / 24), math.cos(2 * math.pi * hora_local / 24),
            lead_h / 24, mar,
            math.log1p(max(z("cape"), 0) * max(z("pr"), 0) / 100),   # Romps et al. (2014)
            sstx,                                                       # umbral ~26 °C
            max(min(z("w5") / 5, 3), -3),                               # cm/s, positivo = ascenso
            (z("pw") / 30) * (z("hr5") / 100),
            tarde]


def sigm(x):
    return 1 / (1 + np.exp(-np.clip(x, -30, 30)))


def ajustar(X, y, lam=1.0, it=30):
    """Regresión logística con regularización L2 (Newton). No penaliza el intercepto."""
    w = np.zeros(X.shape[1])
    R = np.eye(X.shape[1]) * lam
    R[0, 0] = 0
    for _ in range(it):
        p = sigm(X @ w)
        g = X.T @ (p - y) + R @ w
        H = (X * (p * (1 - p))[:, None]).T @ X + R + np.eye(len(w)) * 1e-6
        paso = np.linalg.solve(H, g)
        w -= paso
        if np.abs(paso).max() < 1e-6:
            break
    return w


brier = lambda p, y: float(np.mean((np.asarray(p) - np.asarray(y)) ** 2)) if len(y) else None


# ---------- METAR ----------
CORTE = re.compile(r"\b(RMK|TEMPO|BECMG|NOSIG)\b")
WX = re.compile(r"^(\+|-|VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)?(DZ|RA|SN|SG|GR|GS|UP|PL)*$")


def clasificar(raw):
    """Devuelve (lluvia, tormenta) a partir del texto METAR, sin la parte de tendencia ni RMK."""
    cuerpo = CORTE.split(raw)[0]
    lluvia = tormenta = False
    for tok in cuerpo.split()[2:]:
        if not WX.match(tok) or tok in ("", "VC"):
            continue
        if "TS" in tok:
            tormenta = True
            if not tok.startswith("VC"):
                lluvia = lluvia or any(x in tok for x in ("RA", "DZ", "GR", "GS"))
        if not tok.startswith("VC") and any(x in tok for x in ("RA", "DZ", "SH", "GR", "GS")):
            lluvia = True
    return lluvia, tormenta


def descargar_metar(horas=7):
    ids = ",".join(e[0] for e in ESTACIONES)
    r = requests.get(METAR_URL, params={"ids": ids, "format": "json", "hours": horas}, timeout=60, headers=HEADERS)
    r.raise_for_status()
    out = []
    for m in r.json() or []:
        raw, icao, t = m.get("rawOb") or "", m.get("icaoId"), m.get("obsTime")
        if not raw or not icao or t is None:
            continue
        ll, ts = clasificar(raw)
        out.append({"st": icao, "t": int(t), "ll": ll, "ts": ts, "raw": raw[:120]})
    return out


# ---------- archivos ----------
def leer(nombre, defecto):
    p = os.path.join(DIR, nombre)
    if os.path.exists(p):
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    return defecto


def escribir(nombre, obj):
    os.makedirs(DIR, exist_ok=True)
    p = os.path.join(DIR, nombre)
    with open(p + ".tmp", "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(p + ".tmp", p)


iso = lambda ts: datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
parse = lambda s: datetime.strptime(s.replace("Z", ""), "%Y-%m-%dT%H:%M").replace(tzinfo=timezone.utc).timestamp()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--nota", help="agrega una nota a la bitácora y termina")
    ap.add_argument("--sin-red", action="store_true", help="no descarga METAR (pruebas)")
    a = ap.parse_args()

    estado = leer("estado.json", {})
    if a.nota:
        b = estado.setdefault("bitacora", [])
        b.insert(0, {"t": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "texto": a.nota.strip()[:900]})
        del b[40:]
        escribir("estado.json", estado)
        print("Nota agregada.")
        return

    ahora = time.time()
    pend = leer("pendientes.json", [])
    mu = leer("muestras.json", {"cols": ["st", "valid", "lead", "x", "p_regla_ll", "p_regla_ts", "p_gfs",
                                           "p_mod_ll", "p_mod_ts", "y_ll", "y_ts"], "rows": []})
    obs = leer("obs.json", [])

    # 1. observaciones
    if not a.sin_red:
        try:
            nuevas = descargar_metar()
            vistos = {(o["st"], o["t"]) for o in obs}
            obs += [o for o in nuevas if (o["st"], o["t"]) not in vistos]
            print(f"METAR: {len(nuevas)} reportes", file=sys.stderr)
        except Exception as e:
            print(f"Aviso: no se pudieron descargar METAR ({e})", file=sys.stderr)
    obs = [o for o in obs if o["t"] > ahora - 72 * 3600]

    # pronósticos guardados con otra versión de las variables no se pueden mezclar
    pend = [p for p in pend if len(p.get("x", [])) == len(NOMBRES)]
    mu["rows"] = [r for r in mu["rows"] if len(r[3]) == len(NOMBRES)]

    # 2. verificar pendientes
    casos, quedan, verificados = [], [], 0
    por_st = {}
    for o in obs:
        por_st.setdefault(o["st"], []).append(o)
    for p in pend:
        tv = parse(p["valid"])
        if tv + VENTANA_OBS * 3600 > ahora:
            quedan.append(p)
            continue
        ventana = [o for o in por_st.get(p["st"], []) if abs(o["t"] - tv) <= VENTANA_OBS * 3600]
        if len(ventana) < 2:  # sin observaciones suficientes
            if tv > ahora - 12 * 3600:
                quedan.append(p)
            continue
        y_ll = int(any(o["ll"] for o in ventana))
        y_ts = int(any(o["ts"] for o in ventana))
        mu["rows"].append([p["st"], p["valid"], p["lead"], p["x"], p["p_regla_ll"], p["p_regla_ts"], p["p_gfs"],
                           p.get("p_mod_ll"), p.get("p_mod_ts"), y_ll, y_ts])
        verificados += 1
        nuestra = p["p_mod_ll"] if p.get("p_mod_ll") is not None else p["p_regla_ll"]
        casos.append({"st": p["st"], "valid": p["valid"], "lead": p["lead"], "p_nuestra": round(nuestra, 2),
                      "p_gfs": p["p_gfs"], "p_tormenta": round(p.get("p_mod_ts") or p["p_regla_ts"], 2),
                      "llovio": bool(y_ll), "tormenta": bool(y_ts), "error": round(abs(nuestra - y_ll), 2),
                      "datos": p["v"], "metar": [o["raw"] for o in ventana][:3]})
    lim = ahora - MAX_DIAS_MUESTRAS * 86400
    mu["rows"] = [r for r in mu["rows"] if parse(r[1]) > lim]
    print(f"Verificados ahora: {verificados}; muestras totales: {len(mu['rows'])}", file=sys.stderr)

    # 3. reentrenar y evaluar
    modelos = {}
    rows = sorted(mu["rows"], key=lambda r: r[1])
    for clave, iy, ireg in (("lluvia", 9, 4), ("tormenta", 10, 5)):
        info = {"n": len(rows), "positivos": int(sum(r[iy] for r in rows)), "activo": False, "w": None}
        if len(rows) >= MIN_MUESTRAS and 10 <= info["positivos"] <= len(rows) - 10:
            X = np.array([r[3] for r in rows], float)
            y = np.array([r[iy] for r in rows], float)
            corte = int(len(rows) * 0.8)
            w_tr = ajustar(X[:corte], y[:corte])
            pt = sigm(X[corte:] @ w_tr)
            yt = y[corte:]
            gfs = np.array([r[6] for r in rows[corte:]], float) / 100
            regla = np.array([r[ireg] for r in rows[corte:]], float)
            clim = np.full(len(yt), y[:corte].mean())
            ev = {"n_test": len(yt), "base": round(float(yt.mean()), 3),
                  "modelo": round(brier(pt, yt), 4), "gfs": round(brier(gfs, yt), 4),
                  "regla": round(brier(regla, yt), 4), "clima": round(brier(clim, yt), 4)}
            info["eval"] = ev
            info["activo"] = ev["modelo"] < ev["gfs"]
            bins = []
            for b in range(10):
                lo, hi = b / 10, (b + 1) / 10
                for nombre, pp in (("modelo", pt), ("gfs", gfs)):
                    m = (pp >= lo) & ((pp < hi) | (b == 9))
                    if m.sum():
                        bins.append({"f": nombre, "b": b, "n": int(m.sum()), "obs": round(float(yt[m].mean()), 3)})
            info["fiabilidad"] = bins
            w = ajustar(X, y)
            info["w"] = [round(float(v), 4) for v in w]
            sd = X.std(axis=0)
            info["peso"] = [round(float(v * s), 3) for v, s in zip(w, sd)]
        modelos[clave] = info

    # 4. historial diario (verificación en vivo: probabilidades emitidas antes de conocer el resultado)
    hist = {h["dia"]: h for h in estado.get("historial", [])}
    dias = {}
    for r in rows:
        dias.setdefault(r[1][:10], []).append(r)
    for d, rs in dias.items():
        y_ll = [r[9] for r in rs]
        y_ts = [r[10] for r in rs]
        h = {"dia": d, "n": len(rs), "llovio": round(sum(y_ll) / len(rs), 3),
             "regla": brier([r[4] for r in rs], y_ll), "gfs": brier([r[6] / 100 for r in rs], y_ll)}
        con = [r for r in rs if r[7] is not None]
        h["modelo"] = brier([r[7] for r in con], [r[9] for r in con]) if con else None
        h["regla_ts"] = brier([r[5] for r in rs], y_ts)
        hist[d] = {k: (round(v, 4) if isinstance(v, float) else v) for k, v in h.items()}
    historial = [hist[k] for k in sorted(hist)][-90:]

    # estadísticas por estación, últimos 7 días
    est = []
    lim7 = ahora - 7 * 86400
    for icao, nom, la, lo in ESTACIONES:
        rs = [r for r in rows if r[0] == icao and parse(r[1]) > lim7]
        ac = fa = fl = cn = 0
        for r in rs:
            p = r[7] if r[7] is not None else r[4]
            si = p >= 0.5
            if si and r[9]: ac += 1
            elif si: fa += 1
            elif r[9]: fl += 1
            else: cn += 1
        est.append({"icao": icao, "n": nom, "la": la, "lo": lo, "casos": len(rs), "aciertos": ac,
                    "falsas": fa, "fallos": fl, "correctos": cn, "llovio": sum(r[9] for r in rs),
                    "tormentas": sum(r[10] for r in rs)})

    # 5. registrar pronósticos nuevos como pendientes
    with open(os.path.join(BASE, "latest.json"), encoding="utf-8") as f:
        D = json.load(f)
    gen = parse(D["meta"]["generado"])
    anom = (D["meta"].get("nino12") or {}).get("anom")
    pts, V = D["puntos"], D["vars"]
    ya = {(p["st"], p["valid"], p["lead"]) for p in quedan}
    nuevos = 0
    for icao, nom, la, lo in ESTACIONES:
        j = min(range(len(pts)), key=lambda i: (pts[i][0] - la) ** 2 + (pts[i][1] - lo) ** 2)
        if (pts[j][0] - la) ** 2 + (pts[j][1] - lo) ** 2 > 0.6 ** 2:
            continue
        pla, plo, el = pts[j]
        reg = region(pla, plo, el)
        tsm = None
        if reg == "costa":
            cand = [(math.hypot(m[0] - pla, m[1] - plo), m[2]) for m in D.get("mar", [])]
            cand = [c for c in cand if c[0] < 2.3]
            tsm = min(cand)[1] if cand else None
        for lead, l0, l1 in LEADS:
            for f, h in enumerate(D["meta"]["horas"]):
                tv = parse(h)
                lh = (tv - gen) / 3600
                if not (l0 <= lh <= l1):
                    continue
                v = {k: V[k][f][j] for k in V}
                v.setdefault("w5", None)
                v["anom"], v["tsm"] = anom, tsm
                p_ll, p_ts = reglas(v, reg, pla)
                hora_local = (datetime.fromtimestamp(tv, timezone.utc).hour - 5) % 24
                mar = 0.0 if anom is None else max(min(anom / 3, 2), -1)
                x = [round(z, 4) for z in rasgos(v, reg, hora_local, lead, mar, tsm)]
                key = (icao, h, lead)
                if key in ya:
                    continue
                e = {"st": icao, "valid": h, "lead": lead, "x": x, "p_regla_ll": round(p_ll, 3),
                     "p_regla_ts": round(p_ts, 3), "p_gfs": v.get("pp") if v.get("pp") is not None else 0,
                     "v": {k: v.get(k) for k in ("cape", "li", "cin", "pw", "hr5", "k", "inv", "u3", "div", "pp", "pr", "w5")}}
                for clave, campo in (("lluvia", "p_mod_ll"), ("tormenta", "p_mod_ts")):
                    w = modelos[clave].get("w")
                    e[campo] = round(float(sigm(np.dot(w, x))), 3) if w and len(w) == len(x) else None
                quedan.append(e)
                ya.add(key)
                nuevos += 1
                break
    print(f"Pendientes nuevos: {nuevos}; en espera: {len(quedan)}", file=sys.stderr)

    # 6. guardar
    casos.sort(key=lambda c: -c["error"])
    estado.update({
        "actualizado": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
        "desde": rows[0][1] if rows else None,
        "n_muestras": len(rows), "pendientes": len(quedan), "verificados_ultima": verificados,
        "rasgos": NOMBRES, "modelos": modelos, "historial": historial, "estaciones": est,
        "ultimos_casos": casos[:8],
    })
    estado.setdefault("bitacora", [])
    escribir("estado.json", estado)
    escribir("pendientes.json", quedan)
    escribir("muestras.json", mu)
    escribir("obs.json", obs)
    escribir("casos.json", casos[:5])
    print(json.dumps({"verificados": verificados, "muestras": len(rows), "pendientes": len(quedan),
                      "lluvia_activo": modelos["lluvia"]["activo"], "tormenta_activo": modelos["tormenta"]["activo"],
                      "eval_lluvia": modelos["lluvia"].get("eval"), "peores_casos": len(casos[:5])}, ensure_ascii=False))


if __name__ == "__main__":
    main()
