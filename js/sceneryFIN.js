// Suomalaisen metsäteeman lisät: hakkuuaukeat (kannot, hakkuutähteet, taimet),
// peltoaukeat (kaistapellot, säilörehupaalit, punaiset talot ja ladot) sekä
// tienvarren pihapiirit (kaksi vanhaa puutaloa, koivut ja maitolaituri), mummonmökit ja
// tukkikämpät sekä Ouninpohjan keltainen talo. Vyöhykkeet annetaan tracks.js:ssä:
// scenery.clearcuts ja scenery.fields = [[x, z, säde], …], pihat scenery.farmsteads, mökit
// scenery.cottages, tukkikämpät scenery.logcamps ja keltaiset talot scenery.yellowHouses
// = [{ at: metriä tien alusta, side: 1 = oikealla, -1 = vasemmalla }].

import * as THREE from 'three';
import { createNoise2D, mulberry32, smoothstep } from './noise.js';
import {
  UP, slopeAt, flatMaterial, InstanceBatch, addCylinderCollider, addBoxCollider, gableRoofGeometry,
  treeKept,
} from './sceneryKit.js';

const hash2 = (i, j) => {
  let h = (i * 374761393 + j * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// Peltojen värit: ohra, nurmi, heinä, kynnös
const FIELD_COLORS = ['#cdbb5c', '#7fae46', '#a7b55b', '#6f5639'].map((c) => new THREE.Color(c));

// --- Pihat: paikallinen koordinaatisto u = tien suuntaan, v = poispäin tiestä --------------
// offset = pihan keskipiste tien keskilinjasta, radius = tasoitetun pihan säde,
// falloff = tasanteen reunaluiska (m)
const YARDS = {
  farm: { offset: 19, radius: 13, falloff: 8, sample: 8 },     // pihapiiri (scenery.farmsteads)
  cottage: { offset: 14, radius: 9, falloff: 6, sample: 5 },   // mummonmökki (scenery.cottages)
  logcamp: { offset: 17, radius: 13, falloff: 7, sample: 8 },  // tukkikämppä (scenery.logcamps)
  yellow: { offset: 12, radius: 9, falloff: 6, sample: 5 },    // keltainen talo (scenery.yellowHouses)
};

/** Kaikki pihat: pihapiirit ja mökit. */
function yardFrames(road, options) {
  return [
    ...(options.farmsteads ?? []).map((f) => farmFrame(road, f, 'farm')),
    ...(options.cottages ?? []).map((f) => farmFrame(road, f, 'cottage')),
    ...(options.logcamps ?? []).map((f) => farmFrame(road, f, 'logcamp')),
    ...(options.yellowHouses ?? []).map((f) => farmFrame(road, f, 'yellow')),
  ];
}

/** Pihan kehys tien kohdassa: maailma ↔ paikallinen (u, v). */
function farmFrame(road, f, kind = 'farm') {
  const s = Math.min(road.count - 1, Math.max(0, Math.round(f.at / road.spacing)));
  const side = f.side ?? 1;
  const ax = road.tx[s], az = road.tz[s];
  const yaw = Math.atan2(-az, ax) + (side < 0 ? Math.PI : 0);   // ryhmän kierto: +z = poispäin tiestä
  const c = Math.cos(yaw), sn = Math.sin(yaw);
  const ox = road.xs[s], oz = road.zs[s];
  return {
    kind, yard: YARDS[kind], s, side, yaw, ox, oz, roadH: road.hs[s],
    world: (u, v) => [ox + c * u + sn * v, oz - sn * u + c * v],
    local: (x, z) => { const dx = x - ox, dz = z - oz; return [c * dx - sn * dz, sn * dx + c * dz]; },
  };
}

/** Maaston tasanteet pihoille ja mökeille (heightmap.js:n buildHeightfield). */
export function farmsteadPads(road, options, naturalHeight) {
  return yardFrames(road, options).map((fr) => {
    const Y = fr.yard;
    const [x, z] = fr.world(0, Y.offset);
    const e = Y.sample;   // tasanteen korkeus tämän alueen maastosta
    let sum = 0, n = 0;
    for (let u = -e; u <= e; u += 2) for (let v = -e; v <= e; v += 2) {
      sum += naturalHeight(...fr.world(u, Y.offset + v)); n++;
    }
    // Piha luonnollisen maan ja tien tason väliin, ettei ajotie ole liian jyrkkä
    const h = Math.max(sum / n * 0.6 + (fr.roadH + 1) * 0.4, fr.roadH + 0.4);
    return { x, z, r: Y.radius, falloff: Y.falloff, h };
  });
}

/** Vyöhykkeet tai null (silloin metsä on kuten ennen). */
export function planFinland(terrain, road, options) {
  const clearcuts = options.clearcuts ?? [];
  const fields = options.fields ?? [];
  const farms = yardFrames(road, options);
  if (!clearcuts.length && !fields.length && !farms.length) return null;
  const edge = createNoise2D(515);
  const inside = (zones, x, z) => {
    let best = 0;
    for (const [cx, cz, r] of zones) {
      const rr = r * (1 + edge(x * 0.03, z * 0.03) * 0.18);   // rosoinen reuna
      const d = Math.hypot(x - cx, z - cz);
      if (d < rr) best = Math.max(best, 1 - d / rr);
    }
    return best;
  };
  const clearcutAt = (x, z) => inside(clearcuts, x, z);
  const fieldAt = (x, z) => inside(fields, x, z);
  /** Pihan pintatyyppi: 2 = ajotie/sorapiha, 1 = pihanurmi, 0 = ei pihaa. */
  const yardAt = (x, z) => {
    for (const fr of farms) {
      const [u, v] = fr.local(x, z);
      const Y = fr.yard;
      if (Math.hypot(u, v - Y.offset) > Y.radius + 2) continue;
      if (fr.kind === 'logcamp') {
        // Tallattu multa- ja sorapiha tieltä kämpän eteen, reunoilla tallattua heinikkoa
        const worn = Math.hypot(u / 1.4, v - Y.offset + 2) < 8.5 + edge(x * 0.12, z * 0.12) * 2;
        return worn || (Math.abs(u) < 4 && v > 0 && v < Y.offset) ? 2 : 1;
      }
      if (fr.kind === 'yellow') {
        // Nurmipiha, soratie talon ohi pihaan
        return Math.abs(u - 8) < 1.4 && v > 0 && v < Y.offset + 4 ? 2 : 1;
      }
      if (fr.kind === 'cottage') {
        // Kapea polku tieltä kuistin portaille
        return Math.abs(u - 1.5) < 0.8 + edge(x * 0.3, z * 0.3) * 0.15 && v > 0 && v < Y.offset - 3 ? 2 : 1;
      }
      const drive = Math.abs(u - 2) < 1.5 && v > 0 && v < 14;
      const gravel = Math.hypot((u - 3) / 1.3, v - 14.5) < 5.5 + edge(x * 0.15, z * 0.15) * 1.2;
      return drive || gravel ? 2 : 1;
    }
    return 0;
  };
  return {
    clearcuts, fields, clearcutAt, fieldAt, farms, yardAt,
    zoneAt: (x, z) => Math.max(clearcutAt(x, z), fieldAt(x, z)),
    /** Pihat: näille ei tule metsän puita eikä kiviä. */
    clearAt: (x, z) => farms.some((fr) => {
      const [u, v] = fr.local(x, z);
      const Y = fr.yard;
      return Math.hypot(u, v - Y.offset) < Y.radius + 3 || (Math.abs(u) < 8 && v > 0 && v < Y.offset);
    }),
    /** Peltokaistan tyyppi (FIELD_COLORS-indeksi) ja onko kohdalla oja. */
    stripAt: (x, z) => {
      const A = 0.35;
      const u = (x * Math.cos(A) + z * Math.sin(A)) / 22;
      const v = (-x * Math.sin(A) + z * Math.cos(A)) / 60;
      const iu = Math.floor(u), iv = Math.floor(v);
      return { type: Math.floor(hash2(iu, iv) * 4), ditch: u - iu < 0.06 };
    },
  };
}

/** Lisää metsän värityksen päälle hakkuuaukeat ja pellot. */
export function finlandOverlay(layout) {
  const cCutA = new THREE.Color('#8b8052');
  const cCutB = new THREE.Color('#9a8d5c');
  const cDitch = new THREE.Color('#557a35');
  const cEdge = new THREE.Color('#93a35a');
  const cYard = new THREE.Color('#86a24f');
  const cGravel = new THREE.Color('#a8977a');
  const tmp = new THREE.Color();
  return (col, t) => {
    const y = layout.yardAt(t.x, t.z);
    if (y === 2) col.copy(cGravel);
    else if (y === 1) col.lerp(cYard, 0.6);
    const cc = layout.clearcutAt(t.x, t.z);
    if (cc > 0) col.lerp(tmp.copy(cCutA).lerp(cCutB, (Math.sin(t.x * 0.7) * Math.cos(t.z * 0.6)) * 0.5 + 0.5), smoothstep(0, 0.12, cc));
    const f = layout.fieldAt(t.x, t.z);
    if (f > 0 && t.slope > 0.85) {
      const strip = layout.stripAt(t.x, t.z);
      col.lerp(cEdge, smoothstep(0, 0.06, f));
      if (f > 0.06) col.copy(strip.ditch ? cDitch : FIELD_COLORS[strip.type]);
    }
  };
}

/** Kannot, hakkuutähteet, taimet, paalit ja talot. */
export function buildFinland({ scene, world, RAPIER, terrain, road, layout, rand }) {
  if (!layout) return;
  for (const fr of layout.farms) {
    if (fr.kind === 'cottage') buildCottage({ scene, world, RAPIER, terrain, road, fr, rand });
    // Tukkikämpällä oma arvonta: hakkuuaukeiden kannot ja risut pysyvät ennallaan
    else if (fr.kind === 'yellow') buildYellowHouse({ scene, world, RAPIER, terrain, road, fr, rand: mulberry32(fr.s * 5 + 3) });
    else if (fr.kind === 'logcamp') buildLogCamp({ scene, world, RAPIER, terrain, road, fr, rand: mulberry32(fr.s * 7 + 13) });
    else buildFarmstead({ scene, world, RAPIER, terrain, road, fr, rand });
  }
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const flat = road.halfWidth + road.shoulder;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const col = new THREE.Color();
  const H = (x, z) => terrain.heightAt(x, z);
  const randIn = ([cx, cz, r]) => {
    const a = rand() * 6.28, d = Math.sqrt(rand()) * r * 0.95;
    return [cx + Math.cos(a) * d, cz + Math.sin(a) * d];
  };

  // --- Hakkuuaukeat ----------------------------------------------------------------
  const stumps = new InstanceBatch(new THREE.CylinderGeometry(0.28, 0.34, 0.55, 7).translate(0, 0.27, 0), flatMaterial('#7a5b3c'));
  const slash = new InstanceBatch(new THREE.DodecahedronGeometry(0.5, 0), flatMaterial('#ffffff'), { castShadow: false });
  const saplings = new InstanceBatch(new THREE.ConeGeometry(0.5, 1.6, 6).translate(0, 0.8, 0), flatMaterial('#ffffff'), { tag: 'tree' });
  for (const zone of layout.clearcuts) {
    const n = Math.round(zone[2] * zone[2] * 0.012);
    for (let i = 0; i < n; i++) {
      const [x, z] = randIn(zone);
      if (terrain.roadDistanceAt(x, z) < flat + 2) continue;
      const y = H(x, z);
      const keep = !layout.clearAt(x, z);   // pihoille ei (arvonnat tehdään silti: järjestys pysyy)
      const r = rand();
      if (r < 0.45) {
        const sc = 0.8 + rand() * 0.6;
        m.compose(p.set(x, y - 0.12, z), q.setFromAxisAngle(UP, rand() * 6.28), s.set(sc, 0.8 + rand() * 0.6, sc));
        if (keep) {
          stumps.add(m);
          addCylinderCollider(world, RAPIER, body, x, y - 0.1, z, 0.5, 0.3 * sc);
        }
      } else if (r < 0.75) {
        const sc = 0.6 + rand() * 1.0;
        m.compose(p.set(x, y + 0.05, z), q.setFromAxisAngle(UP, rand() * 6.28), s.set(sc * 2, sc * 0.5, sc * 1.2));
        col.setHSL(0.08, 0.25, 0.32 + rand() * 0.12);
        if (keep) slash.add(m, col);
      } else {
        const sc = 0.5 + rand() * 1.1;
        m.compose(p.set(x, y - 0.05, z), q.setFromAxisAngle(UP, rand() * 6.28), s.set(sc, sc, sc));
        col.set('#3d7f3e').multiplyScalar(0.85 + rand() * 0.3);
        if (keep && treeKept(x, z)) saplings.add(m, col);
      }
    }
  }
  stumps.build(scene);
  slash.build(scene);
  saplings.build(scene);

  // --- Pellot: säilörehupaalit -------------------------------------------------------
  const bales = new InstanceBatch(new THREE.CylinderGeometry(0.65, 0.65, 1.2, 12).rotateZ(Math.PI / 2), flatMaterial('#f1f1ec'));
  const taken = [];
  for (const zone of layout.fields) {
    const groups = 2 + Math.floor(rand() * 2);
    for (let g = 0; g < groups; g++) {
      const [gx, gz] = randIn(zone);
      if (terrain.roadDistanceAt(gx, gz) < flat + 6) continue;
      const yaw0 = rand() * 6.28;
      const n = 3 + Math.floor(rand() * 6);
      for (let i = 0; i < n; i++) {
        const x = gx + Math.cos(yaw0) * i * 1.5 + (rand() - 0.5) * 0.3;
        const z = gz + Math.sin(yaw0) * i * 1.5 + (rand() - 0.5) * 0.3;
        if (terrain.roadDistanceAt(x, z) < flat + 3) continue;
        const yaw = -yaw0 + Math.PI / 2 + (rand() - 0.5) * 0.2;
        m.compose(p.set(x, H(x, z) + 0.62, z), q.setFromAxisAngle(UP, yaw), s.set(1, 1, 1));
        bales.add(m);
        addBoxCollider(world, RAPIER, body, x, H(x, z) + 0.65, z, 0.6, 0.65, 0.65, yaw);
      }
      taken.push([gx, gz, 8]);
    }
  }
  bales.build(scene);

  // --- Punainen talo ja lato pellon laidalle -------------------------------------------
  const red = flatMaterial('#9a2c1f');
  const white = flatMaterial('#f2efe6');
  const roofDark = flatMaterial('#3a3b3f');
  const glass = flatMaterial('#2b3540');
  const barnRed = flatMaterial('#8a2a1e');
  for (const zone of layout.fields) {
    for (let attempt = 0; attempt < 80; attempt++) {
      const a = rand() * 6.28, d = zone[2] * (0.6 + rand() * 0.35);
      const x = zone[0] + Math.cos(a) * d, z = zone[1] + Math.sin(a) * d;
      const rd = terrain.roadDistanceAt(x, z);
      if (rd < 16 || rd > 45 || slopeAt(terrain, x, z) > 0.15 || taken.some(([tx, tz, tr]) => Math.hypot(tx - x, tz - z) < tr + 10)) continue;
      // Etuseinä kohti lähintä tienkohtaa (karkea haku)
      let bs = 0, bd = Infinity;
      for (let k = 0; k < road.count; k += 4) {
        const dd = (road.xs[k] - x) ** 2 + (road.zs[k] - z) ** 2;
        if (dd < bd) { bd = dd; bs = k; }
      }
      const yaw = Math.atan2(road.xs[bs] - x, road.zs[bs] - z);
      // Talon ja ladon pohjan korkeudet erikseen omista nurkistaan (paikallinen u, v → maailma);
      // liian kalteva paikka hylätään, ettei rakennus jää ilmaan tai maan sisään
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const footprint = (u0, u1, v0, v1) => {
        const hs = [];
        for (const u of [u0, (u0 + u1) / 2, u1]) for (const v of [v0, (v0 + v1) / 2, v1]) {
          hs.push(H(x + u * cy + v * sy, z - u * sy + v * cy));
        }
        return { min: Math.min(...hs), max: Math.max(...hs) };
      };
      const fh = footprint(-4.6, 4.6, -3.1, 3.1);
      const fb = footprint(7.4, 18.6, -7.9, -0.1);
      if (fh.max - fh.min > 2.2 || fb.max - fb.min > 2.6) continue;
      // Lattia rinteen yläreunan tasolle; seinät jatkuvat alas rinteen alapäähän (ei rakoa)
      const base = fh.max - 0.3;
      const barnY = fb.max - 0.3 - base;   // ladon lattia suhteessa taloon
      const g = new THREE.Group();
      g.position.set(x, base, z);
      g.rotation.y = yaw;
      const add = (geo, mat, px, py, pz) => {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(px, py, pz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        g.add(mesh);
      };
      // Asuinrakennus
      const wh = 4.2;
      const sink = fh.max - fh.min;
      add(new THREE.BoxGeometry(9, wh + sink, 6), red, 0, (wh - sink) / 2, 0);
      add(gableRoofGeometry(9, 2.2, 6, 0.4), roofDark, 0, wh + 1.1, 0);
      for (const [cx, cz] of [[4.5, 3], [-4.5, 3], [4.5, -3], [-4.5, -3]]) add(new THREE.BoxGeometry(0.25, wh, 0.25), white, cx, wh / 2, cz);
      for (const wx of [-2.8, 0, 2.8]) {
        add(new THREE.BoxGeometry(1.2, 1.3, 0.08), white, wx, 2.5, 3.02);
        add(new THREE.BoxGeometry(0.9, 1.0, 0.1), glass, wx, 2.5, 3.04);
      }
      add(new THREE.BoxGeometry(1.1, 2.1, 0.1), white, -4.0 + 0.8, 1.45, 3.03);
      add(new THREE.BoxGeometry(0.7, 1.4, 0.7), red, 2, wh + 1.7, -1);   // savupiippu
      // Lato sivulla
      const bw = 5 + (fb.max - fb.min);
      add(new THREE.BoxGeometry(11, bw, 7.5), barnRed, 13, barnY + 5 - bw / 2, -4);
      add(gableRoofGeometry(11, 2.6, 7.5, 0.4), roofDark, 13, barnY + 5 + 1.3, -4);
      add(new THREE.BoxGeometry(3.6, 3.6, 0.1), white, 13, barnY + 1.8, -0.2);
      scene.add(g);
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      addBoxCollider(world, RAPIER, body, x, base + wh / 2, z, 4.6, wh / 2 + 0.5, 3.1, yaw);
      addBoxCollider(world, RAPIER, body, x + 13 * cos - 4 * sin, base + barnY + 2.5, z - 13 * sin - 4 * cos, 5.6, 2.8, 3.8, yaw);
      taken.push([x, z, 20]);
      break;
    }
  }
}

/** Pihan rakennusapuvälineet paikallisessa koordinaatistossa (u, v). */
function yardKit({ scene, world, RAPIER, terrain, fr }) {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const H = (u, v) => terrain.heightAt(...fr.world(u, v));
  const mat = {};
  const M = (c) => (mat[c] ??= flatMaterial(c));

  /** Ryhmä paikallisessa koordinaatistossa (u, v) kierrettynä rot (rad). add(geo, väri, x, y, z, rotY). */
  const group = (u, v, y, rot = 0) => {
    const g = new THREE.Group();
    const [x, z] = fr.world(u, v);
    g.position.set(x, y, z);
    g.rotation.y = fr.yaw + rot;
    scene.add(g);
    return (geo, color, px, py, pz, ry = 0) => {
      const mesh = new THREE.Mesh(geo, M(color));
      mesh.position.set(px, py, pz);
      mesh.rotation.y = ry;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  /** Piste (u, v) + paikallinen siirto ryhmän koordinaateissa (rot = 0). */
  const uvAlong = (u, v, dx, dz) => [u + dx, v + dz];
  /** Maan korkeus alueella: [alin, ylin]. */
  const groundRange = (u, v, w, d, rot = 0) => {
    let lo = Infinity, hi = -Infinity;
    const c = Math.cos(rot), s = Math.sin(rot);
    for (const [a, b] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [0, 0]]) {
      const h = H(u + a * c + b * s, v - a * s + b * c);
      lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    return [lo, hi];
  };
  const collider = (u, v, y0, y1, hw, hd, rot = 0) => {
    const [x, z] = fr.world(u, v);
    addBoxCollider(world, RAPIER, body, x, (y0 + y1) / 2, z, hw, (y1 - y0) / 2, hd, fr.yaw + rot);
  };
  /** Ikkuna: valkoinen karmi, tumma lasi ja ristipuitteet. nz = seinän suunta (+1 / -1), z = seinän paikka. */
  const window6 = (add, x, y, z, nz, w = 1.0, h = 1.3, frame = '#f1eee6') => {
    add(box(w + 0.24, h + 0.24, 0.08), frame, x, y, z + nz * 0.04);
    add(box(w, h, 0.06), '#2a333b', x, y, z + nz * 0.08);
    add(box(0.07, h, 0.06), frame, x, y, z + nz * 0.11);
    add(box(w, 0.07, 0.06), frame, x, y + h * 0.15, z + nz * 0.11);
  };
  return { body, H, group, box, uvAlong, groundRange, collider, window6 };
}

/** Koivu paikallisessa kohdassa (u, v): valkoinen runko mustin laikuin ja lehvästö. */
function birch(kit, world, RAPIER, fr, u, v, h, rand) {
  const { body, H, group, box } = kit;
  const birchTrunk = new THREE.CylinderGeometry(0.14, 0.2, 1, 7).translate(0, 0.5, 0);
  const crown = new THREE.IcosahedronGeometry(1, 0);
  const add = group(u, v, H(u, v) - 0.1, rand() * 6.28);
  add(birchTrunk.scale(1, h, 1), '#e8e4da', 0, 0, 0);
  for (let k = 0; k < 4; k++) add(box(0.22, 0.12, 0.05), '#2f2b28', (k % 2 - 0.5) * 0.12, 0.8 + k * 1.2, 0.16, k);
  const leaf = ['#7fae4a', '#8cb851', '#73a443'][(rand() * 3) | 0];
  add(crown.clone().scale(2.2, 2.6, 2.2), leaf, 0, h - 0.6, 0);
  add(crown.clone().scale(1.6, 2.0, 1.6), leaf, 0.5, h + 1.2, 0.3);
  add(crown.clone().scale(1.4, 1.6, 1.4), leaf, -0.7, h - 1.6, -0.4);
  const [x, z] = fr.world(u, v);
  addCylinderCollider(world, RAPIER, body, x, H(u, v) - 0.1, z, h, 0.22);
}

// --- Pihapiiri: vanha punainen päärakennus, harmaa hirsitupa, koivut ja maitolaituri ------
function buildFarmstead({ scene, world, RAPIER, terrain, road, fr, rand }) {
  const { body, H, group, box, uvAlong, groundRange, collider, window6 } = yardKit({ scene, world, RAPIER, terrain, fr });

  // --- Päärakennus: punamullattu puolitoistakerroksinen talo, valkoiset nurkkalaudat ---
  {
    const u = -5, v = 21, L = 11, D = 7, wallH = 3.6;
    const [lo, hi] = groundRange(u, v, L + 1, D + 1);
    const floor = hi + 0.45;
    const add = group(u, v, floor);
    const red = '#8e3a2b', white = '#efebe2', roof = '#4f4b47';
    add(box(L + 0.3, floor - lo + 0.3, D + 0.3), '#7f7c76', 0, -(floor - lo) / 2 + 0.1, 0);   // kivijalka
    add(box(L, wallH, D), red, 0, wallH / 2, 0);
    for (const [cx, cz] of [[L / 2, D / 2], [-L / 2, D / 2], [L / 2, -D / 2], [-L / 2, -D / 2]]) {
      add(box(0.24, wallH, 0.24), white, cx, wallH / 2, cz);
    }
    add(box(L + 0.1, 0.18, D + 0.1), white, 0, wallH - 0.09, 0);   // räystäslauta
    add(gableRoofGeometry(L, 2.8, D, 0.5), roof, 0, wallH + 1.4, 0);
    add(box(0.8, 1.8, 0.8), '#7d4537', 2.2, wallH + 2.2, 0.6);      // savupiippu
    add(box(1.0, 0.12, 1.0), '#5a5450', 2.2, wallH + 3.15, 0.6);
    // Ikkunat: etuseinä (kohti tietä, -z) ja takaseinä
    for (const wx of [-4, -2.2, 2.2, 4]) window6(add, wx, 1.9, -D / 2, -1);
    for (const wx of [-3.5, 0, 3.5]) window6(add, wx, 1.9, D / 2, 1);
    // Päätyikkunat (myös ylisillä)
    for (const sx of [-1, 1]) {
      const addEnd = group(...uvAlong(u, v, sx * L / 2, 0), floor, sx * Math.PI / 2);
      window6(addEnd, 0, wallH + 0.9, 0, 1, 0.8, 1.0);
      window6(addEnd, -1.8, 1.9, 0, 1);
      window6(addEnd, 1.8, 1.9, 0, 1);
    }
    // Kuisti keskellä etuseinää: lasitettu, oma harjakatto
    const pw = 3.2, pd = 2.2, ph = 2.8;
    add(box(pw, ph, pd), red, 0, ph / 2, -D / 2 - pd / 2);
    add(gableRoofGeometry(pd, 1.2, pw, 0.3).rotateY(Math.PI / 2), roof, 0, ph + 0.6, -D / 2 - pd / 2);
    for (const cx of [-pw / 2, pw / 2]) add(box(0.2, ph, 0.2), white, cx, ph / 2, -D / 2 - pd);
    add(box(1.0, 2.1, 0.08), '#5c3b26', 0, 1.05, -D / 2 - pd - 0.04);   // ovi
    add(box(1.4, 0.06, 0.08), white, 0, 2.15, -D / 2 - pd - 0.05);
    for (const sx of [-1, 1]) {
      add(box(0.06, 1.0, 0.7), '#2a333b', sx * (pw / 2 + 0.03), 1.8, -D / 2 - pd / 2);
      add(box(0.08, 1.2, 0.9), white, sx * (pw / 2 + 0.01), 1.8, -D / 2 - pd / 2);
    }
    // Portaat
    const step = Math.min(0.9, floor - H(u, v - D / 2 - pd - 0.8));
    add(box(1.6, Math.max(0.2, step), 0.9), '#8a8780', 0, -Math.max(0.2, step) / 2, -D / 2 - pd - 0.45);
    collider(u, v, lo, floor + wallH, L / 2, D / 2);
    collider(u, v - D / 2 - pd / 2, lo, floor + ph, pw / 2, pd / 2);
  }

  // --- Vanha harmaa hirsitupa, pääty kohti tietä ---
  {
    const u = 9, v = 17, W = 5.6, Dp = 7.2, wallH = 2.8;
    const [lo, hi] = groundRange(u, v, W + 1, Dp + 1);
    const floor = hi + 0.35;
    const add = group(u, v, floor, -0.08);
    const log = '#7c7367', dark = '#5b544b', roof = '#5f5545';
    add(box(W + 0.2, floor - lo + 0.2, Dp + 0.2), '#77746e', 0, -(floor - lo) / 2 + 0.05, 0);   // kiviperustus
    add(box(W, wallH, Dp), log, 0, wallH / 2, 0);
    // Hirsien saumat ja ulkonevat nurkat
    for (let y = 0.3; y < wallH; y += 0.32) {
      add(box(W + 0.02, 0.04, Dp + 0.02), dark, 0, y, 0);
    }
    for (const [cx, cz] of [[W / 2, Dp / 2], [-W / 2, Dp / 2], [W / 2, -Dp / 2], [-W / 2, -Dp / 2]]) {
      add(box(0.55, wallH, 0.55), '#6f665a', cx, wallH / 2, cz);
    }
    add(gableRoofGeometry(Dp, 2.2, W, 0.45).rotateY(Math.PI / 2), roof, 0, wallH + 1.1, 0);
    // Päädyssä (kohti tietä) ovi ja pieni ikkuna, sivuilla ikkunat
    add(box(0.95, 1.85, 0.08), '#4a3a2c', -1.2, 0.95, -Dp / 2 - 0.04);
    window6(add, 1.2, 1.6, -Dp / 2, -1, 0.8, 0.9, '#d8d2c4');
    window6(add, 0, wallH + 0.7, -Dp / 2, -1, 0.5, 0.6, '#d8d2c4');
    add(box(1.4, 0.35, 0.8), '#8a8780', -1.2, -0.15, -Dp / 2 - 0.4);   // kivi kynnyksenä
    // Halkopino seinustalla
    const [wlo] = groundRange(u + W / 2 + 0.8, v + 1, 1, 3, -0.08);
    const pile = group(u + W / 2 + 0.75, v + 1, wlo, -0.08);
    pile(box(0.9, 1.2, 3.0), '#9b7a52', 0, 0.6, 0);
    pile(box(0.92, 1.1, 2.9), '#c9a678', 0, 0.6, 0);
    collider(u, v, lo, floor + wallH, W / 2, Dp / 2, -0.08);
  }

  // --- Koivut pihan reunoilla ---
  {
    const birchTrunk = new THREE.CylinderGeometry(0.14, 0.2, 1, 7).translate(0, 0.5, 0);
    const crown = new THREE.IcosahedronGeometry(1, 0);
    for (const [u0, v0] of [[-14, 15], [1, 30], [16, 27], [-12, 29]]) {
      const u = u0 + (rand() - 0.5) * 2, v = v0 + (rand() - 0.5) * 2;
      const h = 6 + rand() * 2.5;
      const add = group(u, v, H(u, v) - 0.1, rand() * 6.28);
      add(birchTrunk.clone().scale(1, h, 1), '#e8e4da', 0, 0, 0);
      for (let k = 0; k < 4; k++) add(box(0.22, 0.12, 0.05), '#2f2b28', (k % 2 - 0.5) * 0.12, 0.8 + k * 1.2, 0.16, k);
      const leaf = ['#7fae4a', '#8cb851', '#73a443'][(rand() * 3) | 0];
      add(crown.clone().scale(2.2, 2.6, 2.2), leaf, 0, h - 0.6, 0);
      add(crown.clone().scale(1.6, 2.0, 1.6), leaf, 0.5, h + 1.2, 0.3);
      add(crown.clone().scale(1.4, 1.6, 1.4), leaf, -0.7, h - 1.6, -0.4);
      const [x, z] = fr.world(u, v);
      addCylinderCollider(world, RAPIER, body, x, H(u, v) - 0.1, z, h, 0.22);
    }
  }

  // --- Maitolaituri ajotien suulla, aivan tien vieressä ---
  {
    const flat = road.halfWidth + road.shoulder;
    const u = -2.6, v = flat + 1.9, W = 2.6, Dp = 1.8;
    // Tason korkeus tien kohdalta (tie nousee tai laskee pihan kohdalla)
    const [sx, sz] = fr.world(u, 0);
    let ns = fr.s, nd = Infinity;
    for (let k = Math.max(0, fr.s - 15); k <= Math.min(road.count - 1, fr.s + 15); k++) {
      const d = (road.xs[k] - sx) ** 2 + (road.zs[k] - sz) ** 2;
      if (d < nd) { nd = d; ns = k; }
    }
    const top = road.hs[ns] + 1.0;                     // maitoauton lavan korkeus
    const [lo] = groundRange(u, v, W, Dp);
    const add = group(u, v, top);
    const wood = '#8d8475', post = '#6c655b';
    add(box(W, 0.14, Dp), wood, 0, -0.07, 0);           // lankkutaso
    for (let k = -2; k <= 2; k++) add(box(0.03, 0.02, Dp), '#5c564d', k * 0.52, 0.005, 0);
    // Tolpat ulottuvat kattoon: tien puolella (etu, -z) korkeammat, takana matalammat
    for (const [px, pz, ph] of [[-W / 2 + 0.1, -Dp / 2 + 0.1, 2.2], [W / 2 - 0.1, -Dp / 2 + 0.1, 2.2], [-W / 2 + 0.1, Dp / 2 - 0.1, 1.85], [W / 2 - 0.1, Dp / 2 - 0.1, 1.85]]) {
      const len = top - lo + ph;
      add(box(0.15, len, 0.15), post, px, ph - len / 2, pz);
    }
    const roofMesh = add(box(W + 0.5, 0.08, Dp + 0.6), '#6f6a62', 0, 2.05, 0);   // pulpettikatto
    roofMesh.rotation.x = Math.atan2(0.4, Dp);   // etureuna (tien puoli) ylempänä, vesi valuu taakse
    // Kaide takana ja sivuilla
    add(box(W - 0.2, 0.08, 0.06), wood, 0, 0.55, Dp / 2 - 0.1);
    for (const sx of [-1, 1]) add(box(0.06, 0.08, Dp - 0.2), wood, sx * (W / 2 - 0.1), 0.55, 0);
    // Maitotonkat
    const can = new THREE.CylinderGeometry(0.2, 0.2, 0.5, 10).translate(0, 0.25, 0);
    const neck = new THREE.CylinderGeometry(0.11, 0.18, 0.14, 10).translate(0, 0.57, 0);
    const lid = new THREE.CylinderGeometry(0.13, 0.13, 0.05, 10).translate(0, 0.665, 0);
    for (const [cx, cz] of [[-0.75, -0.2], [-0.28, -0.32], [0.25, -0.15], [0.95, 0.35]]) {
      add(can, '#c3c7ca', cx, 0, cz);
      add(neck, '#c3c7ca', cx, 0, cz);
      add(lid, '#a9adb0', cx, 0, cz);
    }
    collider(u, v, lo, top + 2.1, W / 2 + 0.1, Dp / 2 + 0.1);
  }
}

// --- Mummonmökki: pieni punainen mökki kuisteineen, puuvaja, lipputanko, koivut ja syreenit ---
function buildCottage({ scene, world, RAPIER, terrain, road, fr, rand }) {
  const kit = yardKit({ scene, world, RAPIER, terrain, fr });
  const { H, group, box, uvAlong, groundRange, collider, window6 } = kit;
  const V = fr.yard.offset;

  // Mökki: harjakatto tien suuntaan, etuseinä (-z) kohti tietä
  {
    const u = 1.5, v = V + 1.5, L = 7.5, D = 5.6, wallH = 2.6;
    const [lo, hi] = groundRange(u, v, L + 1, D + 1);
    const floor = hi + 0.4;
    const add = group(u, v, floor);
    const red = '#9b3d2d', white = '#f1eee6', roof = '#3f3d3b';
    add(box(L + 0.2, floor - lo + 0.3, D + 0.2), '#7f7c76', 0, -(floor - lo) / 2 + 0.1, 0);   // kivijalka
    add(box(L, wallH, D), red, 0, wallH / 2, 0);
    for (const [cx, cz] of [[L / 2, D / 2], [-L / 2, D / 2], [L / 2, -D / 2], [-L / 2, -D / 2]]) {
      add(box(0.2, wallH, 0.2), white, cx, wallH / 2, cz);
    }
    add(box(L + 0.1, 0.16, D + 0.1), white, 0, wallH - 0.08, 0);   // räystäslauta
    add(gableRoofGeometry(L, 2.2, D, 0.45), roof, 0, wallH + 1.1, 0);
    add(box(0.65, 1.3, 0.65), '#8a4a3a', -2, wallH + 1.6, 0.5);      // savupiippu
    add(box(0.85, 0.1, 0.85), '#5a5450', -2, wallH + 2.3, 0.5);
    // Ikkunat: etuseinä oven molemmin puolin, takaseinä ja päädyt
    for (const wx of [-2.4, 2.6]) window6(add, wx, 1.55, -D / 2, -1, 0.9, 1.1);
    for (const wx of [-1.8, 1.8]) window6(add, wx, 1.55, D / 2, 1, 0.9, 1.1);
    for (const sx of [-1, 1]) {
      const addEnd = group(...uvAlong(u, v, sx * L / 2, 0), floor, sx * Math.PI / 2);
      window6(addEnd, 0, 1.55, 0, 1, 0.8, 1.0);
      window6(addEnd, 0, wallH + 0.7, 0, 1, 0.5, 0.6);
    }
    // Ovi ja avokuisti: lattia, pylväät, kaide ja pieni katos
    add(box(0.95, 2.0, 0.08), '#4b6b55', 0.2, 1.0, -D / 2 - 0.04);
    const pw = 3.0, pd = 1.6;
    add(box(pw, 0.12, pd), '#a39b8c', 0.2, -0.06, -D / 2 - pd / 2);
    for (const cx of [-pw / 2 + 0.1, pw / 2 - 0.1]) add(box(0.14, 2.3, 0.14), white, 0.2 + cx, 1.15, -D / 2 - pd + 0.1);
    for (const sx of [-1, 1]) add(box(pw / 2 - 0.6, 0.08, 0.06), white, 0.2 + sx * (pw / 4 + 0.3), 0.85, -D / 2 - pd + 0.1);
    const canopy = add(box(pw + 0.4, 0.08, pd + 0.3), roof, 0.2, 2.35, -D / 2 - pd / 2);
    canopy.rotation.x = -0.18;
    // Portaat
    const step = Math.max(0.2, Math.min(0.8, floor - H(u + 0.2, v - D / 2 - pd - 0.6)));
    add(box(1.2, step, 0.8), '#8a8780', 0.2, -step / 2, -D / 2 - pd - 0.4);
    collider(u, v, lo, floor + wallH + 1, L / 2, D / 2);
  }

  // Puuvaja mökin takana sivussa
  {
    const u = -6.5, v = V + 6, W = 3.2, Dp = 2.4, h = 2.2;
    const [lo] = groundRange(u, v, W, Dp, 0.15);
    const add = group(u, v, lo, 0.15);
    add(box(W, h, Dp), '#7c7367', 0, h / 2, 0);
    add(box(W - 0.6, h - 0.5, 0.06), '#5b544b', 0, (h - 0.5) / 2 + 0.1, -Dp / 2 - 0.03);
    add(box(W - 0.8, 0.9, 0.5), '#c9a678', 0, 0.45, -Dp / 2 - 0.1);   // halkoja ovella
    const r = add(box(W + 0.5, 0.08, Dp + 0.5), '#5f5545', 0, h + 0.25, 0);
    r.rotation.x = 0.2;
    collider(u, v, lo, lo + h + 0.4, W / 2, Dp / 2, 0.15);
  }

  // Lipputanko pihalla, viiri liehuu
  {
    const u = 7.5, v = V - 3, h = 8;
    const add = group(u, v, H(u, v));
    add(new THREE.CylinderGeometry(0.06, 0.09, h, 8).translate(0, h / 2, 0), '#f4f2ec', 0, 0, 0);
    add(new THREE.SphereGeometry(0.13, 8, 6), '#d9b13b', 0, h + 0.08, 0);
    add(box(2.4, 0.18, 0.02), '#2c5ea8', 1.2, h - 0.5, 0);   // viiri
    add(box(1.6, 0.14, 0.02), '#f4f2ec', 1.0, h - 0.66, 0.0);
    const [x, z] = fr.world(u, v);
    addCylinderCollider(world, RAPIER, kit.body, x, H(u, v), z, h, 0.12);
  }

  // Koivut ja syreenipensaat
  for (const [u0, v0, h0] of [[-8, V - 2, 7], [8, V + 7, 8], [-3, V + 9, 6.5]]) {
    birch(kit, world, RAPIER, fr, u0 + (rand() - 0.5) * 1.5, v0 + (rand() - 0.5) * 1.5, h0 + rand() * 1.5, rand);
  }
  {
    const bush = new THREE.IcosahedronGeometry(1, 0);
    for (const [u, v] of [[-4.2, V - 3], [5.5, V - 2], [-5.4, V - 2.3]]) {
      const add = group(u, v, H(u, v), rand() * 6.28);
      add(bush.clone().scale(1.5, 1.3, 1.4), '#4f7d3a', 0, 1.0, 0);
      add(bush.clone().scale(0.6, 0.5, 0.6), '#a68cc9', 0.6, 1.9, 0.3);
      add(bush.clone().scale(0.5, 0.45, 0.5), '#b9a2d8', -0.5, 1.7, -0.4);
    }
  }

  // Postilaatikko tien vieressä polun suulla
  {
    const flat = road.halfWidth + road.shoulder;
    const u = 3.4, v = flat + 0.9;
    const add = group(u, v, H(u, v));
    add(box(0.09, 1.15, 0.09), '#6c655b', 0, 0.57, 0);
    add(box(0.5, 0.32, 0.28), '#e3c53a', 0, 1.25, -0.04);
  }
}

// --- Tukkikämppä hakkuuaukealla: harmaa lautakämppä ruosteisella peltikatolla, tukkipinot,
//     peräkärry, tynnyri, laatikot ja työkalut ---------------------------------------------
function buildLogCamp({ scene, world, RAPIER, terrain, road, fr, rand }) {
  const kit = yardKit({ scene, world, RAPIER, terrain, fr });
  const { body, H, group, box, groundRange, collider, window6 } = kit;
  const V = fr.yard.offset;

  // Kämppä: pitkä sivu kohti tietä (-z), harja tien suuntaan
  {
    const u = 0, v = V + 3, L = 8.5, D = 5, wallH = 2.5;
    const [lo, hi] = groundRange(u, v, L + 1, D + 1);
    const floor = hi + 0.35;
    const add = group(u, v, floor);
    const board = '#8d877b', batten = '#6b665c', light = '#a29b8d';
    add(box(L + 0.1, floor - lo + 0.2, D + 0.1), '#5e5a52', 0, -(floor - lo) / 2 + 0.05, 0);   // kiviperustus
    add(box(L, wallH, D), board, 0, wallH / 2, 0);
    // Pystylaudoitus: rimat ja muutama vaaleampi, vaihdettu lauta
    for (let x = -L / 2 + 0.25; x < L / 2; x += 0.5) {
      for (const z of [-D / 2 - 0.03, D / 2 + 0.03]) add(box(0.08, wallH, 0.05), batten, x, wallH / 2, z);
    }
    for (let z = -D / 2 + 0.25; z < D / 2; z += 0.5) {
      for (const x of [-L / 2 - 0.03, L / 2 + 0.03]) add(box(0.05, wallH, 0.08), batten, x, wallH / 2, z);
    }
    for (const x of [-3.1, 1.4, 3.6]) add(box(0.42, wallH - 0.1, 0.04), light, x, wallH / 2, -D / 2 - 0.01);
    // Päätykolmiot laudoitettuna
    for (const sx of [-1, 1]) {
      add(gableRoofGeometry(0.06, 1.6, D, 0), board, sx * (L / 2 - 0.02), wallH + 0.8, 0);
    }
    // Peltikatto: harmaa, ruosteläikkiä ja poimut lappeen suuntaan
    const rise = 1.6, oh = 0.4, run = D / 2 + oh;
    add(gableRoofGeometry(L, rise, D, oh), '#878b8c', 0, wallH + rise / 2, 0);
    const ang = Math.atan2(rise, run), len = Math.hypot(rise, run);
    const strip = (x, w, side, color, t0 = 0, t1 = 1, lift = 0.03) => {
      const l = len * (t1 - t0), mid = (t0 + t1) / 2;
      const m = add(box(w, 0.03, l), color, x, wallH + rise - rise * mid + lift, side * run * mid);
      m.rotation.x = side * ang;
    };
    for (const side of [-1, 1]) {
      for (let x = -L / 2 - oh + 0.2; x < L / 2 + oh; x += 0.45) strip(x, 0.05, side, '#6f7374');
    }
    for (const [x, w, side, t0, t1] of [[-2.6, 1.3, -1, 0.15, 0.7], [0.8, 0.9, -1, 0.4, 1], [2.9, 1.5, -1, 0.05, 0.45],
      [-1.2, 1.0, 1, 0.3, 0.9], [2.2, 1.2, 1, 0.1, 0.6]]) strip(x, w, side, '#9a5634', t0, t1, 0.05);
    // Peltipiippu katolla
    add(new THREE.CylinderGeometry(0.16, 0.16, 1.6, 10), '#3d3b38', -2.6, wallH + rise * 0.55 + 0.6, 0.9);
    add(new THREE.ConeGeometry(0.32, 0.25, 10), '#3d3b38', -2.6, wallH + rise * 0.55 + 1.5, 0.9);
    // Ovi, ikkuna ja betoniportaat
    add(box(1.05, 2.0, 0.08), '#5d6670', 0.6, 1.0, -D / 2 - 0.06);
    add(box(1.25, 2.15, 0.05), '#6b665c', 0.6, 1.05, -D / 2 - 0.04);
    add(box(0.06, 0.06, 0.08), '#c8c2b5', 0.95, 1.0, -D / 2 - 0.11);   // kahva
    window6(add, -2.2, 1.5, -D / 2, -1, 0.95, 0.85, '#a8a294');
    window6(add, 2.8, 1.5, D / 2, 1, 0.95, 0.85, '#a8a294');
    const step = Math.max(0.2, Math.min(0.7, floor - H(u + 0.6, v - D / 2 - 0.9)));
    add(box(1.6, step, 0.9), '#8c8a84', 0.6, -step / 2, -D / 2 - 0.45);
    add(box(1.4, step * 0.5, 0.5), '#8c8a84', 0.6, -step * 0.75, -D / 2 - 1.05);
    collider(u, v, lo, floor + wallH + rise, L / 2 + 0.3, D / 2 + 0.3);
  }

  // Tukkipinot: kuori tumma, päät vaaleat (pystyvärit), yksi instanssierä per pino
  const logGeo = (() => {
    const g = new THREE.CylinderGeometry(1, 1, 1, 8, 1).rotateZ(Math.PI / 2);
    const n = g.attributes.position.count, colors = new Float32Array(n * 3);
    const bark = new THREE.Color('#5a3b27'), wood = new THREE.Color('#e0b46e');
    const nrm = g.attributes.normal;
    for (let i = 0; i < n; i++) {
      const c = Math.abs(nrm.getX(i)) > 0.9 ? wood : bark;   // päätyjen normaalit x-suuntaan
      colors.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  })();
  const logMat = flatMaterial('#ffffff', { vertexColors: true });
  const pile = (u, v, rot, len, rows) => {
    const batch = new InstanceBatch(logGeo, logMat);
    const [x0, z0] = fr.world(u, v);
    const y0 = H(u, v) - 0.1;
    const yaw = fr.yaw + rot;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    const tint = new THREE.Color();
    let y = y0, width = 0;
    for (let row = rows; row >= 1; row--) {
      const r = 0.36;
      const across = (row - 1) * r * 2;
      width = Math.max(width, across);
      for (let i = 0; i < row; i++) {
        const lr = r * (0.85 + rand() * 0.3);
        const off = -across / 2 + i * r * 2;            // poikittain pinossa
        const along = (rand() - 0.5) * 0.6;              // päät epätasaisesti
        const lx = along, lz = off;
        p.set(x0 + Math.cos(yaw) * lx + Math.sin(yaw) * lz, y + lr, z0 - Math.sin(yaw) * lx + Math.cos(yaw) * lz);
        q.setFromAxisAngle(UP, yaw + (rand() - 0.5) * 0.06);
        sc.set(len * (0.9 + rand() * 0.15), lr, lr);
        m.compose(p, q, sc);
        batch.add(m, tint.setScalar(0.85 + rand() * 0.25));
      }
      y += r * 1.7;
    }
    batch.build(scene);
    addBoxCollider(world, RAPIER, body, x0, (y0 + y) / 2, z0, len / 2, (y - y0) / 2, width / 2 + 0.4, yaw);
  };
  pile(-10.5, V + 1, 0.05, 6.5, 5);
  pile(9.5, V + 2.5, -0.12, 7.5, 6);

  // Ruosteinen tynnyri ja ämpäri
  {
    const u = 4.6, v = V - 0.5;
    const add = group(u, v, H(u, v));
    add(new THREE.CylinderGeometry(0.42, 0.42, 1.2, 14).translate(0, 0.6, 0), '#8a4a2a', 0, 0, 0);
    for (const y of [0.3, 0.9]) add(new THREE.CylinderGeometry(0.44, 0.44, 0.06, 14), '#6d3a22', 0, y, 0);
    add(new THREE.CylinderGeometry(0.4, 0.4, 0.03, 14), '#5a3020', 0, 1.2, 0);
    const [x, z] = fr.world(u, v);
    addCylinderCollider(world, RAPIER, body, x, H(u, v), z, 1.2, 0.45);
  }

  // Peräkärry: lavassa kivi, aisa maassa
  {
    const u = 6.5, v = V - 6, rot = 0.35;
    const [lo, hi] = groundRange(u, v, 3.0, 1.8, rot);
    const yb = (lo + hi) / 2 + 0.55;
    const add = group(u, v, yb, rot);
    const rust = '#7b4a2c', grey = '#5a6068';
    add(box(2.6, 0.08, 1.5), '#6f5638', 0, 0, 0);                 // lava
    for (const z of [-0.75, 0.75]) add(box(2.6, 0.4, 0.06), rust, 0, 0.2, z);
    for (const x of [-1.3, 1.3]) add(box(0.06, 0.4, 1.5), rust, x, 0.2, 0);
    const wheel = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12).rotateX(Math.PI / 2);
    for (const z of [-0.88, 0.88]) {
      add(wheel, '#232323', 0.1, -0.24, z);
      add(new THREE.CylinderGeometry(0.14, 0.14, 0.24, 8).rotateX(Math.PI / 2), grey, 0.1, -0.24, z);
    }
    for (const z of [-0.35, 0.35]) {                                 // aisa
      const bar = add(box(1.6, 0.07, 0.07), grey, -2.0, -0.25, z * 0.6);
      bar.rotation.z = 0.32;
      bar.rotation.y = z > 0 ? -0.2 : 0.2;
    }
    add(new THREE.DodecahedronGeometry(0.45, 0), '#7d7a74', 0.3, 0.35, 0.1);
    collider(u, v, yb - 0.6, yb + 0.5, 1.4, 0.85, rot);
  }

  // Puulaatikot, pölkky kirveineen, lapiot, kanisteri ja kettinki
  {
    const crate = (u, v, rot, w, h, d, open = false) => {
      const [lo] = groundRange(u, v, w, d, rot);
      const add = group(u, v, lo, rot);
      if (open) {
        add(box(w, 0.06, d), '#7e5a35', 0, 0.03, 0);
        for (const z of [-d / 2, d / 2]) add(box(w, h, 0.06), '#9b6b3e', 0, h / 2, z);
        for (const x of [-w / 2, w / 2]) add(box(0.06, h, d), '#8e6238', x, h / 2, 0);
      } else {
        add(box(w, h, d), '#9b6b3e', 0, h / 2, 0);
        for (const x of [-w / 2 + 0.08, w / 2 - 0.08]) add(box(0.1, h + 0.01, d + 0.02), '#7e5a35', x, h / 2, 0);
      }
      collider(u, v, lo, lo + h, w / 2, d / 2, rot);
    };
    crate(10.5, V - 6.5, 0.25, 1.6, 0.6, 0.9);
    crate(8.2, V - 8.8, -0.15, 1.4, 0.45, 0.8, true);
    crate(-5.6, V - 1.5, 0.1, 1.2, 0.5, 0.8, true);

    // Pölkky ja kirves
    {
      const u = -4, v = V - 3.2;
      const add = group(u, v, H(u, v), 0.6);
      add(new THREE.CylinderGeometry(0.4, 0.45, 0.6, 9).translate(0, 0.3, 0), '#7a5b3c', 0, 0, 0);
      add(new THREE.CylinderGeometry(0.38, 0.38, 0.02, 9), '#d2a868', 0, 0.61, 0);
      const handle = add(box(0.05, 0.8, 0.05), '#a57a4c', 0.12, 0.95, 0);
      handle.rotation.z = -0.35;
      add(box(0.24, 0.13, 0.05), '#5c6066', 0.02, 0.62, 0);
      for (let k = 0; k < 4; k++) {                                   // halkoja maassa
        const piece = add(box(0.38, 0.13, 0.13), '#c9a678', 0.6 + rand() * 0.8, 0.07, -0.6 + rand() * 1.2);
        piece.rotation.y = rand() * 3;
      }
    }
    // Lapiot nojaamassa seinään ja maassa
    const shovel = (u, v, y, rotY, tilt) => {
      const add = group(u, v, y, rotY);
      const h = add(box(0.05, 1.3, 0.05), '#a57a4c', 0, 0.65, 0);
      const b = add(box(0.26, 0.32, 0.03), '#4d5358', 0, 0.0, 0);
      for (const o of [h, b]) o.rotation.x = tilt;
      if (tilt > 1) { h.position.set(0, 0.05, 0.65); b.position.set(0, 0.05, -0.05); }
    };
    shovel(2.6, V + 0.15, H(2.6, V + 0.15), 0, 0.25);
    shovel(5.2, V - 4.2, H(5.2, V - 4.2), 1.1, Math.PI / 2);
    // Kanisteri ja kettinkikiepit
    {
      const u = 3.6, v = V - 2.6;
      const add = group(u, v, H(u, v), 0.4);
      add(box(0.32, 0.46, 0.16), '#b8322a', 0, 0.23, 0);
      add(box(0.06, 0.08, 0.06), '#2c2c2c', 0.1, 0.5, 0);
    }
    for (const [u, v] of [[2.2, V - 6.8], [2.8, V - 7.3]]) {
      const add = group(u, v, H(u, v) + 0.04, rand() * 6);
      const ring = add(new THREE.TorusGeometry(0.42, 0.04, 5, 16), '#3b3b3b', 0, 0, 0);
      ring.rotation.x = Math.PI / 2;
    }
  }
}

// --- Keltainen talo (Ouninpohjan "keltaisen talon hyppy"): puolitoistakerroksinen
//     vaakavuorattu talo, valkoiset nurkkalaudat ja ikkunat, päädyssä vinoneliöikkuna,
//     frontoni tien puolella, korkea kivijalka, koivu ja pensaita ----------------------------
function buildYellowHouse({ scene, world, RAPIER, terrain, road, fr, rand }) {
  const kit = yardKit({ scene, world, RAPIER, terrain, fr });
  const { H, group, box, uvAlong, groundRange, collider, window6 } = kit;
  const V = fr.yard.offset;
  const yellow = '#e2c36a', siding = '#c7a653', white = '#f2efe6', roofC = '#45494d';

  // Talo: pitkä sivu tien suuntaan, pääty kohti lähestyviä autoja (-u)
  const u = 0, v = V + 1, L = 10, D = 7.2, wallH = 4.3, rise = 3.3, oh = 0.45;
  const [lo, hi] = groundRange(u, v, L + 1, D + 1);
  const floor = hi + 0.7;   // korkea kivijalka (kellari)
  const add = group(u, v, floor);
  add(box(L + 0.2, floor - lo + 0.3, D + 0.2), '#6f6c66', 0, -(floor - lo) / 2 + 0.1, 0);
  add(box(L + 0.24, 0.12, D + 0.24), '#5c5954', 0, -0.06, 0);   // sokkelin reuna
  add(box(L, wallH, D), yellow, 0, wallH / 2, 0);
  // Vaakavuoraus: varjoviivat seinissä
  for (let y = 0.3; y < wallH - 0.1; y += 0.3) {
    add(box(L + 0.02, 0.035, 0.02), siding, 0, y, -D / 2 - 0.01);
    add(box(L + 0.02, 0.035, 0.02), siding, 0, y, D / 2 + 0.01);
    add(box(0.02, 0.035, D + 0.02), siding, -L / 2 - 0.01, y, 0);
    add(box(0.02, 0.035, D + 0.02), siding, L / 2 + 0.01, y, 0);
  }
  for (const [cx, cz] of [[L / 2, D / 2], [-L / 2, D / 2], [L / 2, -D / 2], [-L / 2, -D / 2]]) {
    add(box(0.24, wallH, 0.24), white, cx, wallH / 2, cz);   // nurkkalaudat
  }
  add(box(L + 0.12, 0.2, D + 0.12), white, 0, wallH - 0.1, 0);   // räystäslauta
  // Päätykolmiot (vuorattuina) ja jyrkkä harjakatto
  for (const sx of [-1, 1]) add(gableRoofGeometry(0.08, rise, D, 0), yellow, sx * (L / 2 - 0.03), wallH + rise / 2, 0);
  add(gableRoofGeometry(L, rise, D, oh), roofC, 0, wallH + rise / 2, 0);
  add(box(L + oh * 2 + 0.05, 0.14, 0.3), '#3a3d40', 0, wallH + rise + 0.02, 0);   // harjapelti
  add(box(0.8, 1.6, 0.8), '#5b5148', -1.5, wallH + rise + 0.3, 0.9);              // savupiippu
  add(box(1.0, 0.12, 1.0), '#4a443e', -1.5, wallH + rise + 1.15, 0.9);
  // Ikkunat pitkillä sivuilla
  for (const wx of [-3.3, -0.3, 3.0]) {
    window6(add, wx, 1.7, -D / 2, -1, 1.0, 1.35, white);
    window6(add, wx, 1.7, D / 2, 1, 1.0, 1.35, white);
  }
  // Päädyt: kaksi alaikkunaa, yläkerran ikkuna ja vinoneliöikkuna
  for (const sx of [-1, 1]) {
    const addEnd = group(...uvAlong(u, v, sx * L / 2, 0), floor, sx * Math.PI / 2);
    window6(addEnd, -1.7, 1.7, 0, 1, 1.0, 1.35, white);
    window6(addEnd, 1.7, 1.7, 0, 1, 1.0, 1.35, white);
    window6(addEnd, 0.4, wallH + 0.6, 0, 1, 1.0, 1.2, white);
    const dia = addEnd(box(0.55, 0.55, 0.1), white, -1.6, wallH + 1.0, 0.05);
    dia.rotation.z = Math.PI / 4;
    const glass = addEnd(box(0.36, 0.36, 0.1), '#2a333b', -1.6, wallH + 1.0, 0.08);
    glass.rotation.z = Math.PI / 4;
  }
  // Frontoni tien puoleisella lappeella
  {
    const fw = 3.0, fd = 2.4, fh = 2.0, fx = 2.2;
    const fz = -D / 2 + fd / 2 - 0.2;
    add(box(fw, fh, fd), yellow, fx, wallH + fh / 2, fz);
    for (const cx of [-fw / 2, fw / 2]) add(box(0.2, fh, 0.2), white, fx + cx, wallH + fh / 2, fz - fd / 2);
    add(gableRoofGeometry(fd, 1.3, fw, 0.3).rotateY(Math.PI / 2), roofC, fx, wallH + fh + 0.65, fz);
    add(gableRoofGeometry(0.06, 1.3, fw, 0), yellow, fx, wallH + fh + 0.65, fz - fd / 2 + 0.03).rotation.y = Math.PI / 2;
    window6(add, fx, wallH + 1.0, fz - fd / 2, -1, 1.0, 1.2, white);
  }
  // Ovi takana sivulla ja portaat
  add(box(1.0, 2.1, 0.08), '#6d5a43', 3.3, 1.05, D / 2 + 0.05);
  const step = Math.max(0.3, floor - H(u + 3.3, v + D / 2 + 0.8));
  add(box(1.6, step, 1.2), '#7f7c76', 3.3, -step / 2, D / 2 + 0.6);
  collider(u, v, lo, floor + wallH + rise, L / 2 + 0.2, D / 2 + 0.2);

  // Koivu tien puolella ja ruskeat pensaat kivijalan vieressä
  birch(kit, world, RAPIER, fr, 1.2, V - 5.5, 9.5, rand);
  birch(kit, world, RAPIER, fr, -8.5, V + 6, 8, rand);
  const bush = new THREE.IcosahedronGeometry(1, 0);
  for (const [bu, bv, sc] of [[-3.5, V - 4.2, 1.1], [-1.2, V - 4.4, 0.9], [3.8, V - 4.0, 1.2], [6.2, V - 3.6, 0.9], [-6.6, V - 1, 1.0]]) {
    const a = group(bu, bv, H(bu, bv), rand() * 6.28);
    a(bush.clone().scale(1.3 * sc, 0.9 * sc, 1.0 * sc), ['#6d4a3c', '#7a5544', '#5d4a3a'][(rand() * 3) | 0], 0, 0.6 * sc, 0);
  }
}
