// Neptunus-bonuspätkän (NEP1) maasto: kuviteltu jääplaneetan pinta. Ajo projektin juuresta:
//   node tools/neptuneTerrain.mjs   → tracks/NEP1.height.bin
//
// Maasto vaihtuu tien matkan mukaan (ZONES, metreinä tien alusta):
//   1. ylänkö: korkealla, loivia isoja kumpareita, ei kanjonia eikä piikkejä tien lähellä
//   2. pitkä loivahko alamäki, joka kumpuilee pehmeästi
//   3. alanko: kanjonimaista maastoa, teräviä kapeita jääpiikkejä ja rosoisia harjanteita
// Vyöhykkeen arvot (taso, kumpareet, piikit) lasketaan jokaiseen maaston kohtaan tien kohtien
// painotettuna keskiarvona, joten vyöhykkeet vaihtuvat pehmeästi myös tien ulkopuolella.
// Alueen reunoilla on korkeat piikkivuoret.
import fs from 'fs';
import { createNoise2D, fbm, smoothstep } from '../js/noise.js';
import { buildRoad } from '../js/road.js';
import { bakeHeightmap, encodeHeightmap } from '../js/terrainData.js';

const ID = 'NEP1';
const SIZE = 800;
const SEED = 8128;

const ZONES = {
  highEnd: 700,        // ylänkö päättyy, alamäki alkaa (m)
  lowStart: 1150,      // alamäki päättyy, alanko alkaa (m)
  highLevel: 36,       // ylängön taso (m)
  lowLevel: -22,       // alangon taso (m)
  highMounds: 26,      // ylängön isojen kumpareiden korkeus (m)
  slopeRoll: 4,        // alamäen pehmeä kumpuilu (m)
  lowRoll: 24,         // alangon korkeusvaihtelu tiellä (m)
  slopeHills: 20,      // alamäen ympäristön kukkuloiden korkeus (m), tien vieressä matalampia
  roadBumps: 3.5,      // kumpareet ja kuopat aivan tien vieressä (m), kaikilla vyöhykkeillä
};

const def = JSON.parse(fs.readFileSync(`tracks/${ID}.json`, 'utf8'));
const road = buildRoad(def, () => 0);

/** Vyöhykkeen arvot tien kohdassa m (metriä alusta). */
function zoneAt(m) {
  // 0 ylänkö … 1 alanko: lähes tasainen kaltevuus, pehmeät päät
  const lin = Math.min(1, Math.max(0, (m - ZONES.highEnd) / (ZONES.lowStart - ZONES.highEnd)));
  const descent = 0.55 * lin + 0.45 * smoothstep(ZONES.highEnd, ZONES.lowStart, m);
  const low = smoothstep(ZONES.lowStart - 80, ZONES.lowStart + 120, m);
  return {
    level: ZONES.highLevel + (ZONES.lowLevel - ZONES.highLevel) * descent,
    mounds: ZONES.highMounds * (1 - smoothstep(ZONES.highEnd - 100, ZONES.highEnd + 150, m)),
    roll: ZONES.slopeRoll + (ZONES.lowRoll - ZONES.slopeRoll) * low,
    spikes: low,                 // tien lähelle piikkejä vain alangolla
    canyon: low,                 // kanjonin seinämät tien vieressä
    hills: smoothstep(ZONES.highEnd - 150, ZONES.highEnd + 60, m) * (1 - smoothstep(ZONES.lowStart - 60, ZONES.lowStart + 150, m)),
  };
}

// --- Tien näytteet ruutuihin --------------------------------------------------------------
const BIN = 24;
const bins = new Map();
const samples = [];
for (let s = 0; s < road.count; s += 2) {
  const z = zoneAt(s * road.spacing);
  samples.push({ x: road.xs[s], z: road.zs[s], ...z });
  const key = `${Math.floor(road.xs[s] / BIN)},${Math.floor(road.zs[s] / BIN)}`;
  if (!bins.has(key)) bins.set(key, []);
  bins.get(key).push(samples.length - 1);
}

// Vyöhykkeen arvot sekoitetaan käänteisellä etäisyyspainolla harvoista tien näytteistä: pehmeä
// kaikkialla (myös kaukana tiestä), ja lähin tienkohta painaa eniten.
const coarse = samples.filter((_, k) => k % 4 === 0);
const SOFT = 25;            // m: painon pehmennys lähellä tietä
function fieldAt(x, z) {
  // Tarkka etäisyys tiestä lähiruuduista
  const bx = Math.floor(x / BIN), bz = Math.floor(z / BIN);
  let best = Infinity;
  for (let r = 0; r <= 10; r++) {
    if (r > 1 && ((r - 1) * BIN) ** 2 > best) break;
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      const list = bins.get(`${bx + i},${bz + j}`);
      if (!list) continue;
      for (const k of list) {
        const p = samples[k];
        const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d2 < best) best = d2;
      }
    }
  }
  let wSum = 0, level = 0, mounds = 0, roll = 0, spikes = 0, canyon = 0, hills = 0;
  for (const p of coarse) {
    const d2 = (p.x - x) ** 2 + (p.z - z) ** 2 + SOFT * SOFT;
    const w = 1 / (d2 * d2);
    wSum += w; level += w * p.level; mounds += w * p.mounds; roll += w * p.roll; spikes += w * p.spikes; canyon += w * p.canyon; hills += w * p.hills;
  }
  return { d: Math.sqrt(best), level: level / wSum, mounds: mounds / wSum, roll: roll / wSum, spikes: spikes / wSum, canyon: canyon / wSum, hills: hills / wSum };
}

// --- Muodot --------------------------------------------------------------------------
const rollN = createNoise2D(SEED);
const ridgeN = createNoise2D(SEED + 1);
const warpN = createNoise2D(SEED + 2);
const bumpN = createNoise2D(SEED + 3);
const moundN = createNoise2D(SEED + 5);
const hillN = createNoise2D(SEED + 6);
const nearN = createNoise2D(SEED + 7);

// Piikit: satunnainen ruudukko, jokaisessa ruudussa yksi terävä kartio
const SPIKE_CELL = 17;
const spikes = new Map();
function spikeAt(ci, cj) {
  const key = `${ci},${cj}`;
  let s = spikes.get(key);
  if (!s) {
    const h = (n) => { const v = Math.sin(ci * 127.1 + cj * 311.7 + n * 74.7) * 43758.5453; return v - Math.floor(v); };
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
  if (scale <= 0.01) return 0;
  const ci = Math.floor(x / SPIKE_CELL), cj = Math.floor(z / SPIKE_CELL);
  let h = 0;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const s = spikeAt(ci + i, cj + j);
    if (!s.on) continue;
    const r = s.r * (0.8 + 0.4 * Math.min(1, scale));
    const d = Math.hypot(x - s.x, z - s.z);
    if (d >= r) continue;
    const v = s.hgt * scale * Math.pow(1 - d / r, s.sharp);
    if (v > h) h = v;   // suurin piikki (ei summaa: kapeat erilliset huiput)
  }
  return h;
}

function naturalHeight(x, z) {
  const F = fieldAt(x, z);
  const d = F.d;
  let h = F.level;
  // Korkeusvaihtelu tien suunnassa (alamäessä pehmeä, alangolla isompi)
  const wx = x + warpN(x * 0.004, z * 0.004) * 40, wz = z + warpN(z * 0.004 + 7, x * 0.004) * 40;
  h += fbm(rollN, wx * 0.011, wz * 0.011, 2) * F.roll;
  // Ylängön isot loivat kumpareet
  h += (fbm(moundN, wx * 0.009, wz * 0.009, 2) + 0.3) * F.mounds;
  // Pienet jääkumpareet kaikkialla (tien kohdalla tasoittuu muotoillessa)
  h += fbm(bumpN, x * 0.05, z * 0.05, 2) * 1.2;
  // Kumpareet ja kuopat aivan tien vieressä (tie muotoillaan tasaiseksi, pientareen takana näkyvät)
  h += fbm(nearN, x * 0.085, z * 0.085, 2) * ZONES.roadBumps * smoothstep(4, 8, d) * (1 - 0.5 * smoothstep(30, 60, d));
  // Alamäen ympäristön pyöreät kukkulat: matalia tien vieressä, korkeampia kauempana
  if (F.hills > 0.01) {
    const k = Math.max(0, fbm(hillN, wx * 0.022, wz * 0.022, 2) + 0.2);
    h += k * k * 2.2 * ZONES.slopeHills * F.hills * (0.25 + 0.75 * smoothstep(12, 40, d)) * smoothstep(6, 12, d);
  }
  // Piikit ja harjanteet: alangolla tien vieressä (kanjoni), ylängöllä vasta kauempana
  const edge = Math.max(Math.abs(x), Math.abs(z));
  const rim = smoothstep(250, 395, edge);
  const nearStart = 11 + (1 - F.canyon) * 70;        // ylängöllä piikit alkavat ~80 m päästä tiestä
  const away = smoothstep(nearStart, nearStart + 25 + (1 - F.canyon) * 40, d);
  const scale = away * (0.75 + 0.6 * smoothstep(60, 160, d)) * (0.45 + 0.55 * F.spikes) + rim * 0.9;
  h += spikeField(x, z, scale);
  // Rosoiset harjanteet (ridged noise): terävä kärki, viisteiset rinteet
  const rn = 1 - Math.abs(fbm(ridgeN, x * 0.011, z * 0.011, 3));
  h += Math.pow(rn, 5) * 30 * away * (0.4 + 0.6 * F.spikes);
  // Reunavuoret
  h += rim * rim * 70;
  return h;
}

const hm = bakeHeightmap(naturalHeight, SIZE);
fs.writeFileSync(`tracks/${ID}.height.bin`, Buffer.from(encodeHeightmap(hm)));
let mn = Infinity, mx = -Infinity;
for (const v of hm.data) { if (v < mn) mn = v; if (v > mx) mx = v; }
console.log(`tracks/${ID}.height.bin: n ${hm.n}, cell ${hm.cell.toFixed(3)}, korkeus ${mn.toFixed(1)}…${mx.toFixed(1)} m`);
