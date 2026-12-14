# Monitor El Niño Perú

Mapa público e interactivo de lluvias y tormentas para todo el Perú, con pronóstico de 48 horas que se actualiza solo cada hora.

## Qué hay en este proyecto

| Archivo | Para qué sirve |
|---|---|
| `index.html` | Portada: estado de El Niño, cifras clave, resumen del día y accesos (fondo animado con el mar real). |
| `mapa.html` | Mapa en vivo: riesgo, lluvia, tormentas, rayos, mar y capas expertas, hora por hora. |
| `pronostico.html` | Pronóstico por zonas (hoy y mañana) y alertas por departamento. |
| `nino.html` | El Niño y el mar: Niño 1+2, estaciones de IMARPE, escala ICEN y el mar en profundidad (Copernicus). |
| `aprendizaje.html` | El modelo que aprende, indicadores y umbrales, fuentes de datos. |
| `metodologia.html` | Ingredientes, fórmulas, modelo, límites y referencias científicas. |
| `assets/layout.js` | Menú y pie compartidos. Para agregar una página, súmala aquí. |
| `assets/app.js`, `assets/estilos.css` | Lógica (Leaflet, cálculo del riesgo, gráficos) y estilos compartidos. |
| `data/latest.json` | Los datos que lee el mapa. Lo reescribe el script cada hora. |
| `data/departamentos.geojson` | Límites de los 25 departamentos (INEI, vía peru-geojson). |
| `data/paises.json` | Contorno del Perú y países vecinos (Natural Earth, vía world-atlas). |
| `scripts/actualizar_datos.py` | Descarga GFS de Open-Meteo, el mar de Open-Meteo Marine y Niño 1+2 de NOAA, y escribe `data/latest.json`. |
| `scripts/mar.py` | Lee el Boletín Diario Oceanográfico de IMARPE (12 estaciones costeras) y la temperatura del mar de NOAA OISST; escribe `data/mar.json`. |
| `scripts/profundidad.py` | Temperatura del mar hasta 300 m con Copernicus Marine: corte costero e isotermas de 15 y 20 °C. Escribe `data/profundidad.json`. |
| `scripts/aprender.py` | Verifica los pronósticos contra los METAR de 23 aeropuertos, reentrena el modelo propio y escribe `data/aprendizaje/`. |
| `.github/workflows/actualizar.yml` | Corre el script cada hora en GitHub Actions y guarda el resultado. |

## Ponerlo en línea (gratis, unos 10 minutos)

1. Crea un repositorio **público** en GitHub, por ejemplo `tormentas-peru`.
2. Sube todo el contenido de esta carpeta, incluida la carpeta oculta `.github`. Lo más simple es instalar GitHub Desktop, o desde la terminal:
   ```
   git init
   git add .
   git commit -m "Primera versión"
   git branch -M main
   git remote add origin https://github.com/TU-USUARIO/tormentas-peru.git
   git push -u origin main
   ```
3. En el repositorio: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, rama `main`, carpeta `/ (root)`. En uno o dos minutos el mapa queda en `https://TU-USUARIO.github.io/tormentas-peru/`.
4. En **Settings → Actions → General → Workflow permissions**, marca **Read and write permissions** para que el workflow pueda guardar los datos.
5. **Copernicus Marine (mar en profundidad):** en **Settings → Secrets and variables → Actions → New repository secret** crea `COPERNICUSMARINE_SERVICE_USERNAME` (tu usuario) y `COPERNICUSMARINE_SERVICE_PASSWORD` (tu contraseña). Quedan cifrados: no aparecen en el código ni en los registros. Nunca los escribas en un archivo del repositorio.
6. En la pestaña **Actions**, abre "Actualizar datos" y pulsa **Run workflow** para la primera carga. Tarda unos 5 minutos. Desde ahí corre solo cada hora: verifica y aprende cada vez, renueva el pronóstico cada 6 h (cuando sale GFS) y el mar una vez al día.

## Probarlo en tu computadora

```
pip install requests
python scripts/actualizar_datos.py
python -m http.server 8000
```
Luego abre `http://localhost:8000`. Abrir `index.html` con doble clic no funciona, porque el navegador bloquea la lectura de `data/` desde archivos locales.

## Cómo funciona la actualización

- El modelo **GFS** de NOAA corre 4 veces al día (00, 06, 12 y 18 UTC). Open-Meteo lo publica unas horas después de cada corrida.
- Cada hora el workflow pide el pronóstico de 423 puntos (malla de 0.5°) en lotes de 50, con 20 segundos de pausa entre lotes para respetar el límite por minuto de la API gratuita. Por eso tarda unos 4 minutos.
- Guarda un cuadro por hora para las próximas 48 horas, con 13 variables por punto (incluida la temperatura y la humedad a 2 m), más la temperatura del mar y la anomalía Niño 1+2.
- Una descarga completa cuesta unas 2 000 llamadas de la cuota gratuita de Open-Meteo (10 000 al día), así que el script solo vuelve a descargar si los datos tienen más de 5.5 h; GFS sale cada 6 h.
- El mapa abierto se recarga solo cada 10 minutos. Si los datos tienen más de 3 horas, el indicador de arriba se pone naranja.

## Cómo aprende

1. Cada corrida guarda, para 23 aeropuertos, el pronóstico a ~6 h y a ~24 h: las 11 variables de GFS, la probabilidad del índice de reglas, la de GFS y la del modelo propio.
2. Cuando pasa esa hora, baja los METAR del aeropuerto (aviationweather.gov) y anota si llovió (RA, DZ, SH) y si hubo tormenta (TS, VCTS) en una ventana de ±1.5 h.
3. Con los casos verificados (últimos 45 días) entrena una regresión logística para lluvia y otra para tormenta, con la hora del día, la región, el plazo y el calor del mar como variables extra.
4. La evalúa con el 20 % más reciente de los casos, que no usó para entrenar, contra GFS, el índice de reglas y la climatología. Solo se marca **activa** si le gana a GFS; recién entonces aparece la capa "Aprendida" en el mapa.
5. En la versión con Claude, cada corrida revisa los peores fallos y escribe una nota en la bitácora (`python scripts/aprender.py --nota "..."`).

## Límites que conviene saber

- La API gratuita de Open-Meteo es **solo para uso no comercial**. Si el proyecto se vuelve comercial, necesitas su plan de pago.
- GitHub puede retrasar los workflows programados en horas de mucha carga, y los desactiva si el repositorio pasa 60 días sin actividad. Si ves los datos viejos, revisa la pestaña Actions.
- Los umbrales de cada indicador son un punto de partida razonable, no una calibración. Para calibrarlos, compara con rayos observados (GOES GLM) y lluvia observada (GPM IMERG) en eventos como 2017, 2023 o el Niño costero actual.
- GFS tiene unos 25 km de resolución: no ve bien la neblina costera, la inversión térmica de Lima ni los valles andinos.
- **No es un aviso oficial.** Los avisos de SENAMHI e INDECI siempre mandan.

## Ideas para la siguiente versión

- Rayos reales del satélite GOES-East (GLM) como capa "observado ahora".
- Comparar el modelo GFS con ECMWF, también disponible en Open-Meteo.
- Avisos por Telegram cuando una ciudad pase a riesgo alto.
- Calibrar los umbrales con ERA5 y los rayos de GLM de 2017 y 2023.
