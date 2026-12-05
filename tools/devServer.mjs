// Kehityspalvelin (npm run watch): peli http://localhost:3000, karttaeditori /editor ja
// ratojen tallennusrajapinta.
//
//   GET  /api/tracks        radat: [{ id, name }]
//   GET  /api/tracks/FIN1   radan tiedosto tracks/FIN1.json sellaisenaan
//   PUT  /api/tracks/FIN1   tallentaa radan (JSON-runko), tarkistaa ja muotoilee sen ensin
//   GET  /api/tracks/FIN1/height   radan korkeuskartta tracks/FIN1.height.bin (404, jos ei ole)
//   PUT  /api/tracks/FIN1/height   tallentaa korkeuskartan (application/octet-stream)
//
// Muut pyynnöt välitetään esbuildin palvelimelle (dist-kansio ja sivun automaattinen
// päivitys). Tallennus toimii vain tältä koneelta ja vain tämän palvelimen omilta sivuilta,
// ja se kirjoittaa vain olemassa olevien ratojen tiedostoihin (tracks/<ID>.json ja
// tracks/<ID>.height.bin). Valmiissa dist-versiossa tätä palvelinta ei ole.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { formatTrack, validateTrack, TRACK_ID } from './trackJson.mjs';
import { decodeHeightmap } from '../js/terrainData.js';

const TRACKS_DIR = path.resolve('tracks');
const MAX_BODY = 8 * 1024 * 1024;   // tavua

/** Käynnistää esbuildin palvelimen sisäiseen porttiin ja oman palvelimen sen eteen. */
export async function startDevServer(ctx, { servedir, ports = [3000, 3010] }) {
  // esbuild vain tälle koneelle; oma palvelin kuuntelee myös lähiverkkoa (puhelintestaus)
  let es = null;
  for (let port = 3100; port < 3120 && !es; port++) {
    try { es = await ctx.serve({ servedir, host: '127.0.0.1', port }); } catch { /* varattu */ }
  }
  if (!es) throw new Error('esbuildin palvelinta ei voitu käynnistää (portit 3100–3119 varattuja)');

  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/api/')) {
      handleApi(req, res, server.address().port).catch((err) => send(res, 500, { error: String(err?.message ?? err) }));
    } else {
      // Karttaeditori: /editor → editor.html (build.mjs tekee sen seurantatilassa)
      if (/^\/editor\/?(\?.*)?$/.test(req.url)) req.url = req.url.replace(/^\/editor\/?/, '/editor.html');
      // Kaikkien aikojen taulukko (js/resultsView.js): /results → pelin sivu, joka näyttää taulukon
      if (/^\/results\/?(\?.*)?$/.test(req.url)) req.url = req.url.replace(/^\/results\/?/, '/index.html');
      proxy(req, res, es.port);
    }
  });

  for (let port = ports[0]; port < ports[1]; port++) {
    const ok = await new Promise((resolve) => {
      server.once('error', () => resolve(false));
      server.listen(port, () => resolve(true));
    });
    if (ok) { server.removeAllListeners('error'); return { port }; }
  }
  throw new Error(`Portit ${ports[0]}–${ports[1] - 1} ovat varattuja`);
}

/** Välittää pyynnön esbuildille (myös automaattisen päivityksen tapahtumavirran). */
function proxy(req, res, port) {
  const p = http.request({ host: '127.0.0.1', port, path: req.url, method: req.method, headers: req.headers }, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  p.on('error', () => { if (!res.headersSent) send(res, 502, { error: 'esbuild ei vastaa' }); else res.end(); });
  req.pipe(p);
}

function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

const trackFile = (id) => path.join(TRACKS_DIR, `${id}.json`);

/** Kirjoitus sallitaan vain tältä koneelta ja tämän palvelimen omilta sivuilta. */
function writeAllowed(req, port) {
  const ip = req.socket.remoteAddress ?? '';
  const local = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
  const origin = req.headers.origin;
  const sameOrigin = !origin || origin === `http://localhost:${port}` || origin === `http://127.0.0.1:${port}`;
  // Muu kuin "yksinkertainen" sisältötyyppi: selain ei lähetä sitä toiselta sivustolta ilman lupaa
  const type = req.headers['content-type'] ?? '';
  const typed = type.startsWith('application/json') || type.startsWith('application/octet-stream');
  return local && sameOrigin && typed;
}

function readBody(req) {
  return readRaw(req).then((b) => b.toString('utf8'));
}

function readRaw(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('Liian suuri tiedosto')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function handleApi(req, res, port) {
  const url = new URL(req.url, 'http://localhost');
  const parts = url.pathname.split('/').filter(Boolean);   // ['api', 'tracks', id?]
  if (parts[1] !== 'tracks' || parts.length > 4 || (parts.length === 4 && parts[3] !== 'height')) {
    return send(res, 404, { error: 'Tuntematon osoite' });
  }

  // Ratalista
  if (parts.length === 2) {
    if (req.method !== 'GET') return send(res, 405, { error: 'Vain GET' });
    const list = fs.readdirSync(TRACKS_DIR)
      .filter((f) => f.endsWith('.json') && TRACK_ID.test(f.slice(0, -5)))
      .map((f) => {
        const t = JSON.parse(fs.readFileSync(path.join(TRACKS_DIR, f), 'utf8'));
        return { id: t.id, name: t.name };
      });
    return send(res, 200, list);
  }

  const id = parts[2];
  if (!TRACK_ID.test(id) || !fs.existsSync(trackFile(id))) return send(res, 404, { error: `Rataa ${id} ei ole` });

  if (parts[3] === 'height') return handleHeight(req, res, port, id);

  if (req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(fs.readFileSync(trackFile(id)));
  }
  if (req.method !== 'PUT' && req.method !== 'POST') return send(res, 405, { error: 'Vain GET tai PUT' });
  if (!writeAllowed(req, port)) return send(res, 403, { error: 'Tallennus sallitaan vain tältä koneelta (localhost)' });

  let data;
  try { data = JSON.parse(await readBody(req)); } catch (err) { return send(res, 400, { error: `Virheellinen JSON: ${err.message}` }); }
  const problem = validateTrack(data, id);
  if (problem) return send(res, 400, { error: problem });

  // Kirjoitetaan ensin väliaikaistiedostoon: keskeytynyt tallennus ei riko rataa
  const text = formatTrack(data);
  const tmp = `${trackFile(id)}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, trackFile(id));
  console.log(`[${new Date().toLocaleTimeString('fi-FI')}] Tallennettu tracks/${id}.json`);
  return send(res, 200, { ok: true, id, bytes: Buffer.byteLength(text) });
}

/** Korkeuskartta: lukeminen ja tallennus (tarkistetaan, että tiedosto on ehjä korkeuskartta). */
async function handleHeight(req, res, port, id) {
  const file = path.join(TRACKS_DIR, `${id}.height.bin`);
  if (req.method === 'GET') {
    if (!fs.existsSync(file)) return send(res, 404, { error: `Radalla ${id} ei ole korkeuskarttaa` });
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' });
    return res.end(fs.readFileSync(file));
  }
  if (req.method !== 'PUT' && req.method !== 'POST') return send(res, 405, { error: 'Vain GET tai PUT' });
  if (!writeAllowed(req, port)) return send(res, 403, { error: 'Tallennus sallitaan vain tältä koneelta (localhost)' });

  const body = await readRaw(req);
  const buf = body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength);
  let hm;
  try { hm = decodeHeightmap(buf); } catch (err) { return send(res, 400, { error: err.message }); }
  if (fs.existsSync(file)) {
    // Ruudukko ei saa muuttua (alueen koko tulee tracks.js:stä)
    const old = fs.readFileSync(file);
    const prev = decodeHeightmap(old.buffer.slice(old.byteOffset, old.byteOffset + old.byteLength));
    if (prev.n !== hm.n || Math.abs(prev.cell - hm.cell) > 1e-4) {
      return send(res, 400, { error: `Ruudukko ${hm.n} × ${hm.n} ei vastaa nykyistä (${prev.n} × ${prev.n})` });
    }
  }
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, body);
  fs.renameSync(tmp, file);
  console.log(`[${new Date().toLocaleTimeString('fi-FI')}] Tallennettu tracks/${id}.height.bin`);
  return send(res, 200, { ok: true, id, n: hm.n, bytes: body.length });
}
