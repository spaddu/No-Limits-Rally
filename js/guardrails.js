// Puiset kaiteet tien reunaan jyrkkien pudotusten kohdalle (tracks.js: scenery.guardrails).
// Vaaralliset kohdat haetaan automaattisesti: tien reunan takana maasto putoaa jyrkästi tien
// tasosta. Kaiteet ovat rikkoutumattomia ja niiden törmäysmuoto on yksi yhtenäinen, sileä ja
// kitkaton seinä per kaideosuus, joten kaidetta vasten voi nojata ilman että auto nykii tai
// tarttuu kiinni palojen saumoihin.
//
// options (kaikki valinnaisia, guardrails: true = oletukset):
//   drop       pudotus (m) tien tasosta 8 m tien reunan takana, josta kaide tulee (oletus 7);
//              maaston pitää olla alhaalla myös 15 m kohdalla, joten pelkkä penger ei riitä
//   minLength  lyhin kaide (m) (oletus 20)
//   extra      kaidetta jatketaan vaarakohdan molemmin puolin (m) (oletus 10)
//   gap        tätä lyhyemmät välit kaiteiden välissä täytetään (m) (oletus 25)
//   add        lisäkaiteet käsin: [{ from, to, side }] metreinä tien alusta, side -1/1
//   skip       ei kaidetta näillä väleillä: [[from, to], …] metreinä

import * as THREE from 'three';
import { InstanceBatch, flatMaterial, RAIL_GROUPS } from './sceneryKit.js';

export function buildGuardrails({ scene, world, RAPIER, terrain, road, options }) {
  const opt = options === true ? {} : options;
  const { xs, zs, hs, tx, tz, count, spacing } = road;
  const dropLimit = opt.drop ?? 7;
  const minLen = Math.round((opt.minLength ?? 20) / spacing);
  const gap = Math.round((opt.gap ?? 25) / spacing);
  const extra = Math.round((opt.extra ?? 10) / spacing);
  const offset = road.halfWidth + road.shoulder + 0.35;   // kaiteen etäisyys keskilinjasta
  const H = (x, z) => terrain.heightAt(x, z);
  const sideX = (s, side, o) => xs[s] - tz[s] * side * o;
  const sideZ = (s, side, o) => zs[s] + tx[s] * side * o;

  /** Kaiteet osuuksina { side, s0, s1 } (näyteindeksit). */
  const runs = [];
  for (const side of [-1, 1]) {
    const danger = new Uint8Array(count);
    for (let s = 0; s < count; s++) {
      if (road.bridgeSeg?.[s]) continue;   // sillalla on omat kaiteensa
      const near = hs[s] - H(sideX(s, side, offset + 8), sideZ(s, side, offset + 8));
      const far = hs[s] - H(sideX(s, side, offset + 15), sideZ(s, side, offset + 15));
      if (Math.min(near, far * 0.8) > dropLimit) danger[s] = 1;
    }
    // Laajennetaan vaarakohtia molempiin suuntiin (yhdistää myös lähekkäiset kohdat)
    const wide = new Uint8Array(count);
    for (let s = 0; s < count; s++) {
      if (!danger[s]) continue;
      wide.fill(1, Math.max(0, s - extra), Math.min(count, s + extra + 1));
    }
    // Täytetään lyhyet välit
    for (let s = 0, last = -1; s < count; s++) {
      if (!wide[s]) continue;
      if (last >= 0 && s - last > 1 && s - last <= gap) wide.fill(1, last, s);
      last = s;
    }
    for (const [a, b] of opt.skip ?? []) wide.fill(0, Math.max(0, Math.floor(a / spacing)), Math.min(count, Math.ceil(b / spacing) + 1));
    for (let s = 0; s < count; s++) if (road.bridgeSeg?.[s]) wide[s] = 0;
    for (let s = 0; s < count;) {
      if (!wide[s]) { s++; continue; }
      let e = s;
      while (e + 1 < count && wide[e + 1]) e++;
      if (e - s >= minLen) runs.push({ side, s0: s, s1: e });
      s = e + 1;
    }
  }
  for (const r of opt.add ?? []) {
    runs.push({ side: r.side, s0: Math.max(0, Math.round(r.from / spacing)), s1: Math.min(count - 1, Math.round(r.to / spacing)) });
  }

  // --- Grafiikka: tolpat 2,5 m välein ja kaksi vaakapuuta --------------------------------
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const posts = new InstanceBatch(unit, flatMaterial('#ffffff'));
  const rails = new InstanceBatch(unit, flatMaterial('#ffffff'));
  const woods = ['#7a5c3e', '#6e5236', '#836446', '#715539'].map((c) => new THREE.Color(c));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  const X = new THREE.Vector3(1, 0, 0);
  const d = new THREE.Vector3();
  let colorIdx = 0;
  const beam = (batch, a, b, w, h) => {
    d.subVectors(b, a);
    const len = d.length();
    q.setFromUnitVectors(X, d.normalize());
    m.compose(p.addVectors(a, b).multiplyScalar(0.5), q, sc.set(len + 0.04, h, w));
    batch.add(m, col.copy(woods[colorIdx++ % woods.length]));
  };
  const postStep = Math.max(1, Math.round(2.5 / spacing));

  // --- Törmäysmuoto: yhtenäinen trimesh-nauha per osuus ---------------------------------
  // Sisäpinta, yläpinta ja ulkopinta; FIX_INTERNAL_EDGES estää tökkäämisen kolmioiden saumoissa.
  // Kitka ja kimmoisuus 0 (Min-yhdistely): auto liukuu kaidetta pitkin eikä pomppaa siitä.
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const flags = RAPIER.TriMeshFlags?.FIX_INTERNAL_EDGES;

  for (const { side, s0, s1 } of runs) {
    const pt = (s, o, dy) => new THREE.Vector3(sideX(s, side, o), hs[s] + dy, sideZ(s, side, o));
    // Tolpat
    const idx = [];
    for (let s = s0; s < s1; s += postStep) idx.push(s);
    idx.push(s1);
    for (const s of idx) {
      const top = pt(s, offset, 1.0);
      const ground = Math.min(H(top.x, top.z), hs[s]) - 0.3;
      const bottom = Math.max(ground, hs[s] - 3.5);
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.atan2(-tz[s], tx[s]));
      m.compose(p.set(top.x, (top.y + bottom) / 2, top.z), q, sc.set(0.2, top.y - bottom, 0.2));
      posts.add(m, col.copy(woods[(s * 7) % woods.length]).multiplyScalar(0.85));
    }
    // Vaakapuut tolpasta tolppaan, vähän tien puolella tolppia
    for (let i = 0; i + 1 < idx.length; i++) {
      const a = idx[i], b = idx[i + 1];
      beam(rails, pt(a, offset - 0.13, 0.85), pt(b, offset - 0.13, 0.85), 0.07, 0.24);
      beam(rails, pt(a, offset - 0.13, 0.42), pt(b, offset - 0.13, 0.42), 0.07, 0.2);
    }
    // Törmäysmuoto: näkyvää kaidetta korkeampi seinä, jotta kori osuu aina pystypintaan
    // eikä pääse kaiteen yläreunan päälle (muuten auto jumittaa tai kaatuu kaiteen yli).
    const inner = offset - 0.2, outer = offset + 0.1;
    const verts = [];
    for (let s = s0; s <= s1; s++) {
      for (const [o, dy] of [[inner, -1.2], [inner, 2.6], [outer, 2.6], [outer, -1.2]]) {
        verts.push(sideX(s, side, o), hs[s] + dy, sideZ(s, side, o));
      }
    }
    const indices = [];
    const n = s1 - s0 + 1;
    for (let k = 0; k + 1 < n; k++) {
      for (let f = 0; f < 3; f++) {
        const a = k * 4 + f, b = a + 1, c = a + 4, e = b + 4;
        // Kolmioiden normaalit ulospäin (tielle päin sisäpinnassa); FIX_INTERNAL_EDGES vaatii tämän
        if (side < 0) indices.push(a, c, b, b, c, e);
        else indices.push(a, b, c, b, e, c);
      }
    }
    const desc = (flags != null
      ? RAPIER.ColliderDesc.trimesh(new Float32Array(verts), new Uint32Array(indices), flags)
      : RAPIER.ColliderDesc.trimesh(new Float32Array(verts), new Uint32Array(indices)))
      .setFriction(0)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
      .setRestitution(0)
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min)
      .setCollisionGroups(RAIL_GROUPS);
    world.createCollider(desc, body);
  }
  posts.build(scene);
  rails.build(scene);
  return runs;
}
