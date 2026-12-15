#!/usr/bin/env python3
"""Niveles y caudales de los ríos del Perú -> data/rios.json

Fuente: Observatorio Nacional de Recursos Hídricos de la ANA (SNIRH),
el mismo servicio que alimenta su visor público "Ríos monitoreados".
Reúne estaciones de la ANA y de SENAMHI (Phisis) con datos horarios o diarios
y los umbrales oficiales de alerta (naranja) y emergencia (rojo) de cada estación.

Si el servicio no responde, se conserva el archivo anterior.
"""
import json, re, sys, time, warnings, datetime as dt
warnings.filterwarnings("ignore", category=DeprecationWarning)
from pathlib import Path
import requests

BASE = "https://snirh.ana.gob.pe/VisorPorCuenca"
SALIDA = Path(__file__).resolve().parent.parent / "data" / "rios.json"
H = {"Content-Type": "application/json; charset=utf-8",
     "User-Agent": "MonitorClimaPeru/1.0 (proyecto educativo; github.com/jotitaf235/tormentas-peru)"}
DIAS = 10          # historia que se descarga por estación
MAX_PUNTOS = 120   # puntos de serie que se guardan por estación


def post(ses, ruta, cuerpo, intentos=3):
    for k in range(intentos):
        try:
            r = ses.post(f"{BASE}/{ruta}", data=cuerpo, headers=H, timeout=40)
            r.raise_for_status()
            return json.loads(r.json()["d"])
        except Exception as e:  # red, json o servidor
            err = e
            time.sleep(3 * (k + 1))
    raise err


def num(x):
    try:
        v = float(x)
        return v if v == v else None
    except (TypeError, ValueError):
        return None


def fecha(s):
    """'14/12/2026 14:00' (hora del Perú) -> ISO UTC"""
    for f in ("%d/%m/%Y %H:%M", "%d/%m/%Y"):
        try:
            t = dt.datetime.strptime(s.strip(), f) + dt.timedelta(hours=5)
            return t.strftime("%Y-%m-%dT%H:%MZ")
        except ValueError:
            pass
    return None


TIT = re.compile(r"^\s*(?P<rio>.*?)\s+-\s+Estaci[oó]n\s+(?P<est>.*?)\s*\((?P<cod>[^)]*)\)\s*:\s*(?P<var>.*?)\s*\((?P<u>[^)]*)\)\s*$")


def leer_titulo(t):
    m = TIT.match(t or "")
    if not m:
        return {"rio": None, "var": (t or "").strip(), "u": ""}
    var = m["var"]
    tipo = "caudal" if var.lower().startswith("caudal") else ("nivel" if re.match(r"(nivel|cota|tirante)", var, re.I) else var.split()[0].lower())
    return {"rio": m["rio"].strip(), "cod": m["cod"].strip(), "var": var.strip(), "tipo": tipo, "u": m["u"].strip()}


def estado(v, ua, ue):
    if v is None:
        return "sd"
    if ue and v >= ue:
        return "emergencia"
    if ua and v >= ua:
        return "alerta"
    return "normal"


def estado_corrida(msg):
    """Deja constancia del último intento (sirve para revisar fallas sin acceso a los registros)."""
    (SALIDA.parent / "rios_estado.json").write_text(json.dumps(
        {"intento": dt.datetime.utcnow().strftime("%Y-%m-%dT%H:%MZ"), "resultado": msg}, ensure_ascii=False), encoding="utf-8")


def main():
    ses = requests.Session()
    try:
        lista = post(ses, "ServicioGeneral.asmx/ListarMapaGEO", json.dumps(
            {"pIDMapa": 229, "CodigoUH": "0", "pParametros": "<Registro></Registro>", "pIdModulo": 0}))
    except Exception as e:
        print("ANA: no respondió la lista de estaciones:", e)
        estado_corrida(f"sin lista: {str(e)[:200]}")
        return 0
    pts = [p for p in lista if isinstance(p.get("C"), list) and p["C"] and isinstance(p["C"][0], (int, float))]
    print(f"ANA: {len(pts)} estaciones")
    hoy = dt.datetime.utcnow() - dt.timedelta(hours=5)
    desde = (hoy - dt.timedelta(days=DIAS)).strftime("%d/%m/%Y")
    hasta = hoy.strftime("%d/%m/%Y")
    est, fallos = [], 0
    for p in pts:
        e = {"id": str(p["I"]), "n": p.get("D", "").strip(), "lo": round(p["C"][0], 4), "la": round(p["C"][1], 4),
             "alerta_ana": bool(p.get("A"))}
        try:
            d = post(ses, "Principal.asmx/EstacionVariableSeriexIDConfig",
                     '{pIDConfig:%s,pFecDesde:"%s",pFecHasta:"%s",pTipoGrafico:1}' % (e["id"], desde, hasta), intentos=2)[0]
            completar(e, d)
        except Exception as ex:
            fallos += 1
            e.update({"v": num(p.get("VH")) if p.get("VH") is not None else num(p.get("VA")), "estado": "sd", "serie": []})
            print("  sin serie:", e["id"], e["n"], str(ex)[:80])
        est.append(e)
        time.sleep(0.4)
    return guardar(est, fallos, len(pts))


def completar(e, d):
    info = leer_titulo(d.get("title"))
    cfg = d.get("estacion") or {}
    res = d.get("datoResumen") or {}
    serie = []
    for s in (d.get("series") or [])[:1]:
        for t, v in s.get("data") or []:
            ti, vi = fecha(t), num(v)
            if ti and vi is not None:
                serie.append([ti, round(vi, 3)])
    if len(serie) > MAX_PUNTOS:
        paso = len(serie) / MAX_PUNTOS
        serie = [serie[int(i * paso)] for i in range(MAX_PUNTOS - 1)] + [serie[-1]]
    ua, ue = num(cfg.get("UAlerta")) or None, num(cfg.get("UEmergencia")) or None
    v = num(res.get("UltimoDato"))
    if v is None and serie:
        v = serie[-1][1]
    e.update(info)
    e.update({"dep": cfg.get("Departamento"), "fuente": (d.get("subtitle") or "").strip() or "ANA",
              "frec_h": 1 if cfg.get("Frecuencia") == 1 else 24,
              "v": v, "f": fecha(res.get("UltimoDatoFecha") or "") or (serie[-1][0] if serie else None),
              "tend": res.get("Tendencia") or "", "ua": ua, "ue": ue,
              "estado": estado(v, ua, ue), "serie": serie})
    if e["f"] and dt.datetime.strptime(e["f"], "%Y-%m-%dT%H:%MZ") < dt.datetime.utcnow() - dt.timedelta(days=3):
        e["estado"] = "sd"   # el último dato tiene más de 3 días


def guardar(est, fallos, total):
    if fallos > total * 0.6:
        print("ANA: demasiadas fallas, conservo el archivo anterior")
        estado_corrida(f"{fallos} de {total} estaciones sin serie")
        return 0
    cuenta = {k: sum(1 for x in est if x["estado"] == k) for k in ("emergencia", "alerta", "normal", "sd")}
    out = {"generado": dt.datetime.utcnow().strftime("%Y-%m-%dT%H:%MZ"),
           "fuente": "ANA – Observatorio Nacional de Recursos Hídricos (SNIRH), datos de ANA y SENAMHI",
           "url": "https://snirh.ana.gob.pe/VisorPorCuenca/?IdVar=228",
           "resumen": cuenta, "estaciones": est}
    SALIDA.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("ríos:", cuenta, "->", SALIDA)
    estado_corrida(f"ok: {len(est)} estaciones, {fallos} sin serie")
    return 0


def desde_crudo(ruta):
    """Arma rios.json desde un volcado [[punto, respuesta_serie], ...] bajado en el Perú (p. ej. con un navegador)."""
    crudo = json.loads(Path(ruta).read_text(encoding="utf-8"))
    est, fallos = [], 0
    for p, d in crudo:
        e = {"id": str(p["I"]), "n": p.get("D", "").strip(), "lo": round(p["C"][0], 4), "la": round(p["C"][1], 4), "alerta_ana": bool(p.get("A"))}
        if d:
            completar(e, d)
        else:
            fallos += 1
            e.update({"v": num(p.get("VH")) if p.get("VH") is not None else num(p.get("VA")), "estado": "sd", "serie": []})
        est.append(e)
    return guardar(est, fallos, len(crudo))


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--desde-crudo":
        sys.exit(desde_crudo(sys.argv[2]))
    sys.exit(main())
