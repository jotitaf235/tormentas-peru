#!/usr/bin/env python3
"""
profundidad.py: temperatura del mar en profundidad frente al Perú (0 a 500 m),
con el modelo oceánico global de Copernicus Marine (GLOBAL_ANALYSISFORECAST_PHY_001_024,
1/12°, diario). Escribe data/profundidad.json para la sección experta del boletín.

Calcula:
  - Un corte vertical a lo largo de la costa, a ~50 km mar adentro, de 3.5°S a 18°S.
  - La profundidad de las isotermas de 15 °C y 20 °C frente a puertos clave.
    Con El Niño el agua caliente se hace más profunda (la isoterma de 15 °C baja).
  - Temperatura a 50 m y 100 m en una malla gruesa, para el mapa.

Necesita una cuenta gratuita de Copernicus Marine. Las credenciales se leen SOLO de
variables de entorno (en GitHub: secretos del repositorio), nunca se escriben en el código:
    COPERNICUSMARINE_SERVICE_USERNAME
    COPERNICUSMARINE_SERVICE_PASSWORD

Uso:
    pip install copernicusmarine numpy
    python scripts/profundidad.py
"""
import json, os, sys
from datetime import datetime, timedelta, timezone

import numpy as np

SALIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "profundidad.json")
DATASET = "cmems_mod_glo_phy-thetao_anfc_0.083deg_P1D-m"
PROF_MAX = 500
PUERTOS = [("Paita", -5.08), ("Chicama", -7.69), ("Chimbote", -9.46), ("Callao", -12.07),
           ("Pisco", -13.71), ("Ilo", -17.64)]
costa = lambda la: -70.4 - 0.79 * (la + 18.3)   # línea de costa aproximada (lon)


def main():
    if not (os.environ.get("COPERNICUSMARINE_SERVICE_USERNAME") and os.environ.get("COPERNICUSMARINE_SERVICE_PASSWORD")):
        print("SIN_CREDENCIALES: define COPERNICUSMARINE_SERVICE_USERNAME y COPERNICUSMARINE_SERVICE_PASSWORD.",
              file=sys.stderr)
        return
    import copernicusmarine

    hoy = datetime.now(timezone.utc).date()
    ds = None
    for atras in range(0, 4):   # el análisis del día puede no estar listo aún
        dia = hoy - timedelta(days=atras)
        try:
            ds = copernicusmarine.open_dataset(
                dataset_id=DATASET, variables=["thetao"],
                minimum_longitude=-85, maximum_longitude=-70, minimum_latitude=-19, maximum_latitude=-2,
                minimum_depth=0, maximum_depth=PROF_MAX,
                start_datetime=f"{dia}T00:00:00", end_datetime=f"{dia}T23:59:59")
            if ds.sizes.get("time", 0) > 0:
                break
        except Exception as e:
            print(f"Aviso: {dia} no disponible ({e})", file=sys.stderr)
            ds = None
    if ds is None:
        print("Aviso: no se pudo abrir el dataset de Copernicus.", file=sys.stderr)
        return

    T = ds["thetao"].isel(time=0).load()
    prof = [float(z) for z in T["depth"].values]
    fecha = str(ds["time"].values[0])[:10]

    def perfil(la, lo):
        """Perfil en el primer punto mar adentro con agua de al menos 400 m de fondo
        (la plataforma continental es poco profunda y no llega a la isoterma de 15 °C)."""
        mejor = None
        for extra in np.arange(0, -2.01, -0.125):
            p = T.sel(latitude=la, longitude=lo + extra, method="nearest").values.astype(float)
            validos = [k for k in range(len(p)) if not np.isnan(p[k])]
            if not validos:
                continue
            if mejor is None or validos[-1] > mejor[0]:
                mejor = (validos[-1], p)
            if prof[validos[-1]] >= 400:
                break
        if mejor is None:
            return [None] * len(prof)
        return [None if np.isnan(v) else round(float(v), 2) for v in mejor[1]]

    def isoterma(p, nivel):
        """Profundidad (m) donde la temperatura cruza `nivel` por primera vez al bajar."""
        for k in range(len(p) - 1):
            a, b = p[k], p[k + 1]
            if a is None or b is None:
                continue
            if (a - nivel) * (b - nivel) <= 0 and a != b:
                return round(prof[k] + (nivel - a) / (b - a) * (prof[k + 1] - prof[k]), 1)
        return None

    # corte a lo largo de la costa, a ~0.5° mar adentro
    lats = [round(x, 2) for x in np.arange(-3.5, -18.01, -0.25)]
    corte = [perfil(la, costa(la) - 0.3) for la in lats]          # [lat][prof]
    seccion = [[corte[i][k] for i in range(len(lats))] for k in range(len(prof))]  # [prof][lat]

    puertos = []
    for n, la in PUERTOS:
        p = perfil(la, costa(la) - 0.3)
        puertos.append({"n": n, "la": la, "z15": isoterma(p, 15), "z20": isoterma(p, 20),
                        "t0": p[0], "t50": p[min(range(len(prof)), key=lambda k: abs(prof[k] - 50))],
                        "t100": p[min(range(len(prof)), key=lambda k: abs(prof[k] - 100))]})

    # mapas gruesos (0.5°) a 50 y 100 m
    mapas = {}
    for z in (50, 100):
        capa = T.sel(depth=z, method="nearest").coarsen(latitude=6, longitude=6, boundary="trim").mean()
        mapas[str(z)] = {"la": [round(float(x), 2) for x in capa["latitude"].values],
                         "lo": [round(float(x), 2) for x in capa["longitude"].values],
                         "t": [[None if np.isnan(v) else round(float(v), 1) for v in fila] for fila in capa.values]}

    out = {"generado": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "fecha": fecha,
           "fuente": "Copernicus Marine, GLOBAL_ANALYSISFORECAST_PHY_001_024 (Mercator Ocean)",
           "prof": [round(z, 1) for z in prof], "lats": lats, "seccion": seccion, "puertos": puertos, "mapas": mapas}
    with open(SALIDA + ".tmp", "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(SALIDA + ".tmp", SALIDA)
    print(json.dumps({"fecha": fecha, "niveles": len(prof), "puertos": puertos}, ensure_ascii=False))


if __name__ == "__main__":
    main()
