// Construction du monde 3D : relief, mer, rues, immeubles, arbres, monuments.
import * as THREE from 'three';
import { BOUNDS, COAST, LAND, ROADS, HILLS, PARKS, NO_BUILD, LANDMARKS, POIS } from './geo.js';

const CELL = 8;              // résolution de la grille de relief (m)
const GRID = 88, STREET = 11; // trame des rues secondaires
export const TEX = 4096;     // taille de la texture du sol

// ---------------------------------------------------------------------------
// Générateur pseudo-aléatoire déterministe : la ville est la même à chaque visite.
let seed = 1337;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const rr = (a, b) => a + rnd() * (b - a);
const rpick = (a) => a[Math.floor(rnd() * a.length)];
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------------------
// Géométries fusionnées avec couleurs par sommet (1 draw call par objet).
export class Builder {
  constructor() { this.parts = []; }
  add(geo, color, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(o.x || 0, o.y || 0, o.z || 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0)),
      new THREE.Vector3(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1)
    );
    g.applyMatrix4(m);
    const c = new THREE.Color(color), n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    this.parts.push(g);
    return this;
  }
  box(w, h, d, color, o = {}) { return this.add(new THREE.BoxGeometry(w, h, d), color, { ...o, y: (o.y || 0) + h / 2 }); }
  build() {
    let n = 0;
    for (const p of this.parts) n += p.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    let o = 0;
    for (const p of this.parts) {
      pos.set(p.attributes.position.array, o * 3);
      nor.set(p.attributes.normal.array, o * 3);
      col.set(p.attributes.color.array, o * 3);
      o += p.attributes.position.count;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeBoundingSphere();
    return g;
  }
}
export const vcMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const vcMatDouble = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });

// Prisme (toit à deux pans), arête le long de z.
function prismGeometry() {
  const g = new THREE.BufferGeometry();
  const v = [
    -0.5, 0, -0.5, 0.5, 0, -0.5, 0, 1, -0.5,   // pignon arrière
    0.5, 0, 0.5, -0.5, 0, 0.5, 0, 1, 0.5,      // pignon avant
    -0.5, 0, 0.5, 0, 1, 0.5, 0, 1, -0.5, -0.5, 0, 0.5, 0, 1, -0.5, -0.5, 0, -0.5, // pan gauche
    0.5, 0, -0.5, 0, 1, -0.5, 0, 1, 0.5, 0.5, 0, -0.5, 0, 1, 0.5, 0.5, 0, 0.5,    // pan droit
  ];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------
// Relief
// ---------------------------------------------------------------------------
const NX = Math.ceil(BOUNDS.w / CELL) + 1;
const NZ = Math.ceil(BOUNDS.h / CELL) + 1;
const land = new Uint8Array(NX * NZ);
const cdist = new Float32Array(NX * NZ);
const height = new Float32Array(NX * NZ);

function rasterLand() {
  // Remplissage par lignes de balayage du polygone terrestre.
  for (let j = 0; j < NZ; j++) {
    const z = BOUNDS.minZ + j * CELL;
    const xs = [];
    for (let i = 0, k = LAND.length - 1; i < LAND.length; k = i++) {
      const [x1, z1] = LAND[i], [x2, z2] = LAND[k];
      if ((z1 > z) !== (z2 > z)) xs.push(x1 + ((z - z1) / (z2 - z1)) * (x2 - x1));
    }
    xs.sort((a, b) => a - b);
    for (let p = 0; p + 1 < xs.length; p += 2) {
      const i0 = Math.max(0, Math.ceil((xs[p] - BOUNDS.minX) / CELL));
      const i1 = Math.min(NX - 1, Math.floor((xs[p + 1] - BOUNDS.minX) / CELL));
      for (let i = i0; i <= i1; i++) land[j * NX + i] = 1;
    }
  }
}
function coastDistance() {
  const INF = 1e9, D = CELL, DD = CELL * Math.SQRT2;
  for (let i = 0; i < land.length; i++) cdist[i] = land[i] ? INF : 0;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const k = j * NX + i; let v = cdist[k];
    if (!v) continue;
    if (i > 0) v = Math.min(v, cdist[k - 1] + D);
    if (j > 0) { v = Math.min(v, cdist[k - NX] + D); if (i > 0) v = Math.min(v, cdist[k - NX - 1] + DD); if (i < NX - 1) v = Math.min(v, cdist[k - NX + 1] + DD); }
    cdist[k] = v;
  }
  for (let j = NZ - 1; j >= 0; j--) for (let i = NX - 1; i >= 0; i--) {
    const k = j * NX + i; let v = cdist[k];
    if (!v) continue;
    if (i < NX - 1) v = Math.min(v, cdist[k + 1] + D);
    if (j < NZ - 1) { v = Math.min(v, cdist[k + NX] + D); if (i < NX - 1) v = Math.min(v, cdist[k + NX + 1] + DD); if (i > 0) v = Math.min(v, cdist[k + NX - 1] + DD); }
    cdist[k] = v;
  }
}
function hillsAt(x, z) {
  let h = 0;
  for (const H of HILLS) { const d2 = (x - H.x) ** 2 + (z - H.z) ** 2; h += H.h * Math.exp(-d2 / (H.r * H.r)); }
  return h;
}
function computeHeights() {
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const k = j * NX + i, x = BOUNDS.minX + i * CELL, z = BOUNDS.minZ + j * CELL;
    height[k] = land[k] ? 2.4 + hillsAt(x, z) * smooth(15, 170, cdist[k]) : -5;
  }
}
function sample(arr, x, z) {
  const fx = (x - BOUNDS.minX) / CELL, fz = (z - BOUNDS.minZ) / CELL;
  const i = Math.max(0, Math.min(NX - 2, Math.floor(fx))), j = Math.max(0, Math.min(NZ - 2, Math.floor(fz)));
  const tx = Math.min(1, Math.max(0, fx - i)), tz = Math.min(1, Math.max(0, fz - j));
  const k = j * NX + i;
  return (arr[k] * (1 - tx) + arr[k + 1] * tx) * (1 - tz) + (arr[k + NX] * (1 - tx) + arr[k + NX + 1] * tx) * tz;
}
export const heightAt = (x, z) => {
  if (x < BOUNDS.minX || x > BOUNDS.maxX || z < BOUNDS.minZ || z > BOUNDS.maxZ) return x > 0 ? 2.4 : -5;
  return sample(height, x, z);
};
export const coastDistAt = (x, z) => sample(cdist, x, z);
export const isLand = (x, z) => heightAt(x, z) > 0.6;

// ---------------------------------------------------------------------------
// Routes : outils géométriques
// ---------------------------------------------------------------------------
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2));
  return { d: Math.hypot(px - ax - t * dx, pz - az - t * dz), t };
}
export function nearestRoad(x, z, filter) {
  let best = null;
  ROADS.forEach((r, ri) => {
    if (filter && !filter(r)) return;
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i];
      const { d, t } = segDist(x, z, ax, az, bx, bz);
      if (!best || d < best.d) best = { d, road: r, ri, s: r.len[i - 1] + t * (r.len[i] - r.len[i - 1]) };
    }
  });
  return best;
}
export function roadPoint(r, s, lateral = 0) {
  s = Math.max(0, Math.min(r.total, s));
  let i = 1;
  while (i < r.pts.length - 1 && r.len[i] < s) i++;
  const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i];
  const L = r.len[i] - r.len[i - 1] || 1, t = (s - r.len[i - 1]) / L;
  const dx = (bx - ax) / L, dz = (bz - az) / L;
  // lateral > 0 : côté droit dans le sens de la polyligne (on roule à droite)
  return { x: ax + (bx - ax) * t - dz * lateral, z: az + (bz - az) * t + dx * lateral, dx, dz, heading: Math.atan2(dx, dz) };
}
function nearMajorRoad(x, z, margin) {
  for (const r of ROADS) {
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i];
      if (segDist(x, z, ax, az, bx, bz).d < r.w / 2 + margin) return true;
    }
  }
  return false;
}
const inNoBuild = (x, z, pad = 0) => NO_BUILD.some((c) => (x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + pad) ** 2);

// ---------------------------------------------------------------------------
// Collisions : grille de hachage spatial
// ---------------------------------------------------------------------------
const HC = 32;
const hash = new Map();
export const colliders = [];
export function addCollider(minX, maxX, minZ, maxZ, top = 1e9) {
  const c = { minX, maxX, minZ, maxZ, top };
  colliders.push(c);
  for (let i = Math.floor(minX / HC); i <= Math.floor(maxX / HC); i++)
    for (let j = Math.floor(minZ / HC); j <= Math.floor(maxZ / HC); j++) {
      const k = i * 100003 + j;
      let a = hash.get(k);
      if (!a) hash.set(k, (a = []));
      a.push(c);
    }
  return c;
}
export function queryColliders(x, z, r) {
  const out = new Set();
  for (let i = Math.floor((x - r) / HC); i <= Math.floor((x + r) / HC); i++)
    for (let j = Math.floor((z - r) / HC); j <= Math.floor((z + r) / HC); j++) {
      const a = hash.get(i * 100003 + j);
      if (a) for (const c of a) out.add(c);
    }
  return out;
}
// Repousse un cercle hors des bâtiments. Renvoie la normale du choc (ou null).
export function collideCircle(p, r) {
  let hit = null;
  for (const c of queryColliders(p.x, p.z, r)) {
    const cx = Math.max(c.minX, Math.min(p.x, c.maxX)), cz = Math.max(c.minZ, Math.min(p.z, c.maxZ));
    let dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
    if (d >= r) continue;
    if (d < 1e-6) { // centre à l'intérieur : sortie par le côté le plus proche
      const opts = [[p.x - c.minX, -1, 0], [c.maxX - p.x, 1, 0], [p.z - c.minZ, 0, -1], [c.maxZ - p.z, 0, 1]].sort((a, b) => a[0] - b[0]);
      dx = opts[0][1]; dz = opts[0][2]; d = 0;
      p.x += dx * (opts[0][0] + r); p.z += dz * (opts[0][0] + r);
    } else {
      dx /= d; dz /= d;
      p.x += dx * (r - d); p.z += dz * (r - d);
    }
    hit = { nx: dx, nz: dz };
  }
  return hit;
}

// ---------------------------------------------------------------------------
// Matériau des immeubles : fenêtres et volets générés dans le shader.
// ---------------------------------------------------------------------------
function buildingMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        mat4 bIm = mat4(1.0);
        #ifdef USE_INSTANCING
          bIm = instanceMatrix;
        #endif
        vWPos = (modelMatrix * bIm * vec4(position, 1.0)).xyz;
        vWNrm = normalize(mat3(modelMatrix * bIm) * normal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos;
        varying vec3 vWNrm;
        float bHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float side = 1.0 - step(0.5, abs(vWNrm.y));
        if (side < 0.5) {
          diffuseColor.rgb *= 0.82;
        } else {
          vec2 w = vec2(abs(vWNrm.x) > 0.5 ? vWPos.z : vWPos.x, vWPos.y);
          vec2 cs = vec2(3.6, 3.2);
          vec2 id = floor(w / cs);
          vec2 f = fract(w / cs);
          float win = step(0.28, f.x) * step(f.x, 0.72) * step(0.25, f.y) * step(f.y, 0.82);
          float h = bHash(id + floor(vWPos.xz / 40.0) * 7.0);
          vec3 glass = vec3(0.10, 0.13, 0.17) + vec3(0.25, 0.30, 0.35) * step(0.9, h);
          vec3 shut = h < 0.33 ? vec3(0.27, 0.42, 0.40) : (h < 0.5 ? vec3(0.30, 0.38, 0.52) : glass);
          diffuseColor.rgb = mix(diffuseColor.rgb, shut, win * 0.9);
          float band = step(0.94, fract(w.y / cs.y));
          diffuseColor.rgb *= 1.0 - band * 0.12;
        }`);
  };
  return m;
}

// ---------------------------------------------------------------------------
// Génération
// ---------------------------------------------------------------------------
const PALETTE = {
  urban: ['#e8dcc4', '#e3cfa8', '#d9b98c', '#ecd9a8', '#e6c3a8', '#d8cbb6', '#f0e6d2', '#c9b79c', '#e0b796'],
  panier: ['#f2c38b', '#f0a986', '#f3d98d', '#e9b0a2', '#c9d6b0', '#f4e1b8', '#e8a56f'],
  julien: ['#ff7a59', '#ffd23f', '#3ddc97', '#5c9ded', '#c86bfa', '#ff5d8f', '#f9a03f'],
  villa: ['#f3e7d1', '#efdcc0', '#f2d6b3', '#e7c9a9', '#fbf3e4', '#e9d3a5'],
  modern: ['#cfd8dc', '#b0bec5', '#e0e0e0', '#d7ccc8', '#9fb4c7', '#eceff1'],
};
const ROOF_COLORS = ['#b5562f', '#c0603a', '#a44a2a', '#c86f45', '#9d4b33'];

function zoneAt(x, z) {
  const near = (lat) => POIS.find((p) => p.name === lat);
  const d = (p) => Math.hypot(x - p.x, z - p.z);
  if (d(near('Le Panier')) < 230) return 'panier';
  if (d(near('Cours Julien')) < 170) return 'julien';
  if (z < -1050) return 'modern';
  if (hillsAt(x, z) > 32) return 'villa';
  if (z > 1700 && x < 700) return 'villa';
  if (z > 1100 && x > 400) return 'prado';
  return 'urban';
}

function lotOK(cx, cz, sx, sz) {
  const pts = [[cx, cz], [cx - sx / 2, cz - sz / 2], [cx + sx / 2, cz - sz / 2], [cx - sx / 2, cz + sz / 2], [cx + sx / 2, cz + sz / 2]];
  let lo = 1e9, hi = -1e9;
  for (const [x, z] of pts) {
    if (x < BOUNDS.minX + 10 || x > BOUNDS.maxX - 10 || z < BOUNDS.minZ + 10 || z > BOUNDS.maxZ - 10) return null;
    if (coastDistAt(x, z) < 22) return null;
    if (inNoBuild(x, z)) return null;
    const h = heightAt(x, z);
    lo = Math.min(lo, h); hi = Math.max(hi, h);
  }
  if (hi - lo > 12) return null;
  if (nearMajorRoad(cx, cz, Math.max(sx, sz) / 2 + 2)) return null;
  return { base: lo - 1.5 };
}

export function generateBuildings() {
  const list = [];
  const push = (cx, cz, sx, sz, h, zone, roofChance) => {
    const ok = lotOK(cx, cz, sx, sz);
    if (!ok) return;
    const pal = PALETTE[zone === 'prado' ? 'urban' : zone] || PALETTE.urban;
    list.push({ cx, cz, sx, sz, h, base: ok.base, color: rpick(pal), roof: h < 26 && rnd() < roofChance });
  };
  const i0 = Math.floor(BOUNDS.minX / GRID), i1 = Math.ceil(BOUNDS.maxX / GRID);
  const j0 = Math.floor(BOUNDS.minZ / GRID), j1 = Math.ceil(BOUNDS.maxZ / GRID);
  for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
    const x0 = i * GRID + STREET / 2, x1 = (i + 1) * GRID - STREET / 2;
    const z0 = j * GRID + STREET / 2, z1 = (j + 1) * GRID - STREET / 2;
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    if (coastDistAt(mx, mz) < 15 && coastDistAt(x0, z0) < 15 && coastDistAt(x1, z1) < 15) continue;
    const zone = zoneAt(mx, mz);
    const dc = Math.hypot(mx - 600, mz - 200);
    if (zone === 'villa') {
      const n = 2 + Math.floor(rnd() * 4);
      for (let k = 0; k < n; k++) {
        const sx = rr(9, 15), sz = rr(9, 15);
        push(rr(x0 + sx / 2, x1 - sx / 2), rr(z0 + sz / 2, z1 - sz / 2), sx, sz, rr(6, 10), zone, 0.85);
      }
    } else if (zone === 'modern' && rnd() < 0.45) {
      const sx = rr(24, 40), sz = rr(20, 36);
      push(mx + rr(-10, 10), mz + rr(-10, 10), sx, sz, rr(35, 95), zone, 0);
      push(x0 + 12, z1 - 10, 22, 18, rr(10, 18), zone, 0);
    } else {
      // Îlot haussmannien : bâtiments en bordure, cour au centre.
      const D = rr(12, 16);
      const baseH = zone === 'prado' ? rr(18, 30) : zone === 'modern' ? rr(18, 30) : dc < 1100 ? rr(17, 25) : rr(12, 21);
      const floorsH = () => Math.max(7, Math.round((baseH + rr(-4, 5)) / 3.2) * 3.2);
      const roofCh = zone === 'panier' ? 0.75 : zone === 'urban' ? 0.35 : 0.15;
      const runX = (zc, a, b) => { let x = a; while (x < b - 6) { const w = Math.min(rr(11, 22), b - x); push(x + w / 2, zc, w - 0.4, D, floorsH(), zone, roofCh); x += w; } };
      const runZ = (xc, a, b) => { let z = a; while (z < b - 6) { const w = Math.min(rr(11, 22), b - z); push(xc, z + w / 2, D, w - 0.4, floorsH(), zone, roofCh); z += w; } };
      runX(z0 + D / 2, x0, x1);
      runX(z1 - D / 2, x0, x1);
      runZ(x0 + D / 2, z0 + D, z1 - D);
      runZ(x1 - D / 2, z0 + D, z1 - D);
    }
  }
  return list;
}

// ---------------------------------------------------------------------------
// Texture du sol (sert aussi pour la mini-carte)
// ---------------------------------------------------------------------------
export function drawGround(buildings) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = TEX;
  const g = cv.getContext('2d');
  const sx = TEX / BOUNDS.w, sz = TEX / BOUNDS.h;
  g.setTransform(sx, 0, 0, sz, -BOUNDS.minX * sx, -BOUNDS.minZ * sz);
  const path = (pts, close) => { g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); if (close) g.closePath(); };

  g.fillStyle = '#1b5878'; g.fillRect(BOUNDS.minX, BOUNDS.minZ, BOUNDS.w, BOUNDS.h);
  path(LAND, true); g.fillStyle = '#cdc2aa'; g.fill();
  g.lineJoin = g.lineCap = 'round';

  // Bande côtière (rochers), plages
  path(COAST); g.strokeStyle = '#c4b08a'; g.lineWidth = 26; g.stroke();
  [[19, 22], [29, 36]].forEach(([a, b]) => { path(COAST.slice(a, b)); g.strokeStyle = '#ead8a6'; g.lineWidth = 52; g.stroke(); });

  // Rues secondaires (trame), limitées à la terre
  g.save(); path(LAND, true); g.clip();
  g.fillStyle = '#58585e';
  for (let x = Math.floor(BOUNDS.minX / GRID) * GRID; x < BOUNDS.maxX; x += GRID) g.fillRect(x - STREET / 2, BOUNDS.minZ, STREET, BOUNDS.h);
  for (let z = Math.floor(BOUNDS.minZ / GRID) * GRID; z < BOUNDS.maxZ; z += GRID) g.fillRect(BOUNDS.minX, z - STREET / 2, BOUNDS.w, STREET);
  // Parcs et sites par-dessus
  for (const p of PARKS) { g.beginPath(); g.arc(p.x, p.z, p.r, 0, Math.PI * 2); g.fillStyle = p.kind === 'hill' ? '#8f9a63' : '#7d9a58'; g.fill(); }
  for (const c of NO_BUILD) if (c.kind === 'site') { g.beginPath(); g.arc(c.x, c.z, c.r * 0.85, 0, Math.PI * 2); g.fillStyle = '#d8cfba'; g.fill(); }
  g.restore();

  // Quais du Vieux-Port
  path(COAST.slice(6, 18)); g.strokeStyle = '#ded3bd'; g.lineWidth = 40; g.stroke();

  // Grands axes
  for (const r of ROADS) { path(r.pts); g.strokeStyle = '#d6ccb7'; g.lineWidth = r.w + 7; g.stroke(); }
  for (const r of ROADS) { path(r.pts); g.strokeStyle = '#47474d'; g.lineWidth = r.w; g.stroke(); }
  g.setLineDash([5, 7]);
  for (const r of ROADS) { path(r.pts); g.strokeStyle = 'rgba(240,240,240,.85)'; g.lineWidth = 0.8; g.stroke(); }
  g.setLineDash([]);

  // Emprise des immeubles (lisible sur la mini-carte)
  g.fillStyle = '#a99c86';
  for (const b of buildings) g.fillRect(b.cx - b.sx / 2, b.cz - b.sz / 2, b.sx, b.sz);
  g.setTransform(1, 0, 0, 1, 0, 0);
  return cv;
}

// ---------------------------------------------------------------------------
// Monuments
// ---------------------------------------------------------------------------
function stripes(b, w, h, d, c1, c2, o, n = 8) {
  for (let i = 0; i < n; i++) b.box(w, h / n, d, i % 2 ? c2 : c1, { ...o, y: (o.y || 0) + (i * h) / n });
}
function landmarkMeshes(scene) {
  const b = new Builder();
  const cyl = (rt, rb, h, s = 16) => new THREE.CylinderGeometry(rt, rb, h, s);
  const at = (k) => { const [x, z] = LANDMARKS[k]; return { x, z, y: heightAt(x, z) }; };
  const extraColliders = [];
  const col = (x, z, w, d) => extraColliders.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2]);

  // Notre-Dame de la Garde
  { const p = at('garde'); const y = p.y - 2;
    b.box(74, 12, 46, '#cbbd9c', { x: p.x, z: p.z, y });
    stripes(b, 18, 18, 44, '#efe6d2', '#7f9179', { x: p.x, z: p.z + 2, y: y + 12 });
    b.add(prismGeometry(), '#6f7f6c', { x: p.x, z: p.z + 2, y: y + 30, sx: 19, sy: 6, sz: 44 });
    b.add(cyl(6, 6, 5), '#efe6d2', { x: p.x, z: p.z + 10, y: y + 34.5 });
    b.add(new THREE.SphereGeometry(6, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#7f9179', { x: p.x, z: p.z + 10, y: y + 37 });
    stripes(b, 12, 44, 12, '#efe6d2', '#7f9179', { x: p.x, z: p.z - 22, y: y + 12 }, 12);
    b.box(9, 8, 9, '#efe6d2', { x: p.x, z: p.z - 22, y: y + 56 });
    b.add(cyl(2.6, 3.2, 6), '#e6dcc6', { x: p.x, z: p.z - 22, y: y + 67 });
    col(p.x, p.z, 74, 46);
    const gold = new THREE.Mesh(
      new Builder().add(cyl(1.3, 2.2, 8), '#ffffff', { y: 4 }).add(new THREE.SphereGeometry(1.2, 10, 8), '#ffffff', { y: 9 })
        .add(cyl(0.6, 0.6, 5, 6), '#ffffff', { y: 7, x: 1.6, rz: -0.6 }).build(),
      new THREE.MeshPhongMaterial({ color: 0xe8b93c, emissive: 0x5a3c00, shininess: 90, specular: 0xffe7a0, vertexColors: true }));
    gold.position.set(p.x, y + 70, p.z - 22);
    scene.add(gold);
  }
  // Ombrière du Vieux-Port (miroir)
  { const p = at('ombriere');
    const om = new THREE.Mesh(new THREE.BoxGeometry(46, 0.5, 22), new THREE.MeshPhongMaterial({ color: 0xd9e2e8, specular: 0xffffff, shininess: 120 }));
    om.position.set(p.x, p.y + 6.5, p.z); scene.add(om);
    for (const [dx, dz] of [[-20, -9], [-20, 9], [20, -9], [20, 9], [-7, -9], [7, 9], [7, -9], [-7, 9]]) b.add(cyl(0.25, 0.25, 6.5, 6), '#c8d0d6', { x: p.x + dx, z: p.z + dz, y: p.y + 3.25 });
  }
  // Fort Saint-Jean + MuCEM
  { const p = at('fortJean'); const y = p.y - 2;
    for (const [dx, dz, w, d] of [[0, -26, 110, 6], [0, 26, 110, 6], [-55, 0, 6, 58], [55, 0, 6, 58]]) b.box(w, 14, d, '#c9b48c', { x: p.x + dx, z: p.z + dz, y });
    b.box(16, 32, 16, '#cdb994', { x: p.x + 45, z: p.z + 15, y });
    b.add(cyl(6, 6, 24), '#cdb994', { x: p.x - 48, z: p.z - 18, y: y + 12 });
    b.add(cyl(3, 3, 6), '#cdb994', { x: p.x - 48, z: p.z - 18, y: y + 27 });
    col(p.x, p.z, 116, 58);
    const m = at('mucem');
    b.box(72, 18, 72, '#3b3c40', { x: m.x, z: m.z, y: m.y - 1 });
    b.box(66, 17.5, 66, '#7d98a6', { x: m.x, z: m.z, y: m.y - 1 });
    b.box(70, 18.2, 3, '#2d2e31', { x: m.x, z: m.z, y: m.y - 1 });
    b.box(3, 18.2, 70, '#2d2e31', { x: m.x, z: m.z, y: m.y - 1 });
    b.box(Math.hypot(p.x - m.x, p.z - m.z), 1, 3.5, '#2d2e31', { x: (p.x + m.x) / 2, z: (p.z + m.z) / 2, y: m.y + 14, ry: -Math.atan2(p.z - m.z, p.x - m.x) });
    col(m.x, m.z, 72, 72);
  }
  // Cathédrale de la Major
  { const p = at('major'); const y = p.y - 1;
    stripes(b, 120, 26, 30, '#ebe3cf', '#5f7765', { x: p.x, z: p.z, y }, 10);
    b.add(prismGeometry(), '#596b5c', { x: p.x, z: p.z, y: y + 26, sx: 31, sy: 7, sz: 120, ry: Math.PI / 2 });
    b.add(cyl(12, 12, 10, 20), '#ebe3cf', { x: p.x + 20, z: p.z, y: y + 31 });
    b.add(new THREE.SphereGeometry(12, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#5f7765', { x: p.x + 20, z: p.z, y: y + 36 });
    b.add(cyl(1.5, 1.5, 6, 8), '#ebe3cf', { x: p.x + 20, z: p.z, y: y + 50 });
    for (const dz of [-12, 12]) { stripes(b, 10, 44, 10, '#ebe3cf', '#5f7765', { x: p.x - 58, z: p.z + dz, y }, 12); b.add(new THREE.SphereGeometry(5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#5f7765', { x: p.x - 58, z: p.z + dz, y: y + 44 }); }
    for (const dx of [-25, 45]) b.add(new THREE.SphereGeometry(7, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#5f7765', { x: p.x + dx, z: p.z, y: y + 26 });
    col(p.x, p.z, 126, 32);
  }
  // Fort Saint-Nicolas
  { const p = at('fortNicolas'); const y = p.y - 3;
    for (const [dx, dz, w, d] of [[0, -35, 120, 8], [0, 35, 120, 8], [-60, 0, 8, 78], [60, 0, 8, 78]]) b.box(w, 15, d, '#c2ab82', { x: p.x + dx, z: p.z + dz, y });
    col(p.x, p.z, 124, 78);
  }
  // Palais du Pharo
  { const p = at('pharo');
    b.box(68, 16, 18, '#efe4cc', { x: p.x, z: p.z, y: p.y - 1 });
    b.add(prismGeometry(), '#4c5058', { x: p.x, z: p.z, y: p.y + 15, sx: 19, sy: 7, sz: 68, ry: Math.PI / 2 });
    col(p.x, p.z, 68, 18);
  }
  // Abbaye Saint-Victor
  { const p = at('victor'); const y = p.y - 1;
    b.box(26, 18, 44, '#c4ae86', { x: p.x, z: p.z, y });
    b.box(12, 30, 12, '#bea67c', { x: p.x, z: p.z - 20, y });
    b.box(10, 24, 10, '#bea67c', { x: p.x + 10, z: p.z + 16, y });
    col(p.x, p.z, 26, 50);
  }
  // Gare Saint-Charles + escalier
  { const p = at('gare'); const y = p.y - 1;
    b.box(140, 14, 50, '#dccfb4', { x: p.x, z: p.z, y });
    b.add(new THREE.CylinderGeometry(24, 24, 140, 20, 1, true, 0, Math.PI), '#8fa7b4', { x: p.x, z: p.z, y: y + 14, rz: Math.PI / 2 });
    for (let i = 0; i < 9; i++) b.box(36, Math.max(0.6, 9 - i), 5, '#e6dcc8', { x: p.x, z: p.z + 28 + i * 5, y: y - i * 1.4 });
    col(p.x, p.z, 140, 50);
  }
  // Palais Longchamp
  { const p = at('longchamp'); const y = p.y - 1;
    b.box(20, 26, 16, '#e9dcc0', { x: p.x, z: p.z, y });
    b.add(cyl(14, 14, 2, 24), '#7fb7c9', { x: p.x, z: p.z + 18, y: y + 1 });
    for (let i = 0; i <= 18; i++) {
      const a = Math.PI + (i / 18) * Math.PI;
      b.add(cyl(0.9, 0.9, 12, 8), '#eee3c8', { x: p.x + Math.cos(a) * 46, z: p.z + Math.sin(a) * -22 + 4, y: y + 6 });
    }
    for (const dx of [-55, 55]) { b.box(28, 14, 16, '#e9dcc0', { x: p.x + dx, z: p.z + 6, y }); col(p.x + dx, p.z + 6, 28, 16); }
    col(p.x, p.z, 20, 16);
  }
  // Stade Vélodrome
  { const p = at('velodrome'); const y = p.y - 1;
    b.add(new THREE.PlaneGeometry(105, 68), '#3f8f3f', { x: p.x, z: p.z, y: y + 1.6, rx: -Math.PI / 2 });
    const ring = (rt, rb, h, yy, c) => b.add(new THREE.CylinderGeometry(rt, rb, h, 48, 1, true), c, { x: p.x, z: p.z, y: yy, sx: 1.32 });
    ring(96, 74, 26, y + 13, '#c7ccd1');
    ring(98, 96, 6, y + 27, '#f4f6f8');
    ring(104, 98, 3, y + 31, '#ffffff');
    // collisions : on entoure le stade de petits blocs
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; col(p.x + Math.cos(a) * 92 * 1.32, p.z + Math.sin(a) * 92, 26, 26); }
  }
  // Tours d'Euroméditerranée
  { const p = at('cmacgm'); const y = p.y - 1;
    b.box(44, 8, 32, '#9fb0bd', { x: p.x, z: p.z, y });
    b.box(30, 145, 20, '#4f7fa8', { x: p.x, z: p.z, y });
    b.box(2, 150, 22, '#eef2f5', { x: p.x - 15, z: p.z, y });
    b.box(2, 150, 22, '#eef2f5', { x: p.x + 15, z: p.z, y });
    col(p.x, p.z, 44, 32);
    const q = at('marseillaise'); const yq = q.y - 1;
    b.box(28, 135, 22, '#e9e6e0', { x: q.x, z: q.z, y: yq });
    const cs = ['#c0392b', '#2b5c9e', '#f2efe9'];
    for (let i = 0; i < 14; i++) { b.box(1.1, 136, 23, cs[i % 3], { x: q.x - 13.5 + i * 2, z: q.z, y: yq }); }
    col(q.x, q.z, 30, 24);
  }
  // Porte d'Aix
  { const p = at('porteAix'); const y = p.y - 0.5;
    b.box(7, 18, 9, '#d8c7a5', { x: p.x - 7.5, z: p.z, y }); b.box(7, 18, 9, '#d8c7a5', { x: p.x + 7.5, z: p.z, y });
    b.box(22, 6, 9, '#d3c19c', { x: p.x, z: p.z, y: y + 18 });
    col(p.x - 7.5, p.z, 7, 9); col(p.x + 7.5, p.z, 7, 9);
  }
  // Église des Réformés
  { const p = at('reformes'); const y = p.y - 1;
    b.box(18, 22, 34, '#a69a88', { x: p.x, z: p.z + 6, y });
    for (const dx of [-6, 6]) { b.box(6, 34, 6, '#a69a88', { x: p.x + dx, z: p.z - 12, y }); b.add(new THREE.ConeGeometry(3.6, 20, 8), '#8f8373', { x: p.x + dx, z: p.z - 12, y: y + 44 }); }
    col(p.x, p.z, 18, 40);
  }
  // David (plages du Prado)
  { const p = at('david');
    b.box(3, 5, 3, '#f2f2ef', { x: p.x, z: p.z, y: p.y });
    b.add(cyl(0.7, 0.9, 5, 8), '#fafafa', { x: p.x, z: p.z, y: p.y + 7.5 });
    b.add(new THREE.SphereGeometry(0.8, 10, 8), '#fafafa', { x: p.x, z: p.z, y: p.y + 10.6 });
    col(p.x, p.z, 3, 3);
  }
  // Château d'If et îles du Frioul (décor en mer)
  { const p = at('chateauIf');
    b.add(new THREE.DodecahedronGeometry(1, 1), '#b2a486', { x: p.x, z: p.z, y: -4, sx: 110, sy: 14, sz: 75 });
    b.box(34, 14, 34, '#ddd2b8', { x: p.x, z: p.z, y: 6 });
    for (const [dx, dz] of [[-17, -17], [17, -17], [17, 17]]) b.add(cyl(6, 6, 18, 12), '#d6caae', { x: p.x + dx, z: p.z + dz, y: 15 });
    for (const [k, s] of [['frioul1', [900, 45, 260]], ['frioul2', [1100, 55, 320]]]) { const q = at(k); b.add(new THREE.DodecahedronGeometry(1, 1), '#cfc6b0', { x: q.x, z: q.z, y: -18, sx: s[0], sy: s[1], sz: s[2], ry: 0.5 }); }
  }
  const mesh = new THREE.Mesh(b.build(), vcMatDouble);
  mesh.castShadow = true; mesh.receiveShadow = true;
  scene.add(mesh);
  for (const [a, b2, c, d] of extraColliders) addCollider(a, b2, c, d);
}

// Bateaux du Vieux-Port, ferries et grues du port de commerce.
function harbour(scene) {
  const b = new Builder();
  const quay = (i0, i1, off) => {
    for (let i = i0; i < i1; i++) {
      const [ax, az] = COAST[i], [bx, bz] = COAST[i + 1];
      const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
      const nx = -dz, nz = dx; // vers l'eau
      for (let s = 6; s < L - 6; s += 5.5) {
        if (rnd() < 0.15) continue;
        const len = rr(7, 13), x = ax + dx * s + nx * (off + len / 2), z = az + dz * s + nz * (off + len / 2);
        const ry = Math.atan2(nx, nz);
        b.box(2.8, 1.4, len, rpick(['#ffffff', '#f4f4f0', '#1e4f7a', '#e9e2cf', '#2f6e8e']), { x, z, y: -0.4, ry });
        b.box(2.2, 1, len * 0.4, '#f8f8f8', { x, z, y: 1, ry });
        if (rnd() < 0.55) b.add(new THREE.CylinderGeometry(0.08, 0.1, len * 1.2, 4), '#dddddd', { x, z, y: len * 0.6 + 1, ry });
      }
    }
  };
  quay(7, 11, 14);
  quay(12, 16, 14);
  // Ferries amarrés le long du port de commerce
  for (const t of [0.25, 0.55, 0.85]) {
    const [ax, az] = COAST[0], [bx, bz] = COAST[3];
    const x = ax + (bx - ax) * t - 45, z = az + (bz - az) * t, ry = Math.atan2(bx - ax, bz - az);
    b.box(24, 10, 150, '#ffffff', { x, z, y: -3, ry });
    b.box(24.4, 2.5, 150.4, '#1e5aa8', { x, z, y: 2, ry });
    b.box(20, 12, 90, '#f4f4f4', { x, z, y: 7, ry });
    b.add(new THREE.CylinderGeometry(3, 3.4, 10, 10), '#d33', { x: x + Math.sin(ry) * -20, z: z + Math.cos(ry) * -20, y: 24 });
  }
  // Grues
  for (const t of [0.1, 0.4, 0.7]) {
    const [ax, az] = COAST[0], [bx, bz] = COAST[3];
    const x = ax + (bx - ax) * t + 25, z = az + (bz - az) * t;
    const y = heightAt(x, z);
    for (const [dx, dz] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) b.box(1.5, 30, 1.5, '#f0b400', { x: x + dx, z: z + dz, y });
    b.box(70, 3, 4, '#f0b400', { x: x - 25, z, y: y + 30 });
    b.box(10, 6, 12, '#e0a800', { x: x + 4, z, y: y + 30 });
    addCollider(x - 7, x + 7, z - 7, z + 7);
  }
  const m = new THREE.Mesh(b.build(), vcMat);
  m.castShadow = true;
  scene.add(m);
}

// Arbres : platanes le long des axes, palmiers en bord de mer, pins dans les collines.
function trees(scene) {
  const items = [];
  const add = (x, z, kind, s = 1) => {
    if (!isLand(x, z) || coastDistAt(x, z) < 4) return;
    for (const c of queryColliders(x, z, 3)) if (x > c.minX - 2 && x < c.maxX + 2 && z > c.minZ - 2 && z < c.maxZ + 2) return;
    items.push({ x, z, y: heightAt(x, z), kind, s });
  };
  for (const r of ROADS) {
    const kind = r.corniche || /plages|Quai/.test(r.name) ? 'palm' : 'plane';
    const step = kind === 'palm' ? 22 : 15;
    for (let s = 8; s < r.total; s += step) for (const side of [-1, 1]) {
      const p = roadPoint(r, s, side * (r.w / 2 + 2));
      add(p.x, p.z, kind, rr(0.85, 1.15));
    }
  }
  for (const p of PARKS) {
    const n = Math.round((p.r * p.r) / (p.kind === 'hill' ? 260 : 380));
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * p.r;
      add(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, rnd() < 0.7 ? 'pine' : 'plane', rr(0.7, 1.3));
    }
  }
  // Collines résidentielles : quelques pins dans les jardins
  for (let i = 0; i < 1500; i++) {
    const x = rr(BOUNDS.minX, BOUNDS.maxX), z = rr(-200, BOUNDS.maxZ);
    if (hillsAt(x, z) > 30 || (z > 1700 && x < 700)) add(x, z, 'pine', rr(0.6, 1.1));
  }

  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.4, 1, 6); trunkGeo.translate(0, 0.5, 0);
  const crownGeo = new THREE.IcosahedronGeometry(1, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x6b5a45 }), items.length);
  const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), items.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
  items.forEach((t, i) => {
    const S = t.s;
    if (t.kind === 'palm') {
      m.compose(v.set(t.x, t.y, t.z), q.identity(), sc.set(0.8 * S, 9 * S, 0.8 * S)); trunks.setMatrixAt(i, m);
      m.compose(v.set(t.x, t.y + 9 * S, t.z), q.setFromEuler(e.set(0, rnd() * 3, 0)), sc.set(3.6 * S, 1.1 * S, 3.6 * S)); crowns.setMatrixAt(i, m);
      crowns.setColorAt(i, c.set('#4f7a32'));
    } else if (t.kind === 'pine') {
      m.compose(v.set(t.x, t.y, t.z), q.identity(), sc.set(1 * S, 7 * S, 1 * S)); trunks.setMatrixAt(i, m);
      m.compose(v.set(t.x, t.y + 7.5 * S, t.z), q.setFromEuler(e.set(0, rnd() * 3, 0)), sc.set(5 * S, 1.8 * S, 5 * S)); crowns.setMatrixAt(i, m);
      crowns.setColorAt(i, c.set(rpick(['#3f5f2a', '#48682f', '#395726'])));
    } else {
      m.compose(v.set(t.x, t.y, t.z), q.identity(), sc.set(1.1 * S, 4.5 * S, 1.1 * S)); trunks.setMatrixAt(i, m);
      m.compose(v.set(t.x, t.y + 7 * S, t.z), q.setFromEuler(e.set(rnd(), rnd() * 3, 0)), sc.set(4.2 * S, 3.6 * S, 4.2 * S)); crowns.setMatrixAt(i, m);
      crowns.setColorAt(i, c.set(rpick(['#6f9a3e', '#7aa544', '#5f8d37'])));
    }
  });
  trunks.castShadow = crowns.castShadow = true;
  crowns.receiveShadow = true;
  scene.add(trunks, crowns);
}

// ---------------------------------------------------------------------------
// Assemblage
// ---------------------------------------------------------------------------
export async function buildWorld(scene, progress) {
  const tick = (msg) => new Promise((r) => { progress(msg); setTimeout(r, 0); });

  await tick('Tracé de la côte…');
  rasterLand(); coastDistance(); computeHeights();

  await tick('Construction des immeubles…');
  const buildings = generateBuildings();

  await tick('Peinture des rues…');
  const groundCanvas = drawGround(buildings);

  await tick('Modelage du relief…');
  // Terrain
  const step = 2;
  const vx = Math.floor((NX - 1) / step) + 1, vz = Math.floor((NZ - 1) / step) + 1;
  const pos = new Float32Array(vx * vz * 3), uv = new Float32Array(vx * vz * 2);
  for (let j = 0; j < vz; j++) for (let i = 0; i < vx; i++) {
    const k = j * vx + i, gi = i * step, gj = j * step;
    const x = BOUNDS.minX + gi * CELL, z = BOUNDS.minZ + gj * CELL;
    pos[k * 3] = x; pos[k * 3 + 1] = height[Math.min(NZ - 1, gj) * NX + Math.min(NX - 1, gi)]; pos[k * 3 + 2] = z;
    uv[k * 2] = (x - BOUNDS.minX) / BOUNDS.w; uv[k * 2 + 1] = 1 - (z - BOUNDS.minZ) / BOUNDS.h;
  }
  const idx = new Uint32Array((vx - 1) * (vz - 1) * 6);
  let o = 0;
  for (let j = 0; j < vz - 1; j++) for (let i = 0; i < vx - 1; i++) {
    const a = j * vx + i, b = a + 1, c = a + vx, d = c + 1;
    idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d;
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  tg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  tg.setIndex(new THREE.BufferAttribute(idx, 1));
  tg.computeVertexNormals();
  const tex = new THREE.CanvasTexture(groundCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const terrain = new THREE.Mesh(tg, new THREE.MeshLambertMaterial({ map: tex }));
  terrain.receiveShadow = true;
  scene.add(terrain);

  // Terres au-delà de la carte (est, nord, sud)
  const apron = new THREE.MeshLambertMaterial({ color: 0xbfb49a });
  const addApron = (x0, x1, z0, z1) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, apron); m.position.set((x0 + x1) / 2, 2.3, (z0 + z1) / 2); scene.add(m); };
  addApron(BOUNDS.maxX, BOUNDS.maxX + 12000, -14000, 14000);
  addApron(COAST[0][0], BOUNDS.maxX, BOUNDS.minZ - 12000, BOUNDS.minZ);
  addApron(COAST[COAST.length - 1][0] + 20, BOUNDS.maxX, BOUNDS.maxZ, BOUNDS.maxZ + 12000);

  // Mer
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), new THREE.MeshPhongMaterial({ color: 0x1f78a3, specular: 0x88ccee, shininess: 70, transparent: true, opacity: 0.86 }));
  sea.rotation.x = -Math.PI / 2; sea.position.y = 0;
  scene.add(sea);
  const seaFloor = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), new THREE.MeshBasicMaterial({ color: 0x0e3a52 }));
  seaFloor.rotation.x = -Math.PI / 2; seaFloor.position.y = -6;
  scene.add(seaFloor);

  await tick('Élévation des façades…');
  // Immeubles (instanciés) + toits de tuiles
  const bmesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), buildingMaterial(), buildings.length);
  const roofs = buildings.filter((b) => b.roof);
  const rmesh = new THREE.InstancedMesh(prismGeometry(), new THREE.MeshLambertMaterial({ color: 0xffffff }), Math.max(1, roofs.length));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
  let ri = 0;
  buildings.forEach((b, i) => {
    const y0 = b.base, y1 = b.base + 1.5 + b.h;
    m4.compose(v.set(b.cx, (y0 + y1) / 2, b.cz), q.identity(), s.set(b.sx, y1 - y0, b.sz));
    bmesh.setMatrixAt(i, m4);
    bmesh.setColorAt(i, c.set(b.color));
    addCollider(b.cx - b.sx / 2, b.cx + b.sx / 2, b.cz - b.sz / 2, b.cz + b.sz / 2, y1);
    if (b.roof) {
      const along = b.sx > b.sz;
      q.setFromAxisAngle(v.set(0, 1, 0), along ? Math.PI / 2 : 0);
      const w = Math.min(b.sx, b.sz) + 0.8, L = Math.max(b.sx, b.sz) + 0.8;
      m4.compose(v.set(b.cx, y1, b.cz), q, s.set(w, w * 0.32, L));
      rmesh.setMatrixAt(ri, m4);
      rmesh.setColorAt(ri, c.set(rpick(ROOF_COLORS)));
      ri++;
    }
  });
  rmesh.count = ri;
  bmesh.castShadow = bmesh.receiveShadow = true;
  rmesh.castShadow = true;
  scene.add(bmesh, rmesh);

  await tick('Monuments, bateaux et arbres…');
  landmarkMeshes(scene);
  harbour(scene);
  trees(scene);

  // Montagnes à l'horizon (Étoile, Garlaban, Marseilleveyre)
  const mb = new Builder();
  for (let i = 0; i < 46; i++) {
    const a = -2.2 + (i / 45) * 4.4 + rr(-0.03, 0.03);
    const d = rr(6500, 9500), h = rr(260, 700), r = rr(900, 1900);
    mb.add(new THREE.ConeGeometry(r, h, 7), rpick(['#a3a88f', '#9aa186', '#b2ad94']), { x: 300 + Math.cos(a) * d, z: 1000 + Math.sin(a) * d, y: h / 2 - 20, ry: rnd() * 3 });
  }
  scene.add(new THREE.Mesh(mb.build(), vcMat));

  return { groundCanvas, buildings };
}
