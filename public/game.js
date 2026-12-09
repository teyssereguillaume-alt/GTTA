/* ASPHALTE — jeu open world dans Google Street View.
 * Tout le jeu tient dans ce fichier : chargement de l'API, déplacements,
 * voitures, police, missions, sons, HUD et sauvegarde. */
'use strict';
(function () {
  // =====================================================================
  // Utilitaires
  // =====================================================================
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const norm = (h) => ((h % 360) + 360) % 360;
  const signedDiff = (from, to) => { let d = norm(to) - norm(from); if (d > 180) d -= 360; if (d < -180) d += 360; return d; };
  const angDiff = (a, b) => Math.abs(signedDiff(a, b));
  const fmtMoney = (n) => Math.round(n).toLocaleString('fr-FR') + ' €';
  const fmtTime = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const fmtDist = (m) => (m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(m) + ' m');
  const sph = () => google.maps.geometry.spherical;
  const dist = (a, b) => sph().computeDistanceBetween(a, b);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

  // =====================================================================
  // Données
  // =====================================================================
  const CITIES = [
    { name: 'Paris', sub: 'Champs-Élysées', lat: 48.8698, lng: 2.3076 },
    { name: 'Marseille', sub: 'Vieux-Port', lat: 43.2951, lng: 5.3740 },
    { name: 'Lyon', sub: 'Place Bellecour', lat: 45.7578, lng: 4.8320 },
    { name: 'New York', sub: 'Times Square', lat: 40.7580, lng: -73.9855 },
    { name: 'Los Angeles', sub: 'Hollywood Blvd', lat: 34.1016, lng: -118.3267 },
    { name: 'Miami', sub: 'Ocean Drive', lat: 25.7814, lng: -80.1300 },
    { name: 'Tokyo', sub: 'Shibuya', lat: 35.6595, lng: 139.7005 },
    { name: 'Londres', sub: 'Piccadilly', lat: 51.5101, lng: -0.1340 },
  ];
  const SURPRISE = [
    ['Rome', 41.9009, 12.4833], ['Barcelone', 41.3870, 2.1700], ['Berlin', 52.5163, 13.3777],
    ['Montréal', 45.5048, -73.5772], ['Bruxelles', 50.8467, 4.3525], ['Nice', 43.6950, 7.2650],
    ['Bordeaux', 44.8412, -0.5700], ['Amsterdam', 52.3730, 4.8930], ['Lisbonne', 38.7107, -9.1386],
    ['Rio de Janeiro', -22.9711, -43.1822], ['Sydney', -33.8688, 151.2093], ['Las Vegas', 36.1147, -115.1728],
    ['San Francisco', 37.7880, -122.4075], ['Chicago', 41.8827, -87.6233], ['Madrid', 40.4168, -3.7038],
    ['Genève', 46.2044, 6.1432], ['Toulouse', 43.6045, 1.4440], ['Mexico', 19.4326, -99.1332],
  ];
  const CARS = [
    { name: 'Berline grise', max: 26, acc: 6.5, heat: 0.3 },
    { name: 'Vieux break', max: 21, acc: 5, heat: 0.2 },
    { name: 'Citadine rouge', max: 23, acc: 7, heat: 0.3 },
    { name: 'Utilitaire blanc', max: 20, acc: 4.5, heat: 0.25 },
    { name: 'Sportive noire', max: 33, acc: 10, heat: 0.6 },
    { name: 'SUV de luxe', max: 29, acc: 7.5, heat: 0.5 },
  ];
  const STEAL_LINES = [
    'Les clés étaient sur le contact. Merci bien.',
    'Le propriétaire est parti chercher du pain. Grave erreur.',
    'Un coup de tournevis et c’est parti.',
    'Portière ouverte, radio allumée : c’est une invitation.',
  ];
  const MAP_STYLE = [
    { elementType: 'geometry', stylers: [{ color: '#1a1d26' }] },
    { elementType: 'labels.text.fill', stylers: [{ color: '#8a93a6' }] },
    { elementType: 'labels.text.stroke', stylers: [{ color: '#0b0e14' }] },
    { featureType: 'poi', stylers: [{ visibility: 'off' }] },
    { featureType: 'transit', stylers: [{ visibility: 'off' }] },
    { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#3a3f4d' }] },
    { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#4a5061' }] },
    { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#7a6a2a' }] },
    { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0e2a3d' }] },
    { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#18241c' }] },
  ];

  // Réglages de déplacement
  const FOOT_STEP_MS = 850;   // délai mini entre deux pas à pied
  const FOOT_TURN = 95;       // degrés / seconde
  const CAR_TURN = 75;
  const CAR_STEP = 8;         // mètres parcourus avant de demander le panorama suivant
  const REV_MAX = 6;
  const PICKUP_RADIUS = 20;
  const TARGET_RADIUS = 25;

  // =====================================================================
  // Sauvegarde
  // =====================================================================
  const SAVE_KEY = 'asphalte-save-v1';
  const KEY_STORE = 'asphalte-maps-key';
  const S = { money: 250, rep: 0, missionsDone: 0, distance: 0, arrests: 0, city: '' };
  try { Object.assign(S, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { /* save illisible */ }
  let saveTimer = null;
  function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* stockage plein ou bloqué */ } }
  function scheduleSave() { if (!saveTimer) saveTimer = setTimeout(() => { saveTimer = null; save(); }, 3000); }
  window.addEventListener('beforeunload', save);

  const level = () => Math.floor(Math.sqrt(S.rep / 60)) + 1;
  const levelMult = () => 1 + 0.12 * (level() - 1);

  // =====================================================================
  // État de la partie
  // =====================================================================
  const G = {
    started: false, paused: false, mode: 'foot',
    car: null, speed: 0, carHeading: 0, carHealth: 100, steer: 0, lookBack: false,
    heat: 0, chaseGap: 200, bustTimer: 0,
    mission: null, bigMap: false, run: 0,
  };
  const input = { up: false, down: false, left: false, right: false };
  let pano = null, minimap = null, sv = null, playerMarker = null, police = null;
  let loading = false, loadingSince = 0, lastStepAt = 0, travel = 0;
  let lastPos = null, teleporting = false, moveBearing = 0, firstLinks = false;
  let lastArrowRot = -999;
  const moveSamples = [];
  const pickups = [];

  // =====================================================================
  // Sons (générés, aucun fichier audio)
  // =====================================================================
  const Sound = {
    ctx: null, master: null, muted: false, engine: null, siren: null,
    init() {
      if (this.ctx) { if (this.ctx.resume) this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = (this.ctx = new AC());
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(ctx.destination);
      // Moteur
      const eo = ctx.createOscillator(); eo.type = 'sawtooth'; eo.frequency.value = 40;
      const eo2 = ctx.createOscillator(); eo2.type = 'square'; eo2.frequency.value = 20;
      const mix2 = ctx.createGain(); mix2.gain.value = 0.35;
      const ef = ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 380;
      const eg = ctx.createGain(); eg.gain.value = 0;
      eo.connect(ef); eo2.connect(mix2); mix2.connect(ef); ef.connect(eg); eg.connect(this.master);
      eo.start(); eo2.start();
      this.engine = { eo, eo2, eg };
      // Sirène
      const so = ctx.createOscillator(); so.type = 'triangle'; so.frequency.value = 760;
      const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.55;
      const lg = ctx.createGain(); lg.gain.value = 300;
      lfo.connect(lg); lg.connect(so.frequency);
      const sg = ctx.createGain(); sg.gain.value = 0;
      so.connect(sg); sg.connect(this.master);
      so.start(); lfo.start();
      this.siren = { sg };
    },
    setEngine(on, speed) {
      if (!this.engine) return;
      const t = this.ctx.currentTime, s = Math.abs(speed);
      this.engine.eo.frequency.setTargetAtTime(38 + s * 3.2, t, 0.1);
      this.engine.eo2.frequency.setTargetAtTime(19 + s * 1.6, t, 0.1);
      this.engine.eg.gain.setTargetAtTime(on ? 0.05 + Math.min(s, 30) * 0.0025 : 0, t, 0.15);
    },
    setSiren(level) {
      if (!this.siren) return;
      this.siren.sg.gain.setTargetAtTime(level * 0.045, this.ctx.currentTime, 0.25);
    },
    tone(freq, dur, type = 'square', vol = 0.08, delay = 0) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime + delay;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.05);
    },
    noise(dur, vol = 0.3) {
      if (!this.ctx) return;
      const len = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
      g.gain.value = vol; src.buffer = buf; src.connect(g); g.connect(this.master); src.start();
    },
    cash() { this.tone(988, 0.08, 'square', 0.05); this.tone(1319, 0.18, 'square', 0.05, 0.08); },
    horn() { this.tone(370, 0.4, 'sawtooth', 0.06); this.tone(466, 0.4, 'sawtooth', 0.05); },
    ring() { [0, 0.25].forEach((d) => { this.tone(1200, 0.12, 'sine', 0.06, d); this.tone(1500, 0.12, 'sine', 0.05, d + 0.12); }); },
    success() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.09, i * 0.12)); },
    fail() { [392, 330, 262].forEach((f, i) => this.tone(f, 0.28, 'sawtooth', 0.05, i * 0.18)); },
    crash() { this.noise(0.45, 0.35); this.tone(90, 0.3, 'square', 0.08); },
    toggle() { this.muted = !this.muted; if (this.master) this.master.gain.value = this.muted ? 0 : 0.8; return this.muted; },
  };

  // =====================================================================
  // Icônes (SVG dessinés à la main)
  // =====================================================================
  const svgUrl = (svg) => 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
  const txt = (t, c) => `<text x="24" y="30" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="19" fill="${c}">${t}</text>`;
  const GLYPHS = {
    package: '<rect x="15" y="15" width="18" height="16" rx="2" fill="#8a5a2b"/><path d="M15 21h18M24 15v16" stroke="#e8c48f" stroke-width="2"/>',
    client: '<circle cx="24" cy="18" r="5" fill="#1f6feb"/><path d="M15 33c0-6 4-9 9-9s9 3 9 9z" fill="#1f6feb"/>',
    shop: txt('$', '#c62828'),
    hideout: '<path d="M13 24 24 14l11 10v10H13z" fill="#6a1b9a"/><rect x="21" y="27" width="6" height="7" fill="#fff"/>',
    cash: txt('€', '#1b7f3b'),
    envelope: '<rect x="14" y="16" width="20" height="14" rx="2" fill="#2e7d32"/><path d="M14 17l10 7 10-7" fill="none" stroke="#fff" stroke-width="2"/>',
    flag: '<path d="M18 13v21" stroke="#111" stroke-width="2.5"/><path d="M19 14h14l-3 5 3 5H19z" fill="#ef6c00"/>',
    target: '<circle cx="24" cy="23" r="7" fill="#f5b700"/><circle cx="24" cy="23" r="3" fill="#fff"/>',
  };
  const KINDS = {
    package: { color: '#c98b3f', size: 1 },
    client: { color: '#1f6feb', size: 1 },
    shop: { color: '#e53935', size: 1 },
    hideout: { color: '#8e24aa', size: 1 },
    cash: { color: '#2e9d52', size: 0.72 },
    envelope: { color: '#2e9d52', size: 0.9 },
    flag: { color: '#ef6c00', size: 1 },
    target: { color: '#f5b700', size: 1 },
  };
  const pinSvg = (color, glyph) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="64" viewBox="0 0 48 64"><path d="M24 2C12 2 3 11 3 23c0 15 21 38 21 38s21-23 21-38C45 11 36 2 24 2z" fill="${color}" stroke="#111" stroke-width="3"/><circle cx="24" cy="23" r="13" fill="#fff"/>${glyph}</svg>`;
  const POLICE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="56" viewBox="0 0 96 56">
    <rect x="34" y="3" width="13" height="8" rx="2" fill="#ff3b3b"/><rect x="49" y="3" width="13" height="8" rx="2" fill="#2f7bff"/>
    <path d="M14 26 26 12h44l12 14h6c3 0 5 2 5 5v9H3v-9c0-3 2-5 5-5z" fill="#0d1b3e" stroke="#111" stroke-width="2"/>
    <path d="M29 15h17v11H22zM50 15h17l7 11H50z" fill="#9ec9ff"/>
    <rect x="3" y="29" width="90" height="7" fill="#fff"/>
    <text x="48" y="35" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="6.5" fill="#0d1b3e">POLICE</text>
    <circle cx="24" cy="42" r="8" fill="#111"/><circle cx="72" cy="42" r="8" fill="#111"/>
    <circle cx="24" cy="42" r="3" fill="#999"/><circle cx="72" cy="42" r="3" fill="#999"/></svg>`;

  function placeMarker(pos, kind, title) {
    const k = KINDS[kind] || KINDS.target;
    const w = Math.round(48 * k.size), h = Math.round(64 * k.size);
    const svMarker = new google.maps.Marker({
      position: pos, map: pano, title: title || '', clickable: false,
      icon: { url: svgUrl(pinSvg(k.color, GLYPHS[kind] || GLYPHS.target)), scaledSize: new google.maps.Size(w, h), anchor: new google.maps.Point(w / 2, h) },
    });
    const mapMarker = new google.maps.Marker({
      position: pos, map: minimap, clickable: false, zIndex: kind === 'cash' ? 1 : 5,
      icon: { path: google.maps.SymbolPath.CIRCLE, scale: kind === 'cash' ? 4 : 8, fillColor: k.color, fillOpacity: 1, strokeColor: '#000', strokeWeight: 2 },
    });
    return { remove() { svMarker.setMap(null); mapMarker.setMap(null); } };
  }

  const arrowIcon = (rot) => ({
    path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW, scale: 6, rotation: rot,
    fillColor: '#ffd23f', fillOpacity: 1, strokeColor: '#111', strokeWeight: 2,
  });

  // =====================================================================
  // HUD
  // =====================================================================
  let hintTimer = null, lastHint = '', lastHintAt = 0, bigTimer = null;
  function hint(msg) {
    const now = performance.now();
    if (msg === lastHint && now - lastHintAt < 2500) return;
    lastHint = msg; lastHintAt = now;
    const el = $('#hint');
    el.textContent = msg; el.classList.add('show');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }
  function toast(msg, kind = '') {
    const box = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.textContent = msg;
    box.appendChild(el);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => el.classList.add('out'), 3600);
    setTimeout(() => el.remove(), 4100);
  }
  function bigText(title, sub = '', kind = '') {
    const el = $('#big-text');
    el.className = kind;
    el.querySelector('.t').textContent = title;
    el.querySelector('.s').textContent = sub;
    void el.offsetWidth; // relance l'animation
    clearTimeout(bigTimer);
    bigTimer = setTimeout(() => el.classList.add('hidden'), 3000);
  }
  function renderMoney(bump) {
    const el = $('#money');
    el.textContent = fmtMoney(S.money);
    if (bump) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
    const L = level(), lo = 60 * (L - 1) ** 2, hi = 60 * L ** 2;
    $('#lvl').textContent = 'Niv. ' + L;
    $('#rep-bar').style.width = clamp((S.rep - lo) / (hi - lo), 0, 1) * 100 + '%';
  }
  function renderHeat() {
    document.querySelectorAll('#heat i').forEach((el, i) => el.classList.toggle('on', i < G.heat));
    $('#chase').classList.toggle('hidden', G.heat === 0);
    document.body.classList.toggle('chase', G.heat > 0);
  }
  function renderMissionCard() {
    const m = G.mission, card = $('#mission-card');
    if (!m) { card.classList.add('hidden'); return; }
    const st = m.stages[m.stage];
    card.classList.remove('hidden');
    $('#mc-icon').textContent = m.type.icon;
    $('#mc-name').textContent = m.type.name;
    let label = st ? st.label : '';
    if (st && st.targets.length > 1) label += ` (${st.targets.filter((t) => t.done).length}/${st.targets.length})`;
    $('#mc-stage').textContent = label;
    $('#mc-reward').textContent = fmtMoney(m.reward);
  }
  function renderSpeedo() {
    if (G.mode === 'car') {
      $('#mode-label').textContent = G.car.name;
      $('#speed-val').textContent = Math.round(Math.abs(G.speed) * 3.6);
      $('#car-health').classList.remove('hidden');
      const bar = $('#car-health-bar');
      bar.style.width = G.carHealth + '%';
      bar.style.background = G.carHealth > 50 ? 'var(--good)' : G.carHealth > 25 ? 'var(--accent)' : 'var(--bad)';
    } else {
      $('#mode-label').textContent = 'À pied';
      $('#speed-val').textContent = Math.round(measuredSpeed() * 3.6);
      $('#car-health').classList.add('hidden');
    }
  }
  function currentTarget() {
    const m = G.mission;
    if (!m || !lastPos) return null;
    const st = m.stages[m.stage];
    if (!st) return null;
    let best = null, bd = Infinity;
    for (const t of st.targets) {
      if (t.done) continue;
      const d = dist(lastPos, t.pos);
      if (d < bd) { bd = d; best = t; }
    }
    return best ? { t: best, d: bd } : null;
  }
  function renderCompass() {
    const c = currentTarget();
    $('#compass').classList.toggle('hidden', !c);
    if (!c) return;
    const bearing = sph().computeHeading(lastPos, c.t.pos);
    const rel = signedDiff(pano.getPov().heading, bearing);
    $('#compass-arrow').style.transform = `rotate(${rel}deg)`;
    $('#compass-dist').textContent = fmtDist(c.d);
  }
  function renderTimer() {
    const m = G.mission, el = $('#mc-timer');
    if (!m || m.timeLeft == null) { el.textContent = m ? 'Pas de chrono' : ''; el.classList.remove('low'); return; }
    el.textContent = '⏱ ' + fmtTime(m.timeLeft);
    el.classList.toggle('low', m.timeLeft < 15);
  }

  // =====================================================================
  // Chargement de l'API Google Maps
  // =====================================================================
  let mapsPromise = null;
  function serverKey() { return (window.ASPHALTE_CONFIG && window.ASPHALTE_CONFIG.mapsKey) || ''; }
  function loadMaps(key) {
    if (mapsPromise) return mapsPromise;
    mapsPromise = new Promise((resolve, reject) => {
      window.__asphalteMapsReady = () => resolve();
      window.gm_authFailure = () => {
        setStartMsg('Google a refusé la clé API : vérifie qu’elle est valide, que la « Maps JavaScript API » est activée, que la facturation est configurée et que ce domaine est autorisé.', true);
        if (!serverKey()) localStorage.removeItem(KEY_STORE);
        G.started = false;
        $('#start').classList.remove('hidden');
        $('#hud').classList.add('hidden');
      };
      const s = document.createElement('script');
      s.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(key) +
        '&v=weekly&libraries=geometry&language=fr&loading=async&callback=__asphalteMapsReady';
      s.async = true;
      s.onerror = () => { mapsPromise = null; reject(new Error('Impossible de charger Google Maps (connexion ?)')); };
      document.head.appendChild(s);
    });
    return mapsPromise;
  }
  async function ensureMaps() {
    if (window.google && window.google.maps && window.google.maps.StreetViewPanorama) return true;
    let key = serverKey() || localStorage.getItem(KEY_STORE) || '';
    const typed = $('#key-input').value.trim();
    if (!serverKey() && typed) key = typed;
    if (!key) {
      $('#key-box').classList.remove('hidden');
      setStartMsg('Il faut une clé API Google Maps pour jouer.', true);
      $('#key-input').focus();
      return false;
    }
    setStartMsg('Chargement de Google Maps…');
    try {
      await loadMaps(key);
    } catch (e) {
      setStartMsg(e.message, true);
      return false;
    }
    if (!serverKey()) localStorage.setItem(KEY_STORE, key);
    sv = new google.maps.StreetViewService();
    return true;
  }

  // Trouve le panorama officiel Google le plus proche d'un point.
  async function findPano(location, radius) {
    const req = { location, radius, preference: google.maps.StreetViewPreference.NEAREST };
    if (google.maps.StreetViewSource.GOOGLE) req.sources = [google.maps.StreetViewSource.GOOGLE];
    else req.source = google.maps.StreetViewSource.OUTDOOR;
    try {
      const res = await sv.getPanorama(req);
      const data = res && res.data;
      if (data && data.location) return { pano: data.location.pano, latLng: data.location.latLng };
    } catch (e) { /* ZERO_RESULTS */ }
    return null;
  }

  // Un point dans une vraie rue, entre minD et maxD mètres de origin.
  async function streetPointNear(origin, minD, maxD, tries = 8) {
    for (let i = 0; i < tries; i++) {
      const loc = sph().computeOffset(origin, rand(minD, maxD), rand(0, 360));
      const r = await findPano(loc, 70);
      if (r && dist(origin, r.latLng) >= minD * 0.6) return r.latLng;
    }
    return null;
  }

  // =====================================================================
  // Le monde
  // =====================================================================
  function createWorld() {
    pano = new google.maps.StreetViewPanorama($('#pano'), {
      addressControl: false, fullscreenControl: false, motionTracking: false, motionTrackingControl: false,
      panControl: false, zoomControl: false, enableCloseButton: false, linksControl: true, clickToGo: true,
      keyboardShortcuts: false, showRoadLabels: true, imageDateControl: false, visible: true,
    });
    minimap = new google.maps.Map($('#minimap'), {
      zoom: 17, center: { lat: 0, lng: 0 }, disableDefaultUI: true, gestureHandling: 'none',
      keyboardShortcuts: false, clickableIcons: false, styles: MAP_STYLE, backgroundColor: '#0b0e14',
    });
    playerMarker = new google.maps.Marker({ map: minimap, icon: arrowIcon(0), zIndex: 10, clickable: false });
    pano.addListener('position_changed', onPosition);
    pano.addListener('links_changed', onLinks);
    pano.addListener('status_changed', () => { if (pano.getStatus() !== google.maps.StreetViewStatus.OK) loading = false; });
    minimap.addListener('click', onMapClick);
  }

  function bestLink(heading, maxDiff) {
    const links = (pano && pano.getLinks()) || [];
    let best = null, bd = Infinity;
    for (const l of links) {
      if (!l || !l.pano) continue;
      const d = angDiff(l.heading, heading);
      if (d < bd) { bd = d; best = l; }
    }
    return best && bd <= maxDiff ? { link: best, diff: bd } : null;
  }

  function stepTo(link, now) {
    loading = true;
    loadingSince = now;
    lastStepAt = now;
    pano.setPano(link.pano);
  }

  function onLinks() {
    loading = false;
    const links = pano.getLinks() || [];
    if (firstLinks && links.length) {
      firstLinks = false;
      const h = links[0].heading;
      pano.setPov({ heading: h, pitch: 0 });
      G.carHeading = h;
    }
    // En voiture, on suit doucement la courbe de la route.
    if (G.mode === 'car' && Math.abs(G.speed) > 1) {
      const dirH = G.speed >= 0 ? G.carHeading : G.carHeading + 180;
      const r = bestLink(dirH, 35);
      if (r) G.carHeading = norm(G.carHeading + signedDiff(dirH, r.link.heading) * 0.7);
    }
  }

  function onPosition() {
    const p = pano.getPosition();
    if (!p) return;
    if (lastPos && !teleporting) {
      const d = dist(lastPos, p);
      if (d > 0.5 && d < 200) {
        S.distance += d;
        moveSamples.push({ t: performance.now(), d });
        travel = Math.max(0, travel - Math.max(d, 4));
        moveBearing = sph().computeHeading(lastPos, p);
      }
    }
    teleporting = false;
    lastPos = p;
    minimap.panTo(p);
    playerMarker.setPosition(p);
    checkPickups();
    checkMission();
    updatePolice(true);
    scheduleSave();
  }

  function measuredSpeed() {
    const now = performance.now();
    while (moveSamples.length && now - moveSamples[0].t > 2500) moveSamples.shift();
    let sum = 0;
    for (const s of moveSamples) sum += s.d;
    return sum / 2.5;
  }

  // =====================================================================
  // Démarrage
  // =====================================================================
  function setStartMsg(msg, err = false) {
    const el = $('#start-msg');
    el.textContent = msg;
    el.classList.toggle('err', err);
  }

  async function startAt(latLng, label) {
    Sound.init();
    if (!(await ensureMaps())) return;
    setStartMsg('Recherche d’une rue avec Street View…');
    const r = await findPano(latLng, 500);
    if (!r) { setStartMsg('Pas de Street View par ici. Essaie un autre endroit.', true); return; }
    if (!pano) createWorld();
    resetRun();
    teleporting = true; firstLinks = true; lastPos = null;
    pano.setPano(r.pano);
    pano.setPov({ heading: 0, pitch: 0 });
    pano.setVisible(true);
    minimap.setCenter(r.latLng);
    S.city = label; save();
    setStartMsg('');
    $('#start').classList.add('hidden');
    $('#hud').classList.remove('hidden');
    $('#touch').classList.toggle('hidden', !isTouch);
    G.started = true; G.paused = false;
    renderMoney(); renderHeat(); renderMissionCard();
    bigText(label.toUpperCase(), 'Bienvenue en ville.');
    setTimeout(() => hint(isTouch ? 'Ouvre le téléphone 📱 pour choisir une mission.' : 'Appuie sur T pour ouvrir le téléphone et choisir une mission.'), 2500);
    setTimeout(refillPickups, 1500);
  }

  function resetRun() {
    G.run++;
    if (G.mission) clearMission();
    pickups.splice(0).forEach((p) => p.marker.remove());
    G.heat = 0; G.chaseGap = 200; G.bustTimer = 0;
    removePolice();
    exitCar(true);
    closePhone();
    if (G.bigMap) toggleBigMap();
    moveSamples.length = 0;
    travel = 0;
  }

  // =====================================================================
  // Billets à ramasser
  // =====================================================================
  let refilling = false;
  async function refillPickups() {
    if (refilling || !lastPos || !G.started || G.paused) return;
    refilling = true;
    const run = G.run;
    try {
      for (let i = pickups.length - 1; i >= 0; i--) {
        if (dist(pickups[i].pos, lastPos) > 450) { pickups[i].marker.remove(); pickups.splice(i, 1); }
      }
      let guard = 0;
      while (pickups.length < 4 && guard++ < 6) {
        const p = await streetPointNear(lastPos, 50, 260, 4);
        if (run !== G.run) return;
        if (!p) continue;
        pickups.push({ pos: p, value: randInt(15, 60), marker: placeMarker(p, 'cash', 'Billets') });
      }
    } finally { refilling = false; }
  }
  function checkPickups() {
    for (let i = pickups.length - 1; i >= 0; i--) {
      const pk = pickups[i];
      if (dist(lastPos, pk.pos) <= PICKUP_RADIUS) {
        pk.marker.remove(); pickups.splice(i, 1);
        S.money += pk.value; renderMoney(true);
        Sound.cash(); toast(`+${pk.value} € ramassés par terre`, 'good');
      }
    }
  }

  // =====================================================================
  // Voitures
  // =====================================================================
  function enterCar() {
    G.car = pick(CARS);
    G.mode = 'car'; G.speed = 0; G.carHealth = 100; travel = 0;
    G.carHeading = pano.getPov().heading;
    $('#hood').classList.remove('hidden');
    toast(`🚗 ${G.car.name} — ${pick(STEAL_LINES)}`);
    if (Math.random() < G.car.heat) setHeat(Math.max(G.heat, 1), 'Un témoin a appelé la police !');
    renderSpeedo();
  }
  function exitCar(silent) {
    if (G.mode !== 'car') return;
    G.mode = 'foot'; G.speed = 0; G.car = null; travel = 0;
    $('#hood').classList.add('hidden');
    Sound.setEngine(false, 0);
    if (!silent) toast('Tu sors de la voiture.');
    renderSpeedo();
  }
  function toggleCar() {
    if (!G.started || G.paused) return;
    if (G.mode === 'foot') { enterCar(); return; }
    if (Math.abs(G.speed) > 3) { hint('Ralentis pour sortir de la voiture (S / ↓).'); return; }
    exitCar(true);
    if (G.heat > 0) { G.chaseGap = Math.min(290, G.chaseGap + 50); toast('Tu abandonnes la voiture et te fonds dans la foule.'); }
    else toast('Tu laisses la voiture sur le bas-côté.');
  }
  function crash(speed) {
    const dmg = Math.round(speed * 2.2);
    G.carHealth = Math.max(0, G.carHealth - dmg);
    Sound.crash();
    document.body.classList.remove('shake'); void document.body.offsetWidth; document.body.classList.add('shake');
    if (G.carHealth <= 0) {
      exitCar(true);
      bigText('VOITURE HS', 'Continue à pied…', 'bad');
    } else hint(`Bam ! Impasse. Tourne (Q/D ou ←/→). Carrosserie : ${G.carHealth}%`);
  }
  function honk() {
    if (!G.started || G.paused) return;
    if (G.mode === 'car') { Sound.horn(); if (Math.random() < 0.15) toast(pick(['Un piéton te fait un geste peu amical.', 'Un chien aboie en retour.', 'Quelqu’un klaxonne au loin.'])); }
    else Sound.tone(1800, 0.25, 'sine', 0.05);
  }

  // =====================================================================
  // Police
  // =====================================================================
  function setHeat(h, reason) {
    const old = G.heat;
    G.heat = clamp(h, 0, 5);
    if (G.heat > old) {
      if (old === 0) { G.chaseGap = 140; G.bustTimer = 0; }
      toast(reason || 'La police s’intéresse à toi.', 'bad');
    }
    if (G.heat === 0 && old > 0) {
      toast('Tu as semé la police. Chaleur retombée.', 'good');
      removePolice();
      Sound.setSiren(0);
    }
    renderHeat();
  }
  function removePolice() {
    if (police) { police.sv.setMap(null); police.mm.setMap(null); police = null; }
  }
  let lastPoliceUpdate = 0;
  function updatePolice(force) {
    if (G.heat <= 0 || !lastPos) return;
    const now = performance.now();
    if (!force && now - lastPoliceUpdate < 400) return;
    lastPoliceUpdate = now;
    const pos = sph().computeOffset(lastPos, Math.max(10, Math.min(G.chaseGap, 300)), moveBearing + 180);
    if (!police) {
      police = {
        sv: new google.maps.Marker({ map: pano, clickable: false, icon: { url: svgUrl(POLICE_SVG), scaledSize: new google.maps.Size(96, 56), anchor: new google.maps.Point(48, 56) } }),
        mm: new google.maps.Marker({ map: minimap, clickable: false, zIndex: 8, icon: { path: google.maps.SymbolPath.CIRCLE, scale: 7, fillColor: '#2f7bff', fillOpacity: 1, strokeColor: '#ff3b3b', strokeWeight: 3 } }),
      };
    }
    police.sv.setPosition(pos);
    police.mm.setPosition(pos);
    police.sv.setVisible(G.chaseGap < 140);
  }
  function updateChase(dt) {
    if (G.heat <= 0) return;
    const ps = measuredSpeed();
    const cop = 4 + G.heat * 3; // 7 à 19 m/s
    G.chaseGap = clamp(G.chaseGap + (ps - cop) * dt, 0, 320);
    if (G.chaseGap >= 300) {
      G.chaseGap = 150;
      setHeat(G.heat - 1);
      if (G.heat > 0) toast('Une patrouille a perdu ta trace !', 'good');
    }
    if (G.heat <= 0) return;
    if (G.chaseGap <= 1) {
      G.bustTimer += dt;
      hint('La police te colle ! Bouge !');
      if (G.bustTimer >= 3) { arrest(); return; }
    } else G.bustTimer = Math.max(0, G.bustTimer - dt * 0.5);
    Sound.setSiren(clamp(1 - G.chaseGap / 300, 0.15, 1));
    $('#chase-bar').style.width = (G.chaseGap / 300) * 100 + '%';
    $('#chase-dist').textContent = Math.round(G.chaseGap) + ' m';
    updatePolice(false);
  }
  function arrest() {
    const fine = Math.min(S.money, Math.round(100 + S.money * 0.2));
    S.money -= fine; S.arrests++;
    if (G.mission) { clearMission(); }
    exitCar(true);
    G.heat = 0; G.bustTimer = 0; G.chaseGap = 200;
    removePolice(); Sound.setSiren(0); renderHeat(); renderMoney();
    Sound.fail();
    bigText('INTERPELLÉ', `Amende : ${fmtMoney(fine)}`, 'bad');
    save();
  }

  // =====================================================================
  // Missions
  // =====================================================================
  const inCar = () => G.mode === 'car';
  const MISSION_TYPES = {
    delivery: {
      icon: '📦', name: 'Livraison express', desc: 'Récupère un colis et livre-le avant la fin du chrono.', reward: '150–400 €',
      async create(pos) {
        const a = await streetPointNear(pos, 100, 300); if (!a) return null;
        const b = await streetPointNear(a, 350, 750); if (!b) return null;
        const d = dist(pos, a) + dist(a, b);
        return {
          time: Math.round(50 + d / 6), reward: Math.round(90 + d * 0.3),
          stages: [
            { label: 'Récupère le colis', targets: [{ pos: a, kind: 'package' }] },
            { label: 'Livre le colis', targets: [{ pos: b, kind: 'target' }] },
          ],
        };
      },
    },
    taxi: {
      icon: '🚕', name: 'Chauffeur clandestin', desc: 'Va chercher un client et dépose-le vite. Il faut une voiture.', reward: '200–600 €',
      async create(pos) {
        const a = await streetPointNear(pos, 100, 300); if (!a) return null;
        const b = await streetPointNear(a, 500, 1200); if (!b) return null;
        const d = dist(pos, a) + dist(a, b);
        return {
          time: Math.round(40 + d / 8), reward: Math.round(120 + d * 0.38),
          stages: [
            { label: 'Va chercher ton client', targets: [{ pos: a, kind: 'client' }], require: inCar, requireMsg: 'Le client ne monte pas si tu es à pied ! Prends une voiture (E).' },
            { label: 'Dépose le client', targets: [{ pos: b, kind: 'target' }], check: () => (inCar() ? null : 'Ton client est descendu de la voiture.') },
          ],
        };
      },
    },
    heist: {
      icon: '💰', name: 'Le casse de la supérette', desc: 'Vide la caisse, puis rejoins la planque sans la police aux trousses.', reward: '450–900 €',
      async create(pos) {
        const a = await streetPointNear(pos, 150, 400); if (!a) return null;
        const b = await streetPointNear(a, 600, 1200); if (!b) return null;
        return {
          time: null, reward: Math.round(400 + dist(a, b) * 0.4),
          stages: [
            {
              label: 'Rends-toi à la supérette', targets: [{ pos: a, kind: 'shop' }],
              onDone() { Sound.noise(0.2, 0.15); bigText('ALARME !', 'La police arrive — sème-la puis file à la planque', 'bad'); setHeat(3, 'Alarme déclenchée !'); G.chaseGap = 80; },
            },
            { label: 'Rejoins la planque (police semée)', targets: [{ pos: b, kind: 'hideout' }], require: () => G.heat === 0, requireMsg: 'Impossible d’entrer dans la planque avec la police aux trousses !' },
          ],
        };
      },
    },
    collect: {
      icon: '✉️', name: 'Tournée de recouvrement', desc: 'Ramasse les enveloppes cachées dans le quartier.', reward: '250–400 €',
      async create(pos) {
        const raw = await Promise.all([0, 1, 2, 3].map(() => streetPointNear(pos, 80, 420, 5)));
        const pts = [];
        for (const p of raw) if (p && pts.every((q) => dist(p, q) > 40)) pts.push(p);
        if (pts.length < 3) return null;
        return {
          time: 70 + pts.length * 35, reward: 100 + pts.length * 60,
          stages: [{ label: 'Ramasse les enveloppes', targets: pts.map((p) => ({ pos: p, kind: 'envelope' })) }],
        };
      },
    },
    race: {
      icon: '🏁', name: 'Course de rue', desc: 'Enchaîne 3 checkpoints en voiture avant la fin du chrono.', reward: '300–600 €',
      async create(pos) {
        const pts = [];
        let from = pos;
        for (let i = 0; i < 3; i++) {
          const p = await streetPointNear(from, 220, 420);
          if (!p) return null;
          pts.push(p); from = p;
        }
        const d = dist(pos, pts[0]) + dist(pts[0], pts[1]) + dist(pts[1], pts[2]);
        return {
          time: Math.round(30 + d / 10), reward: Math.round(150 + d * 0.35),
          stages: pts.map((p, i) => ({
            label: `Checkpoint ${i + 1}/3`, targets: [{ pos: p, kind: 'flag' }],
            require: inCar, requireMsg: 'C’est une course de voitures ! Prends-en une (E).',
          })),
        };
      },
    },
  };

  let missionLoading = false;
  async function startMission(id) {
    if (G.mission || missionLoading || !lastPos) return;
    const type = MISSION_TYPES[id];
    closePhone();
    missionLoading = true;
    hint('Le téléphone sonne… on te prépare le plan.');
    const run = G.run;
    let def = null;
    try { def = await type.create(lastPos); } finally { missionLoading = false; }
    if (run !== G.run || G.mission) return;
    if (!def) { toast('Aucun plan possible ici. Bouge un peu et réessaie.', 'bad'); return; }
    G.mission = { id, type, stages: def.stages, reward: Math.round(def.reward * levelMult()), stage: -1, timeLeft: def.time == null ? null : def.time };
    Sound.ring();
    bigText(type.name.toUpperCase(), type.desc);
    nextStage();
  }
  function nextStage() {
    const m = G.mission;
    if (m.stage >= 0) { const prev = m.stages[m.stage]; if (prev.onDone) prev.onDone(); }
    if (G.mission !== m) return; // la mission a pu s'arrêter dans onDone
    m.stage++;
    if (m.stage >= m.stages.length) { completeMission(); return; }
    const st = m.stages[m.stage];
    st.targets.forEach((t) => { t.done = false; t.marker = placeMarker(t.pos, t.kind, st.label); });
    if (m.stage > 0) { Sound.tone(880, 0.12, 'triangle', 0.08); toast('➜ ' + st.label); }
    renderMissionCard(); renderTimer();
  }
  function checkMission() {
    const m = G.mission;
    if (!m || !lastPos) return;
    const st = m.stages[m.stage];
    if (!st) return;
    let changed = false;
    for (const t of st.targets) {
      if (t.done || dist(lastPos, t.pos) > (t.radius || TARGET_RADIUS)) continue;
      if (st.require && !st.require()) { hint(st.requireMsg); continue; }
      t.done = true; t.marker.remove(); changed = true;
      if (st.targets.length > 1) Sound.cash();
    }
    if (st.targets.every((t) => t.done)) nextStage();
    else if (changed) renderMissionCard();
  }
  function clearMission() {
    const m = G.mission;
    if (!m) return;
    const st = m.stages[m.stage];
    if (st) st.targets.forEach((t) => t.marker && t.marker.remove());
    G.mission = null;
    renderMissionCard();
    $('#compass').classList.add('hidden');
  }
  function completeMission() {
    const m = G.mission;
    G.mission = null;
    const oldLvl = level();
    S.money += m.reward; S.rep += Math.round(m.reward / 4); S.missionsDone++;
    renderMoney(true); renderMissionCard();
    $('#compass').classList.add('hidden');
    Sound.success();
    bigText('MISSION RÉUSSIE', `+${fmtMoney(m.reward)}`, 'good');
    if (level() > oldLvl) {
      setTimeout(() => toast(`⭐ Niveau ${level()} ! Les contrats paient mieux.`, 'good'), 1500);
    }
    save();
  }
  function failMission(reason) {
    if (!G.mission) return;
    clearMission();
    Sound.fail();
    bigText('MISSION RATÉE', reason, 'bad');
  }

  // =====================================================================
  // Téléphone, carte, pause
  // =====================================================================
  function renderPhone() {
    const list = $('#phone-missions');
    list.innerHTML = '';
    for (const [id, t] of Object.entries(MISSION_TYPES)) {
      const b = document.createElement('button');
      b.className = 'mission';
      b.disabled = !!G.mission || missionLoading;
      b.innerHTML = `<span class="ic">${t.icon}</span><span><b>${esc(t.name)}</b><small>${esc(t.desc)}</small><span class="rw">${esc(t.reward)}${level() > 1 ? ' (+' + Math.round((levelMult() - 1) * 100) + '%)' : ''}</span></span>`;
      b.addEventListener('click', () => startMission(id));
      list.appendChild(b);
    }
    $('#phone-abandon').classList.toggle('hidden', !G.mission);
    $('#phone-stats').innerHTML =
      `Missions réussies : <b>${S.missionsDone}</b><br>Distance parcourue : <b>${fmtDist(S.distance)}</b><br>` +
      `Interpellations : <b>${S.arrests}</b><br>Niveau : <b>${level()}</b> · Réputation ${S.rep}`;
  }
  function togglePhone() {
    if (!G.started) return;
    const el = $('#phone');
    if (el.classList.contains('hidden')) { renderPhone(); el.classList.remove('hidden'); }
    else el.classList.add('hidden');
  }
  function closePhone() { $('#phone').classList.add('hidden'); }

  function toggleBigMap() {
    if (!minimap) return;
    G.bigMap = !G.bigMap;
    $('#minimap-wrap').classList.toggle('big', G.bigMap);
    $('#map-close').classList.toggle('hidden', !G.bigMap);
    minimap.setOptions({ gestureHandling: G.bigMap ? 'greedy' : 'none', zoom: G.bigMap ? 15 : 17 });
    $('#minimap-hint').textContent = G.bigMap
      ? 'Clique sur une rue pour prendre un taxi (hors mission) · M pour fermer'
      : 'M : grande carte';
    if (lastPos) minimap.setCenter(lastPos);
  }
  async function onMapClick(e) {
    if (!G.bigMap) { toggleBigMap(); return; }
    if (!lastPos || !e.latLng) return;
    if (G.mission) { hint('Pas de taxi pendant une mission.'); return; }
    if (G.heat > 0) { hint('Aucun taxi ne s’arrête pour quelqu’un que la police poursuit.'); return; }
    const d = dist(lastPos, e.latLng);
    const cost = Math.round(5 + (d / 100) * 1.5);
    if (cost > S.money) { hint(`Course trop chère (${fmtMoney(cost)}).`); return; }
    const r = await findPano(e.latLng, 80);
    if (!r) { hint('Pas de rue ici. Clique plus près d’une route.'); return; }
    S.money -= cost; renderMoney(true);
    exitCar(true);
    teleporting = true; firstLinks = true;
    pano.setPano(r.pano);
    toggleBigMap();
    toast(`🚖 Taxi : -${fmtMoney(cost)}`);
    setTimeout(refillPickups, 1500);
  }

  function togglePause(force) {
    if (!G.started) return;
    G.paused = typeof force === 'boolean' ? force : !G.paused;
    $('#pause').classList.toggle('hidden', !G.paused);
    $('#btn-forget-key').classList.toggle('hidden', !!serverKey() || !localStorage.getItem(KEY_STORE));
    if (G.paused) { Sound.setEngine(false, 0); Sound.setSiren(0); Object.keys(input).forEach((k) => (input[k] = false)); }
  }

  // =====================================================================
  // Boucle de jeu
  // =====================================================================
  let lastT = performance.now(), hudAcc = 0, slowAcc = 0, refillAcc = 0;
  function loop(t) {
    const dt = Math.min(0.1, (t - lastT) / 1000);
    lastT = t;
    if (G.started && !G.paused && pano) update(dt, t);
    requestAnimationFrame(loop);
  }

  function update(dt, now) {
    if (loading && now - loadingSince > 2500) loading = false;

    if (G.mode === 'foot') updateFoot(dt, now);
    else updateCar(dt, now);

    updateChase(dt);

    const m = G.mission;
    if (m && m.timeLeft != null) {
      m.timeLeft -= dt;
      if (m.timeLeft <= 0) failMission('Temps écoulé !');
    }

    slowAcc += dt;
    if (slowAcc > 0.5) {
      slowAcc = 0;
      checkMission();
      const st = G.mission && G.mission.stages[G.mission.stage];
      const why = st && st.check && st.check();
      if (why) failMission(why);
      if (G.mode === 'car' && Math.abs(G.speed) > G.car.max * 0.85 && Math.random() < 0.006) {
        setHeat(Math.max(G.heat, 1), '📸 Flashé à pleine vitesse !');
      }
    }

    refillAcc += dt;
    if (refillAcc > 6) { refillAcc = 0; refillPickups(); }

    hudAcc += dt;
    if (hudAcc > 0.1) {
      hudAcc = 0;
      renderSpeedo(); renderCompass(); renderTimer();
      const h = G.mode === 'car' ? G.carHeading : pano.getPov().heading;
      if (Math.abs(signedDiff(lastArrowRot, h)) > 3) { lastArrowRot = h; playerMarker.setIcon(arrowIcon(h)); }
    }
  }

  function updateFoot(dt, now) {
    const pov = pano.getPov();
    if (input.left !== input.right) {
      pano.setPov({ heading: norm(pov.heading + (input.right ? 1 : -1) * FOOT_TURN * dt), pitch: pov.pitch });
    }
    if ((input.up || input.down) && !loading && now - lastStepAt > FOOT_STEP_MS) {
      const h = input.up ? pov.heading : pov.heading + 180;
      const r = bestLink(h, 55);
      if (r) stepTo(r.link, now);
      else { lastStepAt = now; hint(input.up ? 'Pas de passage par là — tourne-toi (Q/D ou ←/→).' : 'Impossible de reculer par là.'); }
    }
  }

  function updateCar(dt, now) {
    const c = G.car;
    // Accélération / freinage
    if (input.up) G.speed += (G.speed < 0 ? c.acc * 2 : c.acc) * dt;
    else if (input.down) G.speed -= (G.speed > 0 ? 14 : c.acc * 0.6) * dt;
    else G.speed -= Math.sign(G.speed) * Math.min(Math.abs(G.speed), 2.5 * dt);
    G.speed = clamp(G.speed, -REV_MAX, c.max);

    // Direction
    const steerTarget = input.left === input.right ? 0 : input.right ? 1 : -1;
    G.steer += (steerTarget - G.steer) * Math.min(1, dt * 8);
    if (steerTarget !== 0) G.carHeading = norm(G.carHeading + steerTarget * CAR_TURN * dt);
    $('#wheel').style.transform = `rotate(${G.steer * 110}deg)`;

    // Avance dans Street View
    travel = Math.min(travel + Math.abs(G.speed) * dt, 30);
    if (travel >= CAR_STEP && !loading) {
      const dirH = G.speed >= 0 ? G.carHeading : G.carHeading + 180;
      const r = bestLink(dirH, 70);
      if (r) stepTo(r.link, now);
      else {
        const sp = Math.abs(G.speed);
        G.speed = 0; travel = 0;
        if (sp > 9) crash(sp);
        else hint('Impasse — tourne (Q/D ou ←/→).');
      }
    }

    // Caméra = capot
    const want = norm(G.carHeading + (G.lookBack ? 180 : 0));
    const pov = pano.getPov();
    if (angDiff(pov.heading, want) > 0.3 || Math.abs(pov.pitch + 2) > 0.5) pano.setPov({ heading: want, pitch: -2 });

    Sound.setEngine(true, G.speed);
  }

  // =====================================================================
  // Entrées
  // =====================================================================
  const MOVE = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.closest && e.target.closest('input, textarea')) return;
    if (!G.started) return;
    const k = (e.key || '').toLowerCase();
    if (k === 'p' || k === 'escape') { togglePause(); e.preventDefault(); return; }
    if (G.paused) return;
    const mv = MOVE[e.code];
    if (mv) { input[mv] = true; e.preventDefault(); return; }
    if (e.repeat) return;
    switch (k) {
      case 'e': toggleCar(); break;
      case 't': togglePhone(); break;
      case 'm': toggleBigMap(); break;
      case 'c': G.lookBack = true; break;
      case ' ': honk(); e.preventDefault(); break;
      default:
    }
  });
  window.addEventListener('keyup', (e) => {
    const mv = MOVE[e.code];
    if (mv) input[mv] = false;
    if ((e.key || '').toLowerCase() === 'c') G.lookBack = false;
  });
  window.addEventListener('blur', () => { Object.keys(input).forEach((k) => (input[k] = false)); G.lookBack = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden && G.started && !G.paused) togglePause(true); });

  // Contrôles tactiles
  document.querySelectorAll('#touch [data-k]').forEach((b) => {
    const k = b.dataset.k;
    const on = (e) => { e.preventDefault(); input[k] = true; };
    const off = (e) => { e.preventDefault(); input[k] = false; };
    b.addEventListener('pointerdown', on);
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, off));
  });
  document.querySelector('#touch [data-a=car]').addEventListener('click', toggleCar);
  document.querySelector('#touch [data-a=horn]').addEventListener('click', honk);

  // Boutons
  $('#btn-phone').addEventListener('click', togglePhone);
  $('#phone-close').addEventListener('click', closePhone);
  $('#map-close').addEventListener('click', (e) => { e.stopPropagation(); if (G.bigMap) toggleBigMap(); });
  $('#phone-abandon').addEventListener('click', () => { closePhone(); failMission('Mission abandonnée.'); });
  $('#btn-sound').addEventListener('click', () => { Sound.init(); $('#btn-sound').textContent = Sound.toggle() ? '🔇' : '🔊'; });
  $('#btn-pause').addEventListener('click', () => togglePause());
  $('#btn-resume').addEventListener('click', () => togglePause(false));
  $('#btn-city').addEventListener('click', () => {
    togglePause(false);
    G.started = false;
    resetRun();
    $('#hud').classList.add('hidden');
    $('#touch').classList.add('hidden');
    $('#start').classList.remove('hidden');
    renderSaveInfo();
  });
  $('#btn-forget-key').addEventListener('click', () => {
    localStorage.removeItem(KEY_STORE);
    $('#btn-forget-key').classList.add('hidden');
    toast('Clé oubliée. Elle sera redemandée au prochain chargement.');
  });

  // =====================================================================
  // Écran titre
  // =====================================================================
  const CONTROLS = isTouch
    ? [['▲ ▼ ◀ ▶', 'Avancer, reculer, tourner'], ['Glisser', 'Regarder autour'], ['🚗', 'Voler / quitter une voiture'], ['📱', 'Téléphone et missions'], ['Mini-carte', 'Toucher pour l’agrandir (puis une rue = taxi)']]
    : [['ZQSD / WASD / flèches', 'Avancer, reculer, tourner'], ['Souris', 'Regarder autour (à pied)'], ['E', 'Voler / quitter une voiture'], ['T', 'Téléphone et missions'],
      ['M / clic mini-carte', 'Grande carte (clic sur une rue = taxi)'], ['Espace', 'Klaxon'], ['C (maintenu)', 'Regarder derrière en voiture'], ['P / Échap', 'Pause']];
  function renderControls(el) {
    el.innerHTML = CONTROLS.map(([k, v]) => `<kbd>${esc(k)}</kbd><span>${esc(v)}</span>`).join('');
  }
  function renderSaveInfo() {
    $('#save-info').textContent = S.missionsDone || S.distance > 0
      ? `Sauvegarde : ${fmtMoney(S.money)} · niveau ${level()} · ${S.missionsDone} missions · ${fmtDist(S.distance)} parcourus`
      : '';
  }

  function initStart() {
    const box = $('#cities');
    for (const c of CITIES) {
      const b = document.createElement('button');
      b.innerHTML = `${esc(c.name)}<small>${esc(c.sub)}</small>`;
      b.addEventListener('click', () => startAt({ lat: c.lat, lng: c.lng }, c.name));
      box.appendChild(b);
    }
    $('#btn-random').addEventListener('click', () => {
      const [name, lat, lng] = pick(SURPRISE);
      startAt({ lat: lat + rand(-0.004, 0.004), lng: lng + rand(-0.004, 0.004) }, name);
    });
    $('#btn-geo').addEventListener('click', () => {
      if (!navigator.geolocation) { setStartMsg('Géolocalisation indisponible.', true); return; }
      setStartMsg('Localisation en cours…');
      navigator.geolocation.getCurrentPosition(
        (p) => startAt({ lat: p.coords.latitude, lng: p.coords.longitude }, 'Ton quartier'),
        () => setStartMsg('Localisation refusée ou impossible.', true),
        { timeout: 10000 }
      );
    });
    if (!serverKey() && !localStorage.getItem(KEY_STORE)) $('#key-box').classList.remove('hidden');
    renderControls($('#start-controls'));
    renderControls($('#pause-controls'));
    renderSaveInfo();
    renderMoney();
  }

  initStart();
  requestAnimationFrame(loop);
})();
