// Maaston korkeusdata ilman grafiikkaa: radan luonnollinen maasto (korkeuskartta
// tracks/<id>.height.bin, terrainData.js), johon tie "rakennetaan" leikkauksineen ja
// penkereineen, sekä etäisyyskenttä tiehen.
// Tiedosto ei riipu Three.js:stä, joten sitä voi ajaa myös Nodella.

import { smoothstep } from './noise.js';

export const TERRAIN_SIZE = 640;   // uuden maaston oletuskoko (m); radan koko tulee korkeuskartasta
export const CELL = 1.6;           // tarkimman ruudun koko (m)
export const CHUNK = 20;           // tarkkuuspalan koko ruutuina (32 m)
export const RENDER_CHUNK = 2;     // piirrettävä pala = 2 × 2 tarkkuuspalaa (64 m)

/**
 * Maaston tarkkuus palan etäisyyden mukaan tiestä: [etäisyys alle (m), ruutuaskel].
 * Askel 1 = 1,6 m ruudut, 2 = 3,2 m, 4 = 6,4 m. Kaukana tiestä maasto on harvempaa.
 * Tien muotoilu ulottuu n. 14 m päähän, joten sen kohdalla maasto on aina tarkinta.
 */
export const LOD_LEVELS = [[16, 1], [50, 2], [Infinity, 4]];

/** Maastoruudukko annetulle koolle: size (m), half, segments (ruutuja sivulla), cell, n (pisteitä sivulla). */
export function makeGrid(size = TERRAIN_SIZE) {
  const unit = CHUNK * RENDER_CHUNK;
  const segments = Math.max(1, Math.round(size / CELL / unit)) * unit;
  return { size, half: size / 2, segments, cell: size / segments, n: segments + 1 };
}

/** Maastoruudukko korkeuskartan mukaan (sama pistejako kuin kartassa). */
export function gridFromHeightmap({ n, cell }) {
  const segments = n - 1;
  if (segments % (CHUNK * RENDER_CHUNK)) throw new Error(`Korkeuskartan ruudukko ${n} × ${n} ei sovi maastopaloihin`);
  const size = Math.round(segments * cell * 100) / 100;   // tiedoston float32-pyöristys pois
  return { size, half: size / 2, segments, cell: size / segments, n };
}

/**
 * Laskee korkeusruudukon, johon tie on muotoiltu, sekä etäisyyskentän
 * (jokaisen ruudukkopisteen etäisyys tien keskilinjaan).
 */
/**
 * pads = tasanteet tien varren pihoille: [{ x, z, r, falloff, h }]. Maasto tasoittuu
 * korkeuteen h säteellä r ja liittyy luonnolliseen maahan falloff-metrin matkalla.
 * baseHeightAt palauttaa maaston ilman tasanteita (maiseman satunnaissijoittelu pysyy ennallaan).
 */
export function buildHeightfield(road, naturalHeight, pads = [], grid = makeGrid()) {
  const { half: HALF, segments: SEGMENTS, cell: CELL, n: N, size: TERRAIN_SIZE } = grid;
  const heights = new Float32Array(N * N);   // [rivi z][sarake x]
  const roadDist = new Float32Array(N * N).fill(1e6);
  const roadH = new Float32Array(N * N);
  const onBridge = road.bridges?.length ? new Uint8Array(N * N) : null;   // lähin tienkohta on silta
  const bridgeEnd = onBridge ? new Float32Array(N * N) : null;            // etäisyys sillan lähimpään päähän (m)
  // Jokaiselle tien näytteelle: sillan alku ja loppu (näyteindeksit), jos näyte on sillalla
  const bridgeOf = onBridge ? new Int32Array(road.count).fill(-1) : null;
  if (onBridge) road.bridges.forEach((b, n) => { for (let s = b.s0; s <= b.s1; s++) bridgeOf[s] = n; });

  for (let i = 0; i < N; i++) {
    const z = -HALF + i * CELL;
    for (let j = 0; j < N; j++) {
      heights[i * N + j] = naturalHeight(-HALF + j * CELL, z);
    }
  }
  const base = pads.length ? heights.slice() : null;
  for (const p of pads) {
    for (let i = 0; i < N; i++) {
      const z = -HALF + i * CELL;
      if (Math.abs(z - p.z) > p.r + p.falloff) continue;
      for (let j = 0; j < N; j++) {
        const x = -HALF + j * CELL;
        const d = Math.hypot(x - p.x, z - p.z);
        if (d >= p.r + p.falloff) continue;
        const k = i * N + j;
        heights[k] += (p.h - heights[k]) * smoothstep(p.r + p.falloff, p.r, d);
      }
    }
  }

  // --- Etäisyyskenttä: käydään läpi tien janat ja niiden lähiruudut ------
  const BRIDGE_END_FILL = 2;   // m: sillan päissä maasto täytetään kannen tasoon näin pitkältä
  const flat = road.halfWidth + road.shoulder;  // tasainen osa keskilinjasta
  const reach = flat + road.blend + 2;          // kuinka kauas tie vaikuttaa
  const { xs, zs, hs, count } = road;
  for (let s = 0; s < road.segCount; s++) {
    const s2 = (s + 1) % count;
    const ax = xs[s], az = zs[s], bx = xs[s2], bz = zs[s2];
    const dx = bx - ax, dz = bz - az;
    const len2 = dx * dx + dz * dz || 1e-9;
    const j0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach + HALF) / CELL));
    const j1 = Math.min(N - 1, Math.ceil((Math.max(ax, bx) + reach + HALF) / CELL));
    const i0 = Math.max(0, Math.floor((Math.min(az, bz) - reach + HALF) / CELL));
    const i1 = Math.min(N - 1, Math.ceil((Math.max(az, bz) + reach + HALF) / CELL));
    for (let i = i0; i <= i1; i++) {
      const pz = -HALF + i * CELL;
      for (let j = j0; j <= j1; j++) {
        const px = -HALF + j * CELL;
        let t = ((px - ax) * dx + (pz - az) * dz) / len2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ax + dx * t - px;
        const qz = az + dz * t - pz;
        const d = Math.sqrt(qx * qx + qz * qz);
        const k = i * N + j;
        if (d < roadDist[k]) {
          roadDist[k] = d;
          roadH[k] = hs[s] + (hs[s2] - hs[s]) * t;
          if (onBridge) {
            onBridge[k] = road.bridgeSeg[s] & road.bridgeSeg[s2];
            if (onBridge[k]) {
              const b = road.bridges[bridgeOf[s]], sf = s + (s2 - s) * t;
              bridgeEnd[k] = Math.min(sf - b.s0, b.s1 - sf) * road.spacing;
            }
          }
        }
      }
    }
  }

  // --- Tie maastoon: tasainen tienpohja ja luiskat luonnolliseen maahan ---
  for (let k = 0; k < N * N; k++) {
    const d = roadDist[k];
    if (d >= reach) continue;
    const t = smoothstep(flat, flat + road.blend, d);
    if (onBridge && onBridge[k]) {
      // Sillan alla maastoa ei täytetä (kanjoni jää näkyviin), vain liian korkea maa leikataan.
      // Sillan päissä (BRIDGE_END_FILL m) maasto täytetään kuten tiellä, aivan kannen pinnan alle,
      // jotta kannen pään ja maaston väliin ei jää kuoppaa; täyttö häivytetään kohti sillan keskiosaa.
      const e = smoothstep(BRIDGE_END_FILL, BRIDGE_END_FILL + 4, bridgeEnd[k]);   // 0 = päässä, 1 = keskellä
      const depth = 0.1 + 0.5 * e;   // kannen pinta jää aina hieman maaston yläpuolelle
      const blendTo = (h) => {
        const target = roadH[k] - depth;
        const filled = target + (h - target) * t;                  // kuten tie: täyttö ja leikkaus
        return filled + (Math.min(h, filled) - filled) * e;        // keskellä vain leikkaus
      };
      heights[k] = blendTo(heights[k]);
      if (base) base[k] = blendTo(base[k]);
      continue;
    }
    heights[k] = roadH[k] + (heights[k] - roadH[k]) * t;
    if (base) base[k] = roadH[k] + (base[k] - roadH[k]) * t;
  }

  // --- Tarkkuustasot: jokaiselle 32 m palalle ruutuaskel sen mukaan, kuinka lähellä tie on ---
  const NC = SEGMENTS / CHUNK;               // paloja sivulla
  const steps = new Uint8Array(NC * NC);
  for (let ci = 0; ci < NC; ci++) {
    for (let cj = 0; cj < NC; cj++) {
      const x0 = -HALF + cj * CHUNK * CELL, x1 = x0 + CHUNK * CELL;
      const z0 = -HALF + ci * CHUNK * CELL, z1 = z0 + CHUNK * CELL;
      const rectDist = (x, z) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
      let d = Infinity;
      for (let k = 0; k < count; k += 2) d = Math.min(d, rectDist(xs[k], zs[k]));
      for (const p of pads) d = Math.min(d, Math.max(0, rectDist(p.x, p.z) - p.r - p.falloff));
      steps[ci * NC + cj] = LOD_LEVELS.find(([lim]) => d < lim)[1];
    }
  }
  // Saumat: tarkemman palan reunapisteet asetetaan harvemman naapurin reunaviivalle (ei rakoja)
  const stepAt = (ci, cj) => (ci < 0 || cj < 0 || ci >= NC || cj >= NC ? 0 : steps[ci * NC + cj]);
  const snapEdge = (arr, i0, j0, di, dj, sn) => {
    for (let t = 0; t <= CHUNK; t++) {
      const r = t % sn;
      if (!r) continue;
      const a = arr[(i0 + di * (t - r)) * N + j0 + dj * (t - r)];
      const b = arr[(i0 + di * (t - r + sn)) * N + j0 + dj * (t - r + sn)];
      arr[(i0 + di * t) * N + j0 + dj * t] = a + (b - a) * (r / sn);
    }
  };
  for (let ci = 0; ci < NC; ci++) {
    for (let cj = 0; cj < NC; cj++) {
      const st = steps[ci * NC + cj];
      const i0 = ci * CHUNK, j0 = cj * CHUNK;
      for (const [ni, nj, ei, ej, di, dj] of [
        [ci - 1, cj, i0, j0, 0, 1], [ci + 1, cj, i0 + CHUNK, j0, 0, 1],
        [ci, cj - 1, i0, j0, 1, 0], [ci, cj + 1, i0, j0 + CHUNK, 1, 0],
      ]) {
        const sn = stepAt(ni, nj);
        if (sn > st) for (const arr of base ? [heights, base] : [heights]) snapEdge(arr, ei, ej, di, dj, sn);
      }
    }
  }

  /** Korkeus samalla kolmiojaolla ja tarkkuudella kuin maastomesh, joten se vastaa pintaa tarkasti. */
  const sample = (arr, x, z) => {
    const gx = Math.min(Math.max((x + HALF) / CELL, 0), SEGMENTS - 1e-4);
    const gz = Math.min(Math.max((z + HALF) / CELL, 0), SEGMENTS - 1e-4);
    const st = steps[Math.floor(gz / CHUNK) * NC + Math.floor(gx / CHUNK)];
    const j = Math.floor(gx / st) * st;
    const i = Math.floor(gz / st) * st;
    const u = (gx - j) / st;
    const v = (gz - i) / st;
    const a00 = arr[i * N + j];
    const a10 = arr[i * N + j + st];
    const a01 = arr[(i + st) * N + j];
    const a11 = arr[(i + st) * N + j + st];
    if (u + v <= 1) return a00 + (a10 - a00) * u + (a01 - a00) * v;
    return a11 + (a01 - a11) * (1 - u) + (a10 - a11) * (1 - v);
  };
  /** Tarkka ruudukko ilman tarkkuustasoja (etäisyyskenttä). */
  const sampleFine = (arr, x, z) => {
    const gx = Math.min(Math.max((x + HALF) / CELL, 0), SEGMENTS - 1e-4);
    const gz = Math.min(Math.max((z + HALF) / CELL, 0), SEGMENTS - 1e-4);
    const j = Math.floor(gx);
    const i = Math.floor(gz);
    const u = gx - j;
    const v = gz - i;
    const a00 = arr[i * N + j];
    const a10 = arr[i * N + j + 1];
    const a01 = arr[(i + 1) * N + j];
    const a11 = arr[(i + 1) * N + j + 1];
    // Sama kolmiojako kuin maastomeshissä, joten korkeus vastaa pintaa tarkasti
    if (u + v <= 1) return a00 + (a10 - a00) * u + (a01 - a00) * v;
    return a11 + (a01 - a11) * (1 - u) + (a10 - a11) * (1 - v);
  };

  // --- Karkea etäisyyskenttä koko alueelle (8 m ruudut) maiseman sijoittelua varten
  const CC = 8;
  const CN = Math.round(TERRAIN_SIZE / CC) + 1;
  const coarse = new Float32Array(CN * CN);
  for (let i = 0; i < CN; i++) {
    const z = -HALF + i * CC;
    for (let j = 0; j < CN; j++) {
      const x = -HALF + j * CC;
      let best = Infinity;
      for (let s = 0; s < count; s += 2) {
        const d = (xs[s] - x) ** 2 + (zs[s] - z) ** 2;
        if (d < best) best = d;
      }
      coarse[i * CN + j] = Math.sqrt(best);
    }
  }
  const coarseAt = (x, z) => {
    const gx = Math.min(Math.max((x + HALF) / CC, 0), CN - 1.0001);
    const gz = Math.min(Math.max((z + HALF) / CC, 0), CN - 1.0001);
    const j = Math.floor(gx), i = Math.floor(gz);
    const u = gx - j, v = gz - i;
    const a = coarse[i * CN + j], b = coarse[i * CN + j + 1];
    const c = coarse[(i + 1) * CN + j], d = coarse[(i + 1) * CN + j + 1];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };

  return {
    grid,
    lod: { chunk: CHUNK, count: NC, steps },
    /** Sillan kohdalla: kuinka paljon maa on kannen alapuolella (0 muualla). Maaston väritys käyttää. */
    bridgeGap: onBridge ? (k) => (onBridge[k] ? roadH[k] - heights[k] : 0) : null,
    heights,
    roadDist,
    /** Maaston korkeus kohdassa (x, z). */
    heightAt: (x, z) => sample(heights, x, z),
    /** Korkeus ilman pihojen tasanteita. */
    baseHeightAt: (x, z) => sample(base ?? heights, x, z),
    /** Vain tien lähikenttä (kaukana suuri luku); Harjun metsä on sijoiteltu tämän mukaan. */
    roadDistanceNearAt: (x, z) => sampleFine(roadDist, x, z),
    /** Etäisyys tien keskilinjaan (m). Tien lähellä tarkka, kauempana karkea arvio. */
    roadDistanceAt: (x, z) => {
      const d = sampleFine(roadDist, x, z);
      return d < reach - 1 ? d : Math.max(coarseAt(x, z), reach - 1);
    },
  };
}
