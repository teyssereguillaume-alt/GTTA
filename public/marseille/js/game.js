// ASPHALTE : Marseille — monde ouvert 3D, sans clé API.
import * as THREE from 'three';
import { BOUNDS, ROADS, POIS, START } from './geo.js';
import { buildWorld, heightAt, isLand, collideCircle, nearestRoad, roadPoint, Builder, vcMat, TEX } from './world.js';

// ===========================================================================
// Utilitaires
// ===========================================================================
const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const wrapA = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const fmtMoney = (n) => Math.round(n).toLocaleString('fr-FR') + ' €';
const fmtTime = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const fmtDist = (m) => (m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(m) + ' m');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isTouch = window.matchMedia('(pointer: coarse)').matches;

// ===========================================================================
// Sauvegarde
// ===========================================================================
const SAVE_KEY = 'asphalte-marseille-v1';
const S = { money: 300, rep: 0, missionsDone: 0, distance: 0, arrests: 0 };
try { Object.assign(S, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { /* ignore */ }
const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } };
setInterval(save, 5000);
window.addEventListener('beforeunload', save);
const level = () => Math.floor(Math.sqrt(S.rep / 60)) + 1;
const levelMult = () => 1 + 0.12 * (level() - 1);

// ===========================================================================
// Sons générés
// ===========================================================================
const Sound = {
  ctx: null, master: null, muted: false, engine: null, siren: null,
  init() {
    if (this.ctx) { this.ctx.resume && this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.7; this.master.connect(ctx.destination);
    const eo = ctx.createOscillator(); eo.type = 'sawtooth';
    const eo2 = ctx.createOscillator(); eo2.type = 'square';
    const m2 = ctx.createGain(); m2.gain.value = 0.35;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
    const g = ctx.createGain(); g.gain.value = 0;
    eo.connect(f); eo2.connect(m2); m2.connect(f); f.connect(g); g.connect(this.master); eo.start(); eo2.start();
    this.engine = { eo, eo2, g };
    const so = ctx.createOscillator(); so.type = 'triangle'; so.frequency.value = 760;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.55;
    const lg = ctx.createGain(); lg.gain.value = 300; lfo.connect(lg); lg.connect(so.frequency);
    const sg = ctx.createGain(); sg.gain.value = 0; so.connect(sg); sg.connect(this.master); so.start(); lfo.start();
    this.siren = sg;
  },
  setEngine(on, speed) {
    if (!this.engine) return;
    const t = this.ctx.currentTime, s = Math.abs(speed), gear = s % 14;
    this.engine.eo.frequency.setTargetAtTime(40 + gear * 6 + s * 1.2, t, 0.08);
    this.engine.eo2.frequency.setTargetAtTime(20 + gear * 3 + s * 0.6, t, 0.08);
    this.engine.g.gain.setTargetAtTime(on ? 0.045 + Math.min(s, 40) * 0.0015 : 0, t, 0.12);
  },
  setSiren(v) { if (this.siren) this.siren.gain.setTargetAtTime(v * 0.04, this.ctx.currentTime, 0.25); },
  tone(freq, dur, type = 'square', vol = 0.07, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  },
  noise(dur, vol = 0.3) {
    if (!this.ctx) return;
    const n = Math.floor(this.ctx.sampleRate * dur), buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    g.gain.value = vol; src.buffer = buf; src.connect(g); g.connect(this.master); src.start();
  },
  cash() { this.tone(988, 0.08, 'square', 0.05); this.tone(1319, 0.18, 'square', 0.05, 0.08); },
  horn() { this.tone(370, 0.4, 'sawtooth', 0.06); this.tone(466, 0.4, 'sawtooth', 0.05); },
  ring() { [0, 0.25].forEach((d) => { this.tone(1200, 0.12, 'sine', 0.06, d); this.tone(1500, 0.12, 'sine', 0.05, d + 0.12); }); },
  success() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.09, i * 0.12)); },
  fail() { [392, 330, 262].forEach((f, i) => this.tone(f, 0.28, 'sawtooth', 0.05, i * 0.18)); },
  crash(v = 0.35) { this.noise(0.4, v); this.tone(80, 0.3, 'square', 0.07); },
  splash() { this.noise(0.9, 0.25); },
  toggle() { this.muted = !this.muted; if (this.master) this.master.gain.value = this.muted ? 0 : 0.7; return this.muted; },
};

// ===========================================================================
// Rendu
// ===========================================================================
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
$('#view').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xd3e4ee, 450, 8500);
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 40000);
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

// Ciel en dégradé
{
  const g = new THREE.SphereGeometry(30000, 32, 16), cols = [], top = new THREE.Color('#3f86c9'), hor = new THREE.Color('#d6e7f0');
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = Math.max(0, p.getY(i) / 30000); const c = hor.clone().lerp(top, Math.pow(t, 0.6)); cols.push(c.r, c.g, c.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));
}
scene.add(new THREE.HemisphereLight(0xdcecff, 0x8f7f62, 1.3));
const sun = new THREE.DirectionalLight(0xfff0d8, 2.3);
sun.castShadow = true;
sun.shadow.mapSize.set(isTouch ? 1024 : 2048, isTouch ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, near: 10, far: 1400 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.6;
const SUN_OFFSET = new THREE.Vector3(-380, 520, 260);
scene.add(sun, sun.target);

// ===========================================================================
// Modèles
// ===========================================================================
const CAR_TYPES = [
  { name: 'Citadine', w: 1.75, l: 3.9, h: 1.45, max: 40, acc: 9, colors: ['#d32f2f', '#f4f4f4', '#1e88e5', '#fbc02d', '#43a047', '#6d4c41'] },
  { name: 'Berline', w: 1.9, l: 4.7, h: 1.45, max: 48, acc: 10.5, colors: ['#37474f', '#eceff1', '#263238', '#8d6e63', '#1a237e', '#b0bec5'] },
  { name: 'Utilitaire', w: 2.0, l: 5.0, h: 2.2, max: 34, acc: 7, colors: ['#fafafa', '#e0e0e0', '#ffffff', '#cfd8dc'] },
  { name: 'Sportive', w: 1.95, l: 4.4, h: 1.15, max: 64, acc: 17, colors: ['#ff6f00', '#c62828', '#111111', '#ffeb3b', '#00897b'] },
  { name: 'Taxi', w: 1.9, l: 4.7, h: 1.5, max: 46, acc: 10, colors: ['#f2f2f2'], taxi: true },
];
const POLICE_TYPE = { name: 'Police', w: 1.9, l: 4.7, h: 1.5, max: 50, acc: 12, colors: ['#1d2c58'], police: true };
const geoCache = new Map();
function carGeometry(type, color) {
  const key = type.name + color;
  if (geoCache.has(key)) return geoCache.get(key);
  const b = new Builder(), { w, l, h } = type;
  const body = h > 2 ? h * 0.75 : h * 0.5;
  b.box(w, body, l, color, { y: 0.35 });
  if (h > 2) b.box(w * 0.96, h * 0.3, l * 0.28, '#1f2a33', { y: 0.35 + body - h * 0.32, z: l * 0.34 });
  else {
    b.box(w * 0.9, h * 0.42, l * 0.5, '#24313b', { y: 0.35 + body, z: -l * 0.05 });
    b.box(w * 0.92, 0.08, l * 0.46, type.police ? '#f5f5f5' : color, { y: 0.35 + body + h * 0.42, z: -l * 0.05 });
  }
  if (type.police) { b.box(w + 0.02, body * 0.45, l * 0.5, '#f5f5f5', { y: 0.55, z: -l * 0.02 }); }
  if (type.taxi) b.box(0.7, 0.28, 0.35, '#ffd23f', { y: 0.35 + body + h * 0.5, z: -l * 0.05 });
  const wg = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 10);
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) b.add(wg, '#141414', { x: sx * (w / 2 - 0.05), y: 0.38, z: sz * l * 0.32, rz: Math.PI / 2 });
  b.box(w * 0.22, 0.15, 0.05, '#fff7c2', { x: -w * 0.32, y: 0.35 + body * 0.6, z: l / 2 });
  b.box(w * 0.22, 0.15, 0.05, '#fff7c2', { x: w * 0.32, y: 0.35 + body * 0.6, z: l / 2 });
  b.box(w * 0.24, 0.14, 0.05, '#d50000', { x: -w * 0.32, y: 0.35 + body * 0.6, z: -l / 2 });
  b.box(w * 0.24, 0.14, 0.05, '#d50000', { x: w * 0.32, y: 0.35 + body * 0.6, z: -l / 2 });
  const g = b.build();
  geoCache.set(key, g);
  return g;
}
const lightRed = new THREE.MeshBasicMaterial({ color: 0xff2020 });
const lightBlue = new THREE.MeshBasicMaterial({ color: 0x2060ff });
const lightOff = new THREE.MeshBasicMaterial({ color: 0x333344 });

function personGeometry(shirt, pants = '#2b3a55', skin = '#d9a57a') {
  return new Builder()
    .box(0.22, 0.85, 0.25, pants, { x: -0.13 }).box(0.22, 0.85, 0.25, pants, { x: 0.13 })
    .box(0.55, 0.7, 0.3, shirt, { y: 0.85 })
    .box(0.14, 0.62, 0.18, shirt, { x: -0.36, y: 0.92 }).box(0.14, 0.62, 0.18, shirt, { x: 0.36, y: 0.92 })
    .add(new THREE.SphereGeometry(0.17, 10, 8), skin, { y: 1.75 })
    .box(0.36, 0.1, 0.36, '#2a1d14', { y: 1.86 })
    .build();
}

// Joueur à pied (membres articulés)
const player = { x: START[0], z: START[1], y: 0, heading: -Math.PI / 2, mode: 'foot', car: null, walk: 0, vy: 0 };
const playerMesh = new THREE.Group();
{
  const mk = (geo, color, x, y, z) => { const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color })); m.position.set(x, y, z); m.castShadow = true; return m; };
  const leg = new THREE.BoxGeometry(0.24, 0.86, 0.26); leg.translate(0, -0.43, 0);
  const arm = new THREE.BoxGeometry(0.15, 0.64, 0.18); arm.translate(0, -0.3, 0);
  player.legL = mk(leg, 0x22324f, -0.14, 0.86, 0); player.legR = mk(leg, 0x22324f, 0.14, 0.86, 0);
  player.armL = mk(arm, 0xd84315, -0.37, 1.52, 0); player.armR = mk(arm, 0xd84315, 0.37, 1.52, 0);
  playerMesh.add(player.legL, player.legR, player.armL, player.armR,
    mk(new THREE.BoxGeometry(0.58, 0.72, 0.32), 0xd84315, 0, 1.22, 0),
    mk(new THREE.SphereGeometry(0.18, 12, 10), 0xd9a57a, 0, 1.78, 0),
    mk(new THREE.BoxGeometry(0.38, 0.12, 0.38), 0x1b1b1b, 0, 1.9, 0));
}
scene.add(playerMesh);

// ===========================================================================
// Véhicules
// ===========================================================================
const cars = [];
function makeCar(type, x, z, heading, role, color) {
  const mesh = new THREE.Mesh(carGeometry(type, color || pick(type.colors)), vcMat);
  mesh.castShadow = true;
  const car = { type, mesh, x, z, y: heightAt(x, z), heading, speed: 0, vx: 0, vz: 0, steer: 0, health: 100, role, ai: {}, r: Math.max(1.6, type.l * 0.42) };
  if (type.police) {
    car.lr = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.3), lightRed);
    car.lb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.3), lightBlue);
    const top = 0.35 + type.h * 0.5 + type.h * 0.42 + 0.14;
    car.lr.position.set(-0.3, top, -type.l * 0.05); car.lb.position.set(0.3, top, -type.l * 0.05);
    mesh.add(car.lr, car.lb);
  }
  scene.add(mesh);
  cars.push(car);
  placeCarMesh(car);
  return car;
}
function removeCar(car) { scene.remove(car.mesh); const i = cars.indexOf(car); if (i >= 0) cars.splice(i, 1); }
function placeCarMesh(car) {
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading), L = car.type.l * 0.4, W = car.type.w * 0.45;
  const hf = heightAt(car.x + fx * L, car.z + fz * L), hb = heightAt(car.x - fx * L, car.z - fz * L);
  const hl = heightAt(car.x + fz * W, car.z - fx * W), hr = heightAt(car.x - fz * W, car.z + fx * W);
  car.y = Math.max(car.sinking ? -99 : -1, (hf + hb + hl + hr) / 4) + (car.sinkY || 0);
  car.mesh.position.set(car.x, car.y, car.z);
  car.mesh.rotation.set(0, 0, 0);
  car.mesh.rotateY(car.heading);
  car.mesh.rotateX(-Math.atan2(hf - hb, L * 2));
  car.mesh.rotateZ(Math.atan2(hl - hr, W * 2) * 0.8);
}

// Physique arcade commune à tous les véhicules pilotés (joueur, police).
function driveCar(car, inp, dt) {
  const t = car.type, fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  const max = t.max * (car.role === 'police' ? car.ai.boost || 1 : 1);
  if (inp.throttle > 0) car.speed += (car.speed < -0.5 ? 24 : t.acc * inp.throttle * (1 - Math.max(0, car.speed) / max * 0.7)) * dt;
  else if (inp.brake > 0) car.speed -= (car.speed > 0.5 ? 26 : t.acc * 0.6) * dt;
  else car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), (1.6 + 0.0025 * car.speed * car.speed) * dt);
  if (inp.handbrake) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 8 * dt);
  const slope = (heightAt(car.x + fx * 2, car.z + fz * 2) - heightAt(car.x - fx * 2, car.z - fz * 2)) / 4;
  car.speed -= 9.8 * slope * 0.75 * dt;
  car.speed = clamp(car.speed, -11, max);

  car.steer += (inp.steer - car.steer) * Math.min(1, dt * 7);
  const sp = Math.abs(car.speed);
  const turn = car.steer * 2.1 * clamp(sp / 5, 0, 1) * (1 - 0.5 * Math.min(sp / t.max, 1)) * (inp.handbrake ? 1.7 : 1) * Math.sign(car.speed || 1);
  car.heading = wrapA(car.heading + turn * dt);
  const nfx = Math.sin(car.heading), nfz = Math.cos(car.heading);
  const grip = inp.handbrake ? 1.6 : 9;
  car.vx += (nfx * car.speed - car.vx) * Math.min(1, grip * dt);
  car.vz += (nfz * car.speed - car.vz) * Math.min(1, grip * dt);
  car.drift = Math.abs(car.vx * nfz - car.vz * nfx);
  car.x += car.vx * dt; car.z += car.vz * dt;

  // Bâtiments
  const p = { x: car.x, z: car.z };
  const hit = collideCircle(p, car.r * 0.8);
  if (hit) {
    car.x = p.x; car.z = p.z;
    const into = -(car.vx * hit.nx + car.vz * hit.nz);
    if (into > 0) { car.vx += hit.nx * into; car.vz += hit.nz * into; }
    car.speed = car.vx * nfx + car.vz * nfz;
    if (into > 6) onCarImpact(car, into);
  }
  car.x = clamp(car.x, BOUNDS.minX + 15, BOUNDS.maxX - 15);
  car.z = clamp(car.z, BOUNDS.minZ + 15, BOUNDS.maxZ - 15);
  placeCarMesh(car);
}
function onCarImpact(car, v) {
  if (car === player.car) {
    car.health = Math.max(0, car.health - v * 1.7);
    Sound.crash(Math.min(0.5, v / 40));
    shake = Math.min(1, v / 25);
    if (car.health <= 0) { exitCar(true); bigText('VOITURE HS', 'Trouve-en une autre…', 'bad'); }
  } else if (car.role === 'police') {
    car.ai.stuck = (car.ai.stuck || 0) + 0.3;
  }
}

// Collisions entre voitures (proches du joueur seulement)
function carCollisions() {
  const near = cars.filter((c) => !c.sinking && Math.abs(c.x - player.x) < 250 && Math.abs(c.z - player.z) < 250);
  for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
    const a = near[i], b = near[j];
    const active = (c) => c.role === 'player' || c.role === 'police';
    if (!active(a) && !active(b)) continue;
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), min = (a.r + b.r) * 0.8;
    if (d >= min || d < 1e-4) continue;
    const nx = dx / d, nz = dz / d, push = (min - d) / 2;
    const ma = a.role === 'parked' || a.role === 'traffic' ? 2 : 1, mb = b.role === 'parked' || b.role === 'traffic' ? 2 : 1;
    a.x -= nx * push * (mb / (ma + mb)) * 2; a.z -= nz * push * (mb / (ma + mb)) * 2;
    b.x += nx * push * (ma / (ma + mb)) * 2; b.z += nz * push * (ma / (ma + mb)) * 2;
    const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
    if (rv < 0) {
      const imp = -rv * 0.8;
      a.vx -= nx * imp * (mb / (ma + mb)); a.vz -= nz * imp * (mb / (ma + mb));
      b.vx += nx * imp * (ma / (ma + mb)); b.vz += nz * imp * (ma / (ma + mb));
      for (const c of [a, b]) c.speed = c.vx * Math.sin(c.heading) + c.vz * Math.cos(c.heading);
      const pc = player.car;
      if ((a === pc || b === pc) && -rv > 5) {
        const other = a === pc ? b : a;
        onCarImpact(pc, -rv * 0.7);
        if (other.role === 'police') setHeat(Math.max(G.heat + (G.heat < 5 && Math.random() < 0.5 ? 1 : 0), 1), 'Tu as percuté une voiture de police !');
        else if (other.role === 'traffic') { other.role = 'parked'; other.vx = other.vx || 0; if (Math.random() < 0.3) setHeat(Math.max(G.heat, 1), 'Accident signalé à la police.'); }
      }
    }
    for (const c of [a, b]) if (c.role === 'parked') placeCarMesh(c);
  }
}

// Voitures garées le long des axes
function spawnParked(n) {
  for (let i = 0; i < n; i++) {
    const r = pick(ROADS), s = rand(10, r.total - 10), side = Math.random() < 0.5 ? 1 : -1;
    const p = roadPoint(r, s, side * (r.w / 2 - 0.3));
    if (!isLand(p.x, p.z)) continue;
    const c = makeCar(pick(CAR_TYPES), p.x, p.z, side > 0 ? p.heading : wrapA(p.heading + Math.PI), 'parked');
    const q = { x: c.x, z: c.z };
    if (collideCircle(q, 1.5)) removeCar(c);
  }
}

// Circulation : les voitures suivent les grands axes en roulant à droite.
const laneOf = (r) => Math.max(2.2, r.w / 4);
function spawnTraffic(car) {
  const r = car ? car.ai.road : pick(ROADS);
  const dir = Math.random() < 0.5 ? 1 : -1;
  const c = car || makeCar(pick(CAR_TYPES), 0, 0, 0, 'traffic');
  c.role = 'traffic';
  c.ai = { road: r, s: rand(0, r.total), dir, cruise: rand(10, 15) };
  c.speed = c.ai.cruise;
  return c;
}
function updateTraffic(c, dt) {
  const ai = c.ai, r = ai.road;
  // Obstacle devant ?
  const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
  let block = false;
  const check = (o) => { const dx = o.x - c.x, dz = o.z - c.z, along = dx * fx + dz * fz, lat = Math.abs(dx * fz - dz * fx); return along > 0 && along < 13 && lat < 2.6; };
  if (check(player)) block = true;
  if (!block) for (const o of cars) {
    if (o === c || Math.abs(o.x - c.x) > 15 || Math.abs(o.z - c.z) > 15) continue;
    const relevant = o.role === 'player' || o.role === 'police' || (o.role === 'traffic' && o.ai.road === r && o.ai.dir === ai.dir);
    if (relevant && check(o)) { block = true; break; }
  }
  const target = block ? 0 : ai.cruise;
  c.speed += clamp(target - c.speed, -18 * dt, 4 * dt);
  if (block && c.speed < 1 && Math.random() < dt * 0.3 && dist2(c, player) < 40) Sound.tone(420, 0.25, 'sawtooth', 0.03);
  ai.s += c.speed * dt * ai.dir;
  if (ai.s > r.total) { ai.s = r.total; ai.dir = -1; }
  if (ai.s < 0) { ai.s = 0; ai.dir = 1; }
  const p = roadPoint(r, ai.s, laneOf(r) * ai.dir);
  c.vx = (p.x - c.x) / Math.max(dt, 1e-3); c.vz = (p.z - c.z) / Math.max(dt, 1e-3);
  c.x = p.x; c.z = p.z;
  c.heading = ai.dir > 0 ? p.heading : wrapA(p.heading + Math.PI);
  placeCarMesh(c);
}

// ===========================================================================
// Piétons (instanciés)
// ===========================================================================
const PED_N = 170;
const peds = [];
const pedBody = new THREE.InstancedMesh(new Builder().box(0.55, 0.7, 0.3, '#ffffff', { y: 0.85 }).box(0.14, 0.62, 0.18, '#ffffff', { x: -0.36, y: 0.92 }).box(0.14, 0.62, 0.18, '#ffffff', { x: 0.36, y: 0.92 }).build(), new THREE.MeshLambertMaterial({ vertexColors: true }), PED_N);
const pedRest = new THREE.InstancedMesh(new Builder().box(0.22, 0.85, 0.25, '#2b3a55', { x: -0.13 }).box(0.22, 0.85, 0.25, '#2b3a55', { x: 0.13 }).add(new THREE.SphereGeometry(0.17, 8, 6), '#d9a57a', { y: 1.75 }).box(0.34, 0.1, 0.34, '#2a1d14', { y: 1.86 }).build(), vcMat, PED_N);
pedBody.castShadow = pedRest.castShadow = true;
scene.add(pedBody, pedRest);
function resetPed(p, nearPlayer) {
  for (let k = 0; k < 10; k++) {
    p.road = pick(ROADS);
    p.s = rand(0, p.road.total);
    p.side = Math.random() < 0.5 ? 1 : -1;
    const q = roadPoint(p.road, p.s, p.side * (p.road.w / 2 + 2.5));
    if (!isLand(q.x, q.z)) continue;
    if (nearPlayer && (Math.hypot(q.x - player.x, q.z - player.z) > 600 || Math.hypot(q.x - player.x, q.z - player.z) < 120)) continue;
    break;
  }
  p.dir = Math.random() < 0.5 ? 1 : -1; p.speed = rand(1.1, 1.7); p.dodge = 0; p.phase = Math.random() * 6;
}
for (let i = 0; i < PED_N; i++) {
  const p = {}; resetPed(p); peds.push(p);
  pedBody.setColorAt(i, new THREE.Color(pick(['#e53935', '#1e88e5', '#fdd835', '#43a047', '#8e24aa', '#fb8c00', '#ffffff', '#00acc1', '#6d4c41', '#ec407a'])));
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler();
function updatePeds(dt) {
  const pc = player.car;
  peds.forEach((p, i) => {
    p.s += p.speed * p.dir * dt;
    if (p.s < 0 || p.s > p.road.total) p.dir *= -1;
    p.phase += dt * 7;
    const base = roadPoint(p.road, p.s, p.side * (p.road.w / 2 + 2.5));
    if (pc && Math.abs(pc.speed) > 4) {
      const d = Math.hypot(base.x - pc.x, base.z - pc.z);
      if (d < 9) p.dodge = Math.min(1, p.dodge + dt * 4);
      if (d < pc.r * 0.9 + 0.5 && p.dodge < 0.8) {
        toast(pick(['Un piéton plonge dans un buisson !', 'Un passant t’insulte copieusement.', 'Une mamie te menace avec son cabas !']), 'bad');
        if (Math.random() < 0.6) setHeat(Math.max(G.heat, 1), 'Conduite dangereuse signalée !');
        Sound.tone(300, 0.2, 'square', 0.05);
        resetPed(p, true);
        return;
      }
    } else p.dodge = Math.max(0, p.dodge - dt);
    const off = p.side * (p.road.w / 2 + 2.5 + p.dodge * 4);
    const q = roadPoint(p.road, p.s, off);
    const far = Math.abs(q.x - player.x) > 700 || Math.abs(q.z - player.z) > 700;
    if (far && Math.random() < dt * 0.05) { resetPed(p, true); return; }
    const y = heightAt(q.x, q.z);
    _q.setFromEuler(_e.set(0, p.dir > 0 ? q.heading : q.heading + Math.PI, Math.sin(p.phase) * 0.04));
    _m.compose(_v.set(q.x, y + Math.abs(Math.sin(p.phase)) * 0.06, q.z), _q, _s);
    pedBody.setMatrixAt(i, _m); pedRest.setMatrixAt(i, _m);
  });
  pedBody.instanceMatrix.needsUpdate = pedRest.instanceMatrix.needsUpdate = true;
}

// ===========================================================================
// État du jeu
// ===========================================================================
const G = { started: false, paused: false, heat: 0, evade: 0, bust: 0, mission: null, waypoint: null, district: '', lastSafe: { x: START[0], z: START[1] } };
const input = { up: false, down: false, left: false, right: false, brake: false, run: false };
let camYaw = Math.PI, camPitch = 0.28, camDist = 7, lastDrag = -1e9, shake = 0, lookBack = false;

// ===========================================================================
// HUD
// ===========================================================================
let hintT = null, lastHint = '', lastHintAt = 0, bigT = null, districtT = null;
function hint(msg) {
  const now = performance.now();
  if (msg === lastHint && now - lastHintAt < 2500) return;
  lastHint = msg; lastHintAt = now;
  const el = $('#hint'); el.textContent = msg; el.classList.add('show');
  clearTimeout(hintT); hintT = setTimeout(() => el.classList.remove('show'), 2800);
}
function toast(msg, kind = '') {
  const box = $('#toasts'), el = document.createElement('div');
  el.className = 'toast ' + kind; el.textContent = msg; box.appendChild(el);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => el.classList.add('out'), 3600); setTimeout(() => el.remove(), 4100);
}
function bigText(t, s = '', kind = '') {
  const el = $('#big-text'); el.className = kind;
  el.querySelector('.t').textContent = t; el.querySelector('.s').textContent = s;
  void el.offsetWidth; clearTimeout(bigT); bigT = setTimeout(() => el.classList.add('hidden'), 3000);
}
function showDistrict(name) {
  const el = $('#district'); el.textContent = name; el.classList.add('show');
  clearTimeout(districtT); districtT = setTimeout(() => el.classList.remove('show'), 3200);
}
function renderMoney(bump) {
  const el = $('#money'); el.textContent = fmtMoney(S.money);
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
  $('#mc-icon').textContent = m.type.icon; $('#mc-name').textContent = m.type.name;
  let label = st ? st.label : '';
  if (st && st.targets.length > 1) label += ` (${st.targets.filter((t) => t.done).length}/${st.targets.length})`;
  $('#mc-stage').textContent = label;
  $('#mc-reward').textContent = fmtMoney(m.reward);
}
function playerPos() { return player.car ? { x: player.car.x, z: player.car.z } : { x: player.x, z: player.z }; }
function playerSpeed() { return player.car ? Math.abs(player.car.speed) : player.moving || 0; }

// ===========================================================================
// Marqueurs (faisceaux lumineux)
// ===========================================================================
const KIND_COLORS = { package: 0xffa726, client: 0x42a5f5, shop: 0xff3d3d, hideout: 0xb04dff, envelope: 0x3ddc84, flag: 0xff8f00, target: 0xffd23f, waypoint: 0xff4fd8 };
const beamGeo = new THREE.CylinderGeometry(2.6, 2.6, 60, 20, 1, true); beamGeo.translate(0, 30, 0);
const ringGeo = new THREE.RingGeometry(3.2, 4.2, 32); ringGeo.rotateX(-Math.PI / 2);
function makeMarker(x, z, kind) {
  const color = KIND_COLORS[kind] || 0xffd23f, y = heightAt(x, z);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, fog: false })));
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
  ring.position.y = 0.3; g.add(ring);
  if (kind === 'client') { const p = new THREE.Mesh(personGeometry('#42a5f5'), vcMat); g.add(p); }
  g.position.set(x, y, z);
  scene.add(g);
  return { remove() { scene.remove(g); }, group: g };
}
// Billets à ramasser
const cashGeo = new Builder().box(1.1, 0.5, 0.6, '#2e9d52').box(1.12, 0.12, 0.62, '#e8f5e9', { y: 0.2 }).build();
const pickups = [];
function refillPickups() {
  const pp = playerPos();
  for (let i = pickups.length - 1; i >= 0; i--) if (dist2(pickups[i], pp) > 700) { scene.remove(pickups[i].mesh); pickups.splice(i, 1); }
  let guard = 0;
  while (pickups.length < 14 && guard++ < 40) {
    const r = pick(ROADS), q = roadPoint(r, rand(0, r.total), rand(-r.w / 2, r.w / 2) * 0.8);
    const d = Math.hypot(q.x - pp.x, q.z - pp.z);
    if (d < 60 || d > 550 || !isLand(q.x, q.z)) continue;
    const mesh = new THREE.Mesh(cashGeo, vcMat);
    mesh.position.set(q.x, heightAt(q.x, q.z) + 1, q.z);
    scene.add(mesh);
    pickups.push({ x: q.x, z: q.z, mesh, value: randInt(15, 70) });
  }
}

// ===========================================================================
// Police
// ===========================================================================
function setHeat(h, reason) {
  const old = G.heat;
  G.heat = clamp(h, 0, 5);
  if (G.heat > old) { G.evade = 0; toast(reason || 'La police s’intéresse à toi.', 'bad'); }
  if (G.heat === 0 && old > 0) { toast('Tu as semé la police. Chaleur retombée.', 'good'); Sound.setSiren(0); }
  renderHeat();
}
function policeCars() { return cars.filter((c) => c.role === 'police'); }
function spawnPolice() {
  const pp = playerPos();
  for (let k = 0; k < 30; k++) {
    const r = pick(ROADS), q = roadPoint(r, rand(0, r.total), rand(-2, 2));
    const d = Math.hypot(q.x - pp.x, q.z - pp.z);
    if (d < 140 || d > 330 || !isLand(q.x, q.z)) continue;
    const c = makeCar(POLICE_TYPE, q.x, q.z, Math.atan2(pp.x - q.x, pp.z - q.z), 'police');
    c.ai = { stuck: 0, reverse: 0, boost: 0.9 + G.heat * 0.06 };
    return c;
  }
  return null;
}
function relocatePolice(c) {
  const pp = playerPos();
  for (let k = 0; k < 30; k++) {
    const r = pick(ROADS), q = roadPoint(r, rand(0, r.total), 0);
    const d = Math.hypot(q.x - pp.x, q.z - pp.z);
    if (d < 160 || d > 300 || !isLand(q.x, q.z)) continue;
    Object.assign(c, { x: q.x, z: q.z, speed: 0, vx: 0, vz: 0, heading: Math.atan2(pp.x - q.x, pp.z - q.z) });
    c.ai.stuck = 0; c.ai.fails = 0;
    return;
  }
}
function updatePoliceAI(c, dt) {
  const pp = playerPos(), ps = player.car ? { vx: player.car.vx, vz: player.car.vz } : { vx: 0, vz: 0 };
  const tx = pp.x + ps.vx * 0.6, tz = pp.z + ps.vz * 0.6;
  const d = Math.hypot(pp.x - c.x, pp.z - c.z);
  const diff = wrapA(Math.atan2(tx - c.x, tz - c.z) - c.heading);
  const ai = c.ai;
  ai.boost = 0.9 + G.heat * 0.06;
  let inp;
  if (ai.reverse > 0) { ai.reverse -= dt; inp = { throttle: 0, brake: 1, steer: -ai.revSteer }; }
  else if (playerSpeed() < 5 && c.speed > clamp((d - 5) * 1.4, 0, 60) + 1) inp = { throttle: 0, brake: 1, steer: clamp(diff * 2.2, -1, 1) };
  else if (playerSpeed() < 5 && d < 6) inp = { throttle: 0, brake: 1, steer: 0 };
  else inp = { throttle: Math.abs(diff) > 1.3 ? 0.35 : 1, brake: 0, steer: clamp(diff * 2.2, -1, 1), handbrake: Math.abs(diff) > 1.2 && Math.abs(c.speed) > 12 };
  driveCar(c, inp, dt);
  if (Math.abs(c.speed) < 2 && d > 14 && ai.reverse <= 0) ai.stuck += dt; else ai.stuck = Math.max(0, ai.stuck - dt);
  if (ai.stuck > 1.4) { ai.reverse = 1.1; ai.revSteer = Math.sign(diff) || 1; ai.stuck = 0; ai.fails = (ai.fails || 0) + 1; }
  if (d > 450 || ai.fails > 3) relocatePolice(c);
  const blink = Math.floor(performance.now() / 220) % 2;
  c.lr.material = blink ? lightRed : lightOff; c.lb.material = blink ? lightOff : lightBlue;
  return d;
}
function updateChase(dt) {
  const pol = policeCars();
  if (G.heat <= 0) {
    for (const c of pol) if (dist2(c, playerPos()) > 120) removeCar(c); else { c.role = 'parked'; c.lr.material = c.lb.material = lightOff; }
    Sound.setSiren(0);
    return;
  }
  const want = Math.min(4, G.heat);
  if (pol.length < want && Math.random() < dt * 0.8) spawnPolice();
  let nearest = Infinity;
  for (const c of policeCars()) nearest = Math.min(nearest, updatePoliceAI(c, dt));
  const need = 6 + G.heat * 3;
  if (nearest > 130) G.evade += dt; else G.evade = Math.max(0, G.evade - dt * 1.5);
  if (G.evade >= need) {
    G.evade = 0;
    const far = policeCars().sort((a, b) => dist2(b, playerPos()) - dist2(a, playerPos()))[0];
    if (far) removeCar(far);
    setHeat(G.heat - 1);
    if (G.heat > 0) toast('Une patrouille a perdu ta trace !', 'good');
  }
  if (nearest < 13 && playerSpeed() < 3.5) { G.bust += dt; hint('La police t’encercle ! Bouge !'); if (G.bust > 2.5) { arrest(); return; } }
  else G.bust = Math.max(0, G.bust - dt);
  $('#chase-dist').textContent = nearest === Infinity ? 'en approche' : Math.round(nearest) + ' m';
  $('#chase-bar').style.width = (G.evade / need) * 100 + '%';
  Sound.setSiren(nearest === Infinity ? 0.2 : clamp(1 - nearest / 400, 0.15, 1));
}
function arrest() {
  const fine = Math.min(S.money, Math.round(100 + S.money * 0.2));
  S.money -= fine; S.arrests++;
  if (G.mission) clearMission();
  exitCar(true);
  for (const c of policeCars()) removeCar(c);
  G.heat = 0; G.bust = 0; G.evade = 0;
  Sound.setSiren(0); renderHeat(); renderMoney(); Sound.fail();
  bigText('INTERPELLÉ', `Amende : ${fmtMoney(fine)}`, 'bad');
  save();
}

// ===========================================================================
// Voiture du joueur
// ===========================================================================
function enterCar() {
  let best = null, bd = 7;
  for (const c of cars) { if (c.sinking) continue; const d = Math.hypot(c.x - player.x, c.z - player.z); if (d < bd) { bd = d; best = c; } }
  if (!best) { hint('Aucune voiture à portée. Approche-toi d’une voiture (garée ou dans la circulation).'); return; }
  const was = best.role;
  best.role = 'player'; best.ai = {}; best.health = best.health ?? 100;
  if (was === 'traffic') { best.speed = 0; best.vx = best.vz = 0; }
  player.car = best; player.mode = 'car';
  playerMesh.visible = false;
  camYaw = best.heading;
  if (was === 'police') { setHeat(Math.max(G.heat + 1, 2), 'Tu as volé une voiture de police !'); }
  else if (was === 'traffic') { toast(`🚗 ${best.type.name} — ${pick(['Le conducteur s’enfuit en criant « Fada ! »', 'Tu sors poliment le conducteur. Enfin, presque.', 'Le conducteur te laisse les clés et son sandwich.'])}`); if (Math.random() < 0.6) setHeat(Math.max(G.heat, 1), 'Le conducteur a appelé la police !'); }
  else { toast(`🚗 ${best.type.name} — ${pick(['Les clés étaient sur le contact.', 'Un coup de tournevis et c’est parti.', 'Portière ouverte. Merci bien.'])}`); if (Math.random() < 0.25) setHeat(Math.max(G.heat, 1), 'L’alarme s’est déclenchée !'); }
  renderSpeedo();
}
function exitCar(force) {
  const c = player.car;
  if (!c) return;
  if (!force && Math.abs(c.speed) > 4) { hint('Ralentis pour sortir (S / ↓).'); return; }
  player.car = null; player.mode = 'foot';
  if (!c.sinking) { c.role = 'parked'; c.speed = 0; c.vx = c.vz = 0; }
  // Sortie côté conducteur, en évitant les murs et l'eau
  const lx = -Math.cos(c.heading), lz = Math.sin(c.heading);
  let ex = c.x + lx * 2.4, ez = c.z + lz * 2.4;
  if (!isLand(ex, ez)) { ex = c.x - lx * 2.4; ez = c.z - lz * 2.4; }
  const p = { x: ex, z: ez }; collideCircle(p, 0.5);
  player.x = p.x; player.z = p.z; player.heading = c.heading;
  playerMesh.visible = true;
  Sound.setEngine(false, 0);
  renderSpeedo();
}
function toggleCar() { if (!G.started || G.paused) return; if (player.car) exitCar(false); else enterCar(); }
function honk() { if (player.car) Sound.horn(); else Sound.tone(1800, 0.25, 'sine', 0.05); }
function resetCarOnRoad() {
  const c = player.car; if (!c) return;
  const n = nearestRoad(c.x, c.z);
  if (!n) return;
  const p = roadPoint(n.road, n.s, laneOf(n.road));
  Object.assign(c, { x: p.x, z: p.z, heading: p.heading, speed: 0, vx: 0, vz: 0 });
  placeCarMesh(c);
  hint('Voiture remise sur la route.');
}

function sinkCar(c) {
  c.sinking = true; c.sinkY = 0; c.speed = 0;
  Sound.splash();
  bigText('PLOUF !', pick(['La voiture a fini dans la Grande Bleue.', 'Même les poissons sont surpris.', 'Fallait prendre le ferry.']), 'bad');
  setTimeout(() => {
    exitCar(true);
    const n = nearestRoad(G.lastSafe.x, G.lastSafe.z);
    const p = n ? roadPoint(n.road, n.s, n.road.w / 2 + 2) : { x: START[0], z: START[1] };
    player.x = p.x; player.z = p.z;
    removeCar(c);
  }, 1800);
}

// ===========================================================================
// Missions
// ===========================================================================
function placeAt(from, minD, maxD, names) {
  let cands = POIS.filter((p) => (!names || names.includes(p.name)));
  cands = cands.filter((p) => { const d = Math.hypot(p.x - from.x, p.z - from.z); return d >= minD && d <= maxD; });
  const poi = cands.length ? pick(cands) : null;
  let x, z, name;
  if (poi) { x = poi.x + rand(-40, 40); z = poi.z + rand(-40, 40); name = poi.name; }
  else { const a = rand(0, Math.PI * 2), d = rand(minD, maxD); x = from.x + Math.cos(a) * d; z = from.z + Math.sin(a) * d; }
  const n = nearestRoad(x, z);
  const p = roadPoint(n.road, n.s, (n.road.w / 2 - 2) * (Math.random() < 0.5 ? 1 : -1));
  if (!name) name = n.road.name;
  return { x: p.x, z: p.z, name };
}
const inCar = () => !!player.car;
const stopped = () => playerSpeed() < 5;
const MISSION_TYPES = {
  delivery: {
    icon: '📦', name: 'Livraison express', desc: 'Récupère un colis et livre-le avant la fin du chrono.', reward: '150–450 €',
    create(from) {
      const a = placeAt(from, 150, 800), b = placeAt(a, 600, 1800);
      const d = dist2(from, a) + dist2(a, b);
      return { time: Math.round(40 + d / 10), reward: Math.round(110 + d * 0.15), stages: [
        { label: `Récupère le colis (${a.name})`, targets: [{ ...a, kind: 'package' }] },
        { label: `Livre le colis (${b.name})`, targets: [{ ...b, kind: 'target' }] }] };
    },
  },
  taxi: {
    icon: '🚕', name: 'Chauffeur VTC… pas très officiel', desc: 'Prends un client et dépose-le vite. Il faut une voiture.', reward: '200–600 €',
    create(from) {
      const a = placeAt(from, 120, 600), b = placeAt(a, 800, 2200);
      const d = dist2(from, a) + dist2(a, b);
      return { time: Math.round(35 + d / 12), reward: Math.round(140 + d * 0.2), stages: [
        { label: `Va chercher le client (${a.name})`, targets: [{ ...a, kind: 'client' }], require: () => inCar() && stopped(), requireMsg: 'Il faut une voiture, et t’arrêter pour qu’il monte !' },
        { label: `Dépose-le (${b.name})`, targets: [{ ...b, kind: 'target' }], require: stopped, requireMsg: 'Arrête-toi pour déposer le client.', check: () => (inCar() ? null : 'Ton client est descendu de la voiture.') }] };
    },
  },
  heist: {
    icon: '💎', name: 'Le casse de la bijouterie', desc: 'Braque une bijouterie, sème la police puis rejoins la planque.', reward: '600–1 100 €',
    create(from) {
      const a = placeAt(from, 150, 1200, ['Noailles', 'Belsunce', 'Castellane', 'Préfecture', 'La Canebière', 'Cours Julien', 'Les Réformés', 'Périer']);
      const b = placeAt(a, 900, 3000, ['Vallon des Auffes', 'La Joliette', 'Malmousque', 'Roucas-Blanc', 'Euroméditerranée', 'Endoume', 'Plages du Prado', 'Stade Vélodrome']);
      return { time: null, reward: Math.round(550 + dist2(a, b) * 0.2), stages: [
        { label: `Braque la bijouterie (${a.name})`, targets: [{ ...a, kind: 'shop' }], onDone() { Sound.noise(0.3, 0.2); bigText('ALARME !', 'Sème la police puis file à la planque', 'bad'); setHeat(3, 'Alarme déclenchée !'); } },
        { label: `Planque (${b.name}) — police semée`, targets: [{ ...b, kind: 'hideout' }], require: () => G.heat === 0, requireMsg: 'Pas question d’entrer dans la planque avec la police aux trousses !' }] };
    },
  },
  collect: {
    icon: '✉️', name: 'Tournée de recouvrement', desc: 'Ramasse les enveloppes planquées dans le quartier.', reward: '300–450 €',
    create(from) {
      const pts = [];
      for (let k = 0; k < 30 && pts.length < 4; k++) { const p = placeAt(from, 120, 750); if (pts.every((q) => dist2(p, q) > 120)) pts.push(p); }
      return { time: 70 + pts.length * 40, reward: 120 + pts.length * 75, stages: [{ label: 'Ramasse les enveloppes', targets: pts.map((p) => ({ ...p, kind: 'envelope' })) }] };
    },
  },
  corniche: {
    icon: '🏁', name: 'Course de la Corniche', desc: 'Des Catalans aux plages du Prado, le long de la mer. Chrono serré.', reward: '500 €',
    create() {
      const r = ROADS.find((x) => x.corniche), lane = laneOf(r);
      const cp = [0, 0.25, 0.5, 0.75, 1].map((t) => roadPoint(r, t * r.total, lane));
      const time = Math.round(r.total / 24 + 12);
      return { time: null, reward: 500, stages: [
        { label: 'Rends-toi au départ (Les Catalans)', targets: [{ ...cp[0], kind: 'flag' }], require: inCar, requireMsg: 'C’est une course de voitures ! Prends-en une (E).', onDone() { G.mission.timeLeft = time; bigText('3… 2… 1… PARTEZ !', `${time} secondes`); } },
        ...cp.slice(1).map((p, i) => ({ label: `Checkpoint ${i + 1}/4`, targets: [{ ...p, kind: 'flag' }], require: inCar, requireMsg: 'Remonte en voiture !' }))] };
    },
  },
  garde: {
    icon: '⛪', name: 'La montée de la Bonne Mère', desc: 'Grimpe du Vieux-Port jusqu’à Notre-Dame de la Garde en moins d’une minute.', reward: '350 €',
    create() {
      const r = ROADS.find((x) => x.name.startsWith('Montée'));
      const a = roadPoint(r, 0, 0), b = roadPoint(r, r.total, 0);
      return { time: null, reward: 350, stages: [
        { label: 'Départ : Quai de Rive-Neuve', targets: [{ ...a, kind: 'flag' }], require: inCar, requireMsg: 'Il te faut une voiture (E).', onDone() { G.mission.timeLeft = 60; bigText('GO !', 'Direction la Bonne Mère'); } },
        { label: 'Arrive au parvis de la Bonne Mère', targets: [{ ...b, kind: 'flag' }], require: inCar, requireMsg: 'Remonte en voiture !' }] };
    },
  },
};
function startMission(id) {
  if (G.mission) return;
  const type = MISSION_TYPES[id];
  closePhone();
  const def = type.create(playerPos());
  G.mission = { id, type, stages: def.stages, reward: Math.round(def.reward * levelMult()), stage: -1, timeLeft: def.time };
  Sound.ring();
  bigText(type.name.toUpperCase(), type.desc);
  nextStage();
}
function nextStage() {
  const m = G.mission;
  if (m.stage >= 0) { const prev = m.stages[m.stage]; if (prev.onDone) prev.onDone(); }
  if (G.mission !== m) return;
  m.stage++;
  if (m.stage >= m.stages.length) { completeMission(); return; }
  const st = m.stages[m.stage];
  st.targets.forEach((t) => { t.done = false; t.marker = makeMarker(t.x, t.z, t.kind); });
  if (m.stage > 0) { Sound.tone(880, 0.12, 'triangle', 0.08); toast('➜ ' + st.label); }
  renderMissionCard();
}
function checkMission() {
  const m = G.mission; if (!m) return;
  const st = m.stages[m.stage]; if (!st) return;
  const pp = playerPos();
  let changed = false;
  for (const t of st.targets) {
    if (t.done || dist2(pp, t) > (player.car ? 9 : 5)) continue;
    if (st.require && !st.require()) { hint(st.requireMsg); continue; }
    t.done = true; t.marker.remove(); changed = true;
    if (st.targets.length > 1) Sound.cash();
  }
  if (st.targets.every((t) => t.done)) nextStage();
  else if (changed) renderMissionCard();
  const why = st.check && st.check();
  if (why && G.mission === m) failMission(why);
}
function clearMission() {
  const m = G.mission; if (!m) return;
  const st = m.stages[m.stage];
  if (st) st.targets.forEach((t) => t.marker && t.marker.remove());
  G.mission = null; renderMissionCard();
}
function completeMission() {
  const m = G.mission; G.mission = null;
  const old = level();
  S.money += m.reward; S.rep += Math.round(m.reward / 4); S.missionsDone++;
  renderMoney(true); renderMissionCard(); Sound.success();
  bigText('MISSION RÉUSSIE', '+' + fmtMoney(m.reward), 'good');
  if (level() > old) setTimeout(() => toast(`⭐ Niveau ${level()} ! Les contrats paient mieux.`, 'good'), 1500);
  save();
}
function failMission(reason) { if (!G.mission) return; clearMission(); Sound.fail(); bigText('MISSION RATÉE', reason, 'bad'); }

// ===========================================================================
// Téléphone, carte, pause
// ===========================================================================
function renderPhone() {
  const list = $('#phone-missions'); list.innerHTML = '';
  for (const [id, t] of Object.entries(MISSION_TYPES)) {
    const b = document.createElement('button');
    b.className = 'mission'; b.disabled = !!G.mission;
    b.innerHTML = `<span class="ic">${t.icon}</span><span><b>${esc(t.name)}</b><small>${esc(t.desc)}</small><span class="rw">${esc(t.reward)}${level() > 1 ? ' (+' + Math.round((levelMult() - 1) * 100) + '%)' : ''}</span></span>`;
    b.addEventListener('click', () => startMission(id));
    list.appendChild(b);
  }
  $('#phone-abandon').classList.toggle('hidden', !G.mission);
  $('#phone-stats').innerHTML = `Missions réussies : <b>${S.missionsDone}</b><br>Distance parcourue : <b>${fmtDist(S.distance)}</b><br>Interpellations : <b>${S.arrests}</b><br>Niveau : <b>${level()}</b> · Réputation ${S.rep}`;
}
function togglePhone() { if (!G.started) return; const el = $('#phone'); if (el.classList.contains('hidden')) { renderPhone(); el.classList.remove('hidden'); } else el.classList.add('hidden'); }
function closePhone() { $('#phone').classList.add('hidden'); }

let groundCanvas = null;
function toggleBigMap(force) {
  if (!G.started) return;
  const el = $('#bigmap'), open = typeof force === 'boolean' ? force : el.classList.contains('hidden');
  el.classList.toggle('hidden', !open);
  if (open) drawBigMap();
}
function bigMapTransform(cv) {
  const k = Math.min(cv.width / BOUNDS.w, cv.height / BOUNDS.h);
  const ox = (cv.width - BOUNDS.w * k) / 2, oz = (cv.height - BOUNDS.h * k) / 2;
  return { k, toPx: (x, z) => [ox + (x - BOUNDS.minX) * k, oz + (z - BOUNDS.minZ) * k], toW: (px, py) => [(px - ox) / k + BOUNDS.minX, (py - oz) / k + BOUNDS.minZ], ox, oz };
}
function drawBigMap() {
  const cv = $('#bigmap-canvas');
  cv.width = cv.clientWidth * Math.min(2, window.devicePixelRatio); cv.height = cv.clientHeight * Math.min(2, window.devicePixelRatio);
  const g = cv.getContext('2d'), T = bigMapTransform(cv);
  g.fillStyle = '#123f57'; g.fillRect(0, 0, cv.width, cv.height);
  g.drawImage(groundCanvas, T.ox, T.oz, BOUNDS.w * T.k, BOUNDS.h * T.k);
  g.lineJoin = g.lineCap = 'round';
  for (const r of ROADS) { g.beginPath(); r.pts.forEach(([x, z], i) => { const [px, py] = T.toPx(x, z); i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.strokeStyle = '#f3d27a'; g.lineWidth = Math.max(2, r.w * T.k * 0.6); g.stroke(); }
  g.font = `bold ${Math.round(11 * Math.min(2, window.devicePixelRatio))}px system-ui`; g.textAlign = 'center';
  for (const p of POIS) { const [x, y] = T.toPx(p.x, p.z); g.fillStyle = 'rgba(0,0,0,.55)'; g.fillText(p.name, x + 1, y + 1); g.fillStyle = '#fff'; g.fillText(p.name, x, y); }
  const dot = (x, z, c, r = 7) => { const [px, py] = T.toPx(x, z); g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fillStyle = c; g.fill(); g.lineWidth = 2; g.strokeStyle = '#000'; g.stroke(); };
  const st = G.mission && G.mission.stages[G.mission.stage];
  if (st) for (const t of st.targets) if (!t.done) dot(t.x, t.z, '#' + (KIND_COLORS[t.kind] || 0xffd23f).toString(16).padStart(6, '0'), 9);
  if (G.waypoint) dot(G.waypoint.x, G.waypoint.z, '#ff4fd8', 9);
  for (const c of policeCars()) dot(c.x, c.z, '#2f7bff', 6);
  const pp = playerPos(); dot(pp.x, pp.z, '#ffd23f', 9);
  $('#btn-taxi').classList.toggle('hidden', !G.waypoint);
  if (G.waypoint) $('#btn-taxi').textContent = `🚖 Taxi jusqu’au point (${fmtMoney(taxiCost())})`;
}
const taxiCost = () => Math.round(8 + (dist2(playerPos(), G.waypoint) / 100) * 1.5);
$('#bigmap-canvas').addEventListener('click', (e) => {
  const cv = e.currentTarget, r = cv.getBoundingClientRect(), T = bigMapTransform(cv);
  const [x, z] = T.toW((e.clientX - r.left) * (cv.width / r.width), (e.clientY - r.top) * (cv.height / r.height));
  if (x < BOUNDS.minX || x > BOUNDS.maxX || z < BOUNDS.minZ || z > BOUNDS.maxZ) return;
  const n = nearestRoad(x, z);
  const p = n && n.d < 250 ? roadPoint(n.road, n.s, 0) : { x, z };
  if (G.waypointMarker) G.waypointMarker.remove();
  G.waypoint = { x: p.x, z: p.z };
  G.waypointMarker = makeMarker(p.x, p.z, 'waypoint');
  drawBigMap();
});
$('#btn-taxi').addEventListener('click', () => {
  if (!G.waypoint) return;
  if (G.mission) { toast('Pas de taxi pendant une mission.', 'bad'); return; }
  if (G.heat > 0) { toast('Aucun taxi ne s’arrête pour un fugitif.', 'bad'); return; }
  const cost = taxiCost();
  if (cost > S.money) { toast(`Trop cher (${fmtMoney(cost)}).`, 'bad'); return; }
  S.money -= cost; renderMoney(true);
  exitCar(true);
  const n = nearestRoad(G.waypoint.x, G.waypoint.z), p = roadPoint(n.road, n.s, n.road.w / 2 + 2);
  player.x = p.x; player.z = p.z;
  clearWaypoint();
  toggleBigMap(false);
  toast(`🚖 Taxi : -${fmtMoney(cost)}`);
});
function clearWaypoint() { if (G.waypointMarker) G.waypointMarker.remove(); G.waypoint = null; G.waypointMarker = null; }
$('#btn-bigmap-close').addEventListener('click', () => toggleBigMap(false));

function togglePause(force) {
  if (!G.started) return;
  G.paused = typeof force === 'boolean' ? force : !G.paused;
  $('#pause').classList.toggle('hidden', !G.paused);
  if (G.paused) { Sound.setEngine(false, 0); Sound.setSiren(0); Object.keys(input).forEach((k) => (input[k] = false)); }
}

// ===========================================================================
// Mini-carte (tourne avec la caméra)
// ===========================================================================
const mm = $('#minimap'), mg = mm.getContext('2d');
function drawMinimap() {
  const W = mm.width, R = W / 2, k = 0.42, pp = playerPos(), th = camYaw - Math.PI;
  const c = Math.cos(th), s = Math.sin(th);
  const tr = (x, z) => { const dx = (x - pp.x) * k, dz = (z - pp.z) * k; return [R + dx * c - dz * s, R + dx * s + dz * c]; };
  mg.save();
  mg.clearRect(0, 0, W, W);
  mg.beginPath(); mg.arc(R, R, R, 0, Math.PI * 2); mg.clip();
  mg.fillStyle = '#123f57'; mg.fillRect(0, 0, W, W);
  mg.translate(R, R); mg.rotate(th);
  const span = 420, sx = TEX / BOUNDS.w, sz = TEX / BOUNDS.h;
  mg.drawImage(groundCanvas, (pp.x - span - BOUNDS.minX) * sx, (pp.z - span - BOUNDS.minZ) * sz, span * 2 * sx, span * 2 * sz, -span * k, -span * k, span * 2 * k, span * 2 * k);
  mg.restore();
  mg.save(); mg.beginPath(); mg.arc(R, R, R, 0, Math.PI * 2); mg.clip();
  const mark = (x, z, color, r = 6, edge = true) => {
    let [px, py] = tr(x, z);
    const dx = px - R, dy = py - R, d = Math.hypot(dx, dy);
    if (d > R - 10) { if (!edge) return; px = R + (dx / d) * (R - 10); py = R + (dy / d) * (R - 10); }
    mg.beginPath(); mg.arc(px, py, r, 0, Math.PI * 2); mg.fillStyle = color; mg.fill(); mg.lineWidth = 2; mg.strokeStyle = '#000'; mg.stroke();
  };
  for (const p of pickups) mark(p.x, p.z, '#2e9d52', 3, false);
  const st = G.mission && G.mission.stages[G.mission.stage];
  if (st) for (const t of st.targets) if (!t.done) mark(t.x, t.z, '#' + (KIND_COLORS[t.kind] || 0xffd23f).toString(16).padStart(6, '0'), 7);
  if (G.waypoint) mark(G.waypoint.x, G.waypoint.z, '#ff4fd8', 7);
  const blink = Math.floor(performance.now() / 250) % 2;
  for (const p of policeCars()) mark(p.x, p.z, blink ? '#ff3b3b' : '#2f7bff', 5);
  // Joueur
  const h = player.car ? player.car.heading : player.heading;
  const [ax, ay] = tr(pp.x + Math.sin(h) * 10, pp.z + Math.cos(h) * 10);
  const ang = Math.atan2(ay - R, ax - R);
  mg.translate(R, R); mg.rotate(ang + Math.PI / 2);
  mg.beginPath(); mg.moveTo(0, -9); mg.lineTo(7, 7); mg.lineTo(0, 3); mg.lineTo(-7, 7); mg.closePath();
  mg.fillStyle = '#ffd23f'; mg.fill(); mg.lineWidth = 2; mg.strokeStyle = '#111'; mg.stroke();
  mg.restore();
  // Nord
  const [nx, ny] = tr(pp.x, pp.z - 1000);
  const na = Math.atan2(ny - R, nx - R);
  mg.font = 'bold 13px system-ui'; mg.textAlign = 'center'; mg.textBaseline = 'middle';
  mg.fillStyle = '#fff'; mg.fillText('N', R + Math.cos(na) * (R - 12), R + Math.sin(na) * (R - 12));
}

// ===========================================================================
// Boucle de jeu
// ===========================================================================
let last = performance.now(), slowAcc = 0, hudAcc = 0, pickAcc = 0;
const camPos = new THREE.Vector3(), camTarget = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
if (new URLSearchParams(location.search).has('debug')) window.__dbg = { player, G, S, cars, setHeat, startMission, camera, get camYaw() { return camYaw; }, set camYaw(v) { camYaw = v; } };
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (G.started && !G.paused) update(dt, now);
  if (G.started && !G.freeCam) updateCamera(dt);
  renderer.render(scene, camera);
}

function update(dt, now) {
  const before = playerPos();
  if (player.car) updatePlayerCar(dt); else updateFoot(dt);
  const after = playerPos();
  const moved = Math.hypot(after.x - before.x, after.z - before.z);
  if (moved < 50) S.distance += moved;

  for (const c of cars) {
    if (c.role === 'traffic') updateTraffic(c, dt);
    else if (c.role === 'parked' && (Math.abs(c.vx) > 0.2 || Math.abs(c.vz) > 0.2)) {
      c.x += c.vx * dt; c.z += c.vz * dt; c.vx *= 1 - Math.min(1, dt * 3); c.vz *= 1 - Math.min(1, dt * 3);
      const p = { x: c.x, z: c.z }; if (collideCircle(p, c.r * 0.8)) { c.x = p.x; c.z = p.z; c.vx = c.vz = 0; }
      placeCarMesh(c);
    }
    if (c.sinking) { c.sinkY -= dt * 1.5; placeCarMesh(c); }
  }
  carCollisions();
  updatePeds(dt);
  updateChase(dt);

  // Billets
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    p.mesh.rotation.y += dt * 2;
    if (dist2(p, after) < (player.car ? 4 : 2.2)) {
      scene.remove(p.mesh); pickups.splice(i, 1);
      S.money += p.value; renderMoney(true); Sound.cash(); toast(`+${p.value} € ramassés`, 'good');
    }
  }
  pickAcc += dt; if (pickAcc > 3) { pickAcc = 0; refillPickups(); }

  // Mission
  const m = G.mission;
  if (m && m.timeLeft != null) { m.timeLeft -= dt; if (m.timeLeft <= 0) failMission('Temps écoulé !'); }
  slowAcc += dt;
  if (slowAcc > 0.25) {
    slowAcc = 0;
    checkMission();
    if (G.waypoint && dist2(after, G.waypoint) < 15) { clearWaypoint(); toast('Point GPS atteint.'); }
    // Quartier
    let best = null, bd = Infinity;
    for (const p of POIS) { const d = Math.hypot(p.x - after.x, p.z - after.z); if (d < p.r && d < bd) { bd = d; best = p; } }
    if (best && best.name !== G.district) { G.district = best.name; showDistrict(best.name); }
    if (isLand(after.x, after.z) && !(player.car && player.car.sinking)) G.lastSafe = { ...after };
    if (player.car && player.car.role === 'player' && Math.abs(player.car.speed) > player.car.type.max * 0.85 && Math.random() < 0.004) setHeat(Math.max(G.heat, 1), '📸 Flashé par un radar !');
  }

  hudAcc += dt;
  if (hudAcc > 0.1) { hudAcc = 0; renderHud(); }

  // Ombres centrées sur le joueur
  sun.position.set(after.x + SUN_OFFSET.x, SUN_OFFSET.y, after.z + SUN_OFFSET.z);
  sun.target.position.set(after.x, 0, after.z);
  void now;
}

function updateFoot(dt) {
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
  let mx = 0, mz = 0;
  if (input.up) { mx += fx; mz += fz; }
  if (input.down) { mx -= fx; mz -= fz; }
  if (input.right) { mx += rx; mz += rz; }
  if (input.left) { mx -= rx; mz -= rz; }
  const L = Math.hypot(mx, mz);
  const speed = input.run ? 9 : 5;
  player.moving = 0;
  if (L > 0) {
    mx /= L; mz /= L;
    const nx = player.x + mx * speed * dt, nz = player.z + mz * speed * dt;
    if (isLand(nx, nz)) {
      const p = { x: nx, z: nz };
      collideCircle(p, 0.45);
      for (const c of cars) { const d = Math.hypot(p.x - c.x, p.z - c.z), min = c.r * 0.75 + 0.4; if (d < min && d > 1e-4) { p.x = c.x + ((p.x - c.x) / d) * min; p.z = c.z + ((p.z - c.z) / d) * min; } }
      p.x = clamp(p.x, BOUNDS.minX + 10, BOUNDS.maxX - 10); p.z = clamp(p.z, BOUNDS.minZ + 10, BOUNDS.maxZ - 10);
      player.x = p.x; player.z = p.z;
      player.moving = speed;
    } else hint('Tu ne vas pas te baigner tout habillé…');
    const target = Math.atan2(mx, mz);
    player.heading = wrapA(player.heading + wrapA(target - player.heading) * Math.min(1, dt * 12));
    player.walk += dt * (input.run ? 13 : 9);
  } else player.walk *= 0.9;
  player.y = heightAt(player.x, player.z);
  playerMesh.position.set(player.x, player.y, player.z);
  playerMesh.rotation.y = player.heading;
  const sw = Math.sin(player.walk) * (L > 0 ? 0.7 : 0);
  player.legL.rotation.x = sw; player.legR.rotation.x = -sw;
  player.armL.rotation.x = -sw * 0.8; player.armR.rotation.x = sw * 0.8;
}

function updatePlayerCar(dt) {
  const c = player.car;
  if (c.sinking) return;
  driveCar(c, {
    throttle: input.up ? 1 : 0,
    brake: input.down ? 1 : 0,
    steer: (input.left ? 1 : 0) - (input.right ? 1 : 0),
    handbrake: input.brake,
  }, dt);
  if (heightAt(c.x, c.z) < 0.25) sinkCar(c);
  player.x = c.x; player.z = c.z;
  Sound.setEngine(true, c.speed);
  if (c.drift > 6 && Math.abs(c.speed) > 10 && Math.random() < dt * 8) Sound.noise(0.08, 0.04);
}

function updateCamera(dt) {
  const pp = playerPos();
  const inCarNow = !!player.car;
  const targetH = inCarNow ? player.car.y + 1.6 : player.y + 1.6;
  const dragging = performance.now() - lastDrag < 1500;
  if (inCarNow && !dragging) {
    const want = player.car.heading + (lookBack ? Math.PI : 0) + (player.car.speed < -1 ? Math.PI : 0);
    camYaw = wrapA(camYaw + wrapA(want - camYaw) * Math.min(1, dt * 4));
  }
  const dist = inCarNow ? camDist + 3 + Math.min(Math.abs(player.car.speed), 40) * 0.06 : camDist;
  const pitch = inCarNow && !dragging ? 0.22 : camPitch;
  const cx = pp.x - Math.sin(camYaw) * Math.cos(pitch) * dist;
  const cz = pp.z - Math.cos(camYaw) * Math.cos(pitch) * dist;
  let cy = targetH + Math.sin(pitch) * dist + 0.8;
  cy = Math.max(cy, heightAt(cx, cz) + 1.2);
  camPos.set(cx, cy, cz);
  camera.position.lerp(camPos, Math.min(1, dt * (inCarNow ? 10 : 14)));
  if (camera.position.distanceTo(camPos) > 60) camera.position.copy(camPos);
  camTarget.set(pp.x, targetH, pp.z);
  if (shake > 0) { camera.position.x += rand(-1, 1) * shake * 0.5; camera.position.y += rand(-1, 1) * shake * 0.5; shake = Math.max(0, shake - dt * 2.5); }
  camera.lookAt(camTarget);
}

function renderHud() {
  renderSpeedo();
  drawMinimap();
  // Flèche GPS : cible de mission sinon point GPS
  const pp = playerPos();
  let target = null;
  const st = G.mission && G.mission.stages[G.mission.stage];
  if (st) { let bd = Infinity; for (const t of st.targets) if (!t.done) { const d = dist2(pp, t); if (d < bd) { bd = d; target = t; } } }
  if (!target && G.waypoint) target = G.waypoint;
  $('#compass').classList.toggle('hidden', !target);
  if (target) {
    const b = Math.atan2(target.x - pp.x, target.z - pp.z);
    $('#compass-arrow').style.transform = `rotate(${(-wrapA(b - camYaw) * 180) / Math.PI}deg)`;
    $('#compass-dist').textContent = fmtDist(dist2(pp, target));
  }
  const m = G.mission, el = $('#mc-timer');
  if (m) { el.textContent = m.timeLeft == null ? 'Pas de chrono' : '⏱ ' + fmtTime(m.timeLeft); el.classList.toggle('low', m.timeLeft != null && m.timeLeft < 15); }
}
function renderSpeedo() {
  const c = player.car;
  $('#mode-label').textContent = c ? c.type.name : 'À pied';
  $('#speed-val').textContent = Math.round(playerSpeed() * 3.6);
  $('#car-health').classList.toggle('hidden', !c);
  if (c) { const b = $('#car-health-bar'); b.style.width = c.health + '%'; b.style.background = c.health > 50 ? 'var(--good)' : c.health > 25 ? 'var(--accent)' : 'var(--bad)'; }
}

// ===========================================================================
// Entrées
// ===========================================================================
const MOVE = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'brake', ShiftLeft: 'run', ShiftRight: 'run' };
window.addEventListener('keydown', (e) => {
  if (!G.started) return;
  const k = (e.key || '').toLowerCase();
  if (k === 'p' || k === 'escape') { if (!$('#bigmap').classList.contains('hidden')) toggleBigMap(false); else togglePause(); e.preventDefault(); return; }
  if (G.paused) return;
  const mv = MOVE[e.code];
  if (mv) { input[mv] = true; e.preventDefault(); return; }
  if (e.repeat) return;
  if (k === 'e' || k === 'f') toggleCar();
  else if (k === 't') togglePhone();
  else if (k === 'm') toggleBigMap();
  else if (k === 'h') honk();
  else if (k === 'c') lookBack = true;
  else if (k === 'r') resetCarOnRoad();
});
window.addEventListener('keyup', (e) => { const mv = MOVE[e.code]; if (mv) input[mv] = false; if ((e.key || '').toLowerCase() === 'c') lookBack = false; });
window.addEventListener('blur', () => { Object.keys(input).forEach((k) => (input[k] = false)); lookBack = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden && G.started && !G.paused) togglePause(true); });

// Caméra à la souris / au doigt
let drag = null;
renderer.domElement.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; Sound.init(); });
window.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  camYaw = wrapA(camYaw - (e.clientX - drag.x) * 0.006);
  camPitch = clamp(camPitch + (e.clientY - drag.y) * 0.004, -0.1, 0.95);
  drag.x = e.clientX; drag.y = e.clientY; lastDrag = performance.now();
});
window.addEventListener('pointerup', () => (drag = null));
renderer.domElement.addEventListener('wheel', (e) => { camDist = clamp(camDist + e.deltaY * 0.01, 3.5, 20); }, { passive: true });

document.querySelectorAll('#touch [data-k]').forEach((b) => {
  const k = b.dataset.k;
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); input[k] = true; });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, () => (input[k] = false)));
});
document.querySelector('#touch [data-a=car]').addEventListener('click', toggleCar);
document.querySelector('#touch [data-a=horn]').addEventListener('click', honk);

$('#btn-phone').addEventListener('click', togglePhone);
$('#btn-map').addEventListener('click', () => toggleBigMap());
$('#phone-close').addEventListener('click', closePhone);
$('#phone-abandon').addEventListener('click', () => { closePhone(); failMission('Mission abandonnée.'); });
$('#btn-sound').addEventListener('click', () => { Sound.init(); $('#btn-sound').textContent = Sound.toggle() ? '🔇' : '🔊'; });
$('#btn-pause').addEventListener('click', () => togglePause());
$('#btn-resume').addEventListener('click', () => togglePause(false));
$('#btn-respawn').addEventListener('click', () => {
  exitCar(true); if (G.mission) clearMission();
  for (const c of policeCars()) removeCar(c);
  G.heat = 0; renderHeat();
  player.x = START[0]; player.z = START[1];
  togglePause(false);
});
$('#btn-reset-save').addEventListener('click', () => {
  if (!confirm('Effacer argent, niveau et statistiques ?')) return;
  Object.assign(S, { money: 300, rep: 0, missionsDone: 0, distance: 0, arrests: 0 }); save(); renderMoney();
  toast('Sauvegarde effacée.');
});

// ===========================================================================
// Démarrage
// ===========================================================================
const CONTROLS = [
  ['ZQSD / WASD / flèches', 'Marcher · accélérer, freiner, tourner'], ['Souris (glisser) / molette', 'Caméra · zoom'], ['Maj', 'Courir'],
  ['E', 'Voler / quitter une voiture'], ['Espace', 'Frein à main (dérapage)'], ['H', 'Klaxon'], ['R', 'Remettre la voiture sur la route'],
  ['C (maintenu)', 'Regarder derrière'], ['T', 'Téléphone et missions'], ['M', 'Carte (clic = GPS, taxi)'], ['P / Échap', 'Pause'],
];
const ctrlHtml = CONTROLS.map(([k, v]) => `<kbd>${esc(k)}</kbd><span>${esc(v)}</span>`).join('');
$('#start-controls').innerHTML = isTouch ? '<kbd>▲▼◀▶</kbd><span>Se déplacer / conduire</span><kbd>Glisser</kbd><span>Tourner la caméra</span><kbd>🚗</kbd><span>Voler / quitter une voiture</span><kbd>🅿️</kbd><span>Frein à main</span><kbd>📱 🗺️</kbd><span>Missions et carte</span>' : ctrlHtml;
$('#pause-controls').innerHTML = ctrlHtml;
if (S.missionsDone || S.distance > 0) $('#save-info').textContent = `Sauvegarde : ${fmtMoney(S.money)} · niveau ${level()} · ${S.missionsDone} missions · ${fmtDist(S.distance)} parcourus`;

const STEPS = 6;
let stepN = 0;
(async () => {
  try {
    const world = await buildWorld(scene, (msg) => { stepN++; $('#load-msg').textContent = msg; $('#load-bar').style.width = (stepN / STEPS) * 100 + '%'; });
    groundCanvas = world.groundCanvas;
    $('#load-msg').textContent = 'Les Marseillais sortent dans la rue…';
    spawnParked(140);
    for (let i = 0; i < 55; i++) spawnTraffic();
    refillPickups();
    // Première voiture garée juste à côté du joueur, pour démarrer vite
    makeCar(CAR_TYPES[3], START[0] - 2, START[1] + 4.5, Math.PI, 'parked', '#ff6f00');
    player.y = heightAt(player.x, player.z);
    playerMesh.position.set(player.x, player.y, player.z);
    camera.position.set(player.x, player.y + 4, player.z + 8);
    $('#load-bar').style.width = '100%';
    $('#loading').classList.add('hidden');
    $('#btn-play').classList.remove('hidden');
    // Vue d'attente derrière l'écran titre
    camera.position.set(START[0] - 260, 120, START[1] + 360);
    camera.lookAt(START[0] - 120, 60, START[1] - 200);
  } catch (err) {
    console.error(err);
    $('#load-msg').textContent = 'Erreur pendant la construction de la ville : ' + err.message;
  }
})();

$('#btn-play').addEventListener('click', () => {
  Sound.init();
  $('#start').classList.add('hidden');
  $('#hud').classList.remove('hidden');
  $('#touch').classList.toggle('hidden', !isTouch);
  G.started = true;
  camYaw = -Math.PI / 2;
  renderMoney(); renderHeat(); renderMissionCard();
  bigText('MARSEILLE', 'Vieux-Port · Quai des Belges');
  setTimeout(() => hint(isTouch ? 'Une sportive orange est garée juste à côté. Ouvre le 📱 pour une mission.' : 'Une sportive orange est garée juste à côté (E pour la prendre). T pour les missions.'), 2600);
});
requestAnimationFrame(frame);
if (new URLSearchParams(location.search).has('debug')) window.__dbg = { player, G, S, cars, setHeat, startMission, camera, get camYaw() { return camYaw; }, set camYaw(v) { camYaw = v; } };
