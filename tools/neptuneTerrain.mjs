// Neptunus-bonuspätkän (NEP1) maasto: kuviteltu jääplaneetan pinta. Tie kulkee loivasti
// aaltoilevissa laaksoissa, joiden ympärillä nousee teräviä, kapeita jääpiikkejä ja rosoisia
// harjanteita; alueen reunoilla korkeimmat piikit. Ajo (projektin juuresta):
//   node tools/neptuneTerrain.mjs   → tracks/NEP1.height.bin
import fs from 'fs';
import { createNoise2D, fbm, smoothstep, mulberry32 } from '../js/noise.js';
import { buildRoad } from '../js/road.js';
import { bakeHeightmap, encodeHeightmap } from '../js/terrainData.js';

const ID = 'NEP1';
const SIZE = 800;
const SEED = 8128;

const def = JSON.parse(fs.readFileSync(`tracks/${ID}.json`, 'utf8'));
const road = buildRoad(def, () => 0);

// --- Etäisyys tiestä: tien näytteet 4 m ruutuihin, haku lähiruuduista ------------------
const BIN = 24;
const bins = new Map();
for (let s = 0; s < road.count; s += 2) {
  const key = `${Math.floor(road.xs[s] / BIN)},${Math.floor(road.zs[s] / BIN)}`;
  if (!bins.has(key)) bins.set(key, []);
  bins.get(key).push(s);
}
const FAR = 200;
function roadDist(x, z) {
  const bx = Math.floor(x / BIN), bz = Math.floor(z / BIN);
  let best = FAR * FAR;
  const R = Math.ceil(FAR / BIN);
  for (let r = 0; r <= R; r++) {
    if ((r - 1) * BIN > 0 && ((r - 1) * BIN) ** 2 > best) break;   // kauempana ei voi olla lähempää
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      const list = bins.get(`${bx + i},${bz + j}`);
      if (!list) continue;
      for (const s of list) {
        const d = (road.xs[s] - x) ** 2 + (road.zs[s] - z) ** 2;
        if (d < best) best = d;
      }
    }
  }
  return Math.sqrt(best);
}

// --- Muodot --------------------------------------------------------------------------
const base = createNoise2D(SEED);
const ridgeN = createNoise2D(SEED + 1);
const warpN = createNoise2D(SEED + 2);
const bumpN = createNoise2D(SEED + 3);
const rand = mulberry32(SEED + 4);

// Piikit: jäsennelty satunnainen ruudukko, jokaisessa ruudussa yksi terävä kartio
const SPIKE_CELL = 17;
const spikes = new Map();
function spikeAt(ci, cj) {
  const key = `${ci},${cj}`;
  let s = spikes.get(key);
  if (!s) {
    const h = (n) => { let v = Math.sin(ci * 127.1 + cj * 311.7 + n * 74.7) * 43758.5453; return v - Math.floor(v); };
    s = {
      x: (ci + 0.15 + h(1) * 0.7) * SPIKE_CELL,
      z: (cj + 0.15 + h(2) * 0.7) * SPIKE_CELL,
      r: 7 + h(3) * 13,                 // kannan säde (m)
      hgt: 10 + h(4) ** 1.6 * 48,       // korkeus (m)
      sharp: 1.5 + h(5) * 1.3,          // > 1 = kapea terävä huippu
      on: h(6) < 0.78,
    };
    spikes.set(key, s);
  }
  return s;
}
function spikeField(x, z, scale) {
  const ci = Math.floor(x / SPIKE_CELL), cj = Math.floor(z / SPIKE_CELL);
  let h = 0;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const s = spikeAt(ci + i, cj + j);
    if (!s.on) continue;
    const r = s.r * (0.8 + 0.4 * scale);
    const d = Math.hypot(x - s.x, z - s.z);
    if (d >= r) continue;
    const v = s.hgt * scale * Math.pow(1 - d / r, s.sharp);
    if (v > h) h = v;   // suurin piikki (ei summaa: kapeat erilliset huiput)
  }
  return h;
}

function naturalHeight(x, z) {
  const d = roadDist(x, z);
  // Loivat isot aallot: tie nousee ja laskee
  const wx = x + warpN(x * 0.003, z * 0.003) * 60, wz = z + warpN(z * 0.003 + 7, x * 0.003) * 60;
  let h = fbm(base, wx * 0.0042, wz * 0.0042, 3) * 26;
  // Pienet jääkumpareet kaikkialla (tien kohdalla tasoittuu muotoillessa)
  h += fbm(bumpN, x * 0.05, z * 0.05, 2) * 1.2;
  // Piikit ja harjanteet tien ulkopuolella
  const edge = Math.max(Math.abs(x), Math.abs(z));
  const rim = smoothstep(250, 395, edge);
  const away = smoothstep(11, 36, d);
  const scale = away * (0.75 + 0.6 * smoothstep(60, 160, d)) + rim * 0.9;
  h += spikeField(x, z, scale);
  // Rosoiset harjanteet (ridged noise): terävä kärki, viisteiset rinteet
  const rn = 1 - Math.abs(fbm(ridgeN, x * 0.011, z * 0.011, 3));
  h += Math.pow(rn, 5) * 30 * away;
  // Reunavuoret
  h += rim * rim * 70;
  return h;
}

const hm = bakeHeightmap(naturalHeight, SIZE);
fs.writeFileSync(`tracks/${ID}.height.bin`, Buffer.from(encodeHeightmap(hm)));
let mn = Infinity, mx = -Infinity;
for (const v of hm.data) { if (v < mn) mn = v; if (v > mx) mx = v; }
console.log(`tracks/${ID}.height.bin: n ${hm.n}, cell ${hm.cell.toFixed(3)}, korkeus ${mn.toFixed(1)}…${mx.toFixed(1)} m`);
