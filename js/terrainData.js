// Radan luonnollinen maasto korkeuskarttana: tracks/<ID>.height.bin.
//
// Korkeuskartta on radan maaston ainoa lähde. Siinä on maasto ilman tietä (tie muotoillaan
// siihen latauksessa, heightmap.js), joten reittiä voi muuttaa ilman, että vanhat
// leikkaukset jäävät maastoon. Alueen koko tulee kartasta (n ja cell).
//
// Tiedostomuoto (little-endian):
//   0  4 tavua  "NLRH"
//   4  uint16   versio (1)
//   6  uint16   varattu (0)
//   8  uint32   n = pisteitä sivulla (ruudukko n × n, rivit z-suunnassa pohjoisesta etelään)
//  12  float32  cell = pisteiden väli (m); alue on (n − 1) × cell, keskipiste origossa
//  16  int16 × n × n  korkeudet senttimetreinä (±327 m)
// Pisteväli on sama kuin maastomeshin tarkimmassa ruudukossa (heightmap.js: CELL 1,6 m),
// joten leivottu maasto on meshin pisteissä täsmälleen sama kuin asetuksista laskettu.
// Tiedosto ei riipu Three.js:stä, joten sitä voi käyttää myös Nodella.

import { makeGrid } from './heightmap.js';

const MAGIC = 0x48524c4e;         // "NLRH"
const HEADER = 16;

/** Ruudukko alueen koolle: n pistettä sivulla, cell metriä (sama kuin maastomeshissä). */
export function heightGrid(size) {
  const g = makeGrid(size);
  return { n: g.n, cell: g.cell, size: g.size };
}

/** Lukee korkeuskartan tiedostosta. Palauttaa { n, cell, size, data: Float32Array (m) }. */
export function decodeHeightmap(buffer) {
  const v = new DataView(buffer);
  if (buffer.byteLength < HEADER || v.getUint32(0, true) !== MAGIC) throw new Error('Ei korkeuskarttatiedosto');
  if (v.getUint16(4, true) !== 1) throw new Error('Tuntematon korkeuskartan versio');
  const n = v.getUint32(8, true);
  const cell = v.getFloat32(12, true);
  if (buffer.byteLength !== HEADER + n * n * 2) throw new Error('Korkeuskartan koko ei täsmää');
  const data = new Float32Array(n * n);
  for (let k = 0; k < n * n; k++) data[k] = v.getInt16(HEADER + k * 2, true) / 100;
  return { n, cell, size: (n - 1) * cell, data };
}

/** Kirjoittaa korkeuskartan tiedostomuotoon (ArrayBuffer). */
export function encodeHeightmap({ n, cell, data }) {
  const buffer = new ArrayBuffer(HEADER + n * n * 2);
  const v = new DataView(buffer);
  v.setUint32(0, MAGIC, true);
  v.setUint16(4, 1, true);
  v.setUint16(6, 0, true);
  v.setUint32(8, n, true);
  v.setFloat32(12, cell, true);
  for (let k = 0; k < n * n; k++) {
    v.setInt16(HEADER + k * 2, Math.max(-32768, Math.min(32767, Math.round(data[k] * 100))), true);
  }
  return buffer;
}

/** Laskee korkeuskartan funktiosta naturalHeight(x, z) (esim. tools/terrainGenerator.mjs). */
export function bakeHeightmap(naturalHeight, size) {
  const { n, cell } = heightGrid(size);
  const half = size / 2;
  const data = new Float32Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) data[i * n + j] = naturalHeight(-half + j * cell, -half + i * cell);
  }
  return { n, cell, size, data };
}

/**
 * Korkeusfunktio korkeuskartasta: pehmeä (bikuubinen Catmull-Rom) interpolointi, joten
 * maastoon ei synny ruudukon kulmia, vaikka pisteväli on harvempi kuin maastomeshissä.
 */
export function heightmapSampler({ n, cell, data }) {
  const half = ((n - 1) * cell) / 2;
  const last = n - 1;
  const at = (i, j) => data[(i < 0 ? 0 : i > last ? last : i) * n + (j < 0 ? 0 : j > last ? last : j)];
  const cr = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  return function naturalHeight(x, z) {
    let gx = (x + half) / cell, gz = (z + half) / cell;
    gx = gx < 0 ? 0 : gx > last ? last : gx;
    gz = gz < 0 ? 0 : gz > last ? last : gz;
    const j = Math.min(Math.floor(gx), last - 1), i = Math.min(Math.floor(gz), last - 1);
    const u = gx - j, v = gz - i;
    const row = (ii) => cr(at(ii, j - 1), at(ii, j), at(ii, j + 1), at(ii, j + 2), u);
    return cr(row(i - 1), row(i), row(i + 1), row(i + 2), v);
  };
}

/** Lataa radan korkeuskartan (tracks/<id>.height.bin) ja tallentaa sen radalle (track.heightmap). */
export async function loadTrackHeightmap(track) {
  if (track.heightmap) return track.heightmap;
  const file = `tracks/${track.id}.height.bin`;
  // index.html aloittaa ensimmäisen radan latauksen jo ennen pelikoodia: käytetään sitä (kerran)
  const pre = globalThis.nlrHeightmap;
  if (pre?.id === track.id) {
    globalThis.nlrHeightmap = null;
    const buf = await pre.data;
    if (buf) {
      track.heightmap = decodeHeightmap(buf);
      return track.heightmap;
    }
  }
  const res = await fetch(file, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Radan maastoa ei löytynyt: ${file} (${res.status})`);
  track.heightmap = decodeHeightmap(await res.arrayBuffer());
  return track.heightmap;
}
