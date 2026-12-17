// Neptunus (bonuspätkä NEP1): kuviteltu jääplaneetan pinta. Maaston muoto tulee
// korkeuskartasta (tools/neptuneTerrain.mjs); täällä ovat värit ja jääkivet (kristalliryppäät,
// jäätimantit, jääkimpaleet ja pystyyn nousseet jäälaatat) tien lähellä.
// Ylängön lopussa hylätty, jäätynyt avaruustukikohta (scenery.base = { at, side, off }).
// Kaiteita ja opasteita ei vielä ole.
//
// tracks.js scenery: crystals (ryppäät + jäätimantit), chunks (jääkimpaleet), slabs (jäälaatat),
// near / far = sijoitusalue metreinä tien reunasta: lähellä [min, max] ja kauempana [min, max].

import * as THREE from 'three';
import { createNoise2D, smoothstep, mulberry32 } from './noise.js';
import { InstanceBatch, slopeAt, flatMaterial, addBoxCollider, addCylinderCollider } from './sceneryKit.js';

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

// --- Hylätty avaruustukikohta ---------------------------------------------------------------

/** Tien kohdan koordinaatisto: u tien suuntaan, v sivulle (side-puolelle). */
function frameAt(road, at, side = 1) {
  const s = Math.min(road.count - 1, Math.max(0, Math.round(at / road.spacing)));
  const yaw = Math.atan2(-road.tz[s], road.tx[s]) + (side < 0 ? Math.PI : 0);
  const c = Math.cos(yaw), sn = Math.sin(yaw);
  const ox = road.xs[s], oz = road.zs[s];
  return { s, yaw, roadH: road.hs[s], world: (u, v) => [ox + c * u + sn * v, oz - sn * u + c * v] };
}

const BASE_R = 17;   // tukikohdan tasanteen säde (m)

/** Tasanne tukikohdalle (heightmap.js buildHeightfield). */
export function neptunePads(road, options, naturalHeight) {
  const B = options.base;
  if (!B) return [];
  const fr = frameAt(road, B.at, B.side ?? 1);
  const [x, z] = fr.world(0, B.off ?? 26);
  let sum = 0, n = 0;
  for (let u = -12; u <= 12; u += 3) for (let v = -10; v <= 10; v += 3) { sum += naturalHeight(...fr.world(u, (B.off ?? 26) + v)); n++; }
  return [{ x, z, r: BASE_R, falloff: 10, h: (sum / n) * 0.45 + (fr.roadH + 0.3) * 0.55 }];
}

/**
 * Hylätty, jäätynyt tukikohta: kaksi geodeettista kupolia yhdyskäytävällä, portaat, antennimasto,
 * aurinkopaneelit, rahtikontti ja laatikoita, kuuraa ja jääpuikkoja. Paikallinen koordinaatisto:
 * x tien suuntaan, z poispäin tiestä (keskipiste tasanteen keskellä).
 */
function buildBase({ scene, world, RAPIER, terrain, road, options }) {
  const B = options.base;
  const fr = frameAt(road, B.at, B.side ?? 1);
  const [cx, cz] = fr.world(0, B.off ?? 26);
  const group = new THREE.Group();
  group.position.set(cx, terrain.heightAt(cx, cz), cz);
  group.rotation.y = fr.yaw;
  scene.add(group);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const toWorld = (x, z) => {
    const c = Math.cos(fr.yaw), sn = Math.sin(fr.yaw);
    return [cx + c * x + sn * z, cz - sn * x + c * z];
  };
  const floor = group.position.y;

  const hull = flatMaterial('#aeb9c3', { roughness: 0.55, metalness: 0.25 });
  const hullDark = flatMaterial('#6f7a84', { roughness: 0.6, metalness: 0.3 });
  const steel = flatMaterial('#8b96a0', { roughness: 0.5, metalness: 0.4 });
  const frost = flatMaterial('#eef7fc', { roughness: 0.35, emissive: '#3a6f9a', emissiveIntensity: 0.15 });
  const ice = flatMaterial('#d8f2ff', { roughness: 0.15, metalness: 0.1, emissive: '#2a8fc8', emissiveIntensity: 0.35 });
  const glass = flatMaterial('#0d1620', { roughness: 0.2, metalness: 0.5 });
  const panelMat = flatMaterial('#1f3f86', { roughness: 0.25, metalness: 0.5, emissive: '#0c1c44', emissiveIntensity: 0.4 });
  const greenLight = flatMaterial('#7dffb0', { emissive: '#2bff7a', emissiveIntensity: 1.6 });

  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  // Jääpuikko (kärki alaspäin)
  const icicleGeo = new THREE.ConeGeometry(0.09, 1, 5).rotateX(Math.PI).translate(0, -0.5, 0);
  const icicles = (n, fn) => {
    for (let k = 0; k < n; k++) {
      const [x, y, z, len] = fn(k);
      const m = add(icicleGeo, ice, x, y, z);
      m.scale.set(1, len, 1);
      m.castShadow = false;
    }
  };
  const r01 = mulberry32(4242);

  // --- Kupolit ----------------------------------------------------------------------------
  const domes = [{ x: -6, z: 2, r: 4.4 }, { x: 5.5, z: 3.5, r: 3.6 }];
  for (const [di, D] of domes.entries()) {
    const base = 1.1;
    // Jalusta ja jalat
    add(new THREE.CylinderGeometry(D.r * 0.98, D.r * 1.02, base, 12), hullDark, D.x, base / 2, D.z);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      add(new THREE.BoxGeometry(0.35, 0.6, 0.35), steel, D.x + Math.cos(a) * D.r * 0.9, 0.2, D.z + Math.sin(a) * D.r * 0.9);
    }
    // Geodeettinen kupoli: ikosaedrin yläpuolisko, kuuraa katolla
    const dome = new THREE.IcosahedronGeometry(D.r, 1);
    const pos = dome.getAttribute('position');
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 0) pos.setY(i, 0);
    dome.computeVertexNormals();
    add(dome, hull, D.x, base, D.z);
    const cap = new THREE.IcosahedronGeometry(D.r * 1.03, 1);
    const cp = cap.getAttribute('position');
    // Alemmat kärkipisteet kupolin pintaan kuuran alareunalle (ei lierihattua)
    const capY = D.r * 0.62, capR = Math.sqrt((D.r * 1.03) ** 2 - capY * capY);
    for (let i = 0; i < cp.count; i++) {
      if (cp.getY(i) >= capY) continue;
      const x = cp.getX(i), z = cp.getZ(i), l = Math.hypot(x, z) || 1;
      cp.setXYZ(i, (x / l) * capR, capY, (z / l) * capR);
    }
    cap.computeVertexNormals();
    add(cap, frost, D.x, base, D.z);
    // Kuusikulmaiset ikkunat (pimeinä), kehykset
    const winA = di === 0 ? [] : [-2.2, -1.2, 2.2];   // isossa kupolissa ei ikkunoita
    for (const a of winA) {
      const el = 0.42;
      const nx = Math.cos(a) * Math.cos(el), ny = Math.sin(el), nz = Math.sin(a) * Math.cos(el);
      const w = add(new THREE.CylinderGeometry(D.r * 0.15, D.r * 0.15, 0.16, 6), glass,
        D.x + nx * D.r * 0.97, base + ny * D.r * 0.97, D.z + nz * D.r * 0.97);
      w.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, ny, nz));
    }
    // Jääpuikot jalustan reunalta
    icicles(14, (k) => {
      const a = (k / 14) * Math.PI * 2 + r01() * 0.2;
      return [D.x + Math.cos(a) * D.r * 1.0, base, D.z + Math.sin(a) * D.r * 1.0, 0.3 + r01() * 0.6];
    });
    addCylinderCollider(world, RAPIER, body, ...[toWorld(D.x, D.z)].map(([x, z]) => [x, floor, z])[0], base + D.r * 0.9, D.r);
  }

  // --- Yhdyskäytävä kupolien välissä -----------------------------------------------------
  const tube = { x0: domes[0].x + domes[0].r * 0.85, x1: domes[1].x - domes[1].r * 0.85, y: 2.2, z: 2.8 };
  const tl = tube.x1 - tube.x0, tx = (tube.x0 + tube.x1) / 2;
  add(new THREE.CylinderGeometry(1.0, 1.0, tl, 10), steel, tx, tube.y, tube.z, 0, 0, Math.PI / 2);
  for (const x of [tube.x0 + 0.2, tube.x1 - 0.2, tx]) add(new THREE.CylinderGeometry(1.18, 1.18, 0.35, 10), hullDark, x, tube.y, tube.z, 0, 0, Math.PI / 2);
  add(new THREE.BoxGeometry(tl * 0.9, 0.12, 1.3), frost, tx, tube.y + 0.98, tube.z);
  icicles(9, (k) => [tube.x0 + 0.4 + (k / 8) * (tl - 0.8), tube.y - 0.95, tube.z + (r01() - 0.5) * 1.2, 0.25 + r01() * 0.45]);
  for (const x of [tube.x0 + 0.6, tube.x1 - 0.6]) add(new THREE.BoxGeometry(0.25, tube.y - 0.9, 0.25), steel, x, (tube.y - 0.9) / 2, tube.z);
  addBoxCollider(world, RAPIER, body, ...toWorldXYZ(tx, tube.y, tube.z), tl / 2, 1.1, 1.1, fr.yaw);

  // --- Ovi ja portaat pienemmässä kupolissa (tien puolella) ------------------------------
  const D2 = domes[1];
  add(new THREE.BoxGeometry(1.4, 2.0, 0.4), hullDark, D2.x, 1.1 + 1.0, D2.z - D2.r * 0.92);
  add(new THREE.BoxGeometry(1.0, 1.6, 0.1), glass, D2.x, 1.1 + 0.9, D2.z - D2.r * 0.92 - 0.22);
  add(new THREE.SphereGeometry(0.12, 6, 4), greenLight, D2.x + 0.9, 1.1 + 2.1, D2.z - D2.r * 0.95);   // merkkivalo
  for (let k = 0; k < 4; k++) add(new THREE.BoxGeometry(1.4, 0.18, 0.55), steel, D2.x, 0.2 + k * 0.27, D2.z - D2.r * 0.95 - 0.55 - (3 - k) * 0.5);
  add(new THREE.BoxGeometry(0.08, 1.3, 2.4), steel, D2.x - 0.72, 0.75, D2.z - D2.r * 0.95 - 1.3, 0.45, 0, 0);
  add(new THREE.BoxGeometry(0.08, 1.3, 2.4), steel, D2.x + 0.72, 0.75, D2.z - D2.r * 0.95 - 1.3, 0.45, 0, 0);

  // --- Antennimasto ja lautasantenni ------------------------------------------------------
  const T = { x: 0.5, z: 10.5, h: 8 };
  const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [a, b] of legs) {
    const m = add(new THREE.BoxGeometry(0.18, T.h, 0.18), steel, T.x + a * 0.75, T.h / 2, T.z + b * 0.75);
    m.rotation.set(-b * 0.07, 0, a * 0.07);
  }
  for (let k = 1; k <= 4; k++) {
    const y = (k / 4.4) * T.h, w = 1.5 - y * 0.09;
    add(new THREE.BoxGeometry(w * 1.05, 0.1, 0.1), steel, T.x, y, T.z - w / 2);
    add(new THREE.BoxGeometry(w * 1.05, 0.1, 0.1), steel, T.x, y, T.z + w / 2);
    add(new THREE.BoxGeometry(0.1, 0.1, w * 1.05), steel, T.x - w / 2, y, T.z);
    add(new THREE.BoxGeometry(0.1, 0.1, w * 1.05), steel, T.x + w / 2, y, T.z);
    add(new THREE.BoxGeometry(0.07, 2.2, 0.07), steel, T.x, y - 0.9, T.z - w / 2, 0, 0, 0.55 * (k % 2 ? 1 : -1));
  }
  // Lautasantenni: pallon kalotti, kovera puoli kohti tietä ja taivasta. Kalotin reunan keskipiste
  // origossa, joten sen voi kääntää ja sijoittaa mastoon suoraan.
  const DR = 2.4, DT = 0.72;
  const dishGeo = new THREE.SphereGeometry(DR, 16, 5, 0, Math.PI * 2, 0, DT).translate(0, -DR * Math.cos(DT), 0);
  const aim = new THREE.Vector3(0.25, 0.6, -0.76).normalize();   // mihin lautanen osoittaa (kovera puoli)
  const dishQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), aim);
  const dishPos = new THREE.Vector3(T.x, T.h + 1.3, T.z);
  const dish = new THREE.Mesh(dishGeo, flatMaterial('#d6dde3', { roughness: 0.45, metalness: 0.2, side: THREE.DoubleSide }));
  dish.position.copy(dishPos);
  dish.quaternion.copy(dishQ);
  dish.castShadow = true;
  group.add(dish);
  // Syöttövarsi ja vastaanotin lautasen edessä
  const armLen = 1.5;
  const arm = add(new THREE.CylinderGeometry(0.06, 0.06, armLen, 5), steel, 0, 0, 0);
  arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), aim);
  arm.position.copy(dishPos).addScaledVector(aim, armLen / 2 - 0.5);
  add(new THREE.SphereGeometry(0.22, 6, 4), steel, 0, 0, 0).position.copy(dishPos).addScaledVector(aim, armLen - 0.45);
  // Kiinnitys mastoon
  add(new THREE.CylinderGeometry(0.15, 0.2, 1.2, 6), steel, T.x, T.h + 0.8, T.z);
  add(new THREE.BoxGeometry(1.2, 0.5, 1.2), hullDark, T.x, T.h + 0.25, T.z);
  // Jääpuikot lautasen reunan alaosasta
  const rimR = DR * Math.sin(DT);
  const rimP = new THREE.Vector3();
  const drips = [];
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    rimP.set(Math.cos(a) * rimR, 0, Math.sin(a) * rimR).applyQuaternion(dishQ).add(dishPos);
    drips.push(rimP.clone());
  }
  drips.sort((p1, p2) => p1.y - p2.y);
  icicles(9, (k) => { const q = drips[k]; return [q.x, q.y, q.z, 0.25 + r01() * 0.45]; });
  addCylinderCollider(world, RAPIER, body, ...[toWorld(T.x, T.z)].map(([x, z]) => [x, floor, z])[0], T.h, 1.0);

  // --- Aurinkopaneelirivi -----------------------------------------------------------------
  for (let k = 0; k < 4; k++) {
    const x = 11.5 + k * 2.5, z = 6 + k * 0.4;
    add(new THREE.BoxGeometry(0.12, 1.3, 0.12), steel, x, 0.65, z + 0.4);
    add(new THREE.BoxGeometry(0.12, 0.8, 0.12), steel, x, 0.4, z - 0.4);
    add(new THREE.BoxGeometry(2.3, 0.08, 1.5), panelMat, x, 1.05, z, -0.5, 0, 0);
    add(new THREE.BoxGeometry(2.4, 0.04, 1.6), steel, x, 1.0, z + 0.02, -0.5, 0, 0);
    if (k % 2 === 0) add(new THREE.BoxGeometry(2.0 * (0.4 + r01() * 0.4), 0.06, 0.7), frost, x - 0.3, 1.25, z + 0.35, -0.5, 0, 0);
  }
  addBoxCollider(world, RAPIER, body, ...toWorldXYZ(15.3, 0.7, 6.6), 5.2, 0.8, 1.0, fr.yaw);

  // --- Rahtikontti ja laatikot -------------------------------------------------------------
  const K = { x: -9, z: -6.5, w: 5.4, h: 2.3, d: 2.4 };
  add(new THREE.BoxGeometry(K.w, K.h, K.d), hullDark, K.x, K.h / 2 - 0.35, K.z, 0, 0.12, 0.04);
  for (let k = 0; k < 9; k++) add(new THREE.BoxGeometry(0.12, K.h * 0.95, K.d + 0.08), steel, K.x - K.w / 2 + 0.3 + k * (K.w - 0.6) / 8, K.h / 2 - 0.35, K.z, 0, 0.12, 0.04);
  add(new THREE.BoxGeometry(K.w * 0.95, 0.15, K.d * 0.9), frost, K.x, K.h - 0.25, K.z, 0, 0.12, 0.04);
  icicles(8, (k) => [K.x - K.w / 2 + 0.4 + (k / 7) * (K.w - 0.8), K.h - 0.4, K.z - K.d / 2 - 0.05 + (k % 2) * (K.d + 0.1), 0.2 + r01() * 0.35]);
  addBoxCollider(world, RAPIER, body, ...toWorldXYZ(K.x, K.h / 2 - 0.35, K.z), K.w / 2, K.h / 2, K.d / 2, fr.yaw + 0.12);
  const crates = [[-2, -5.5, 0.9, 0.3], [-1.1, -6.3, 0.7, -0.4], [-1.6, -5.8, 0.6, 0.9, 0.9], [8.5, -3, 0.8, 0.2], [13, 1.5, 0.7, -0.6]];
  for (const [x, z, sz, ry, y0 = 0] of crates) {
    add(new THREE.BoxGeometry(sz, sz, sz), steel, x, sz / 2 + y0 - 0.05, z, 0, ry, 0);
    add(new THREE.BoxGeometry(sz * 1.02, 0.08, sz * 1.02), frost, x, sz + y0 - 0.03, z, 0, ry, 0);
    addBoxCollider(world, RAPIER, body, ...toWorldXYZ(x, sz / 2 + y0, z), sz / 2, sz / 2, sz / 2, fr.yaw + ry);
  }

  // --- Kinokset ------------------------------------------------------------------------------
  const drift = new THREE.IcosahedronGeometry(1, 1);
  for (const [x, z, sx, sy, sz] of [[-11.5, -6, 2.2, 0.9, 1.8], [-6, -2.8, 3, 0.7, 1.6], [9, 0, 2.5, 0.8, 2], [1, 7.5, 2.4, 0.6, 2], [-12, 4, 2.6, 1.1, 3], [18, 6, 2.2, 0.7, 2.4]]) {
    const m = add(drift, frost, x, 0, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = false;
  }

  function toWorldXYZ(x, y, z) {
    const [wx, wz] = toWorld(x, z);
    return [wx, floor + y, wz];
  }
  return [cx, cz];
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
  if (options.base) {
    const [bx, bz] = buildBase({ scene, world, RAPIER, terrain, road, options });
    taken.push([bx, bz, BASE_R + 4]);   // ei kiviä tukikohdan päälle
  }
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
