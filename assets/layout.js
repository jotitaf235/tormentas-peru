// Menú y pie de página compartidos por todas las páginas de Monitor Clima Perú.
// Para agregar una página: súmala a PAGINAS y crea el archivo HTML con <body data-page="id">.
{
const PAGINAS = [
  ['inicio', './', 'Portada'],
  ['mapa', 'mapa.html', 'Mapa en vivo'],
  ['pronostico', 'pronostico.html', 'Pronóstico'],
  ['nino', 'nino.html', 'Mar y El Niño'],
  ['rios', 'rios.html', 'Ríos'],
  ['salud', 'salud.html', 'Clima y salud'],
  ['aprendizaje', 'aprendizaje.html', 'Aprendizaje'],
  ['metodologia', 'metodologia.html', 'Metodología'],
];
const actual = document.body.dataset.page || 'inicio';
const logo = '<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="10" fill="#0b3d4a"/><path d="M4 27c5 0 5-4 10-4s5 4 10 4 5-4 10-4 3 2 4 3v10H4z" fill="#c8361f"/><path d="M4 31c5 0 5-3 10-3s5 3 10 3 5-3 10-3 3 1.5 4 2" stroke="#f2a25c" stroke-width="2" fill="none"/><path d="M11 18a6 6 0 0 1 .7-12 8 8 0 0 1 15 2.5A5 5 0 0 1 26 18z" fill="#eaf7f4"/><path d="M20 15l-4 7h4l-2 5 7-9h-4l2-3z" fill="#f2dc3d"/></svg>';
const nav = document.getElementById('site-nav');
if (nav) nav.outerHTML = `<header class="mast"><div class="w">
 <a class="brand" href="./">${logo}<span><b>Monitor Clima Perú</b><small>Tiempo, mar, ríos y salud en tiempo real</small></span></a>
 <nav class="menu" id="menu" aria-label="Páginas">${PAGINAS.map(([id, href, n]) => `<a href="${href}"${id === actual ? ' class="on" aria-current="page"' : ''}>${n}</a>`).join('')}</nav>
 <div class="mright"><div class="live" id="live"><i></i><span id="upd">Cargando…</span></div>
 <button class="burger" id="burger" aria-label="Abrir menú" aria-expanded="false" aria-controls="menu"><span></span><span></span><span></span></button></div>
</div></header>`;
const pie = document.getElementById('site-foot');
if (pie) pie.outerHTML = `<footer class="foot"><div class="w">
 <div class="fcols">
  <div><b class="fb">Monitor Clima Perú</b><p>Proyecto independiente y educativo que sigue el tiempo, el mar, los ríos y sus efectos en la salud en todo el Perú, para El Niño, La Niña o cualquier evento extraordinario, con datos públicos y un modelo que aprende de sus errores.</p></div>
  <div><b>Explora</b>${PAGINAS.slice(1, 7).map(([, h, n]) => `<a href="${h}">${n}</a>`).join('')}</div>
  <div><b>Método</b><a href="metodologia.html">Metodología y fórmulas</a><a href="aprendizaje.html#experto">Indicadores y umbrales</a><a href="aprendizaje.html#fuentes">Fuentes de datos</a><a href="https://github.com/jotitaf235/tormentas-peru">Código en GitHub</a></div>
  <div><b>Fuentes oficiales</b><a href="https://www.senamhi.gob.pe">SENAMHI</a><a href="https://www.gob.pe/enfen">ENFEN</a><a href="https://www.imarpe.gob.pe">IMARPE</a><a href="https://www.igp.gob.pe">IGP</a><a href="https://snirh.ana.gob.pe/onrh/">ANA</a><a href="https://www.dge.gob.pe/sala-situacional-dengue/">CDC-MINSA</a></div>
 </div>
 <p class="warn"><strong>No es un aviso oficial ni representa a ninguna institución.</strong> Ante cualquier emergencia sigue los avisos de SENAMHI, INDECI y el MINSA. Emergencias: 116 (bomberos) y 105 (policía).</p>
 <p id="credit">Datos: GFS (NOAA) vía Open-Meteo (CC BY 4.0) · Mar: IMARPE, NOAA OISST, Copernicus Marine · El Niño: NOAA CPC · Ríos: ANA y SENAMHI (SNIRH) · Salud: CDC-MINSA · Observaciones: METAR · Límites: INEI · Mapa base: © Esri, © OpenStreetMap.</p>
</div></footer>`;
const b = document.getElementById('burger'), m = document.getElementById('menu');
if (b && m && !b.dataset.ok) {
  b.dataset.ok = '1';
  b.addEventListener('click', () => { const o = m.classList.toggle('open'); b.setAttribute('aria-expanded', o); });
  m.addEventListener('click', e => { if (e.target.closest('a')) { m.classList.remove('open'); b.setAttribute('aria-expanded', 'false'); } });
}
}
