// Neptunus (bonuspätkä NEP1): kuviteltu jääplaneetan pinta. Maaston muoto tulee
// korkeuskartasta (tools/neptuneTerrain.mjs); täällä ovat värit ja jääkivet (kristalliryppäät,
// jäätimantit, jääkimpaleet ja pystyyn nousseet jäälaatat) tien lähellä.
// Kaiteita, opasteita ja rakennuksia ei vielä ole.
//
// tracks.js scenery: crystals (ryppäät + jäätimantit), chunks (jääkimpaleet), slabs (jäälaatat),
// near / far = sijoitusalue metreinä tien reunasta: lähellä [min, max] ja kauempana [min, max].

import * as THREE from 'three';
import { createNoise2D, smoothstep, mulberry32 } from './noise.js';
import { InstanceBatch, slopeAt } from './sceneryKit.js';

/** Ei maisemasuunnitelmaa (ei peltoja, kyliä tms.). */
export function planNeptune() {
  return {};
}

/** Maaston väritys: siniset ja sinivihreät jääsävyt, kirkkaat harjat, tummat jyrkät seinämät. */
export function neptuneColorFn() {
  const patchNoise = createNoise2D(7071);
  const veinNoise = createNoise2D(7073);
  const veinWarp = createNoise2D(7074);
  const bandNoise = createNoise2D(7072);
  const cIceA = new THREE.Color('#7db4da');     // perussininen
  const cIceB = new THREE.Color('#68bfc4');     // sinivihreä
  const cLow = new THREE.Color('#4f86b8');      // syvät laaksot
  const cHigh = new THREE.Color('#c2e6f3');     // korkeat jäiset huiput
  const cFrost = new THREE.Color('#eaf8fc');    // kuura piikkien kärjissä
  const cCliff = new THREE.Color('#40709f');    // jyrkkä rinne
  const cCliffDeep = new THREE.Color('#2d5288'); // hyvin jyrkkä
  const cTeal = new THREE.Color('#3f9eab');     // jyrkkä sinivihreä juova
  const cVerge = new THREE.Color('#8fa9c0');    // tien piennar (kulunut kuura)
  const cWorn = new THREE.Color('#6fa3cc');
  return (col, t) => {
    const p = patchNoise(t.x * 0.018, t.z * 0.018) * 0.5 + 0.5;
    col.copy(cIceA).lerp(cIceB, smoothstep(0.35, 0.75, p));
    col.lerp(cLow, smoothstep(-8, -24, t.h) * 0.5);
    col.lerp(cHigh, smoothstep(55, 85, t.h) * 0.7);
    // Jyrkät rinteet: tummaa sinistä ja sinivihreitä juovia
    const steep = smoothstep(0.9, 0.62, t.slope);
    const band = bandNoise(t.x * 0.02, t.z * 0.02) * 0.5 + 0.5;
    col.lerp(cCliff, steep);
    col.lerp(cTeal, steep * smoothstep(0.45, 0.7, band) * 0.8);
    col.lerp(cCliffDeep, smoothstep(0.62, 0.38, t.slope) * 0.7);
    col.lerp(cFrost, smoothstep(80, 120, t.h) * 0.75);
    // Tien varsi
    col.lerp(cWorn, smoothstep(t.flat + 6, t.flat + 1, t.rd) * 0.75);
    col.lerp(cVerge, smoothstep(t.flat + 0.8, t.flat - 0.4, t.rd));
    col.multiplyScalar(0.92 + t.rand() * 0.14);

    // Hohde ja kiilto (themes.js terrainLook). Tie ja piennar pysyvät mattoina.
    const offRoad = smoothstep(t.flat + 1, t.flat + 6, t.rd);
    let glow = 0.1 + smoothstep(25, 90, t.h) * 0.45 + steep * 0.35;
    // Hohtavat jääsuonet: kapeita kiemurtelevia juovia maastossa
    const wx = t.x + veinWarp(t.x * 0.01, t.z * 0.01) * 25, wz = t.z + veinWarp(t.z * 0.01 + 5, t.x * 0.01) * 25;
    const vein = 1 - Math.abs(veinNoise(wx * 0.022, wz * 0.022));
    glow += smoothstep(0.94, 0.985, vein) * 1.1;
    t.glow = glow * offRoad;
    t.shine = (0.35 + steep * 0.65) * offRoad;
  };
}

// --- Jääkivien muodot ------------------------------------------------------------------------

/** Yhdistää indeksittömät geometriat yhdeksi (vain sijainnit; normaalit lasketaan uudelleen). */
function merge(geos) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g).getAttribute('position').array);
  const out = new Float32Array(parts.reduce((n, a) => n + a.length, 0));
  let o = 0;
  for (const a of parts) { out.set(a, o); o += a.length; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}

/** Kuusikulmainen kristalli: särmikäs varsi ja terävä kärki, pohja kohdassa y = 0. */
function crystalGeometry(r, h, tip, rand) {
  const body = new THREE.CylinderGeometry(r, r * (0.8 + rand() * 0.2), h, 6, 1).translate(0, h / 2, 0);
  const point = new THREE.ConeGeometry(r, tip, 6, 1).translate(0, h + tip / 2, 0);
  // Viisto kärki: kärkipiste sivuun, jotta kristallit eivät näytä kynän teroituksilta
  const pp = point.getAttribute('position');
  const sx = (rand() - 0.5) * r * 0.9, sz = (rand() - 0.5) * r * 0.9;
  for (let i = 0; i < pp.count; i++) if (pp.getY(i) > h + tip * 0.99) pp.setXYZ(i, pp.getX(i) + sx, pp.getY(i), pp.getZ(i) + sz);
  return [body, point];
}

/** Kristallirypäs: keskellä korkea kristalli, ympärillä viuhkamaisesti kallistuneita pienempiä. */
function clusterGeometry(seed) {
  const rand = mulberry32(seed);
  const parts = [];
  const n = 4 + Math.floor(rand() * 4);
  for (let k = 0; k < n; k++) {
    const main = k === 0;
    const r = main ? 0.22 + rand() * 0.06 : 0.1 + rand() * 0.1;
    const h = main ? 1.5 + rand() * 0.6 : 0.4 + rand() * 0.9;
    const geos = crystalGeometry(r, h, r * (2.2 + rand() * 1.2), rand);
    const a = rand() * Math.PI * 2;
    const tilt = main ? rand() * 0.15 : 0.3 + rand() * 0.5;
    const off = main ? 0 : 0.12 + rand() * 0.25;
    const m = new THREE.Matrix4().makeRotationY(rand() * Math.PI)
      .premultiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(Math.cos(a + Math.PI / 2), 0, Math.sin(a + Math.PI / 2)), tilt))
      .premultiply(new THREE.Matrix4().makeTranslation(Math.cos(a) * off, -0.05, Math.sin(a) * off));
    for (const g of geos) parts.push(g.applyMatrix4(m));
  }
  return merge(parts);
}

/**
 * Jäätimantti: viistetty kahdeksankulmainen jalokivi. variant 0 = klassinen hiottu timantti
 * (litteä pöytä, kruunu, vyö, alaspäin suippeneva paviljonki), muut = pitkä kaksikärkinen
 * kristalli (kahdeksankulmainen kaksoispyramidi kapealla vyöllä). Alakärki uppoaa maahan.
 */
function diamondGeometry(seed, variant) {
  const rand = mulberry32(seed);
  const seg = 8;
  const R = 0.5;
  const parts = [];
  let bottom;
  if (variant === 0) {
    const pav = 0.75 + rand() * 0.15, girdle = 0.08, crown = 0.32 + rand() * 0.08;
    parts.push(new THREE.CylinderGeometry(R, 0, pav, seg, 1).translate(0, pav / 2, 0));                 // paviljonki
    parts.push(new THREE.CylinderGeometry(R, R, girdle, seg, 1).translate(0, pav + girdle / 2, 0));     // vyö
    parts.push(new THREE.CylinderGeometry(R * 0.55, R, crown, seg, 1).translate(0, pav + girdle + crown / 2, 0));   // kruunu + pöytä
    bottom = pav * 0.2;
  } else {
    // Kaksiportaiset kärjet: jyrkkyys vaihtuu puolivälissä, jolloin pinnat taittuvat kuin hiotussa kivessä
    const low = 0.55 + rand() * 0.25, girdle = 0.14 + rand() * 0.1, high = 1.0 + rand() * 0.5;
    const lowA = low * 0.4, highA = high * 0.3, rl = R * 0.7, rh = R * 0.78;
    parts.push(new THREE.CylinderGeometry(rl, 0, low - lowA, seg, 1).translate(0, (low - lowA) / 2, 0));
    parts.push(new THREE.CylinderGeometry(R, rl, lowA, seg, 1).translate(0, low - lowA / 2, 0));
    parts.push(new THREE.CylinderGeometry(R, R, girdle, seg, 1).translate(0, low + girdle / 2, 0));
    parts.push(new THREE.CylinderGeometry(rh, R, highA, seg, 1).translate(0, low + girdle + highA / 2, 0));
    const top = new THREE.CylinderGeometry(0, rh, high - highA, seg, 1).translate(0, low + girdle + highA + (high - highA) / 2, 0);
    // Kärki hieman sivuun: elävämpi, ei koneellisen symmetrinen
    const tp = top.getAttribute('position');
    const sx = (rand() - 0.5) * 0.25, sz = (rand() - 0.5) * 0.25;
    for (let i = 0; i < tp.count; i++) if (tp.getY(i) > low + girdle + high - 0.001) tp.setXYZ(i, tp.getX(i) + sx, tp.getY(i), tp.getZ(i) + sz);
    parts.push(top);
    bottom = low * 0.5;
  }
  const g = merge(parts).translate(0, -bottom, 0);
  g.userData.variant = variant;
  return g;
}

/** Jääkimpale: rosoinen, särmikäs möhkäle (vääristetty ikosaedri, litteä pohja). */
function chunkGeometry(seed) {
  const rand = mulberry32(seed);
  const g = new THREE.IcosahedronGeometry(1, 0);   // valmiiksi indeksitön
  const pos = g.getAttribute('position');
  // Sama kärkipiste siirtyy samalla tavalla kaikissa kolmioissa (ei rakoja)
  const moved = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    if (!moved.has(key)) moved.set(key, [0.75 + rand() * 0.5, 0.7 + rand() * 0.6]);
    const [k, ky] = moved.get(key);
    const y = pos.getY(i);
    pos.setXYZ(i, pos.getX(i) * k * 1.2, Math.max(-0.35, y * ky * (y > 0 ? 1.1 : 0.6)), pos.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Pystyyn nousseet jäälaatat: ohuita teräväkärkisiä levyjä vinosti rinnakkain. */
function slabGeometry(seed) {
  const rand = mulberry32(seed);
  const parts = [];
  const n = 2 + Math.floor(rand() * 3);
  for (let k = 0; k < n; k++) {
    const w = 0.5 + rand() * 0.6, h = 0.8 + rand() * 1.2, t = 0.08 + rand() * 0.06;
    const g = new THREE.BoxGeometry(w, h, t, 1, 1, 1).translate(0, h / 2, 0);
    // Yläreuna terävöitetään vinoksi kärjeksi
    const pos = g.getAttribute('position');
    const peak = (rand() - 0.5) * w * 0.8;
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) > h * 0.99) pos.setX(i, pos.getX(i) < 0 ? peak - w * 0.08 : peak + w * 0.08);
    g.applyMatrix4(new THREE.Matrix4().makeRotationZ((rand() - 0.5) * 0.6)
      .premultiply(new THREE.Matrix4().makeRotationY((rand() - 0.5) * 0.7))
      .premultiply(new THREE.Matrix4().makeTranslation((k - n / 2) * 0.35, -0.05, (rand() - 0.5) * 0.4)));
    parts.push(g);
  }
  return merge(parts);
}

/**
 * Jääkivet tien lähelle ja vähän kauemmas (ei kaukaisille tyhjille alueille). Kaikilla on
 * kuperan kuoren törmäysmuoto. Värit jäänsinisestä sinivihreään, hieman kiiltävä pinta ja
 * heikko sisäinen hehku.
 */
export function buildNeptune({ scene, world, RAPIER, terrain, road, rand, options = {} }) {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const flat = road.halfWidth + road.shoulder;
  const near = options.near ?? [2.5, 12];
  const far = options.far ?? [12, 55];
  const limit = terrain.half * 0.92;

  const crystalMat = new THREE.MeshStandardMaterial({
    color: '#ffffff', flatShading: true, roughness: 0.22, metalness: 0.15,
    emissive: '#1f8fb8', emissiveIntensity: 0.9,
  });
  // Jäätimantit hohtavat vihreinä
  const diamondMat = new THREE.MeshStandardMaterial({
    color: '#ffffff', flatShading: true, roughness: 0.2, metalness: 0.15,
    emissive: '#1fb85a', emissiveIntensity: 1.0,
  });
  const iceMat = new THREE.MeshStandardMaterial({
    color: '#ffffff', flatShading: true, roughness: 0.35, metalness: 0.05,
    emissive: '#1a5a90', emissiveIntensity: 0.4,
  });
  const kinds = [
    { name: 'cluster', geos: [11, 12, 13, 14].map(clusterGeometry), mat: crystalMat, count: Math.round((options.crystals ?? 260) * 0.65),
      colors: ['#8fe6f2', '#6fd0e8', '#9cc8ff', '#7ff0dc'], size: [1.0, 3.4], nearShare: 0.3 },
    { name: 'diamond', geos: [[21, 0], [22, 1], [23, 1], [24, 0]].map(([sd, v]) => diamondGeometry(sd, v)), mat: diamondMat,
      count: Math.round((options.crystals ?? 260) * 0.35),
      colors: ['#8ff0a8', '#6fe08c', '#a8f8c0', '#7ff0c8'], size: [1.1, 2.8], nearShare: 0.4, tilt: 0.5 },
    { name: 'chunk', geos: [31, 32, 33, 34].map(chunkGeometry), mat: iceMat, count: options.chunks ?? 320,
      colors: ['#d6f0fa', '#b8e2f4', '#a6d4ec', '#c4ecf0'], size: [0.45, 2.2], nearShare: 0.55 },
    { name: 'slab', geos: [41, 42, 43].map(slabGeometry), mat: iceMat, count: options.slabs ?? 110,
      colors: ['#cdeefa', '#aee0f2', '#bfe9ee'], size: [0.6, 1.8], nearShare: 0.3 },
  ];

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const col = new THREE.Color();
  const taken = [];   // [x, z, r]: ei päällekkäin
  const free = (x, z, r) => !taken.some(([tx, tz, tr]) => (tx - x) ** 2 + (tz - z) ** 2 < (tr + r) ** 2);

  for (const kind of kinds) {
    const batches = kind.geos.map((g) => { g.userData.kind = kind.name; return new InstanceBatch(g, kind.mat); });
    let placed = 0;
    for (let attempt = 0; attempt < kind.count * 20 && placed < kind.count; attempt++) {
      // Paikka tien vierestä: satunnainen tienkohta, puoli ja etäisyys reunasta
      const sIdx = Math.floor(rand() * road.count);
      const side = rand() < 0.5 ? -1 : 1;
      const band = rand() < kind.nearShare ? near : far;
      const off = flat + band[0] + Math.pow(rand(), 1.3) * (band[1] - band[0]);
      const x = road.xs[sIdx] + road.tz[sIdx] * side * off + (rand() - 0.5) * 4;
      const z = road.zs[sIdx] - road.tx[sIdx] * side * off + (rand() - 0.5) * 4;
      if (Math.abs(x) > limit || Math.abs(z) > limit) continue;
      // Isot kappaleet kauemmas, pienet saavat olla aivan tien vieressä
      const size = kind.size[0] + Math.pow(rand(), 1.8) * (kind.size[1] - kind.size[0]);
      const rd = terrain.roadDistanceAt(x, z);
      if (rd < flat + 1.2 + size * 0.8) continue;
      if (rd < flat + near[1] && size > (kind.size[0] + kind.size[1]) * 0.55) continue;
      if (slopeAt(terrain, x, z) > 0.9) continue;          // ei jyrkille piikkien kyljille
      const r = size * (kind.name === 'chunk' ? 1.1 : 0.7);
      if (!free(x, z, r)) continue;
      taken.push([x, z, r]);

      const g = Math.floor(rand() * batches.length);
      const tilt = kind.tilt ?? (kind.name === 'chunk' ? 0.25 : 0.12);
      q.setFromEuler(e.set((rand() - 0.5) * tilt * 2, rand() * Math.PI * 2, (rand() - 0.5) * tilt * 2));
      const sy = kind.name === 'chunk' ? size * (0.6 + rand() * 0.4) : size;
      sc.set(size * (0.85 + rand() * 0.3), sy, size * (0.85 + rand() * 0.3));
      p.set(x, terrain.heightAt(x, z) - (kind.name === 'chunk' ? 0 : 0.08 * size), z);
      m.compose(p, q, sc);
      col.set(kind.colors[Math.floor(rand() * kind.colors.length)]).multiplyScalar(0.92 + rand() * 0.16);
      batches[g].add(m, col);
      // Törmäysmuoto: kupera kuori
      const pos = kind.geos[g].getAttribute('position');
      const pts = new Float32Array(pos.count * 3);
      for (let k = 0; k < pos.count; k++) {
        tmp.fromBufferAttribute(pos, k).applyMatrix4(m);
        pts[k * 3] = tmp.x; pts[k * 3 + 1] = tmp.y; pts[k * 3 + 2] = tmp.z;
      }
      const desc = RAPIER.ColliderDesc.convexHull(pts);
      if (desc) world.createCollider(desc.setFriction(0.6), body);
      placed++;
    }
    for (const b of batches) b.build(scene);
  }
}
