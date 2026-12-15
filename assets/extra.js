// Monitor Clima Perú: observaciones de la última hora, ríos (ANA/SENAMHI) y clima y salud (dengue).
// Se apoya en app.js, que expone window.__MAP (mapa en vivo), window.__D (pronóstico) y window.__fresh.
{
const $ = id => document.getElementById(id);
const PAGE = document.body.dataset.page;
const nf = new Intl.NumberFormat('es-PE');
const nf1 = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 });
const hfmt = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const get = u => fetch(u + (u.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
const hace = t => { const m = Math.round((Date.now() - t) / 60000); return m < 60 ? `hace ${m} min` : m < 2880 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`; };
const dark = () => matchMedia('(prefers-color-scheme: dark)').matches && document.documentElement.dataset.theme !== 'light' || document.documentElement.dataset.theme === 'dark';
function base(m) {
  L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${dark() ? 'Dark' : 'Light'}_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
    { maxZoom: 16, attribution: '© Esri, HERE, Garmin, © OpenStreetMap' }).addTo(m);
}

/* ---------------- Observaciones de la última hora (METAR) ---------------- */
const AERO = { SPME: ['Tumbes', -3.55, -80.38], SPYL: ['Talara', -4.58, -81.25], SPUR: ['Piura', -5.21, -80.62], SPHI: ['Chiclayo', -6.79, -79.83], SPJR: ['Cajamarca', -7.14, -78.49], SPRU: ['Trujillo', -8.08, -79.11], SPEO: ['Chimbote', -9.15, -78.52], SPHZ: ['Huaraz', -9.35, -77.6], SPJC: ['Lima', -12.02, -77.11], SPSO: ['Pisco', -13.74, -76.22], SPZA: ['Nazca', -14.85, -74.96], SPQU: ['Arequipa', -16.34, -71.58], SPTN: ['Tacna', -18.05, -70.28], SPJJ: ['Jauja', -11.78, -75.47], SPHO: ['Ayacucho', -13.15, -74.2], SPZO: ['Cusco', -13.54, -71.94], SPJL: ['Juliaca', -15.47, -70.16], SPNC: ['Huánuco', -9.88, -76.2], SPST: ['Tarapoto', -6.51, -76.37], SPJA: ['Rioja', -6.07, -77.16], SPQT: ['Iquitos', -3.78, -73.31], SPCL: ['Pucallpa', -8.38, -74.57], SPTU: ['Puerto Maldonado', -12.61, -69.23] };
let OBS = null;
function ultimas(obs) {
  const u = {};
  for (const o of obs || []) if (AERO[o.st] && (!u[o.st] || o.t > u[o.st].t)) u[o.st] = o;
  return Object.values(u);
}
function leerMetar(raw) {
  const r = (raw || '').split(/ (RMK|TEMPO|BECMG|NOSIG)\b/)[0];
  const tt = / (M?\d\d)\/(M?\d\d)? /.exec(r + ' ');
  const n = x => x == null ? null : x[0] === 'M' ? -+x.slice(1) : +x;
  const vis = / (\d{4}) /.exec(r);
  return { t: tt ? n(tt[1]) : null, td: tt ? n(tt[2]) : null, vis: vis ? +vis[1] : (/CAVOK/.test(r) ? 9999 : null) };
}
function tiempoObs(o) { return o.ts ? ['Tormenta', '#7b3fe4'] : o.ll ? ['Lluvia', '#2f7fe0'] : ['Sin lluvia', '#8aa1a6']; }
async function cargarObs() {
  try { OBS = await get('data/aprendizaje/obs.json'); } catch (e) { return; }
  const u = ultimas(OBS);
  if (u.length) { window.__OBS_T = Math.max(...u.map(o => o.t)) * 1000; window.__fresh && window.__fresh(); }
  if (PAGE === 'mapa') capaAhora(u);
  if (PAGE === 'inicio') portadaAhora(u);
}
function capaAhora(u) {
  const m = window.__MAP; if (!m || m.__ahora) return; m.__ahora = true;
  const g = L.layerGroup();
  for (const o of u) {
    const [n, la, lo] = AERO[o.st], [txt, col] = tiempoObs(o), viejo = Date.now() / 1000 - o.t > 3 * 3600, x = leerMetar(o.raw);
    L.circleMarker([la, lo], { radius: o.ts || o.ll ? 9 : 6, color: '#fff', weight: 2, fillColor: col, fillOpacity: viejo ? .35 : .95 })
      .bindPopup(`<b>${esc(n)}</b><br>${txt}${x.t != null ? ` · ${x.t} °C` : ''}${x.t != null && x.td != null ? ` · humedad ${Math.round(100 * Math.exp(17.625 * x.td / (243.04 + x.td)) / Math.exp(17.625 * x.t / (243.04 + x.t)))} %` : ''}<br><small>Observado ${hfmt.format(new Date(o.t * 1000))} (${hace(o.t * 1000)}) · METAR ${o.st}</small>`)
      .addTo(g);
  }
  const C = L.Control.extend({
    options: { position: 'topright' },
    onAdd() {
      const d = L.DomUtil.create('label', 'ahora-ctl');
      d.innerHTML = `<input type="checkbox" checked> <span><b>Ahora mismo</b><small>Lluvia observada en ${u.length} aeropuertos</small></span>`;
      L.DomEvent.disableClickPropagation(d);
      d.querySelector('input').addEventListener('change', e => e.target.checked ? g.addTo(m) : g.remove());
      return d;
    }
  });
  m.addControl(new C()); g.addTo(m);
}
function portadaAhora(u) {
  const el = $('ahora'); if (!el) return;
  const ll = u.filter(o => o.ll || o.ts).map(o => AERO[o.st][0]);
  el.innerHTML = `<b>Ahora mismo</b> ${ll.length ? `llueve en ${ll.join(', ')}` : `no se reporta lluvia en los ${u.length} aeropuertos del país`} <small>(METAR, ${hace(Math.max(...u.map(o => o.t)) * 1000)})</small>`;
}

/* ---------------- Ríos ---------------- */
const ECOL = { emergencia: '#e0412f', alerta: '#f08a24', normal: '#2fae7a', sd: '#8aa1a6' };
const ENOM = { emergencia: 'Emergencia', alerta: 'Alerta', normal: 'Normal', sd: 'Sin dato reciente' };
let RIOS = null;
function fmtV(e) { return e.v == null ? '—' : `${nf1.format(e.v)} ${e.u || ''}`.trim(); }
function ratio(e) { if (e.v == null || !e.ua) return -1; return e.tipo === 'nivel' ? 1 + (e.v - e.ua) / Math.max((e.ue || e.ua) - e.ua, .5) : e.v / e.ua; }
function margen(e) {
  if (e.v == null || !e.ua) return ENOM[e.estado];
  if (e.tipo === 'nivel') { const d = e.v - e.ua; return `${nf1.format(Math.abs(d))} m ${d >= 0 ? 'sobre' : 'bajo'} la alerta`; }
  return `${Math.round(100 * e.v / e.ua)} % del umbral`;
}
function chartSerie(e, w = 640, h = 220) {
  const s = (e.serie || []).map(([t, v]) => [Date.parse(t), v]); if (s.length < 2) return '<p class="lead">Sin serie reciente.</p>';
  const xs = s.map(p => p[0]), ys = s.map(p => p[1]).concat([e.ua, e.ue].filter(x => x && x < Math.max(...s.map(p => p[1])) * 2.2));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), pad = (y1 - y0) * .08 || 1;
  const X = t => 60 + (t - x0) / (x1 - x0 || 1) * (w - 72), Y = v => h - 26 - (v - (y0 - pad)) / ((y1 + pad) - (y0 - pad)) * (h - 40);
  const line = s.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
  const um = (v, c, n) => v && v <= y1 + pad && v >= y0 - pad ? `<line x1="60" x2="${w - 12}" y1="${Y(v)}" y2="${Y(v)}" stroke="${c}" stroke-dasharray="5 4" stroke-width="1.5"/><text x="${w - 14}" y="${Y(v) - 5}" text-anchor="end" fill="${c}" font-size="12">${n} ${nf1.format(v)}</text>` : '';
  const ticks = [y0, (y0 + y1) / 2, y1].map(v => `<text x="54" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="currentColor" opacity=".7">${nf1.format(v)}</text>`).join('');
  const d0 = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'short' });
  return `<svg viewBox="0 0 ${w} ${h}" class="rchart" role="img" aria-label="Serie de ${esc(e.var)} en ${esc(e.n)}">${ticks}
   <path d="${line} L${X(x1)},${h - 26} L${X(x0)},${h - 26}Z" fill="${ECOL[e.estado]}" opacity=".12"/><path d="${line}" fill="none" stroke="${ECOL[e.estado]}" stroke-width="2.2"/>
   ${um(e.ua, '#f08a24', 'Alerta')}${um(e.ue, '#e0412f', 'Emergencia')}
   <text x="60" y="${h - 6}" font-size="11" fill="currentColor" opacity=".7">${d0.format(new Date(x0))}</text><text x="${w - 12}" y="${h - 6}" text-anchor="end" font-size="11" fill="currentColor" opacity=".7">${d0.format(new Date(x1))}</text></svg>`;
}
function spark(e) {
  const s = (e.serie || []).slice(-48).map(p => p[1]); if (s.length < 2) return '';
  const a = Math.min(...s), b = Math.max(...s), w = 90, h = 26;
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path d="${s.map((v, i) => `${i ? 'L' : 'M'}${(i / (s.length - 1) * w).toFixed(1)},${(h - 2 - (v - a) / ((b - a) || 1) * (h - 4)).toFixed(1)}`).join('')}" fill="none" stroke="${ECOL[e.estado]}" stroke-width="1.6"/></svg>`;
}
function detalleRio(e) {
  const el = $('rDet'); if (!el) return;
  el.innerHTML = `<div class="rdh"><span class="dot" style="background:${ECOL[e.estado]}"></span><div><small>${esc(e.rio || 'Río')} · ${esc(e.dep || '')}</small><h3>${esc(e.n)}</h3></div></div>
   <div class="rkv"><div><small>${esc(e.var || 'Último dato')}</small><b>${fmtV(e)}</b><em>${e.f ? hfmt.format(new Date(e.f)) : ''} ${e.tend === '+' ? '▲ subiendo' : e.tend === '-' ? '▼ bajando' : ''}</em></div>
   <div><small>Umbral de alerta</small><b>${e.ua ? nf1.format(e.ua) : '—'}</b><em>Emergencia: ${e.ue ? nf1.format(e.ue) : '—'}</em></div>
   <div><small>Estado</small><b style="color:${ECOL[e.estado]}">${ENOM[e.estado]}</b><em>${e.ua && e.v != null ? margen(e) : ''}</em></div></div>
   ${chartSerie(e)}<p class="src">Fuente: ${esc(e.fuente || 'ANA')} vía <a href="${esc(RIOS.url)}">Observatorio del Agua de la ANA</a>. Umbrales oficiales de la estación.</p>`;
}
async function paginaRios() {
  try { RIOS = await get('data/rios.json'); } catch (e) { $('rRes').innerHTML = '<p class="lead">Aún no hay datos de ríos. Se cargan en la próxima actualización.</p>'; return; }
  const E = RIOS.estaciones.filter(e => e.la && e.lo);
  const c = RIOS.resumen || {};
  $('rRes').innerHTML = ['emergencia', 'alerta', 'normal', 'sd'].map(k => `<button class="rk" data-f="${k}" style="--c:${ECOL[k]}"><b>${c[k] ?? 0}</b><small>${ENOM[k]}</small></button>`).join('')
    + `<p class="upd2">Actualizado ${hace(Date.parse(RIOS.generado))} · ${E.length} estaciones</p>`;
  const m = L.map('rMap', { zoomControl: true, minZoom: 4, maxZoom: 12 }).fitBounds([[-18.4, -81.4], [-0.1, -68.7]]); base(m);
  const mk = {};
  for (const e of [...E].sort((a, b) => ['sd', 'normal', 'alerta', 'emergencia'].indexOf(a.estado) - ['sd', 'normal', 'alerta', 'emergencia'].indexOf(b.estado))) {
    const big = e.estado === 'alerta' || e.estado === 'emergencia';
    mk[e.id] = L.circleMarker([e.la, e.lo], { radius: big ? 9 : 5.5, color: '#fff', weight: big ? 2 : 1, fillColor: ECOL[e.estado], fillOpacity: .95 })
      .bindTooltip(`${esc(e.n)} · ${fmtV(e)}`).on('click', () => sel(e)).addTo(m);
  }
  let filtro = 'todas', q = '';
  const lista = () => {
    const f = E.filter(e => (filtro === 'todas' || e.estado === filtro || (filtro === 'caudal' && e.tipo === 'caudal') || (filtro === 'nivel' && e.tipo === 'nivel'))
      && (!q || (e.n + ' ' + (e.rio || '') + ' ' + (e.dep || '')).toLowerCase().includes(q)))
      .sort((a, b) => ['emergencia', 'alerta', 'normal', 'sd'].indexOf(a.estado) - ['emergencia', 'alerta', 'normal', 'sd'].indexOf(b.estado) || ratio(b) - ratio(a));
    $('rList').innerHTML = f.slice(0, 200).map(e => `<button class="ri" data-id="${e.id}"><span class="dot" style="background:${ECOL[e.estado]}"></span><span class="rn"><b>${esc(e.n)}</b><small>${esc(e.rio || '')}${e.dep ? ' · ' + esc(e.dep) : ''}</small></span>${spark(e)}<span class="rv"><b>${fmtV(e)}</b><small>${margen(e)}</small></span></button>`).join('') || '<p class="lead">Ninguna estación coincide.</p>';
  };
  function sel(e) { detalleRio(e); m.setView([e.la, e.lo], Math.max(m.getZoom(), 7)); mk[e.id]?.openTooltip(); }
  $('rList').addEventListener('click', ev => { const b = ev.target.closest('.ri'); if (b) { sel(E.find(e => e.id === b.dataset.id)); $('rDet').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } });
  $('rRes').addEventListener('click', ev => { const b = ev.target.closest('.rk'); if (b) { filtro = filtro === b.dataset.f ? 'todas' : b.dataset.f; document.querySelectorAll('.rk,.rf button').forEach(x => x.setAttribute('aria-pressed', x.dataset.f === filtro)); lista(); } });
  document.querySelector('.rf')?.addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) { filtro = b.dataset.f; document.querySelectorAll('.rk,.rf button').forEach(x => x.setAttribute('aria-pressed', x.dataset.f === filtro)); lista(); } });
  $('rQ').addEventListener('input', ev => { q = ev.target.value.trim().toLowerCase(); lista(); });
  lista();
  const top = [...E].sort((a, b) => ['emergencia', 'alerta', 'normal', 'sd'].indexOf(a.estado) - ['emergencia', 'alerta', 'normal', 'sd'].indexOf(b.estado) || ratio(b) - ratio(a))[0];
  if (top) detalleRio(top);
}

/* ---------------- Clima y salud: dengue ---------------- */
// Aptitud térmica para la transmisión del dengue por Aedes aegypti:
// curva tipo Brière con mínimo 17,8 °C, máximo 34,6 °C y óptimo cerca de 29 °C (Mordecai et al., 2017).
const T0 = 17.8, TM = 34.6;
const briere = T => T <= T0 || T >= TM ? 0 : T * (T - T0) * Math.sqrt(TM - T);
const BMAX = (() => { let b = 0; for (let T = T0; T < TM; T += .05) b = Math.max(b, briere(T)); return b; })();
const apt = T => briere(T) / BMAX;
function aptitudPuntos(D) {
  if (!D?.vars?.t2) return [];
  const nF = D.vars.t2.length;
  return D.puntos.map(([la, lo, el], j) => {
    let s = 0, t = 0, h = 0, n = 0;
    for (let f = 0; f < nF; f++) { const T = D.vars.t2[f][j], H = D.vars.hr2?.[f]?.[j]; if (T == null) continue; s += apt(T); t += T; h += H ?? 60; n++; }
    if (!n) return null;
    const hum = h / n, fh = hum >= 60 ? 1 : Math.max(.35, hum / 60);   // aire muy seco: menos supervivencia del mosquito
    return { la, lo, el, a: s / n * fh, t: t / n, h: hum };
  }).filter(Boolean);
}
const APAL = [[0, [238, 242, 241]], [.2, [253, 228, 160]], [.45, [246, 170, 80]], [.7, [222, 85, 45]], [1, [150, 20, 40]]];
function acol(v) { for (let i = 1; i < APAL.length; i++) if (v <= APAL[i][0]) { const [a, ca] = APAL[i - 1], [b, cb] = APAL[i], k = (v - a) / (b - a); return `rgb(${ca.map((c, z) => Math.round(c + (cb[z] - c) * k)).join(',')})`; } return 'rgb(150,20,40)'; }
function dentro(p, ring) { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) c = !c; } return c; }
function enDep(p, g) { const rs = g.type === 'Polygon' ? [g.coordinates] : g.coordinates; return rs.some(r => dentro(p, r[0])); }
let SALUD_OK = false;
async function paginaSalud(first) {
  const D = window.__D;
  if (!SALUD_OK) {
    SALUD_OK = true;
    try { const g = await get('data/salud/dengue.json'); dengueCifras(g); } catch (e) { $('dK').innerHTML = '<p class="lead">Aún no hay cifras del CDC-MINSA. Se cargan en la próxima actualización.</p>'; }
  }
  if (!D || $('sMap').dataset.on) return; $('sMap').dataset.on = '1';
  const P = aptitudPuntos(D), m = L.map('sMap', { minZoom: 4, maxZoom: 9 }).fitBounds([[-18.4, -81.4], [-0.1, -68.7]]); base(m);
  const r = (D.meta.res || .5) / 2;
  for (const p of P) if (p.a > .02) L.rectangle([[p.la - r, p.lo - r], [p.la + r, p.lo + r]], { stroke: false, fillColor: acol(p.a), fillOpacity: .72 })
    .bindTooltip(`Aptitud ${Math.round(p.a * 100)} / 100 · ${nf1.format(p.t)} °C de media · humedad ${Math.round(p.h)} %`).addTo(m);
  try {
    const gj = await get('data/departamentos.geojson');
    L.geoJSON(gj, { interactive: false, style: { color: dark() ? '#e4f3f1' : '#0c2a33', weight: 1, opacity: .5, fill: false } }).addTo(m);
    const deps = gj.features.map(f => { const ps = P.filter(p => enDep([p.lo, p.la], f.geometry)); const n = (f.properties.NOMBDEP || f.properties.n || f.properties.name || '').toString(); return { n, a: ps.length ? Math.max(...ps.map(p => p.a)) : 0, m: ps.length ? ps.reduce((s, p) => s + p.a, 0) / ps.length : 0 }; })
      .sort((a, b) => b.a - a.a);
    $('sDeps').innerHTML = deps.slice(0, 12).map(d => `<li><span>${esc(d.n)}</span><i style="--w:${Math.round(d.a * 100)}%;--c:${acol(d.a)}"></i><b>${Math.round(d.a * 100)}</b></li>`).join('');
  } catch (e) { }
  $('sLeg').innerHTML = `<span>Baja</span><i style="background:linear-gradient(90deg,${[0, .25, .5, .75, 1].map(acol).join(',')})"></i><span>Muy alta</span>`;
  $('sAct').textContent = `Calculado con el pronóstico GFS de ${hfmt.format(new Date(D.meta.generado))} (temperatura y humedad a 2 m, próximas 48 h).`;
}
function dengueCifras(g) {
  const fmt = x => x == null ? '—' : nf.format(x);
  const varp = g.casos && g.casos_prev ? Math.round(100 * (g.casos - g.casos_prev) / g.casos_prev) : null;
  $('dK').innerHTML = `<div><small>Casos notificados ${g.anio || ''}</small><b>${fmt(g.casos)}</b><em>hasta la semana ${g.se ?? '—'}</em></div>
   <div><small>Defunciones</small><b>${fmt(g.defunciones)}</b><em>confirmadas y en investigación</em></div>
   <div><small>Mismo periodo ${g.anio_prev || 'año anterior'}</small><b>${fmt(g.casos_prev)}</b><em>${varp != null ? (varp >= 0 ? '+' : '') + varp + ' % este año' : ''}</em></div>`;
  const pa = g.por_anio;
  if (pa?.anios?.length) {
    const w = 560, h = 210, mx = Math.max(...pa.casos), bw = (w - 40) / pa.anios.length;
    $('dAnios').innerHTML = `<svg viewBox="0 0 ${w} ${h}" class="rchart" role="img" aria-label="Casos de dengue por año">${pa.anios.map((a, i) => { const bh = (pa.casos[i] / mx) * (h - 50), x = 20 + i * bw; const last = i === pa.anios.length - 1; return `<rect x="${x + 6}" y="${h - 24 - bh}" width="${bw - 12}" height="${bh}" rx="4" fill="${last ? '#c8361f' : '#2f7fe0'}" opacity="${last ? 1 : .55}"/><text x="${x + bw / 2}" y="${h - 8}" text-anchor="middle" font-size="12" fill="currentColor">${a}</text><text x="${x + bw / 2}" y="${h - 30 - bh}" text-anchor="middle" font-size="11.5" fill="currentColor">${nf.format(pa.casos[i])}</text>`; }).join('')}</svg>
     <p class="src">Casos acumulados hasta la misma semana de cada año. El último año va en rojo.</p>`;
  }
  const dp = g.departamentos || [];
  if (dp.length && $('dDeps')) {
    const mx = dp[0].casos;
    $('dDeps').innerHTML = `<h3 class="h3s">Casos por departamento en ${g.anio}</h3><ol class="sdeps dd">${dp.map(d => `<li><span>${esc(d.n)}</span><i style="--w:${Math.max(1, Math.round(100 * d.casos / mx))}%;--c:#c8361f"></i><b>${nf.format(d.casos)}</b></li>`).join('')}</ol>`;
  }
  $('dSrc').innerHTML = `Fuente: <a href="${esc(g.url)}">${esc(g.fuente)}</a>, semana epidemiológica ${g.se ?? '—'}. Revisado ${hace(Date.parse(g.generado))}. <a href="${esc(g.pagina)}">Sala situacional oficial →</a>`;
  if (PAGE === 'inicio') return;
}

/* ---------------- Portada ---------------- */
async function portadaExtra() {
  try {
    const r = await get('data/rios.json'), c = r.resumen || {}, n = (c.alerta || 0) + (c.emergencia || 0);
    $('kR').textContent = n; $('kRs').textContent = n ? `${c.emergencia || 0} en emergencia, ${c.alerta || 0} en alerta` : 'todos bajo su umbral';
  } catch (e) { $('kRs').textContent = 'en la próxima actualización'; }
  try {
    const g = await get('data/salud/dengue.json');
    $('kG').textContent = g.casos ? nf.format(g.casos) : '—'; $('kGs').textContent = g.se ? `casos hasta la semana ${g.se}` : '';
  } catch (e) { $('kGs').textContent = 'en la próxima actualización'; }
}

let INI = false;
window.__extra = first => {
  if (!INI) { INI = true; cargarObs(); if (PAGE === 'rios') paginaRios(); if (PAGE === 'inicio') portadaExtra(); }
  if (PAGE === 'salud') paginaSalud(first);
};
setInterval(cargarObs, 10 * 60 * 1000);
}
