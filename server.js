'use strict';
// Petit serveur sans dépendance : sert le dossier public/ et injecte la clé
// Google Maps depuis la variable d'environnement GOOGLE_MAPS_API_KEY.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const MAPS_KEY = process.env.GOOGLE_MAPS_API_KEY || '';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

function send(res, status, body, type = 'text/plain; charset=utf-8', extra = {}) {
  res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', ...extra });
  res.end(body);
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    return send(res, 400, 'Bad request');
  }

  if (pathname === '/healthz') return send(res, 200, 'ok');

  if (pathname === '/config.js') {
    const js = `window.ASPHALTE_CONFIG = ${JSON.stringify({ mapsKey: MAPS_KEY })};\n`;
    return send(res, 200, js, TYPES['.js'], { 'Cache-Control': 'no-store' });
  }

  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = path.normalize(path.join(PUBLIC, pathname));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Forbidden');

  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'Not found');
    const ext = path.extname(file).toLowerCase();
    const cache = ext === '.html' ? 'no-cache' : 'public, max-age=300';
    send(res, 200, req.method === 'HEAD' ? '' : data, TYPES[ext] || 'application/octet-stream', { 'Cache-Control': cache });
  });
});

server.listen(PORT, () => {
  console.log(`ASPHALTE en ligne sur http://localhost:${PORT}`);
  if (!MAPS_KEY) console.log('⚠  GOOGLE_MAPS_API_KEY absente : le jeu demandera une clé dans le navigateur.');
});
