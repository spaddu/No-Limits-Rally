// Kohinamaaston generaattori: luo luonnollisen maaston asetuksista (mäet, harjanteet,
// vuoret, järvi, saari …). Peli ei käytä tätä, vaan lukee maaston aina radan
// korkeuskartasta (tracks/<ID>.height.bin). Tämä on pohja tulevan karttaeditorin
// "Generate random terrain" -toiminnolle:
//
//   const hm = bakeHeightmap(createNaturalHeight({ seed: 1234, hills: 30 }), 640);
//   fs.writeFileSync('tracks/XXX1.height.bin', Buffer.from(encodeHeightmap(hm)));
//
// (bakeHeightmap ja encodeHeightmap: js/terrainData.js.) Ratojen alkuperäiset asetukset
// löytyvät git-historiasta (js/tracks.js, terrain-kentät).

import { createNoise2D, fbm, smoothstep } from '../js/noise.js';
import { buildRoad } from '../js/road.js';
import { TERRAIN_SIZE } from '../js/heightmap.js';

/**
 * Maaston oletusasetukset. Radat voivat muuttaa näitä (tracks.js):
 * seed vaihtaa koko maaston muodon, muut säätävät mäkien kokoa.
 */
export const DEFAULT_TERRAIN = {
  seed: null,         // null = rata 1:n alkuperäinen maasto, numero = uusi maasto
  size: TERRAIN_SIZE, // alueen koko (m); reunavuoret ovat aina reunoilla
  hills: 40,          // isojen mäkien korkeus (m)
  hillScale: 0.0095,  // isojen mäkien tiheys (suurempi = tiheämpiä mäkiä)
  ridges: 14,         // terävien harjanteiden korkeus (m)
  bumps: 2.4,         // pienten kumpareiden korkeus (m)
  rim: 40,            // reunavuorten korkeus (m)
  ridgeScale: [0.013, 0.013], // harjanteiden tiheys x- ja z-suunnassa (eri luvut = venytetyt dyynit)
  basins: [],         // painanteet [x, z, säde, syvyys], esim. keitaat
  plateaus: [],       // tasanteet [x, z, säde, korkeus], esim. kylä tai pyramidit
  lowland: null,      // alanko [dx, dz, siirtymä, leveys, kerroin]: suunnan (dx, dz) puolella maasto madaltuu
  canyons: [],        // kanjonit { points: [[x, z, syvyys], …], width }: uoma pisteiden kautta (width = puolileveys)
  terraces: null,     // kallioterassit [porras (m), jyrkän osan osuus 0…1]: maasto portaittain kuin mesat
  terraceMask: null,  // terassien alue [dx, dz, siirtymä, leveys] (kuten lowland); null = kaikkialla
  peaks: [],          // vuoret [x, z, säde, korkeus]: pehmeä kumpu
  island: null,       // saari meren keskellä (ks. alla); reunavuoria ei silloin ole
  lake: null,         // pitkä järvi pisteiden kautta (ks. alla)
};

/*
 * island = {
 *   shapes: [[x0, z0, x1, z1, säde], …]  saaren muoto kapseleina (jana + säde), rosoinen reuna
 *   beach   rannan korkeus merenpinnasta (m)      inland  matka, jolla mäet nousevat rannasta (m)
 *   depth   meren syvyys kaukana (m)              shelf   matalan rantaveden leveys (m)
 *   lift    mäkien nosto (m)                      noise   rantaviivan rosoisuus (m)
 * }
 * Merenpinta on korkeudella 0.
 *
 * lake = {
 *   points: [[x, z], …]  järven keskilinja       width   puolileveys (m), rantaviiva tässä
 *   level   vedenpinnan korkeus (m)             depth   syvyys keskellä (m)
 *   shore   matka, jolla maasto palaa luonnolliseksi (m)   rise  rantatöyrään nousu per metri
 *   noise   rantaviivan rosoisuus (m)
 * }
 * Järven ulkopuolella maasto pidetään vedenpinnan yläpuolella (ei lätäköitä muualle).
 */

/**
 * Maastoasetukset valmiina createNaturalHeightille (roadDef = reitti tracks/<ID>.json). roadCanyon = { from, to, depth, width,
 * taperOut } tekee kanjonin, jonka pohjaa tie kulkee (from–to metreinä tien alusta): kanjoni seuraa tien
 * reittiä ja madaltuu lopussa taperOut-metrin matkalla, jolloin tie nousee kanjonista ylös.
 */
export function resolveTerrain(T, roadDef) {
  T = T ?? {};
  const rc = T.roadCanyon;
  if (!rc) return T;
  const r = buildRoad(roadDef, () => 0);
  const from = rc.from ?? 0, to = rc.to ?? r.length;
  const s0 = Math.max(0, Math.round(from / r.spacing)), s1 = Math.min(r.count - 1, Math.round(to / r.spacing));
  const depthAt = (m) => rc.depth * smoothstep(from - 1, from + (rc.taperIn ?? 0), m) * (1 - smoothstep(to - (rc.taperOut ?? 60), to, m));
  const pts = [];
  if (s0 === 0) pts.push([r.xs[0] - r.tx[0] * 80, r.zs[0] - r.tz[0] * 80, rc.depth]);   // kanjoni jatkuu lähdön taakse
  for (let s = s0; s <= s1; s += 6) pts.push([r.xs[s], r.zs[s], s === 0 ? rc.depth : depthAt(s * r.spacing)]);
  return { ...T, canyons: [...(T.canyons ?? []), { points: pts, width: rc.width, floor: rc.floor }] };
}

/** Luo funktion naturalHeight(x, z): luonnollinen maasto ilman tietä. */
export function createNaturalHeight(params = {}) {
  const P = { ...DEFAULT_TERRAIN, ...params };
  const seeds = P.seed == null ? [1337, 9001, 4242, 777] : [P.seed, P.seed * 7 + 1, P.seed * 3 + 2, P.seed + 99];
  const hills = createNoise2D(seeds[0]);
  const ridges = createNoise2D(seeds[1]);
  const bumps = createNoise2D(seeds[2]);
  const rim = createNoise2D(seeds[3]);
  const coastA = createNoise2D(seeds[3] + 5);
  const coastB = createNoise2D(seeds[3] + 6);

  // Kanjonien janojen rajausalueet (nopea ohitus kaukana kanjonista)
  const canyonBoxes = P.canyons.map((c) => {
    const W = c.width;
    const segs = [];
    for (let i = 0; i < c.points.length - 1; i++) {
      const [ax, az] = c.points[i], [bx, bz] = c.points[i + 1];
      segs.push([Math.min(ax, bx) - W, Math.max(ax, bx) + W, Math.min(az, bz) - W, Math.max(az, bz) + W]);
    }
    return segs;
  });

  return function naturalHeight(x, z) {
    // Isot mäet ja laaksot
    let h = fbm(hills, x * P.hillScale, z * P.hillScale, 4, 2, 0.5) * P.hills;
    // Terävät harjanteet: kohinan "taitekohdat" nostetaan kapeiksi selänteiksi
    const rr = 1 - Math.abs(ridges(x * P.ridgeScale[0], z * P.ridgeScale[1]));
    h += rr * rr * rr * P.ridges - P.ridges * (5 / 14);
    // Pienemmät kumpareet, joista saa hyppyjä
    h += bumps(x * 0.05, z * 0.05) * P.bumps;

    // Alanko (esim. jokisuisto): toisella puolella maasto tasoittuu kertoimen verran
    if (P.lowland) {
      const [dx, dz, off, width, factor] = P.lowland;
      const t = smoothstep(off - width / 2, off + width / 2, x * dx + z * dz);
      h *= 1 + (factor - 1) * t;
    }

    // Tasanteet: maasto tasoittuu annettuun korkeuteen, reunoilla pehmeä siirtymä
    for (const [px, pz, pr, ph] of P.plateaus) {
      const d = Math.hypot(x - px, z - pz);
      if (d < pr) {
        const t = smoothstep(pr, pr * 0.6, d);
        h += (ph - h) * t;
      }
    }

    // Painanteet (keitaat): maasto laskee loivasti kohti keskustaa
    for (const [bx, bz, br, depth] of P.basins) {
      const d = Math.hypot(x - bx, z - bz);
      if (d < br) {
        const t = 1 - d / br;
        h -= depth * t * t * (3 - 2 * t);
      }
    }

    // Kanjonit: jyrkkäseinäinen uoma reittiviivaa pitkin, syvyys vaihtelee pisteittäin
    for (let ci = 0; ci < P.canyons.length; ci++) {
      const c = P.canyons[ci], boxes = canyonBoxes[ci];
      const pts = c.points, W = c.width, F = W * (c.floor ?? 0.45);
      let cut = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const bb = boxes[i];
        if (x < bb[0] || x > bb[1] || z < bb[2] || z > bb[3]) continue;
        const [ax, az, ad] = pts[i], [bx, bz, bd] = pts[i + 1];
        const dx = bx - ax, dz = bz - az;
        let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
        if (d >= W) continue;
        cut = Math.max(cut, (ad + (bd - ad) * t) * (1 - smoothstep(F, W, d)));
      }
      h -= cut;
    }

    // Kallioterassit: tasaiset penkereet ja jyrkät kalliojyrkänteet portain
    if (P.terraces) {
      const [step, riser] = P.terraces;
      const f = h / step, i = Math.floor(f);
      const ht = (i + smoothstep(1 - riser, 1, f - i)) * step;
      let m = 1;
      if (P.terraceMask) {
        const [dx, dz, off, width] = P.terraceMask;
        m = smoothstep(off - width / 2, off + width / 2, x * dx + z * dz);
      }
      h += (ht - h) * m;
    }

    // Vuoret
    for (const [px, pz, pr, ph] of P.peaks) {
      const t = 1 - Math.hypot(x - px, z - pz) / pr;
      if (t > 0) h += ph * t * t * (3 - 2 * t);
    }

    // Saari: rantaviiva kapseleista, ranta, matala rantavesi ja syvä meri
    if (P.island) {
      const I = P.island;
      let d = Infinity;
      for (const [ax, az, bx, bz, r] of I.shapes) {
        const dx = bx - ax, dz = bz - az;
        let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        d = Math.min(d, Math.hypot(ax + dx * t - x, az + dz * t - z) - r);
      }
      d += coastA(x * 0.011, z * 0.011) * (I.noise ?? 16) + coastB(x * 0.045, z * 0.045) * 3;
      const land = (I.beach ?? 1.4) + Math.max(0, h + (I.lift ?? 0)) * smoothstep(0, I.inland ?? 45, -d);
      const sea = -0.6 - ((I.depth ?? 9) - 0.6) * smoothstep(0, I.shelf ?? 55, d);
      const t = smoothstep(-5, 5, d);   // 0 = maata, 1 = merta
      return land + (sea - land) * t;
    }

    // Reunoille nousevat vuoret rajaamaan alueen
    const edge = Math.max(Math.abs(x), Math.abs(z)) / (P.size / 2);
    const r = smoothstep(0.8, 1.0, edge);
    h += r * r * (P.rim + rim(x * 0.02, z * 0.02) * 15);

    // Järvi: laakso, jonka pohjalla vesi; rannat nousevat loivasti takaisin luonnolliseen maastoon
    if (P.lake) {
      const L = P.lake, W = L.width;
      let d = Infinity;
      for (let i = 0; i < L.points.length - 1; i++) {
        const [ax, az] = L.points[i], [bx, bz] = L.points[i + 1];
        const dx = bx - ax, dz = bz - az;
        let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        d = Math.min(d, Math.hypot(ax + dx * t - x, az + dz * t - z));
      }
      d += coastA(x * 0.011, z * 0.011) * (L.noise ?? 10) + coastB(x * 0.045, z * 0.045) * 2;
      const profile = d < W
        ? L.level - L.depth * smoothstep(W, W * 0.35, d) - 0.4 * smoothstep(W, W - 3, d)
        : L.level + (d - W) * (L.rise ?? 0.12);
      const w = 1 - smoothstep(W + 8, W + (L.shore ?? 120), d);
      h += (profile - h) * w;
      if (d > W) h = Math.max(h, L.level + Math.min(0.7, (d - W) * 0.15));
    }

    return h;
  };
}
