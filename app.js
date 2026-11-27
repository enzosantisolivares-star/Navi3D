/* Navi3D: prototipo de navegación 3D (estilo Tesla) + reportes comunitarios (estilo Waze). */
(() => {
'use strict';

// ---------- utilidades ----------
const $ = id => document.getElementById(id);
const R = 6371000, rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
const dist = (a, b) => {
  const dLat = rad(b[1] - a[1]), dLng = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const bearing = (a, b) => {
  const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]));
  const x = Math.cos(rad(a[1])) * Math.sin(rad(b[1])) - Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]));
  return (deg(Math.atan2(y, x)) + 360) % 360;
};
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const angDiff = (a, b) => ((b - a + 540) % 360) - 180;
const fmtDist = m => m >= 1000 ? (m / 1000).toFixed(m >= 10000 ? 0 : 1).replace('.', ',') + ' km' : (m < 100 ? Math.max(10, Math.round(m / 10) * 10) : Math.round(m / 50) * 50) + ' m';
const fmtDur = s => { const m = Math.round(s / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
const fmtClock = d => d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

function cumulative(coords) {
  const c = [0];
  for (let i = 1; i < coords.length; i++) c.push(c[i - 1] + dist(coords[i - 1], coords[i]));
  return c;
}
function along(coords, cum, s) {
  s = Math.max(0, Math.min(s, cum[cum.length - 1]));
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const seg = cum[hi] - cum[lo] || 1;
  return { pt: lerp(coords[lo], coords[hi], (s - cum[lo]) / seg), i: lo };
}
function nearest(coords, cum, p) {
  const k = Math.cos(rad(p[1])) * 111320, kl = 110540;
  let best = { d: Infinity, s: 0, i: 0 };
  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i], b = coords[i + 1];
    const ax = (a[0] - p[0]) * k, ay = (a[1] - p[1]) * kl, bx = (b[0] - p[0]) * k, by = (b[1] - p[1]) * kl;
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L));
    const x = ax + t * dx, y = ay + t * dy, d = Math.hypot(x, y);
    if (d < best.d) best = { d, s: cum[i] + t * (cum[i + 1] - cum[i]), i };
  }
  return best;
}

// ---------- tipos de reporte ----------
const ICONS = {
  accidente: '<path d="M4 15l2-5h9l2 5v3H4z"/><circle cx="7.5" cy="18" r="1.5"/><circle cx="14" cy="18" r="1.5"/><path d="M18 3l1 3 3 1-3 1-1 3"/>',
  policia: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M12 9l1 2 2 .3-1.5 1.4.4 2.1L12 14l-1.9.8.4-2.1L9 11.3l2-.3z"/>',
  peligro: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>',
  taco: '<rect x="4" y="4" width="16" height="4.5" rx="2"/><rect x="4" y="10" width="16" height="4.5" rx="2"/><rect x="4" y="16" width="16" height="4.5" rx="2"/>',
  obra: '<path d="M9 4h6l4 16H5z"/><path d="M7.5 11h9M6.5 15.5h11"/><path d="M3 20h18"/>',
  camara: '<rect x="3" y="7" width="18" height="12" rx="2.5"/><circle cx="12" cy="13" r="3.5"/><path d="M8 7l1.5-3h5L16 7"/>'
};
const TYPES = {
  accidente: { label: 'Accidente', color: '#e5484d', ttl: 60, say: 'Accidente reportado' },
  policia: { label: 'Policía', color: '#2f7bff', ttl: 45, say: 'Control policial reportado' },
  peligro: { label: 'Peligro', color: '#f5a524', ttl: 60, say: 'Peligro en la vía' },
  taco: { label: 'Taco', color: '#c0262d', ttl: 30, say: 'Taco más adelante' },
  obra: { label: 'Obra', color: '#ff7a1a', ttl: 60 * 24 * 7, say: 'Obras en la vía' },
  camara: { label: 'Cámara', color: '#5b6470', ttl: 60 * 24 * 30, say: 'Cámara de velocidad' }
};
const svgIco = t => `<svg viewBox="0 0 24 24">${ICONS[t]}</svg>`;

const PLACES = [
  { name: 'Costanera Center', c: [-70.6063, -33.4173] },
  { name: 'Aeropuerto SCL', c: [-70.7858, -33.3930] },
  { name: 'Plaza de Armas', c: [-70.6506, -33.4378] },
  { name: 'Estadio Nacional', c: [-70.6106, -33.4646] },
  { name: 'Parque Arauco', c: [-70.5785, -33.4021] }
];
const SANTIAGO = [-70.6345, -33.4372];

// ---------- estado ----------
const S = {
  token: '', map: null, night: true, pitch3d: true, traffic: true,
  me: null, meSpeed: 0, meHeading: 0, gpsOk: false,
  dest: null, routes: [], sel: 0, route: null,
  mode: 'explore', // explore | preview | nav
  sim: false, simS: 0, simV: 0, simX: 1, s: 0, offCount: 0,
  follow: true, spoken: new Set(), reports: [], markers: new Map(),
  puck: null, destMarker: null, lastFrame: 0, lastRouteDraw: 0
};

// ---------- token ----------
function start() {
  S.token = (window.MAPBOX_TOKEN || '').trim() || store.get('mbtoken', '');
  if (!S.token.startsWith('pk.')) {
    $('gate').hidden = false;
    $('tokenOk').onclick = () => {
      const v = $('tokenIn').value.trim();
      if (!v.startsWith('pk.')) { $('tokenIn').focus(); return; }
      store.set('mbtoken', v); location.reload();
    };
    return;
  }
  init();
}

// ---------- mapa ----------
function init() {
  mapboxgl.accessToken = S.token;
  const h = new Date().getHours();
  S.night = h >= 20 || h < 7;
  document.body.classList.toggle('night', S.night);
  const map = S.map = new mapboxgl.Map({
    container: 'map', style: 'mapbox://styles/mapbox/standard',
    config: { basemap: { lightPreset: preset(), show3dObjects: true, showPointOfInterestLabels: true, showTransitLabels: false } },
    center: SANTIAGO, zoom: 15.5, pitch: 62, bearing: -30, antialias: true, language: 'es',
    attributionControl: true
  });
  map.on('error', e => { if (e && e.error && /401|403|token/i.test(String(e.error.message || e.error.status))) { store.set('mbtoken', ''); toast('Token inválido. Vuelve a cargar y pégalo de nuevo.'); } });
  map.on('style.load', () => { addLayers(); loadReports(); });
  map.on('dragstart', () => { if (S.mode === 'nav') { S.follow = false; $('bCenter').classList.add('on'); } });
  map.on('click', e => { if (S.mode === 'explore') pickPoint([e.lngLat.lng, e.lngLat.lat]); });

  const el = document.createElement('div'); el.className = 'puck';
  el.innerHTML = '<svg viewBox="0 0 56 56"><circle cx="28" cy="28" r="24" fill="#2f7bff" fill-opacity=".18"/><path d="M28 8l13 34-13-7-13 7z" fill="#fff" stroke="#2f7bff" stroke-width="3" stroke-linejoin="round"/></svg>';
  S.puck = new mapboxgl.Marker({ element: el, rotationAlignment: 'map', pitchAlignment: 'map' });

  bindUI(); startGPS(); renderChips();
  requestAnimationFrame(loop);
}
const preset = () => S.night ? 'night' : (new Date().getHours() >= 18 ? 'dusk' : 'day');

function addLayers() {
  const map = S.map;
  map.addSource('traffic', { type: 'vector', url: 'mapbox://mapbox.mapbox-traffic-v1' });
  map.addLayer({ id: 'traffic', type: 'line', source: 'traffic', 'source-layer': 'traffic', slot: 'middle',
    layout: { visibility: S.traffic ? 'visible' : 'none', 'line-cap': 'round' },
    paint: {
      'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 16, 4],
      'line-offset': ['interpolate', ['linear'], ['zoom'], 11, 0.5, 16, 3],
      'line-color': ['match', ['get', 'congestion'], 'low', '#1fa463', 'moderate', '#f5a524', 'heavy', '#e5484d', 'severe', '#8b1a1e', 'rgba(0,0,0,0)'],
      'line-opacity': 0.75 } });
  const empty = { type: 'FeatureCollection', features: [] };
  map.addSource('alts', { type: 'geojson', data: empty });
  map.addSource('route', { type: 'geojson', data: empty });
  map.addLayer({ id: 'alts', type: 'line', source: 'alts', slot: 'middle', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#8a96a8', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 5, 17, 14], 'line-opacity': .7 } });
  map.addLayer({ id: 'route-casing', type: 'line', source: 'route', slot: 'middle', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#0b3a8f', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 8, 17, 20] } });
  map.addLayer({ id: 'route', type: 'line', source: 'route', slot: 'middle', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 5, 17, 14],
      'line-color': ['match', ['get', 'c'], 'moderate', '#f5a524', 'heavy', '#e5484d', 'severe', '#a0161c', '#2f7bff'] } });
  map.on('click', 'alts', e => { const i = e.features[0].properties.i; if (S.mode === 'preview') selectRoute(i); });
  if (S.route) drawRoute();
}

// ---------- GPS ----------
function startGPS() {
  if (!navigator.geolocation) return useFallback();
  let first = true;
  navigator.geolocation.watchPosition(p => {
    const c = [p.coords.longitude, p.coords.latitude];
    if (S.me && p.coords.heading == null && dist(S.me, c) > 3) S.meHeading = bearing(S.me, c);
    else if (p.coords.heading != null && !isNaN(p.coords.heading)) S.meHeading = p.coords.heading;
    S.me = c; S.meSpeed = Math.max(0, p.coords.speed || 0); S.gpsOk = true;
    if (first) { first = false; S.map.jumpTo({ center: c, zoom: 16 }); S.puck.setLngLat(c).addTo(S.map); }
    if (!S.sim) onPosition(c, S.meHeading, S.meSpeed);
  }, () => useFallback(), { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 });
  setTimeout(() => { if (!S.gpsOk) useFallback(); }, 8000);
}
function useFallback() {
  if (S.me) return;
  S.me = SANTIAGO; S.puck.setLngLat(SANTIAGO).addTo(S.map);
  toast('Sin GPS: usando Plaza Italia como punto de partida');
}

// ---------- búsqueda ----------
let qTimer = 0;
function bindUI() {
  const q = $('q');
  q.addEventListener('input', () => { $('qClear').hidden = !q.value; clearTimeout(qTimer); qTimer = setTimeout(() => search(q.value), 300); });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { const li = $('results').querySelector('li'); if (li) li.click(); } });
  $('qClear').onclick = () => { q.value = ''; $('results').hidden = true; $('qClear').hidden = true; };
  $('b3d').onclick = () => { S.pitch3d = !S.pitch3d; $('b3d').textContent = S.pitch3d ? '3D' : '2D'; S.map.easeTo({ pitch: S.pitch3d ? 62 : 0, duration: 600 }); };
  $('bTheme').onclick = () => { S.night = !S.night; document.body.classList.toggle('night', S.night); S.map.setConfigProperty('basemap', 'lightPreset', preset()); };
  $('bTraffic').onclick = () => { S.traffic = !S.traffic; $('bTraffic').classList.toggle('on', S.traffic); if (S.map.getLayer('traffic')) S.map.setLayoutProperty('traffic', 'visibility', S.traffic ? 'visible' : 'none'); };
  $('bCenter').onclick = () => { S.follow = true; $('bCenter').classList.remove('on'); if (S.mode !== 'nav' && S.me) S.map.easeTo({ center: S.me, zoom: 16.5, pitch: S.pitch3d ? 62 : 0 }); };
  $('bGo').onclick = () => startNav(false);
  $('bSim').onclick = () => startNav(true);
  $('bCancel').onclick = () => setMode('explore');
  $('bExit').onclick = () => { speechSynthesis && speechSynthesis.cancel(); setMode('explore'); };
  $('bSimSpeed').onclick = () => { S.simX = S.simX === 1 ? 2 : S.simX === 2 ? 4 : 1; $('bSimSpeed').textContent = 'x' + S.simX; };
  $('bReport').onclick = () => { $('reportModal').hidden = false; };
  $('reportClose').onclick = () => { $('reportModal').hidden = true; };
  $('reportModal').onclick = e => { if (e.target.id === 'reportModal') $('reportModal').hidden = true; };
  $('arriveOk').onclick = () => { $('arrive').hidden = true; setMode('explore'); };
  $('pickGo').onclick = () => { $('pick').hidden = true; routeTo(S.pickDest); };
  $('reportGrid').innerHTML = Object.keys(TYPES).map(t =>
    `<button data-t="${t}"><span class="rep-ico" style="background:${TYPES[t].color}">${svgIco(t)}</span>${TYPES[t].label}</button>`).join('');
  $('reportGrid').onclick = e => { const b = e.target.closest('button'); if (b) { addReport(b.dataset.t); $('reportModal').hidden = true; } };
}
async function search(text) {
  const ul = $('results');
  if (text.trim().length < 3) { ul.hidden = true; return; }
  const p = S.me || SANTIAGO;
  const url = `https://api.mapbox.com/search/geocode/v6/forward?q=${encodeURIComponent(text)}&proximity=${p[0]},${p[1]}&country=cl&language=es&limit=6&access_token=${S.token}`;
  try {
    const r = await fetch(url); const j = await r.json();
    ul.innerHTML = '';
    (j.features || []).forEach(f => {
      const li = document.createElement('li');
      const b = document.createElement('b'); b.textContent = f.properties.name || f.properties.full_address;
      const sp = document.createElement('span'); sp.textContent = f.properties.place_formatted || '';
      li.append(b, sp);
      li.onclick = () => { ul.hidden = true; $('q').blur(); routeTo({ name: b.textContent, c: f.geometry.coordinates }); };
      ul.appendChild(li);
    });
    ul.hidden = !ul.children.length;
  } catch { toast('No pude buscar. Revisa tu conexión.'); }
}
function renderChips() {
  const box = $('chips');
  box.innerHTML = '';
  PLACES.forEach(p => { const b = document.createElement('button'); b.textContent = p.name; b.onclick = () => routeTo(p); box.appendChild(b); });
}
async function pickPoint(c) {
  S.pickDest = { name: 'Punto en el mapa', c };
  setDestMarker(c);
  $('pickName').textContent = 'Punto en el mapa'; $('pick').hidden = false;
  try {
    const j = await (await fetch(`https://api.mapbox.com/search/geocode/v6/reverse?longitude=${c[0]}&latitude=${c[1]}&language=es&limit=1&access_token=${S.token}`)).json();
    const f = j.features && j.features[0];
    if (f) { S.pickDest.name = f.properties.name || f.properties.full_address; $('pickName').textContent = S.pickDest.name; }
  } catch {}
}
function setDestMarker(c) {
  if (!S.destMarker) {
    const el = document.createElement('div'); el.className = 'dest-pin';
    el.innerHTML = '<svg viewBox="0 0 34 44"><path d="M17 43s-14-14-14-25a14 14 0 0 1 28 0c0 11-14 25-14 25z" fill="#e5484d" stroke="#fff" stroke-width="2.5"/><circle cx="17" cy="17" r="5.5" fill="#fff"/></svg>';
    S.destMarker = new mapboxgl.Marker({ element: el, anchor: 'bottom' });
  }
  S.destMarker.setLngLat(c).addTo(S.map);
}

// ---------- rutas ----------
async function routeTo(dest) {
  if (!S.me) { toast('Esperando tu ubicación…'); return; }
  S.dest = dest; setDestMarker(dest.c);
  const o = S.me, d = dest.c;
  const url = `https://api.mapbox.com/directions/v5/mapbox/driving-traffic/${o[0]},${o[1]};${d[0]},${d[1]}` +
    `?alternatives=true&geometries=geojson&overview=full&steps=true&language=es&voice_instructions=true&banner_instructions=true` +
    `&voice_units=metric&annotations=congestion,maxspeed&access_token=${S.token}`;
  try {
    const j = await (await fetch(url)).json();
    if (!j.routes || !j.routes.length) { toast('No encontré una ruta.'); return; }
    S.routes = j.routes.map(prepRoute);
    $('destName').textContent = dest.name;
    selectRoute(0); setMode('preview');
    const b = new mapboxgl.LngLatBounds(); S.routes.forEach(r => r.coords.forEach(c => b.extend(c)));
    S.map.fitBounds(b, { padding: { top: 120, bottom: 300, left: 40, right: 80 }, pitch: 30, bearing: 0, duration: 900 });
  } catch { toast('No pude calcular la ruta.'); }
}
function prepRoute(r) {
  const coords = r.geometry.coordinates, cum = cumulative(coords);
  const leg = r.legs[0], steps = leg.steps;
  let acc = 0; const starts = steps.map(st => { const s0 = acc; acc += st.distance; return s0; });
  const scale = cum[cum.length - 1] / (acc || 1); // ajusta distancias de pasos a la geometría
  return { coords, cum, len: cum[cum.length - 1], duration: r.duration, distance: r.distance, steps,
    starts: starts.map(x => x * scale), scale, congestion: leg.annotation ? leg.annotation.congestion : [], maxspeed: leg.annotation ? leg.annotation.maxspeed : [] };
}
function selectRoute(i) {
  S.sel = i; S.route = S.routes[i];
  const fastest = Math.min(...S.routes.map(r => r.duration));
  const box = $('routes'); box.innerHTML = '';
  S.routes.forEach((r, k) => {
    const b = document.createElement('button'); b.className = 'route-opt' + (k === i ? ' sel' : '');
    const left = document.createElement('div');
    const t = document.createElement('b'); t.textContent = fmtDur(r.duration);
    const tag = document.createElement('div'); tag.className = 'tag'; tag.textContent = r.duration === fastest ? 'Más rápida' : '+' + fmtDur(r.duration - fastest);
    left.append(t, tag);
    const sp = document.createElement('span'); sp.textContent = fmtDist(r.distance) + ' · llegas ' + fmtClock(new Date(Date.now() + r.duration * 1000));
    b.append(left, sp); b.onclick = () => selectRoute(k); box.appendChild(b);
  });
  drawRoute();
}
function routeFeatures(r, fromS) {
  const feats = []; const start = fromS ? along(r.coords, r.cum, fromS) : { i: 0, pt: r.coords[0] };
  let cur = null;
  for (let i = start.i; i < r.coords.length - 1; i++) {
    const c = r.congestion[i] || 'unknown';
    const a = i === start.i ? start.pt : r.coords[i];
    if (!cur || cur.properties.c !== c) { cur = { type: 'Feature', properties: { c }, geometry: { type: 'LineString', coordinates: [a] } }; feats.push(cur); }
    cur.geometry.coordinates.push(r.coords[i + 1]);
  }
  return { type: 'FeatureCollection', features: feats.filter(f => f.geometry.coordinates.length > 1) };
}
function drawRoute(fromS) {
  const map = S.map; if (!map.getSource('route')) return;
  map.getSource('route').setData(S.route ? routeFeatures(S.route, fromS) : { type: 'FeatureCollection', features: [] });
  const alts = S.mode === 'nav' ? [] : S.routes.map((r, i) => i === S.sel ? null : { type: 'Feature', properties: { i }, geometry: { type: 'LineString', coordinates: r.coords } }).filter(Boolean);
  map.getSource('alts').setData({ type: 'FeatureCollection', features: alts });
}

// ---------- modos ----------
function setMode(m) {
  S.mode = m;
  $('searchWrap').hidden = m !== 'explore';
  $('sheet').hidden = m === 'explore';
  $('preview').hidden = m !== 'preview';
  $('navInfo').hidden = m !== 'nav';
  $('banner').hidden = m !== 'nav';
  $('speedBox').hidden = m !== 'nav';
  $('prompt').hidden = true; $('pick').hidden = true;
  if (m === 'explore') {
    S.sim = false; S.route = null; S.routes = []; S.dest = null;
    if (S.destMarker) S.destMarker.remove();
    drawRoute(); $('q').value = ''; $('qClear').hidden = true;
    if (S.me) { S.puck.setLngLat(S.me); S.map.easeTo({ center: S.me, zoom: 16, pitch: S.pitch3d ? 62 : 0, bearing: S.map.getBearing(), padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 800 }); }
  }
  if (m === 'preview') drawRoute();
}
function startNav(sim) {
  S.sim = sim; S.s = 0; S.simS = 0; S.simV = 0; S.follow = true; S.offCount = 0; S.spoken = new Set();
  $('bSimSpeed').hidden = !sim; $('note').textContent = sim ? 'Modo simulación: el auto recorre la ruta solo.' : 'Reportes de ejemplo marcados como tales.';
  setMode('nav'); drawRoute(0);
  seedDemoReports(); S.reports.forEach(r => { r.alerted = false; r.prompted = false; });
  speak('Iniciando ruta a ' + S.dest.name);
  updateBanner();
}

// ---------- navegación ----------
function onPosition(c, head, speed) {
  if (S.mode !== 'nav' || !S.route) { S.puck.setLngLat(c).setRotation(head); return; }
  const n = nearest(S.route.coords, S.route.cum, c);
  if (n.d > 45) { if (++S.offCount >= 3) { S.offCount = 0; toast('Recalculando…'); speak('Recalculando'); reroute(); } }
  else S.offCount = 0;
  S.s = n.d < 30 ? n.s : S.s;
  const p = n.d < 30 ? along(S.route.coords, S.route.cum, S.s).pt : c;
  const ahead = along(S.route.coords, S.route.cum, S.s + 15).pt;
  const b = n.d < 30 ? bearing(p, ahead) : head;
  S.puck.setLngLat(p).setRotation(b);
  follow(p, b, speed, 900);
  tick(speed);
}
async function reroute() {
  if (!S.dest) return;
  const keep = S.dest; await routeTo(keep);
  if (S.route) { setMode('nav'); S.s = 0; drawRoute(0); }
}
function follow(p, b, speed, dur) {
  if (!S.follow) return;
  const kmh = speed * 3.6, zoom = kmh > 80 ? 16.4 : kmh > 50 ? 17 : 17.6;
  const H = window.innerHeight;
  const opts = { center: p, bearing: b, pitch: S.pitch3d ? 65 : 0, zoom, padding: { top: H * 0.42, bottom: 60, left: 0, right: 0 } };
  if (dur) S.map.easeTo({ ...opts, duration: dur, easing: t => t }); else S.map.jumpTo(opts);
}
function tick(speed) {
  updateBanner();
  const r = S.route, rem = r.len - S.s;
  const kmh = Math.round(speed * 3.6); $('spd').textContent = kmh;
  const ms = r.maxspeed[along(r.coords, r.cum, S.s).i];
  const lim = ms && ms.speed ? (ms.unit === 'mph' ? Math.round(ms.speed * 1.609) : ms.speed) : null;
  $('limit').hidden = !lim; if (lim) $('limit').textContent = lim;
  document.querySelector('.spd').classList.toggle('over', !!lim && kmh > lim + 3);
  const leftSec = r.duration * (rem / r.len);
  $('eta').textContent = fmtClock(new Date(Date.now() + leftSec * 1000));
  $('remain').textContent = fmtDur(leftSec) + ' · ' + fmtDist(rem);
  const now = performance.now();
  if (now - S.lastRouteDraw > 1000) { S.lastRouteDraw = now; drawRoute(S.s); }
  checkReports();
  if (rem < 20) arrive();
}
function stepIndex() {
  const st = S.route.starts; let i = 0;
  while (i + 1 < st.length && st[i + 1] <= S.s) i++;
  return i;
}
function updateBanner() {
  const r = S.route; if (!r) return;
  const i = stepIndex(), next = r.steps[i + 1] || r.steps[i];
  const dNext = (r.starts[i + 1] != null ? r.starts[i + 1] : r.len) - S.s;
  $('manDist').textContent = fmtDist(Math.max(0, dNext));
  const bi = next.bannerInstructions && next.bannerInstructions[0];
  $('manText').textContent = (r.steps[i].bannerInstructions && r.steps[i].bannerInstructions[0] ? r.steps[i].bannerInstructions[0].primary.text : null) || next.maneuver.instruction || next.name || '';
  const m = (r.steps[i].bannerInstructions && r.steps[i].bannerInstructions[0] && r.steps[i].bannerInstructions[0].primary) || next.maneuver;
  setArrow(m.type, m.modifier);
  // voz: las instrucciones de cada paso se miden desde el final del paso
  const stepEnd = r.starts[i + 1] != null ? r.starts[i + 1] : r.len;
  (r.steps[i].voiceInstructions || []).forEach((v, k) => {
    const key = i + ':' + k;
    if (!S.spoken.has(key) && stepEnd - S.s <= v.distanceAlongGeometry * r.scale + 5) { S.spoken.add(key); speak(v.announcement); }
  });
  void bi;
}
function setArrow(type, mod) {
  const P = {
    straight: '<path d="M24 42V8M12 20l12-12 12 12"/>',
    right: '<path d="M14 42V26a8 8 0 0 1 8-8h16M30 10l8 8-8 8"/>',
    slight: '<path d="M18 42V28l14-16M22 10h11v11"/>',
    sharp: '<path d="M16 8v26a6 6 0 0 0 10 4l12-12M38 36V26H28"/>',
    uturn: '<path d="M34 42V18a10 10 0 0 0-20 0v10M8 22l6 7 6-7"/>',
    arrive: '<path d="M16 42V7M16 8h20l-5 7 5 7H16"/>',
    round: '<circle cx="24" cy="20" r="8"/><path d="M24 42V28M32 20h8M36 16l4 4-4 4"/>'
  };
  let k = 'straight', flip = false;
  mod = mod || '';
  if (type === 'arrive') k = 'arrive';
  else if (/roundabout|rotary/.test(type)) k = 'round';
  else if (mod === 'uturn') k = 'uturn';
  else if (mod.includes('sharp')) k = 'sharp';
  else if (mod.includes('slight')) k = 'slight';
  else if (mod === 'right' || mod === 'left') k = 'right';
  if (mod.includes('left')) flip = true;
  const svg = $('manIco'); svg.innerHTML = P[k];
  svg.style.transform = flip ? 'scaleX(-1)' : '';
}
function arrive() {
  if (S.mode !== 'nav') return;
  S.sim = false; speak('Llegaste a tu destino');
  $('arriveName').textContent = S.dest ? S.dest.name : ''; $('arrive').hidden = false;
  S.mode = 'arrived';
}

// ---------- simulación ----------
function loop(t) {
  const dt = Math.min(0.1, (t - (S.lastFrame || t)) / 1000); S.lastFrame = t;
  if (S.sim && S.mode === 'nav' && S.route) {
    const r = S.route;
    const ms = r.maxspeed[along(r.coords, r.cum, S.simS).i];
    let target = (ms && ms.speed ? (ms.unit === 'mph' ? ms.speed * 1.609 : ms.speed) : 50) / 3.6 * 0.9;
    const i = stepIndex(), dNext = (r.starts[i + 1] != null ? r.starts[i + 1] : r.len) - S.simS;
    if (dNext < 45) target = Math.min(target, 6 + dNext * 0.2);
    const c = r.congestion[along(r.coords, r.cum, S.simS).i];
    if (c === 'heavy' || c === 'severe') target = Math.min(target, 4.5); else if (c === 'moderate') target = Math.min(target, 8);
    S.simV += (target - S.simV) * Math.min(1, dt * 0.9);
    S.simS += S.simV * dt * S.simX; S.s = S.simS;
    const p = along(r.coords, r.cum, S.simS).pt, ahead = along(r.coords, r.cum, S.simS + 20).pt;
    const b = bearing(p, ahead);
    S.smoothB = S.smoothB == null ? b : (S.smoothB + angDiff(S.smoothB, b) * Math.min(1, dt * 3) + 360) % 360;
    S.puck.setLngLat(p).setRotation(S.smoothB);
    follow(p, S.smoothB, S.simV, 0);
    tick(S.simV);
  }
  requestAnimationFrame(loop);
}

// ---------- voz ----------
let voice = null;
function speak(text) {
  if (!('speechSynthesis' in window) || !text) return;
  try {
    if (!voice) { const vs = speechSynthesis.getVoices(); voice = vs.find(v => /es-CL/i.test(v.lang)) || vs.find(v => /^es-(419|US|MX)/i.test(v.lang)) || vs.find(v => /^es/i.test(v.lang)) || null; }
    const u = new SpeechSynthesisUtterance(text); u.lang = voice ? voice.lang : 'es-CL'; if (voice) u.voice = voice; u.rate = 1.02;
    speechSynthesis.speak(u);
  } catch {}
}

// ---------- reportes (Waze) ----------
function loadReports() {
  const now = Date.now();
  S.reports = store.get('reports', []).filter(r => r.exp > now);
  S.reports.forEach(drawReport);
}
function saveReports() { store.set('reports', S.reports.filter(r => !r.demo)); }
function drawReport(r) {
  if (S.markers.has(r.id)) return;
  const el = document.createElement('div'); el.className = 'rep-marker' + (r.demo ? ' demo' : '');
  el.style.background = TYPES[r.t].color; el.innerHTML = svgIco(r.t);
  el.title = TYPES[r.t].label + (r.demo ? ' (ejemplo)' : '');
  el.addEventListener('click', e => { e.stopPropagation(); toast(TYPES[r.t].label + (r.demo ? ' · reporte de ejemplo' : ' · ' + ago(r.at)) + ' · ' + r.votes + ' confirmaciones'); });
  S.markers.set(r.id, new mapboxgl.Marker({ element: el, anchor: 'center' }).setLngLat(r.c).addTo(S.map));
}
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'recién' : 'hace ' + m + ' min'; };
function removeReport(r) {
  S.reports = S.reports.filter(x => x !== r);
  const m = S.markers.get(r.id); if (m) m.remove(); S.markers.delete(r.id); saveReports();
}
function addReport(t) {
  const c = S.mode === 'nav' && S.route ? along(S.route.coords, S.route.cum, S.s).pt : (S.me || SANTIAGO);
  const r = { id: 'r' + Date.now(), t, c, at: Date.now(), exp: Date.now() + TYPES[t].ttl * 60000, votes: 1, own: true };
  S.reports.push(r); drawReport(r); saveReports();
  const pts = store.get('pts', 0) + 10; store.set('pts', pts);
  toast(TYPES[t].label + ' reportado · +10 puntos (' + pts + ')');
}
function seedDemoReports() {
  S.reports.filter(r => r.demo).forEach(removeReport);
  const r = S.route; if (!r || r.len < 600) return;
  [['policia', .3], ['peligro', .55], ['accidente', .78]].forEach(([t, f], k) => {
    const rep = { id: 'demo' + k, t, c: along(r.coords, r.cum, r.len * f).pt, at: Date.now() - (5 + k * 7) * 60000, exp: Date.now() + 3600000, votes: 2 + k, demo: true };
    S.reports.push(rep); drawReport(rep);
  });
}
function checkReports() {
  const r = S.route; if (!r) return;
  S.reports.forEach(rep => {
    if (rep.own && Date.now() - rep.at < 60000) return;
    if (rep.sOn == null || rep.routeRef !== r) { const n = nearest(r.coords, r.cum, rep.c); rep.sOn = n.d < 30 ? n.s : -1; rep.routeRef = r; }
    if (rep.sOn < 0) return;
    const d = rep.sOn - S.s;
    if (d > 0 && d < 400 && !rep.alerted) {
      rep.alerted = true;
      toast(TYPES[rep.t].label + ' a ' + fmtDist(d) + (rep.demo ? ' (ejemplo)' : ''));
      speak(TYPES[rep.t].say + ' a ' + Math.round(d / 50) * 50 + ' metros');
    }
    if (d < -5 && d > -60 && !rep.prompted) { rep.prompted = true; askStill(rep); }
  });
}
let promptTimer = 0;
function askStill(rep) {
  $('promptIco').innerHTML = `<span class="rep-ico" style="background:${TYPES[rep.t].color}">${svgIco(rep.t)}</span>`;
  $('promptTitle').textContent = '¿Sigue ahí? · ' + TYPES[rep.t].label;
  $('promptSub').textContent = rep.demo ? 'Reporte de ejemplo' : 'Reportado ' + ago(rep.at);
  $('prompt').hidden = false;
  const close = () => { $('prompt').hidden = true; clearTimeout(promptTimer); };
  $('pYes').onclick = () => { rep.votes++; rep.exp = Date.now() + TYPES[rep.t].ttl * 60000; saveReports(); close(); toast('Gracias, lo confirmaste · +2 puntos'); store.set('pts', store.get('pts', 0) + 2); };
  $('pNo').onclick = () => { removeReport(rep); close(); toast('Listo, lo quitamos del mapa'); };
  clearTimeout(promptTimer); promptTimer = setTimeout(close, 8000);
}

// ---------- avisos ----------
let toastTimer = 0;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
}

start();
})();
