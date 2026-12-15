#!/usr/bin/env python3
"""
actualizar_datos.py: descarga los indicadores de lluvia y tormenta para todo el Perú
y escribe data/latest.json, que lee el mapa público.

Pensado para correr cada hora en GitHub Actions (.github/workflows/actualizar.yml),
pero también funciona en tu computadora:
    pip install requests numpy
    python scripts/actualizar_datos.py

Fuentes:
  - Open-Meteo Forecast API, modelo GFS (NOAA): CAPE, Lifted Index, CIN, agua precipitable,
    temperatura, punto de rocío, humedad y viento por niveles de presión, probabilidad y
    cantidad de lluvia, elevación.
  - Open-Meteo Marine API: temperatura superficial del mar frente a la costa.
  - NOAA CPC (wksst9120.for): anomalía semanal de TSM en la región Niño 1+2.

Salida: un pronóstico por hora para las próximas 48 horas, en una malla de 0.5°.
La API gratuita de Open-Meteo es para uso no comercial y tiene límites por minuto,
hora y día (unas 10 000 llamadas al día). Una descarga completa cuesta ~2 000, así que el
script no vuelve a descargar si los datos tienen menos de 5.5 h (GFS sale cada 6 h).
"""
import argparse, json, math, os, re, sys, time
from datetime import datetime, timezone

import requests

FORECAST = "https://api.open-meteo.com/v1/forecast"
MARINE = "https://marine-api.open-meteo.com/v1/marine"
CPC_NINO = "https://www.cpc.ncep.noaa.gov/data/indices/wksst9120.for"

# Contorno simplificado del Perú (lon, lat), solo para decidir qué puntos consultar.
PERU = [
    (-70, -4.2), (-70.8, -4.2), (-71, -4.3), (-71.8, -4.5), (-72.9, -5.1), (-73.2, -6.1),
    (-73.1, -6.5), (-73.8, -6.9), (-73.7, -7.3), (-74, -7.6), (-73, -9), (-73.2, -9.4),
    (-72.4, -9.5), (-72.2, -10), (-71.2, -10), (-70.5, -9.4), (-70.6, -11), (-69.6, -10.9),
    (-68.7, -12.5), (-69, -12.9), (-69.1, -13.7), (-68.9, -14.2), (-69.4, -14.8), (-69.2, -15.2),
    (-69.4, -15.6), (-69.2, -16.1), (-68.8, -16.3), (-69.6, -17.2), (-69.5, -17.5), (-69.8, -17.7),
    (-69.9, -18.2), (-70.4, -18.4), (-72.4, -16.8), (-75.1, -15.4), (-76.3, -14.1), (-76.2, -13.4),
    (-77, -12.2), (-77.2, -11.7), (-77.6, -11.3), (-78.8, -8.6), (-79.8, -7.1), (-80.1, -6.7),
    (-81.1, -6.1), (-80.9, -5.6), (-81.3, -4.7), (-81.2, -4.2), (-80.8, -3.7), (-80.3, -3.4),
    (-80.2, -3.9), (-80.5, -4), (-80.3, -4.2), (-80.5, -4.4), (-80.1, -4.3), (-79.6, -4.5),
    (-79.3, -4.9), (-79, -5), (-78.7, -4.5), (-78.3, -3.4), (-78.2, -3.5), (-77.9, -3),
    (-76.7, -2.6), (-75.6, -1.5), (-75.4, -0.9), (-75.3, -0.9), (-75.3, -0.6), (-75.6, -0.1),
    (-75.2, 0), (-74.5, -0.4), (-74.3, -1), (-73.7, -1.3), (-72.9, -2.4), (-72.2, -2.4),
    (-71.8, -2.1), (-71.4, -2.3), (-71, -2.2), (-70.1, -2.7), (-70.7, -3.8), (-70.3, -3.8),
    (-70, -4.2)
]
LAT_MIN, LAT_MAX, LON_MIN, LON_MAX = -18.5, 0.0, -82.0, -68.5

HOURLY = [
    "cape", "lifted_index", "convective_inhibition",
    "total_column_integrated_water_vapour",
    "temperature_950hPa", "temperature_850hPa", "temperature_700hPa", "temperature_500hPa",
    "dew_point_850hPa", "dew_point_700hPa", "relative_humidity_500hPa",
    "wind_speed_300hPa", "wind_direction_300hPa", "wind_speed_200hPa", "wind_direction_200hPa",
    "precipitation_probability", "precipitation", "relative_humidity_2m", "temperature_2m",
    "vertical_velocity_500hPa",
]
PASO_H = 1          # un cuadro por hora
HORAS = 48          # horizonte
HEADERS = {"User-Agent": "mapa-tormentas-peru (proyecto educativo)"}


def inside(lon, lat, poly=PERU):
    ok, j = False, len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
            ok = not ok
        j = i
    return ok


def malla(res):
    lats, la = [], LAT_MAX
    while la >= LAT_MIN - 1e-9:
        lats.append(round(la, 2)); la -= res
    lons, lo = [], LON_MIN
    while lo <= LON_MAX + 1e-9:
        lons.append(round(lo, 2)); lo += res
    tierra = [(la, lo) for la in lats for lo in lons if inside(lo, la)]
    costa = lambda la: -70.4 - 0.79 * (la + 18.3)  # línea de costa aproximada
    mar = [(la, lo) for la in lats for lo in lons
           if not inside(lo, la) and la < -3.4 and costa(la) - 4 < lo < costa(la) + 0.3]
    return tierra, mar


def get(url, params, intentos=6):
    """GET con reintentos; espera más si la API responde 429 (límite por minuto)."""
    for k in range(intentos):
        try:
            r = requests.get(url, params=params, timeout=90, headers=HEADERS)
            if r.status_code == 429:
                if "daily" in r.text.lower() or "hourly" in r.text.lower():
                    raise RuntimeError("límite diario u horario de la API agotado: " + r.text[:120])
                espera = 30 * (k + 1)
                print(f"  límite de la API, espero {espera} s", file=sys.stderr)
                time.sleep(espera)
                continue
            r.raise_for_status()
            return r.json()
        except requests.RequestException as e:
            if k == intentos - 1:
                raise
            print(f"  reintentando ({e})", file=sys.stderr)
            time.sleep(10 * (k + 1))
    raise RuntimeError("la API siguió respondiendo 429")


def por_lotes(puntos, url, params, tam=50, pausa=25):
    """Varias coordenadas por llamada. La pausa evita pasar el límite por minuto."""
    out = []
    for i in range(0, len(puntos), tam):
        lote = puntos[i:i + tam]
        p = dict(params)
        p["latitude"] = ",".join(str(la) for la, lo in lote)
        p["longitude"] = ",".join(str(lo) for la, lo in lote)
        data = get(url, p)
        out.extend(data if isinstance(data, list) else [data])
        print(f"  {min(i + tam, len(puntos))}/{len(puntos)}", file=sys.stderr)
        if i + tam < len(puntos):
            time.sleep(pausa)
    return out


def comp(speed, direction):
    """Componentes (u, v) en m/s. u negativo = viento que viene del este."""
    if speed is None or direction is None:
        return None, None
    a = math.radians(direction)
    return -speed * math.sin(a), -speed * math.cos(a)


def nino12():
    try:
        txt = requests.get(CPC_NINO, timeout=60, headers=HEADERS).text
        filas = re.findall(r"(\d{2}[A-Z]{3}\d{4})\s+(-?\d+\.\d)\s*(-?\d+\.\d)", txt)
        semana, tsm, anom = filas[-1]
        return {"semana": semana, "tsm": float(tsm), "anom": float(anom), "fuente": "NOAA CPC"}
    except Exception as e:
        print(f"Aviso: no se pudo leer Niño 1+2 ({e})", file=sys.stderr)
        return None


def r1(x, nd=1):
    return None if x is None else round(x, nd)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--res", type=float, default=0.5)
    ap.add_argument("--salida", default=os.path.join(os.path.dirname(__file__), "..", "data", "latest.json"))
    ap.add_argument("--min-horas", type=float, default=5.5,
                    help="no descargar si los datos actuales tienen menos de estas horas (GFS sale cada 6 h)")
    a = ap.parse_args()

    if a.min_horas > 0 and os.path.exists(a.salida):
        try:
            with open(a.salida, encoding="utf-8") as f:
                prev = json.load(f)
            gen = datetime.strptime(prev["meta"]["generado"], "%Y-%m-%dT%H:%MZ").replace(tzinfo=timezone.utc)
            edad = (datetime.now(timezone.utc) - gen).total_seconds() / 3600
            if prev.get("v") == 2 and len(prev["meta"]["horas"]) == HORAS // PASO_H and edad < a.min_horas:
                print(f"SIN_DESCARGA: los datos tienen {edad:.1f} h (mínimo {a.min_horas} h). Nada que hacer.",
                      file=sys.stderr)
                return
        except Exception:
            pass

    tierra, mar = malla(a.res)
    print(f"Malla {a.res}°: {len(tierra)} puntos en tierra, {len(mar)} en el mar", file=sys.stderr)

    print("Pronóstico GFS (Open-Meteo)...", file=sys.stderr)
    fc = por_lotes(tierra, FORECAST, {
        "hourly": ",".join(HOURLY), "models": "gfs_seamless",
        "forecast_hours": HORAS + PASO_H, "wind_speed_unit": "ms", "timezone": "UTC",
    })
    print("Temperatura del mar (Open-Meteo Marine)...", file=sys.stderr)
    mm = por_lotes(mar, MARINE, {"hourly": "sea_surface_temperature", "forecast_hours": 24}, tam=80, pausa=3)

    horas = fc[0]["hourly"]["time"]
    idx = list(range(0, HORAS, PASO_H))                  # 0, 1, ..., 47
    claves = ["cape", "li", "cin", "pw", "hr5", "k", "inv", "u3", "div", "pp", "pr", "hr2", "t2", "w5"]
    vars_ = {c: [[None] * len(tierra) for _ in idx] for c in claves}
    u2 = [[None] * len(tierra) for _ in idx]
    v2 = [[None] * len(tierra) for _ in idx]
    elev = []

    for j, r in enumerate(fc):
        h = r.get("hourly", {})

        def g(n, i, h=h):
            serie = h.get(n) or []
            return serie[i] if i < len(serie) else None
        el = r.get("elevation")
        elev.append(el)
        for f, i in enumerate(idx):
            t8, t7, t5 = g("temperature_850hPa", i), g("temperature_700hPa", i), g("temperature_500hPa", i)
            d8, d7, t9 = g("dew_point_850hPa", i), g("dew_point_700hPa", i), g("temperature_950hPa", i)
            k = None if None in (t8, t7, t5, d8, d7) else (t8 - t5) + d8 - (t7 - d7)
            # bajo el relieve andino los niveles 950/850 hPa no existen: la inversión solo aplica en zonas bajas
            inv = (t8 - t9) if (t8 is not None and t9 is not None and el is not None and el < 1500) else None
            u3, _ = comp(g("wind_speed_300hPa", i), g("wind_direction_300hPa", i))
            u2[f][j], v2[f][j] = comp(g("wind_speed_200hPa", i), g("wind_direction_200hPa", i))
            cin = g("convective_inhibition", i)
            lluvia = [g("precipitation", i + q) for q in range(PASO_H)]
            lluvia = [x for x in lluvia if x is not None]
            vals = {
                "cape": r1(g("cape", i), 0), "li": r1(g("lifted_index", i)),
                "cin": r1(abs(cin), 0) if cin is not None else None,
                "pw": r1(g("total_column_integrated_water_vapour", i)),
                "hr5": r1(g("relative_humidity_500hPa", i), 0), "k": r1(k), "inv": r1(inv), "u3": r1(u3),
                "pp": r1(g("precipitation_probability", i), 0),
                "pr": r1(sum(lluvia)) if lluvia else None,
                "hr2": r1(g("relative_humidity_2m", i), 0), "t2": r1(g("temperature_2m", i)),
                # velocidad vertical en 500 hPa en cm/s (positivo = el aire sube)
                "w5": r1(g("vertical_velocity_500hPa", i) * 100) if g("vertical_velocity_500hPa", i) is not None else None,
            }
            for c, v in vals.items():
                vars_[c][f][j] = v

    # Divergencia en 200 hPa con diferencias centradas (unidades 1e-5 s^-1)
    pos = {(la, lo): j for j, (la, lo) in enumerate(tierra)}
    R, d = 6.371e6, math.radians(a.res)
    for f in range(len(idx)):
        for j, (la, lo) in enumerate(tierra):
            e, w = pos.get((la, round(lo + a.res, 2))), pos.get((la, round(lo - a.res, 2)))
            n, s = pos.get((round(la + a.res, 2), lo)), pos.get((round(la - a.res, 2), lo))
            if None in (e, w, n, s):
                continue
            ue, uw, vn, vs = u2[f][e], u2[f][w], v2[f][n], v2[f][s]
            if None in (ue, uw, vn, vs):
                continue
            div = (ue - uw) / (2 * R * math.cos(math.radians(la)) * d) + (vn - vs) / (2 * R * d)
            vars_["div"][f][j] = round(div * 1e5, 2)

    mar_out = []
    for (la, lo), r in zip(mar, mm):
        ts = [x for x in (r.get("hourly", {}).get("sea_surface_temperature") or []) if x is not None]
        if ts:
            mar_out.append([la, lo, round(sum(ts) / len(ts), 1)])

    out = {
        "v": 2,
        "meta": {
            "generado": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
            "modelo": "GFS (NOAA) vía Open-Meteo",
            "res": a.res,
            "paso_h": PASO_H,
            "horas": [horas[i] + "Z" for i in idx],
            "nino12": nino12(),
        },
        "puntos": [[la, lo, el] for (la, lo), el in zip(tierra, elev)],
        "mar": mar_out,
        "vars": vars_,
    }
    os.makedirs(os.path.dirname(os.path.abspath(a.salida)), exist_ok=True)
    tmp = a.salida + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, a.salida)
    print(f"Listo: {a.salida}", file=sys.stderr)


if __name__ == "__main__":
    main()
