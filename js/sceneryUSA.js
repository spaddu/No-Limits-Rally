// Arizonan maisema (USA): punaruskea hiekka, kerroksittain raidoitetut kalliot, pensaat,
// paljon kiviä ja jyrkkiä kalliomuodostelmia. Lisäksi mäntymetsät (Flagstaff, Beaver Valley),
// amerikkalaiset omakotitalot, puusilta kanjonin yli (tracks.js: road.bridges) ja
// kanjonin ylittävä vanha rautatiesilta, jonka alta tie kulkee (scenery.overpass).
//
// scenery-asetukset (tracks.js):
//   forest   { from, to, radius }: mäntymetsä tien varrella välillä from–to (m tien alusta)
//   houses   [{ at, side }]: omakotitalo tien varteen (side 1 = oikealla, -1 = vasemmalla)
//   overpass { at, height }: rautatiesilta tien yllä (height = korkeus tiestä, m)
//   sawmill  { at, side, off }: vanha hylätty saha (off = keskipisteen etäisyys tiestä, m)
//   pines, shrubs, rocks, formations: määrät

import * as THREE from 'three';
import { createNoise2D, mulberry32, smoothstep } from './noise.js';
import {
  UP, slopeAt, flatMaterial, InstanceBatch, addCylinderCollider, addBoxCollider, gableRoofGeometry, scatterRocks,
  treeTinter,
  treeKept, treeBegin, treeEnd,
} from './sceneryKit.js';
import { buildGuardrails } from './guardrails.js';

// Kalliokerrosten värit alhaalta ylös (toistuvat)
const STRATA = ['#9b4a2a', '#a8573a', '#b8663d', '#c47a4c', '#cf8f60', '#bf7448', '#ad5e3b', '#9e5032'].map((c) => new THREE.Color(c));
// Sillan kannen värit (roadMesh-kaistat vasemmalta oikealle)
const WOOD_DECK = ['#6b5138', '#5a4430', '#735840', '#6e543a', '#735840', '#5a4430', '#6b5138'];
const SIDING = ['#a9c3d1', '#e9e4d8', '#d9c9a3', '#9fb39a', '#c9a27e', '#c7cfd6'];

const HOUSE_OFFSET = 17;   // talon keskipiste tien keskilinjasta (m)

/** Talon kehys tien kohdassa: paikallinen u = tien suuntaan, v = poispäin tiestä. */
function houseFrame(road, h) {
  const s = Math.min(road.count - 1, Math.max(0, Math.round(h.at / road.spacing)));
  const side = h.side ?? 1;
  const yaw = Math.atan2(-road.tz[s], road.tx[s]) + (side < 0 ? Math.PI : 0);
  const c = Math.cos(yaw), sn = Math.sin(yaw);
  const ox = road.xs[s], oz = road.zs[s];
  return {
    s, side, yaw, ox, oz, roadH: road.hs[s],
    world: (u, v) => [ox + c * u + sn * v, oz - sn * u + c * v],
    local: (x, z) => { const dx = x - ox, dz = z - oz; return [c * dx - sn * dz, sn * dx + c * dz]; },
  };
}

/** Sahan kehys ja keskipiste (sahan paikallinen x = tien suuntaan, z = poispäin tiestä). */
function millFrame(road, o) {
  const fr = houseFrame(road, o);
  return { ...fr, off: o.off ?? 30 };
}
const MILL_R = 20;   // sahan pihan säde (m)

/** Tasanteet taloille ja sahalle (heightmap.js:n buildHeightfield). */
export function arizonaPads(road, options, naturalHeight) {
  const pads = [];
  if (options.sawmill) {
    const fr = millFrame(road, options.sawmill);
    const [x, z] = fr.world(-2, fr.off + 1);
    let sum = 0, n = 0;
    for (let u = -16; u <= 14; u += 3) for (let v = -12; v <= 12; v += 3) { sum += naturalHeight(...fr.world(u - 2, fr.off + 1 + v)); n++; }
    pads.push({ x, z, r: 17, falloff: 9, h: sum / n * 0.5 + (fr.roadH - 3) * 0.5 });
  }
  return pads.concat((options.houses ?? []).map((h) => {
    const fr = houseFrame(road, h);
    const [x, z] = fr.world(0, HOUSE_OFFSET);
    let sum = 0, n = 0;
    for (let u = -6; u <= 6; u += 2) for (let v = -6; v <= 6; v += 2) { sum += naturalHeight(...fr.world(u, HOUSE_OFFSET + v)); n++; }
    return { x, z, r: 10, falloff: 7, h: sum / n * 0.5 + (fr.roadH + 0.5) * 0.5 };
  }));
}

/** Metsävyöhyke, talot ja sillan kansi. */
export function planArizona(terrain, road, options) {
  // Metsä: karkea ruudukko etäisyydestä tien metsäosuuteen
  const F = options.forest;
  const CC = 8, half = terrain.half, CN = Math.round(terrain.size / CC) + 1;
  let forestGrid = null;
  if (F) {
    forestGrid = new Float32Array(CN * CN).fill(1e9);
    const s0 = Math.max(0, Math.round(F.from / road.spacing)), s1 = Math.min(road.count - 1, Math.round(F.to / road.spacing));
    for (let i = 0; i < CN; i++) {
      for (let j = 0; j < CN; j++) {
        const x = -half + j * CC, z = -half + i * CC;
        let best = 1e9, other = 1e9;
        for (let s = 0; s < road.count; s += 3) {
          const d = (road.xs[s] - x) ** 2 + (road.zs[s] - z) ** 2;
          if (s >= s0 && s <= s1) best = Math.min(best, d); else other = Math.min(other, d);
        }
        // Metsää vain metsäosuuden puolella: lähempänä muuta tietä (esim. kanjonia) metsä loppuu
        best = Math.sqrt(best); other = Math.sqrt(other);
        forestGrid[i * CN + j] = best + Math.max(0, best - other + 15) * 3;
      }
    }
  }
  const edge = createNoise2D(919);
  const forestAt = forestGrid
    ? (x, z) => {
      const gx = Math.min(Math.max((x + half) / CC, 0), CN - 1.001), gz = Math.min(Math.max((z + half) / CC, 0), CN - 1.001);
      const j = Math.floor(gx), i = Math.floor(gz), u = gx - j, v = gz - i;
      const d = (forestGrid[i * CN + j] * (1 - u) + forestGrid[i * CN + j + 1] * u) * (1 - v)
        + (forestGrid[(i + 1) * CN + j] * (1 - u) + forestGrid[(i + 1) * CN + j + 1] * u) * v;
      const R = F.radius ?? 110;
      return smoothstep(R, R * 0.6, d + edge(x * 0.02, z * 0.02) * 25);
    }
    : () => 0;

  const houses = (options.houses ?? []).map((h) => houseFrame(road, h));
  const mill = options.sawmill ? millFrame(road, options.sawmill) : null;
  const yardNoise = createNoise2D(4242);
  /** Pihan ja ajotien kohta: 3 = sahan piha, 2 = sorapiha/ajotie, 1 = pihanurmi. */
  const yardAt = (x, z) => {
    if (mill) {
      const [u, v] = mill.local(x, z);
      if (Math.abs(u - 3) < 2.2 + yardNoise(x * 0.2, z * 0.2) * 0.4 && v > 0 && v < mill.off) return 2;   // ajoura
      if (Math.hypot(u + 2, v - mill.off - 1) < MILL_R - 2 + yardNoise(x * 0.06, z * 0.06) * 4) return 3;
    }
    for (const fr of houses) {
      const [u, v] = fr.local(x, z);
      if (Math.abs(u - 5.5) < 1.8 && v > 0 && v < HOUSE_OFFSET) return 2;   // ajotie autotallille
      if (Math.hypot(u, v - HOUSE_OFFSET) < 12) return 1;
    }
    return 0;
  };
  const roadAlt = road.bridges.map((b) => ({ from: b.s0, to: b.s1, palette: WOOD_DECK }));
  return { forestAt, houses, mill, yardAt, roadAlt: roadAlt.length ? roadAlt : null };
}

export function arizonaColorFn(layout) {
  const patch = createNoise2D(1777);
  const strataNoise = createNoise2D(1778);
  const scrub = createNoise2D(1779);
  const cSandA = new THREE.Color('#c27c4e');
  const cSandB = new THREE.Color('#b26a42');
  const cSandLight = new THREE.Color('#d39a6a');
  const cScrub = new THREE.Color('#8f8a5a');
  const cForestA = new THREE.Color('#7a6a42');
  const cForestB = new THREE.Color('#6d7440');
  const cWorn = new THREE.Color('#b77a50');
  const cVerge = new THREE.Color('#a86a45');
  const cYard = new THREE.Color('#8f9150');
  const cGravel = new THREE.Color('#b09a80');
  const cMillYard = new THREE.Color('#9a7d5c');
  const tmp = new THREE.Color();
  return (col, t) => {
    const n = patch(t.x * 0.025, t.z * 0.025) * 0.5 + 0.5;
    col.copy(cSandA).lerp(cSandB, n).lerp(cSandLight, smoothstep(0.75, 1, n) * 0.5);
    // Jyrkät kohdat: kalliokerrokset korkeuden mukaan
    const steep = smoothstep(0.9, 0.66, t.slope);
    if (steep > 0) {
      const band = Math.floor((t.h + strataNoise(t.x * 0.012, t.z * 0.012) * 2.5) / 2.4);
      col.lerp(STRATA[((band % STRATA.length) + STRATA.length) % STRATA.length], steep);
    }
    // Pensaikkoa tasaisilla kohdilla
    col.lerp(cScrub, smoothstep(0.35, 0.85, scrub(t.x * 0.045, t.z * 0.045)) * 0.35 * smoothstep(0.86, 0.95, t.slope));
    // Mäntymetsän pohja
    const f = layout.forestAt(t.x, t.z);
    if (f > 0) col.lerp(tmp.copy(cForestA).lerp(cForestB, n), f * 0.85 * smoothstep(0.72, 0.86, t.slope));
    // Talojen pihat
    const y = layout.yardAt(t.x, t.z);
    if (y === 3) col.lerp(cMillYard, 0.8);
    else if (y === 2) col.copy(cGravel);
    else if (y === 1) col.lerp(cYard, 0.55);
    // Tien reuna
    col.lerp(cWorn, smoothstep(t.flat + 4, t.flat + 1, t.rd) * 0.6);
    col.lerp(cVerge, smoothstep(t.flat + 0.8, t.flat - 0.4, t.rd));
    col.multiplyScalar(0.93 + t.rand() * 0.12);
  };
}

/** Laatikko-törmäysmuoto täydellä kierrolla (q = THREE.Quaternion). */
function addOrientedBox(world, RAPIER, body, p, q, hx, hy, hz) {
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(p.x, p.y, p.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    body,
  );
}

export function buildArizona({ scene, world, RAPIER, terrain, road, layout, rand, options = {} }) {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const flat = road.halfWidth + road.shoulder;
  const limit = terrain.half * 0.8;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const col = new THREE.Color();
  const taken = [];   // [x, z, säde]: talot ja kalliomuodostelmat
  const free = (x, z, r) => !taken.some(([tx, tz, tr]) => Math.hypot(tx - x, tz - z) < tr + r);
  for (const fr of layout.houses) taken.push([...fr.world(0, HOUSE_OFFSET), 14]);
  if (layout.mill) {
    const mf = layout.mill;
    taken.push([...mf.world(-2, mf.off + 1), MILL_R]);
    for (let v = 0; v < mf.off; v += 3) taken.push([...mf.world(3, v), 2.5]);
  }

  // --- Kalliomuodostelmat: mesat, pylväät ja hoodoot ------------------------------------
  const nForm = options.formations ?? 16;
  for (let attempt = 0, placed = 0; attempt < 600 && placed < nForm; attempt++) {
    const x = (rand() * 2 - 1) * limit * 0.95, z = (rand() * 2 - 1) * limit * 0.95;
    const butte = rand() < 0.4;
    const r0 = butte ? 7 + rand() * 7 : 2 + rand() * 2.5;
    if (terrain.roadDistanceAt(x, z) < r0 + 22 || layout.forestAt(x, z) > 0.15 || !free(x, z, r0 + 6)) continue;
    let lo = Infinity;
    for (let a = 0; a < 6.28; a += 1.05) lo = Math.min(lo, terrain.heightAt(x + Math.cos(a) * r0, z + Math.sin(a) * r0));
    const g = new THREE.Group();
    g.position.set(x, lo - 1, z);
    g.rotation.y = rand() * 6.28;
    const H = butte ? 10 + rand() * 10 : 9 + rand() * 9;
    const tiers = butte ? 3 : 4 + Math.floor(rand() * 2);
    let y = 0, r = r0;
    for (let k = 0; k < tiers; k++) {
      const h = (H / tiers) * (0.8 + rand() * 0.4);
      const rTop = butte ? r * (0.88 + rand() * 0.08) : r * (0.75 + rand() * 0.2);
      const geo = new THREE.CylinderGeometry(rTop, r, h, butte ? 9 : 7).translate(0, h / 2, 0);
      const mesh = new THREE.Mesh(geo, flatMaterial(STRATA[(k * 2 + Math.floor(rand() * 2)) % STRATA.length].getStyle()));
      mesh.position.y = y;
      mesh.rotation.y = rand() * 6.28;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
      y += h;
      r = rTop;
    }
    if (!butte) {   // hoodoon kivihattu
      const cap = new THREE.Mesh(new THREE.DodecahedronGeometry(r * 1.7, 0).scale(1, 0.45, 1), flatMaterial('#7b3a22'));
      cap.position.y = y + r * 0.3;
      cap.castShadow = true;
      g.add(cap);
    }
    scene.add(g);
    addCylinderCollider(world, RAPIER, body, x, lo - 1, z, y + 1, r0 * 0.95);
    taken.push([x, z, r0 + 2]);
    placed++;
  }

  // --- Männyt metsävyöhykkeelle -------------------------------------------------------------
  if (options.forest) {
    const trunk = new InstanceBatch(new THREE.CylinderGeometry(0.16, 0.26, 1, 6).translate(0, 0.5, 0), flatMaterial('#6e4630'), { tag: 'tree' });
    const crownA = new InstanceBatch(new THREE.ConeGeometry(1.7, 3.6, 7).translate(0, 1.8, 0), flatMaterial('#ffffff'), { tag: 'tree' });
    const crownB = new InstanceBatch(new THREE.ConeGeometry(1.2, 2.8, 7).translate(0, 1.4, 0), flatMaterial('#ffffff'), { tag: 'tree' });
    const greens = ['#3f5f2e', '#4a6b33', '#365428', '#527338'].map((c) => new THREE.Color(c));
    const tint = treeTinter(914, options.treeTint ?? 1);   // puiden sävyvaihtelu
    const colLow = new THREE.Color();                        // alempi latva hieman tummempi
    const nPines = options.pines ?? 1800;
    for (let attempt = 0, placed = 0; attempt < nPines * 12 && placed < nPines; attempt++) {
      const x = (rand() * 2 - 1) * limit, z = (rand() * 2 - 1) * limit;
      const f = layout.forestAt(x, z);
      if (f <= 0.05 || rand() > f) continue;
      const rd = terrain.roadDistanceAt(x, z);
      if (rd < flat + 3.5 || slopeAt(terrain, x, z) > 0.55 || !free(x, z, 1.5)) continue;
      if (rd < 40 && rand() < 0.1) continue;
      treeBegin(x, z);   // Low: osa puista jätetään pois (sceneryKit.js)
      const H = 7 + rand() * 6, sc = 0.8 + rand() * 0.5;
      const y = terrain.heightAt(x, z) - 0.15;
      const yaw = rand() * 6.28;
      q.setFromAxisAngle(UP, yaw);
      m.compose(p.set(x, y, z), q, s.set(sc, H * 0.45 + 3.2 * sc, sc));   // runko latvan sisään asti
      trunk.add(m);
      tint(col.copy(greens[Math.floor(rand() * greens.length)]).multiplyScalar(0.9 + rand() * 0.2), x, z);
      colLow.copy(col).multiplyScalar(1 - 0.12 * Math.min(options.treeTint ?? 1, 1));
      m.compose(p.set(x, y + H * 0.45, z), q, s.set(sc, sc * 1.1, sc));
      crownA.add(m, colLow);
      m.compose(p.set(x, y + H * 0.45 + 2.4 * sc, z), q, s.set(sc, sc * 1.1, sc));
      crownB.add(m, col);
      addCylinderCollider(world, RAPIER, body, x, y, z, H, 0.3 * sc);
      treeEnd();
      placed++;
    }
    trunk.build(scene);
    crownA.build(scene);
    crownB.build(scene);
  }

  // --- Pensaat (salvia ja kataja) ---------------------------------------------------------
  {
    const shrubs = new InstanceBatch(new THREE.IcosahedronGeometry(1, 0), flatMaterial('#ffffff'));
    const sage = ['#8a8f62', '#7a8457', '#9a9468', '#6f7a4a', '#5f6e42'].map((c) => new THREE.Color(c));
    const n = options.shrubs ?? 1500;
    for (let attempt = 0, placed = 0; attempt < n * 6 && placed < n; attempt++) {
      const x = (rand() * 2 - 1) * limit, z = (rand() * 2 - 1) * limit;
      if (terrain.roadDistanceAt(x, z) < flat + 1.5 || slopeAt(terrain, x, z) > 0.5 || !free(x, z, 1)) continue;
      if (layout.forestAt(x, z) > 0.6 && rand() < 0.6) continue;
      const sc = 0.45 + rand() * 0.9;
      m.compose(p.set(x, terrain.heightAt(x, z) + sc * 0.15, z), q.setFromAxisAngle(UP, rand() * 6.28), s.set(sc * 1.2, sc * 0.75, sc));
      shrubs.add(m, col.copy(sage[Math.floor(rand() * sage.length)]).multiplyScalar(0.85 + rand() * 0.3));
      placed++;
    }
    shrubs.build(scene);
  }

  // --- Kiviä paljon ----------------------------------------------------------------------
  const rockColors = ['#9b4a2a', '#b5643a', '#8a3f25', '#a65535', '#7d5a48'].map((c) => new THREE.Color(c));
  scatterRocks(scene, world, RAPIER, body, terrain, rand, {
    count: options.rocks ?? 520, clear: flat + 2, limit, sizeMax: 2.4,
    skip: (x, z) => !free(x, z, 2),
    colorFn: (r) => col.copy(rockColors[Math.floor(r() * rockColors.length)]).multiplyScalar(0.85 + r() * 0.3).clone(),
  });

  for (const fr of layout.houses) buildHouse({ scene, world, RAPIER, terrain, road, fr, rand, body });
  if (layout.mill) buildSawmill({ scene, world, RAPIER, terrain, fr: layout.mill, body });
  for (const b of road.bridges) buildDeckBridge({ scene, world, RAPIER, terrain, road, b, body });
  if (options.overpass) buildOverpass({ scene, world, RAPIER, terrain, road, o: options.overpass, body, rand });
  if (options.guardrails) layout.guardrails = buildGuardrails({ scene, world, RAPIER, terrain, road, options: options.guardrails });
}

// --- Amerikkalainen omakotitalo: lautaverhous, kuisti, autotalli ja postilaatikko -----------
function buildHouse({ scene, world, RAPIER, terrain, road, fr, rand, body }) {
  const H = (u, v) => terrain.heightAt(...fr.world(u, v));
  const mats = {};
  const M = (c) => (mats[c] ??= flatMaterial(c));
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const group = (u, v, y, rot = 0) => {
    const g = new THREE.Group();
    const [x, z] = fr.world(u, v);
    g.position.set(x, y, z);
    g.rotation.y = fr.yaw + rot;
    scene.add(g);
    return (geo, color, px, py, pz) => {
      const mesh = new THREE.Mesh(geo, M(color));
      mesh.position.set(px, py, pz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };
  };
  const ground = (u, v, w, d) => {
    let lo = Infinity, hi = -Infinity;
    for (const [a, b] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [0, 0]]) {
      const h = H(u + a, v + b); lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    return [lo, hi];
  };
  const collider = (u, v, y0, y1, hw, hd) => {
    const [x, z] = fr.world(u, v);
    addBoxCollider(world, RAPIER, body, x, (y0 + y1) / 2, z, hw, (y1 - y0) / 2, hd, fr.yaw);
  };

  const siding = SIDING[Math.floor(rand() * SIDING.length)];
  const trim = '#f4f1ea', roof = rand() < 0.5 ? '#5b5751' : '#6b4f3f', glass = '#2a333b';
  const door = ['#7a2f26', '#2f4a6a', '#3d5a3a'][Math.floor(rand() * 3)];
  const L = 10, D = 8, wallH = 3.0;
  const u0 = -2, v0 = HOUSE_OFFSET;
  const [lo, hi] = ground(u0, v0, L + 8, D + 4);
  const floor = hi + 0.45;
  const add = group(u0, v0, floor);

  add(box(L + 0.2, floor - lo + 0.2, D + 0.2), '#9a958c', 0, -(floor - lo) / 2 + 0.05, 0);   // perustus
  add(box(L, wallH, D), siding, 0, wallH / 2, 0);
  const sidingLine = '#' + new THREE.Color(siding).multiplyScalar(0.82).getHexString();   // lautaverhouksen saumat
  for (let y = 0.35; y < wallH; y += 0.3) add(box(L + 0.03, 0.035, D + 0.03), sidingLine, 0, y, 0);
  for (const [cx, cz] of [[L / 2, D / 2], [-L / 2, D / 2], [L / 2, -D / 2], [-L / 2, -D / 2]]) add(box(0.2, wallH, 0.2), trim, cx, wallH / 2, cz);
  add(gableRoofGeometry(L, 2.0, D, 0.45), roof, 0, wallH + 1.0, 0);
  add(box(0.9, 2.4, 0.9), '#8a7f72', -L / 2 + 1.2, wallH + 1.2, 1.4);   // kivinen savupiippu
  // Ikkunat ja ikkunaluukut etuseinällä (kohti tietä, -z) ja takana
  const win = (x, y, z, nz) => {
    add(box(1.2, 1.4, 0.06), trim, x, y, z + nz * 0.03);
    add(box(0.95, 1.15, 0.05), glass, x, y, z + nz * 0.06);
    for (const sx of [-1, 1]) add(box(0.35, 1.4, 0.06), '#2b2f33', x + sx * 0.82, y, z + nz * 0.03);
  };
  for (const wx of [-3.4, -1.4, 2.8]) win(wx, 1.6, -D / 2, -1);
  for (const wx of [-3, 0, 3]) win(wx, 1.6, D / 2, 1);
  add(box(1.0, 2.1, 0.08), door, 0.7, 1.05, -D / 2 - 0.04);
  add(box(1.3, 0.12, 0.1), trim, 0.7, 2.18, -D / 2 - 0.05);
  // Kuisti: lattia, pylväät, katto ja portaat
  const pw = 5, pd = 2.2;
  add(box(pw, 0.2, pd), '#8b7a62', 0.2, -0.1, -D / 2 - pd / 2);
  for (const px of [-pw / 2 + 0.3, 0, pw / 2 - 0.3]) add(box(0.16, 2.5, 0.16), trim, 0.2 + px, 1.25, -D / 2 - pd + 0.15);
  const pr = add(box(pw + 0.4, 0.14, pd + 0.4), roof, 0.2, 2.6, -D / 2 - pd / 2);
  pr.rotation.x = -0.12;
  const step = Math.max(0.25, floor - H(u0 + 0.2, v0 - D / 2 - pd - 0.6));
  add(box(1.6, step, 0.9), '#9a958c', 0.2, -step / 2, -D / 2 - pd - 0.45);
  // Autotalli kyljessä (ajotien päässä) ja autotallin ovi
  const gx = L / 2 + 3, gw = 6, gd = 7, gh = 2.7;
  add(box(gw, gh, gd), siding, gx, gh / 2, 0.3);
  add(gableRoofGeometry(gw, 1.3, gd, 0.35), roof, gx, gh + 0.65, 0.3);
  add(box(gw - 1.2, 2.2, 0.08), '#f1efe9', gx, 1.1, 0.3 - gd / 2 - 0.04);
  for (let y = 0.55; y < 2.2; y += 0.55) add(box(gw - 1.25, 0.04, 0.1), '#c9c6bf', gx, y, 0.3 - gd / 2 - 0.06);
  add(box(gw, floor - lo + 0.2, gd), '#9a958c', gx, -(floor - lo) / 2 + 0.05, 0.3);
  collider(u0, v0, lo, floor + wallH, L / 2, D / 2);
  collider(u0 + gx, v0 + 0.3, lo, floor + gh, gw / 2, gd / 2);
  // Postilaatikko tien vieressä ajotien suulla
  const flat = road.halfWidth + road.shoulder;
  const mbV = flat + 1.2, mbU = 3.6;
  const mby = H(mbU, mbV);
  const mb = group(mbU, mbV, mby);
  mb(box(0.12, 1.1, 0.12), '#6e4b32', 0, 0.55, 0);
  mb(new THREE.CylinderGeometry(0.2, 0.2, 0.5, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), '#3b3f45', 0, 1.15, 0);
  mb(box(0.4, 0.22, 0.5), '#3b3f45', 0, 1.06, 0);
  mb(box(0.05, 0.25, 0.08), '#c23b2b', 0.22, 1.25, 0.1);
}

// --- Vanha hylätty saha (Flagstaffin seudun mäntymetsien sahat) ----------------------------
// Avoin sahahalli ruosteisella peltikatolla (osa pelleistä puuttuu), sisällä vannesahan
// pyörösaha ja tukkivaunun kiskot, ruosteinen "wigwam"-purunpolttouuni kuljettimineen,
// tukkipinot, lautapinot, toimistokoppi, purukasa ja vanha romuttunut tukkirekka.
function buildSawmill({ scene, world, RAPIER, terrain, fr, body }) {
  const rnd = mulberry32(fr.s * 7 + 13);
  const off = fr.off;
  const G = (x, z) => terrain.heightAt(...fr.world(x, off + z));   // maan korkeus sahan koordinaateissa
  const g = new THREE.Group();
  const [cx, cz] = fr.world(0, off);
  g.position.set(cx, 0, cz);
  g.rotation.y = fr.yaw;
  scene.add(g);
  const mats = {};
  const M = (c) => (mats[c] ??= flatMaterial(c));
  const add = (geo, color, x, y, z, ry = 0, rx = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, M(color));
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz, 'YXZ');
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const pick = (arr) => arr[(rnd() * arr.length) | 0];
  const lowHigh = (x, z, w, d) => {
    let lo = Infinity, hi = -Infinity;
    for (let a = -0.5; a <= 0.5; a += 0.25) for (let b = -0.5; b <= 0.5; b += 0.25) {
      const h = G(x + a * w, z + b * d); lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    return [lo, hi];
  };
  const collider = (x, z, y0, y1, hx, hz, rot = 0) => {
    const [wx, wz] = fr.world(x, off + z);
    addBoxCollider(world, RAPIER, body, wx, (y0 + y1) / 2, wz, hx, (y1 - y0) / 2, hz, fr.yaw + rot);
  };
  /** Palkki paikallisesta pisteestä a pisteeseen b (THREE.Vector3), poikkileikkaus w × h. */
  const X = new THREE.Vector3(1, 0, 0);
  const beam = (a, b, w, h, color) => {
    const d = new THREE.Vector3().subVectors(b, a);
    const mesh = add(box(d.length(), h, w), color, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    mesh.quaternion.setFromUnitVectors(X, d.normalize());
    return mesh;
  };
  const RUST = ['#8b4a2b', '#7a4128', '#96603a', '#7d5236', '#6f6458', '#84553a'];
  const OLDWOOD = ['#7b6a58', '#6c5c4b', '#857261', '#73614f', '#5f5243'];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // --- Sahahalli: 18 × 10 m, avoin etuseinä, ruosteinen harjakatto -----------------------
  const SX = -2, SZ = 3, SL = 18, SD = 10, eave = 4.8, rise = 1.9;
  const [slo, shi] = lowHigh(SX, SZ, SL, SD);
  const floor = shi + 0.1;
  add(box(SL + 0.6, floor - slo + 0.4, SD + 0.6), '#8f8a80', SX, (floor + slo - 0.4) / 2, SZ);   // betonilaatta
  for (let i = 0; i <= 4; i++) {
    const x = SX - SL / 2 + (SL / 4) * i;
    for (const sz of [-1, 1]) {
      const z = SZ + sz * SD / 2;
      add(box(0.3, eave, 0.3), '#5a4632', x, floor + eave / 2, z);
      collider(x, z, floor - 0.5, floor + eave, 0.18, 0.18);
    }
    // Kattotuoli: vaakapalkki ja lappeet
    beam(V(x, floor + eave, SZ - SD / 2), V(x, floor + eave, SZ + SD / 2), 0.2, 0.25, '#4f3d2b');
    beam(V(x, floor + eave, SZ - SD / 2), V(x, floor + eave + rise, SZ), 0.18, 0.22, '#4f3d2b');
    beam(V(x, floor + eave, SZ + SD / 2), V(x, floor + eave + rise, SZ), 0.18, 0.22, '#4f3d2b');
  }
  for (const sz of [-1, 1]) beam(V(SX - SL / 2, floor + eave, SZ + sz * SD / 2), V(SX + SL / 2, floor + eave, SZ + sz * SD / 2), 0.22, 0.3, '#4f3d2b');
  // Peltilevyt (1 m leveitä), osa puuttuu ja osa on vinossa
  const slopeLen = Math.hypot(SD / 2 + 0.6, rise + 0.2);
  const tilt = Math.atan2(rise + 0.2, SD / 2 + 0.6);
  for (const sz of [-1, 1]) {
    for (let x = SX - SL / 2 - 0.4; x < SX + SL / 2 + 0.4; x += 0.95) {
      const r = rnd();
      if (r < 0.13) continue;   // reikä katossa
      const loose = r > 0.93 ? (rnd() - 0.5) * 0.25 : 0;
      add(box(1.0, 0.05, slopeLen), pick(RUST), x + 0.47, floor + eave + rise / 2 + 0.1, SZ + sz * (SD / 4 + 0.15), loose, sz * tilt, 0);
    }
  }
  // Takaseinä ja vasen pääty pystylaudoista; osa laudoista puuttuu tai on katkennut
  const planks = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0), ry = -Math.atan2(z1 - z0, x1 - x0);
    for (let t = 0.15; t < len; t += 0.32) {
      const r = rnd();
      if (r < 0.16) continue;
      const h = r < 0.3 ? eave * (0.3 + rnd() * 0.5) : eave;
      const x = x0 + (x1 - x0) * t / len, z = z0 + (z1 - z0) * t / len;
      add(box(0.3, h, 0.05), pick(OLDWOOD), x, floor + h / 2, z, ry);
    }
  };
  planks(SX - SL / 2, SZ + SD / 2, SX + SL / 2, SZ + SD / 2);
  planks(SX - SL / 2, SZ - SD / 2, SX - SL / 2, SZ + SD / 2);
  collider(SX, SZ + SD / 2, floor - 0.5, floor + eave, SL / 2, 0.15);
  collider(SX - SL / 2, SZ, floor - 0.5, floor + eave, 0.15, SD / 2);
  // Sisällä: tukkivaunun kiskot, vaunu ja tukki, sahan runko ja ruosteinen pyörösaha
  for (const rz of [SZ - 0.6, SZ + 0.6]) add(box(SL - 2, 0.12, 0.12), '#4a4440', SX, floor + 0.06, rz);
  add(box(3.2, 0.5, 1.6), '#5b4a3a', SX - 4, floor + 0.45, SZ);
  add(new THREE.CylinderGeometry(0.45, 0.5, 5.5, 9).rotateZ(Math.PI / 2), '#7d6a55', SX - 4, floor + 1.15, SZ);
  add(box(1.6, 2.4, 1.0), '#3d3a36', SX + 2.5, floor + 1.2, SZ + 1.4);
  add(new THREE.CylinderGeometry(1.2, 1.2, 0.06, 24).rotateX(Math.PI / 2), '#7a5a48', SX + 2.5, floor + 1.45, SZ + 0.75);
  add(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 8).rotateX(Math.PI / 2), '#2f2c29', SX + 2.5, floor + 1.45, SZ + 0.75);
  collider(SX + 2.5, SZ + 1.2, floor, floor + 2.4, 0.8, 0.7);

  // --- Wigwam-polttouuni: ruosteinen kartio, verkkokupu ja ovi; kuljetin hallista ----------
  const BX = 13, BZ = 6, BR = 4.2, BH = 11.5;
  const by = Math.min(G(BX, BZ), floor) - 0.2;
  add(new THREE.CylinderGeometry(BR + 0.4, BR + 0.6, 0.8, 18), '#8f8a80', BX, by + 0.2, BZ);   // betonirengas
  add(new THREE.CylinderGeometry(1.35, BR, BH, 18), '#8a4a2c', BX, by + 0.6 + BH / 2, BZ);
  for (const t of [0.22, 0.47, 0.72]) {
    const r = BR + (1.35 - BR) * t;
    add(new THREE.CylinderGeometry(r + 0.04 - 0.03, r + 0.04, 0.18, 18), '#5e3320', BX, by + 0.6 + BH * t, BZ);
  }
  add(new THREE.SphereGeometry(1.55, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#3b3632', BX, by + 0.6 + BH, BZ);
  add(box(1.3, 1.9, 0.3), '#2a2420', BX - 0.3, by + 1.6, BZ - BR + 0.2, 0.1);
  addCylinderCollider(world, RAPIER, body, ...(() => { const [x, z] = fr.world(BX, off + BZ); return [x, by, z]; })(), BH, BR - 0.4);
  // Kuljetin: kalteva kouru hallin päädystä uunin kylkeen, kaksi tukijalkaa
  const c0 = V(SX + SL / 2 - 1, floor + 2.2, SZ + 2), c1 = V(BX - 1.9, by + BH * 0.8, BZ - 0.3);
  beam(c0, c1, 0.9, 0.5, '#6f4a33');
  beam(c0.clone().setY(c0.y + 0.4), c1.clone().setY(c1.y + 0.4), 0.06, 0.06, '#4a4440').position.z += 0.42;
  for (const t of [0.35, 0.7]) {
    const p = c0.clone().lerp(c1, t);
    const gy = G(p.x, p.z);
    add(box(0.2, p.y - gy, 0.2), '#5a4632', p.x, (p.y + gy) / 2, p.z - 0.3);
    add(box(0.2, p.y - gy, 0.2), '#5a4632', p.x, (p.y + gy) / 2, p.z + 0.3);
    collider(p.x, p.z, gy, p.y, 0.15, 0.4);
  }
  // Purukasa uunin takana
  add(new THREE.ConeGeometry(4.5, 1.8, 10).scale(1, 1, 0.8), '#b49468', 3, G(3, 12) + 0.6, 12.5, rnd());

  // --- Tukkipinot (kolmiopinot) ja muutama irrallinen tukki -----------------------------
  const logGeo = new THREE.CylinderGeometry(1, 1, 1, 8).rotateX(Math.PI / 2);
  const logs = new InstanceBatch(logGeo, flatMaterial('#ffffff'));
  const logCols = ['#7d6a55', '#6f5d4a', '#8a7660', '#75624c'].map((c) => new THREE.Color(c));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), lc = new THREE.Color();
  const local = (x, y, z) => { const [wx, wz] = fr.world(x, off + z); return p.set(wx, y, wz); };
  const logAt = (x, y, z, r, len, yaw) => {
    q.setFromAxisAngle(UP, fr.yaw + yaw);
    m.compose(local(x, y, z), q, sc.set(r, r, len));
    logs.add(m, lc.copy(pick(logCols)).multiplyScalar(0.9 + rnd() * 0.2));
  };
  for (const [px, pz, rows] of [[-16.5, -1, 4], [-16.5, 6.5, 3]]) {
    const [lo] = lowHigh(px, pz, 5, 7);
    const r = 0.42, len = 7;
    for (let row = 0; row < rows; row++) {
      for (let i = 0; i < rows - row + 1; i++) {
        const x = px - (rows - row) * r + i * 2 * r + (rnd() - 0.5) * 0.05;
        logAt(x, lo + r + row * r * 1.75, pz + (rnd() - 0.5) * 0.6, r * (0.9 + rnd() * 0.2), len, (rnd() - 0.5) * 0.05);
      }
    }
    collider(px, pz, lo - 0.5, lo + rows * r * 1.75 + 0.2, (rows + 1) * r, len / 2);
  }
  for (let i = 0; i < 5; i++) {
    const x = -12 + rnd() * 5, z = -5 + rnd() * 16, r = 0.35 + rnd() * 0.15;
    logAt(x, G(x, z) + r * 0.8, z, r, 4 + rnd() * 3, rnd() * 3);
  }

  // --- Lautapinot välipuineen --------------------------------------------------------------
  for (const [lx, lz, ry] of [[-6, -6.5, 0.05], [-1, -6.8, -0.08], [-3.5, -10, 0.3]]) {
    const [lo] = lowHigh(lx, lz, 4.5, 1.5);
    let y = lo;
    const layers = 3 + ((rnd() * 3) | 0);
    for (let k = 0; k < layers; k++) {
      add(box(4.2, 0.28, 1.4), pick(OLDWOOD), lx, y + 0.14, lz, ry + (rnd() - 0.5) * 0.04);
      y += 0.28;
      for (const sx of [-1.6, 0, 1.6]) add(box(0.08, 0.08, 1.45), '#4b3f33', lx + sx * Math.cos(ry), y + 0.04, lz - sx * Math.sin(ry), ry);
      y += 0.08;
    }
    collider(lx, lz, lo - 0.3, y, 2.1, 0.7, ry);
  }

  // --- Toimistokoppi: pulpettikatto, rikkinäinen ikkuna, raollaan oleva ovi -----------------
  {
    const KX = -15, KZ = -10.5, KW = 4.5, KD = 3.5;
    const [lo, hi] = lowHigh(KX, KZ, KW, KD);
    const fl = hi + 0.3;
    add(box(KW, fl - lo + 0.1, KD), '#6a6258', KX, (fl + lo) / 2, KZ);
    add(box(KW, 2.6, KD), '#7d6b57', KX, fl + 1.3, KZ);
    for (let y = 0.3; y < 2.6; y += 0.28) add(box(KW + 0.03, 0.03, KD + 0.03), '#62533f', KX, fl + y, KZ);
    add(box(KW + 0.6, 0.1, KD + 0.8), '#7a4128', KX, fl + 2.85, KZ, 0, 0.12);
    add(box(1.3, 1.0, 0.06), '#1f2326', KX - 0.8, fl + 1.5, KZ - KD / 2 - 0.02);
    add(box(0.6, 0.5, 0.07), '#2f3a40', KX - 1.1, fl + 1.25, KZ - KD / 2 - 0.04, 0, 0, 0.5);   // lasinsiru
    add(box(0.9, 2.0, 0.06), '#5b4a3a', KX + 1.45, fl + 1.0, KZ - KD / 2 - 0.35, 0.9);         // ovi raollaan
    add(box(0.9, 1.0, 0.08), '#c8bfa8', KX, fl + 3.25, KZ - KD / 2 - 0.15);                    // haalistunut kyltti
    add(box(0.75, 0.12, 0.09), '#8a3a2a', KX, fl + 3.4, KZ - KD / 2 - 0.2);
    for (const sx of [-0.35, 0.35]) add(box(0.08, 0.9, 0.08), '#4f3d2b', KX + sx, fl + 2.85, KZ - KD / 2 - 0.12);
    collider(KX, KZ, lo - 0.3, fl + 2.7, KW / 2, KD / 2);
  }

  // --- Vanha tukkirekka: haalistunut ohjaamo, ruosteinen lava ja litteät renkaat ------------
  {
    const TX = 7, TZ = -8, ry = 0.25;
    const ty = Math.max(G(TX - 2.5, TZ), G(TX + 2.5, TZ), G(TX, TZ)) - 0.15;   // vajonnut hieman
    const tg = new THREE.Group();
    tg.position.set(TX, ty, TZ);
    tg.rotation.set(0.0, ry, 0.04);
    g.add(tg);
    const t = (geo, color, x, y, z, rx = 0, rz = 0) => {
      const mesh = new THREE.Mesh(geo, M(color));
      mesh.position.set(x, y, z); mesh.rotation.set(rx, 0, rz); mesh.castShadow = true; mesh.receiveShadow = true;
      tg.add(mesh);
    };
    t(box(7.0, 0.3, 1.0), '#3a302a', 0, 0.75, 0);                       // runko
    t(box(1.9, 1.5, 2.1), '#5f8178', -2.6, 1.85, 0);                     // ohjaamo
    t(box(1.3, 0.7, 1.9), '#1d2225', -3.0, 2.15, 0);                     // tuulilasi / ikkunat
    t(box(1.6, 1.1, 1.8), '#7e3d23', -4.25, 1.4, 0);                     // konepelti (ruosteinen)
    t(box(0.15, 0.8, 1.7), '#2a2622', -5.08, 1.3, 0);                    // säleikkö
    t(box(4.6, 0.15, 2.3), '#6e4a30', 1.2, 1.0, 0);                      // lava
    for (const sx of [-0.8, 1.2, 3.2]) for (const sz of [-1, 1]) t(box(0.12, 1.0, 0.12), '#4a3a2c', sx, 1.55, sz * 1.08);
    t(new THREE.CylinderGeometry(0.42, 0.45, 5.2, 9).rotateZ(Math.PI / 2), '#7d6a55', 1.3, 1.55, -0.45);
    t(new THREE.CylinderGeometry(0.38, 0.4, 4.8, 9).rotateZ(Math.PI / 2), '#6f5d4a', 1.1, 1.52, 0.45);
    const wheel = new THREE.CylinderGeometry(0.48, 0.48, 0.35, 12).rotateX(Math.PI / 2).scale(1, 0.85, 1);
    for (const wx of [-3.9, 1.0, 2.4]) for (const sz of [-1, 1]) t(wheel, '#1e1d1c', wx, 0.38, sz * 1.0);
    const [wx, wz] = fr.world(TX, off + TZ);
    addBoxCollider(world, RAPIER, body, wx, ty + 1.2, wz, 3.6, 1.2, 1.15, fr.yaw + ry);
  }
  logs.build(scene);
}

// --- Puusilta kanjonin yli: kansi, kaiteet ja pukkituet kanjonin pohjaan asti ---------------
const DECK_EXTEND_END = 0.5;   // m: kansi jatkuu tämän verran sillan loppupään (to) yli

function buildDeckBridge({ scene, world, RAPIER, terrain, road, b, body }) {
  const { xs, zs, hs, tx, tz } = road;
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const planks = new InstanceBatch(unit, flatMaterial('#ffffff'));
  const timber = new InstanceBatch(unit, flatMaterial('#5e4733'));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const qYaw = new THREE.Quaternion();
  const qTilt = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  const Z = new THREE.Vector3(0, 0, 1);
  const X = new THREE.Vector3(1, 0, 0);
  const hw = road.halfWidth;
  const deckW = road.width + 1.2;
  const woods = ['#6b5138', '#5f4630', '#77593d', '#664c34'].map((c) => new THREE.Color(c));

  /** Palkki pisteestä a pisteeseen b (THREE.Vector3), poikkileikkaus t × t. */
  const beam = (batch, a, c, t = 0.22) => {
    const d = new THREE.Vector3().subVectors(c, a);
    const len = d.length();
    q.setFromUnitVectors(X, d.normalize());
    m.compose(p.addVectors(a, c).multiplyScalar(0.5), q, sc.set(len, t, t));
    batch.add(m);
  };

  // Kansi: poikittaiset lankut, alla pitkittäiset palkit; törmäysmuoto 2 m paloina
  for (let s = b.s0; s < b.s1; s++) {
    const yaw = Math.atan2(-tz[s], tx[s]);
    const pitch = Math.atan2(hs[s + 1] - hs[s], Math.hypot(xs[s + 1] - xs[s], zs[s + 1] - zs[s]));
    qYaw.setFromAxisAngle(UP, yaw);
    qTilt.setFromAxisAngle(Z, pitch);
    q.copy(qYaw).multiply(qTilt);
    m.compose(p.set((xs[s] + xs[s + 1]) / 2, (hs[s] + hs[s + 1]) / 2 - 0.08, (zs[s] + zs[s + 1]) / 2), q, sc.set(0.92, 0.16, deckW));
    planks.add(m, col.copy(woods[s % woods.length]));
    if ((s - b.s0) % 2 === 0 && s + 2 <= b.s1) {
      const s2 = s + 2;
      const pitch2 = Math.atan2(hs[s2] - hs[s], Math.hypot(xs[s2] - xs[s], zs[s2] - zs[s]));
      q.copy(qYaw).multiply(qTilt.setFromAxisAngle(Z, pitch2));
      const c = new THREE.Vector3((xs[s] + xs[s2]) / 2, (hs[s] + hs[s2]) / 2 - 0.2, (zs[s] + zs[s2]) / 2);
      addOrientedBox(world, RAPIER, body, c, q, 1.0, 0.2, deckW / 2);
      // Kaiteet törmäysmuotoina
      for (const side of [-1, 1]) {
        const o = side * (hw + 0.45);
        addOrientedBox(world, RAPIER, body, new THREE.Vector3(c.x - tz[s] * o, c.y + 0.75, c.z + tx[s] * o), q, 1.0, 0.55, 0.08);
      }
    }
  }
  // Lisälankku sillan loppupäähän (DECK_EXTEND_END m): peittää kannen pään ja maaston välisen
  // notkon, jossa tie laskeutuu kannelta maahan. Kansi jatkuu samassa kaltevuudessa.
  if (DECK_EXTEND_END > 0) {
    const s = b.s1, sp = s - 1;
    const len = Math.hypot(xs[s] - xs[sp], zs[s] - zs[sp]) || 1;
    const dirX = (xs[s] - xs[sp]) / len, dirZ = (zs[s] - zs[sp]) / len, dirY = (hs[s] - hs[sp]) / len;
    const half = DECK_EXTEND_END / 2;
    const yaw = Math.atan2(-dirZ, dirX);
    qYaw.setFromAxisAngle(UP, yaw);
    q.copy(qYaw).multiply(qTilt.setFromAxisAngle(Z, Math.atan(dirY)));
    const c = new THREE.Vector3(xs[s] + dirX * half, hs[s] + dirY * half, zs[s] + dirZ * half);
    m.compose(p.copy(c).setY(c.y - 0.08), q, sc.set(DECK_EXTEND_END, 0.16, deckW));
    planks.add(m, col.copy(woods[(s + 1) % woods.length]));
    addOrientedBox(world, RAPIER, body, c.setY(c.y - 0.2), q, half, 0.2, deckW / 2);
  }

  // Pitkittäiset palkit kannen alla ja kaiteet
  const at = (s, o, dy) => new THREE.Vector3(xs[s] - tz[s] * o, hs[s] + dy, zs[s] + tx[s] * o);
  for (let s = b.s0; s < b.s1; s += 4) {
    const s2 = Math.min(b.s1, s + 4);
    for (const o of [-hw, -hw / 3, hw / 3, hw]) beam(timber, at(s, o, -0.35), at(s2, o, -0.35), 0.3);
    for (const side of [-1, 1]) {
      const o = side * (hw + 0.45);
      beam(timber, at(s, o, 1.0), at(s2, o, 1.0), 0.16);
      beam(timber, at(s, o, 0.5), at(s2, o, 0.5), 0.12);
    }
  }
  for (let s = b.s0; s <= b.s1; s += 2) {
    for (const side of [-1, 1]) beam(timber, at(s, side * (hw + 0.45), -0.1), at(s, side * (hw + 0.45), 1.1), 0.16);
  }
  // Pukkituet 5 m välein: kolme pylvästä maahan asti, vaakapuut ja ristikkäiset vinotuet
  for (let s = b.s0 + 3; s < b.s1 - 2; s += 5) {
    const top = hs[s] - 0.5;
    const offs = [-hw - 0.6, 0, hw + 0.6];
    const grounds = offs.map((o) => { const v = at(s, o, 0); return terrain.heightAt(v.x, v.z) - 0.5; });
    if (Math.max(...grounds) > top - 1) continue;
    offs.forEach((o, k) => beam(timber, at(s, o, top - hs[s]).setY(grounds[k]), at(s, o, top - hs[s]), 0.32));
    for (let y = top - 3.5; y > Math.min(...grounds) + 1; y -= 3.5) {
      const ok = (k) => grounds[k] < y - 0.5;
      if (ok(0) && ok(2)) beam(timber, at(s, offs[0], 0).setY(y), at(s, offs[2], 0).setY(y), 0.18);
      if (ok(0) && ok(1)) beam(timber, at(s, offs[0], 0).setY(y), at(s, offs[1], 0).setY(y + 3.5), 0.14);
      if (ok(1) && ok(2)) beam(timber, at(s, offs[2], 0).setY(y), at(s, offs[1], 0).setY(y + 3.5), 0.14);
    }
    for (const [k, o] of offs.entries()) {
      const v = at(s, o, 0);
      addCylinderCollider(world, RAPIER, body, v.x, grounds[k], v.z, top - grounds[k], 0.25);
    }
  }
  planks.build(scene);
  timber.build(scene);
}

// --- Vanha rautatiesilta kanjonin yli, tie kulkee sen alta -----------------------------------
function buildOverpass({ scene, world, RAPIER, terrain, road, o, body }) {
  const s = Math.min(road.count - 1, Math.max(0, Math.round(o.at / road.spacing)));
  const { xs, zs, hs, tx, tz } = road;
  const deck = hs[s] + (o.height ?? 12);
  const flat = road.halfWidth + road.shoulder;
  const rx = -tz[s], rz = tx[s];   // sillan suunta (tien poikki)
  const pt = (off, y) => new THREE.Vector3(xs[s] + rx * off, y, zs[s] + rz * off);
  // Sillan päät: kohta, jossa kanjonin seinä nousee kannen tasolle
  const reach = (dir) => {
    for (let d = flat + 2; d < 80; d += 1) {
      const v = pt(dir * d, 0);
      if (terrain.heightAt(v.x, v.z) > deck - 0.3) return d + 3;
    }
    return 80;
  };
  const e0 = reach(-1), e1 = reach(1);
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const timber = new InstanceBatch(unit, flatMaterial('#5a4532'));
  const ties = new InstanceBatch(unit, flatMaterial('#4a3a2c'));
  const steel = new InstanceBatch(unit, flatMaterial('#3c3a38'));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const X = new THREE.Vector3(1, 0, 0);
  const beam = (batch, a, c, t = 0.22, t2 = t) => {
    const d = new THREE.Vector3().subVectors(c, a);
    const len = d.length();
    q.setFromUnitVectors(X, d.normalize());
    m.compose(p.addVectors(a, c).multiplyScalar(0.5), q, sc.set(len, t, t2));
    batch.add(m);
  };
  const along = (v, d) => v.clone().add(new THREE.Vector3(tx[s] * d, 0, tz[s] * d));   // tien suuntaan
  // Kansipalkit ja ratapölkyt
  for (const d of [-1.1, 1.1]) beam(timber, along(pt(-e0, deck - 0.35), d), along(pt(e1, deck - 0.35), d), 0.5, 0.4);
  for (let off = -e0; off <= e1; off += 0.7) beam(ties, along(pt(off, deck + 0.02), -1.5), along(pt(off, deck + 0.02), 1.5), 0.16, 0.24);
  for (const d of [-0.72, 0.72]) beam(steel, along(pt(-e0, deck + 0.17), d), along(pt(e1, deck + 0.17), d), 0.12, 0.08);
  for (const d of [-1.6, 1.6]) beam(timber, along(pt(-e0, deck + 0.8), d), along(pt(e1, deck + 0.8), d), 0.1);
  // Pukit 4,5 m välein tien molemmin puolin (ei tien kohdalle)
  for (let off = -e0 + 2; off <= e1 - 2; off += 4.5) {
    if (Math.abs(off) < flat + 1.8) continue;
    const base = pt(off, 0);
    const g = terrain.heightAt(base.x, base.z) - 0.4;
    if (g > deck - 1.5) continue;
    for (const d of [-1.4, 1.4]) beam(timber, along(pt(off, g), d), along(pt(off, deck - 0.6), d), 0.3);
    for (let y = deck - 0.6; y > g + 2; y -= 3) {
      beam(timber, along(pt(off, y), -1.4), along(pt(off, y), 1.4), 0.16);
      if (y - 3 > g) beam(timber, along(pt(off, y), -1.4), along(pt(off, y - 3), 1.4), 0.12);
    }
    addBoxCollider(world, RAPIER, body, base.x, (g + deck) / 2, base.z, 0.4, (deck - g) / 2, 1.7, Math.atan2(-rz, rx));
  }
  timber.build(scene);
  ties.build(scene);
  steel.build(scene);
}
