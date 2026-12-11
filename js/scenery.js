// Metsäteeman puut ja kivet. Piirretään InstancedMesh-olioina (yksi piirtokutsu per tyyppi)
// ja niille luodaan staattiset törmäysmuodot. Tien varteen tulee tiheämpää metsää.
// layout (sceneryFIN.js) = hakkuuaukeat ja pellot, joille ei tule puita, sekä pihat.
// Pihat (layout.clearAt) poistetaan vasta arvonnan jälkeen ja sijoittelupäätökset tehdään
// maastolla ilman pihojen tasanteita, joten muu metsä pysyy täsmälleen samana.

import * as THREE from 'three';
import { createNoise2D, mulberry32 } from './noise.js';
import { InstanceBatch, treeKept } from './sceneryKit.js';

export function createScenery(scene, world, RAPIER, terrain, road, options = {}, layout = null) {
  const rand = mulberry32(options.seed ?? 99);
  const forest = createNoise2D(31);
  const roadside = createNoise2D(57);   // vaihtelee tienvarren metsän ja aukeiden välillä
  const fixedBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const limit = terrain.half * 0.8;                        // reunavuorten alkuun asti
  const roadClear = road.halfWidth + road.shoulder + 3.5;  // tien vapaa käytävä (tilaa sladeille)
  const cover = options.forestCover ?? 0;                  // > 0 = tiheämpi metsä

  const baseH = terrain.baseHeightAt ?? terrain.heightAt;
  const clearAt = layout?.clearAt ?? null;
  const slopeAt = (x, z) => {
    const dx = baseH(x + 1, z) - baseH(x - 1, z);
    const dz = baseH(x, z + 1) - baseH(x, z - 1);
    return Math.hypot(dx, dz) / 2;
  };

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();

  // --- Puut ------------------------------------------------------------------
  const TREE_COUNT = options.trees ?? 2600;
  const TREE_SCALE = options.treeScale ?? 2;   // kuusten koko (1 = alkuperäinen pieni kuusi)
  const trunkGeo = new THREE.CylinderGeometry(0.2, 0.3, 1.6, 6).translate(0, 0.8, 0);
  const leafGeoA = new THREE.ConeGeometry(1.5, 2.6, 7).translate(0, 2.6, 0);
  const leafGeoB = new THREE.ConeGeometry(1.05, 2.0, 7).translate(0, 3.8, 0);

  const trunkMat = new THREE.MeshStandardMaterial({ color: '#7a5233', flatShading: true, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 1 });

  const trunks = new InstanceBatch(trunkGeo, trunkMat, { tag: 'tree' });
  const leavesA = new InstanceBatch(leafGeoA, leafMat, { tag: 'tree' });
  const leavesB = new InstanceBatch(leafGeoB, leafMat, { tag: 'tree' });
  // Sävyvaihtelu: perusvihreät + tumma sinertävä kuusi ja vaaleampi kellertävä.
  // TREE_TINT = vaihtelun voimakkuus (0 = vanha hienovarainen vaihtelu, 1 = oletus, isompi = rajumpi)
  const leafColors = ['#2f7d3b', '#3b8f45', '#2a6e3a', '#4a9a3f', '#235a3e', '#5b9140'].map((c) => new THREE.Color(c));
  const TREE_TINT = options.treeTint ?? 1;
  const tintNoise = createNoise2D(83);   // sävy vaihtelee alueittain: lähekkäiset puut samansävyisiä
  const colLow = new THREE.Color();      // alempi oksakerros hieman tummempi -> syvyyttä

  let placed = 0;

  // Puiden vähimmäisväli (m, runkojen keskipisteiden etäisyys): liian lähelle osuva puu jätetään
  // pois. Tarkistus tehdään vasta arvonnan jälkeen, joten muiden puiden paikat eivät muutu.
  const TREE_MIN_DIST = options.treeMinDist ?? 2;
  const cell = Math.max(TREE_MIN_DIST, 1);
  const grid = new Map();
  const key = (cx, cz) => cx * 73856093 ^ cz * 19349663;
  const tooClose = (x, z) => {
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const list = grid.get(key(cx + i, cz + j));
        if (!list) continue;
        for (let k = 0; k < list.length; k += 2) {
          const dx = list[k] - x, dz = list[k + 1] - z;
          if (dx * dx + dz * dz < TREE_MIN_DIST * TREE_MIN_DIST) return true;
        }
      }
    }
    return false;
  };
  const remember = (x, z) => {
    const kk = key(Math.floor(x / cell), Math.floor(z / cell));
    const list = grid.get(kk);
    if (list) list.push(x, z); else grid.set(kk, [x, z]);
  };

  /**
   * Arpoo puita alueelle: sample(rnd) palauttaa [x, z] tai null (ei kelpaa), count = montako
   * puuta arvotaan. Sama metsän tiheys, tien varsi ja rinne-/korkeusrajat kaikkialla.
   */
  const plantTrees = (rnd, count, maxAttempts, sample) => {
    let made = 0;
    for (let attempt = 0; attempt < maxAttempts && made < count; attempt++) {
      const p = sample(rnd);
      if (!p) continue;
      const [x, z] = p;
      const rd = terrain.roadDistanceAt(x, z);
      if (rd < roadClear) continue;
      if (layout && layout.zoneAt(x, z) > 0) continue;   // hakkuuaukea tai pelto

      // Metsiköt ryhmiin
      const f = forest(x * 0.012, z * 0.012) + cover;
      let chance = f > 0.15 ? 0.6 : f > -0.1 ? 0.3 : 0.015;
      // Tien varressa vuorottelevat tiheä metsä ja aukeat kohdat
      if (rd < 40) {
        const dense = roadside(x * 0.018, z * 0.018) > -0.25;
        if (dense) chance = Math.max(chance, 1 - (rd - roadClear) * 0.012);
      }
      if (rnd() > chance) continue;

      if (slopeAt(x, z) > 0.5) continue;
      if (baseH(x, z) > 22) continue;

      const s = (0.8 + rnd() * 0.7) * TREE_SCALE;
      const sy = s * (0.85 + rnd() * 0.35);
      const yaw = rnd() * Math.PI * 2;
      // Sama määrä rnd()-kutsuja kuin ennen, joten puiden paikat eivät muutu
      const pick = rnd(), bright = rnd();
      const nColors = TREE_TINT > 0 ? leafColors.length : 4;
      col.copy(leafColors[Math.floor(pick * nColors)]);
      const g = tintNoise(x * 0.008, z * 0.008);   // -1..1: alueen sävy
      col.offsetHSL(g * 0.03 * TREE_TINT, g * 0.06 * TREE_TINT, g * 0.035 * TREE_TINT);
      col.multiplyScalar(0.9 + bright * 0.2 + (bright - 0.5) * 0.2 * TREE_TINT);
      colLow.copy(col).multiplyScalar(1 - 0.12 * Math.min(TREE_TINT, 1));
      made++;
      if (clearAt && clearAt(x, z)) continue;   // piha
      if (TREE_MIN_DIST > 0 && tooClose(x, z)) continue;   // toisen puun sisällä
      remember(x, z);
      if (!treeKept(x, z)) continue;   // Low-tason harvennus (settings.js treeDensity)

      const h = terrain.heightAt(x, z);
      pos.set(x, h - 0.15 * TREE_SCALE, z);   // runko hieman maan sisään rinteessä
      q.setFromAxisAngle(up, yaw);
      scl.set(s, sy, s);
      m.compose(pos, q, scl);
      trunks.add(m);
      leavesA.add(m, colLow);
      leavesB.add(m, col);

      world.createCollider(
        RAPIER.ColliderDesc.cylinder(1.6 * sy, 0.35 * s).setTranslation(x, h + 1.6 * sy, z),
        fixedBody,
      );
      placed++;
    }
    return made;
  };

  // Pääalue reunavuorten alkuun asti (arvontajärjestys sama kuin ennen: rand)
  plantTrees(rand, TREE_COUNT, 120000, (rnd) => [(rnd() * 2 - 1) * limit, (rnd() * 2 - 1) * limit]);

  // Reunakaista (options.edgeTrees): radoille, joiden reunoilla ei ole vuoria. Oma arvonta,
  // joten pääalueen puut ja kivet pysyvät täsmälleen ennallaan.
  if (options.edgeTrees) {
    const outer = terrain.half - 3;
    plantTrees(mulberry32((options.seed ?? 99) + 7919), options.edgeTrees, options.edgeTrees * 30, (rnd) => {
      const x = (rnd() * 2 - 1) * outer, z = (rnd() * 2 - 1) * outer;
      return Math.max(Math.abs(x), Math.abs(z)) > limit ? [x, z] : null;
    });
  }
  for (const batch of [trunks, leavesA, leavesB]) batch.build(scene);

  // --- Kivet -----------------------------------------------------------------
  const ROCK_COUNT = options.rocks ?? 240;
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 1 });
  const rocks = new InstanceBatch(rockGeo, rockMat);
  const rockPos = rockGeo.getAttribute('position');
  const tmp = new THREE.Vector3();
  const euler = new THREE.Euler();

  let rockCount = 0;
  let rocksGenerated = 0;
  for (let attempt = 0; attempt < 6000 && rocksGenerated < ROCK_COUNT; attempt++) {
    const x = (rand() * 2 - 1) * limit;
    const z = (rand() * 2 - 1) * limit;
    const size = 0.5 + Math.pow(rand(), 2) * 2.2;
    if (terrain.roadDistanceAt(x, z) < roadClear + size * 1.5) continue;
    if (layout && layout.fieldAt(x, z) > 0) continue;  // ei kiviä pelloille
    scl.set(size * (0.8 + rand() * 0.6), size * (0.5 + rand() * 0.4), size * (0.8 + rand() * 0.6));
    pos.set(x, terrain.heightAt(x, z) - scl.y * 0.3, z);
    q.setFromEuler(euler.set(rand() * 0.6, rand() * Math.PI * 2, rand() * 0.6));
    col.setHSL(0.08, 0.05 + rand() * 0.06, 0.42 + rand() * 0.14);
    rocksGenerated++;
    if (clearAt && clearAt(x, z)) continue;   // piha
    m.compose(pos, q, scl);
    rocks.add(m, col);

    // Kuperan kuoren törmäysmuoto täsmälleen kiven muodosta
    const pts = new Float32Array(rockPos.count * 3);
    for (let k = 0; k < rockPos.count; k++) {
      tmp.fromBufferAttribute(rockPos, k).applyMatrix4(m);
      pts[k * 3] = tmp.x; pts[k * 3 + 1] = tmp.y; pts[k * 3 + 2] = tmp.z;
    }
    const desc = RAPIER.ColliderDesc.convexHull(pts);
    if (desc) world.createCollider(desc.setFriction(0.7), fixedBody);
    rockCount++;
  }
  rocks.build(scene);
}
