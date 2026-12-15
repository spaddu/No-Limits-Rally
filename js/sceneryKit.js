// Yhteiset apuvälineet maisemaelementeille (puut, rakennukset, kivet…).

import * as THREE from 'three';
import { createNoise2D } from './noise.js';
import { GRAPHICS } from './settings.js';

export const UP = new THREE.Vector3(0, 1, 0);

/** Maaston kaltevuus (nousu per metri) kohdassa (x, z). */
export function slopeAt(terrain, x, z) {
  const dx = terrain.heightAt(x + 1, z) - terrain.heightAt(x - 1, z);
  const dz = terrain.heightAt(x, z + 1) - terrain.heightAt(x, z - 1);
  return Math.hypot(dx, dz) / 2;
}

export function flatMaterial(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 1, metalness: 0, ...extra });
}

// --- Puiden harvennus (settings.js treeDensity, Low-taso) ----------------------------------
// Puu jätetään pois paikan perusteella (sama puu aina pois), joten arvonnat ja muiden
// kohteiden paikat eivät muutu. Kutsutaan treeBegin(x, z) ennen puun osien lisäämistä ja
// treeEnd() perään: välissä 'tree'-tagatut InstanceBatchit ja addCylinderCollider ohitetaan.
let treeSkip = false;
/** Jätetäänkö paikan (x, z) puu näkyviin? */
export function treeKept(x, z) {
  const d = GRAPHICS.treeDensity ?? 1;
  if (d >= 1) return true;
  let h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return h - Math.floor(h) < d;
}
export function treeBegin(x, z) { treeSkip = !treeKept(x, z); return !treeSkip; }
export function treeEnd() { treeSkip = false; }

/** Instanssipalan koko (m): kappaleet ryhmitellään tämän kokoisiin ruutuihin. */
export const INSTANCE_CELL = 160;

/**
 * Kokoaa monta samanlaista kappaletta InstancedMesh-olioiksi.
 * Kerää ensin add(matrix, color?) -kutsuilla, sitten build(scene).
 * Kappaleet jaetaan 96 m ruutuihin, ja jokainen ruutu on oma InstancedMesh, jotta
 * näkymän (ja varjokartan) ulkopuoliset ruudut jätetään piirtämättä.
 */
export class InstanceBatch {
  constructor(geometry, material, { castShadow = true, receiveShadow = true, cell = INSTANCE_CELL, tag = null } = {}) {
    // Grafiikkataso voi pienentää ruutua (settings.js instanceCell): piirtoetäisyys karsii tarkemmin
    if (GRAPHICS.instanceCell > 0) cell = Math.min(cell, GRAPHICS.instanceCell);
    this.geometry = geometry;
    this.material = material;
    this.matrices = [];
    this.colors = [];
    this.castShadow = castShadow;
    this.receiveShadow = receiveShadow;
    this.cell = cell;
    this.tag = tag;     // esim. 'tree': kehittäjän paneeli voi piilottaa kaikki puut   // isompi ruutu = vähemmän piirtokutsuja, mutta huonompi rajaus
    this.hasColor = false;
  }

  add(matrix, color = null) {
    if (treeSkip && this.tag === 'tree') return;   // harvennettu puu (treeBegin)
    this.matrices.push(matrix.clone());
    this.colors.push(color ? color.clone() : null);
    if (color) this.hasColor = true;
  }

  build(scene) {
    const n = this.matrices.length;
    if (!n) return null;
    const cells = new Map();
    for (let i = 0; i < n; i++) {
      const e = this.matrices[i].elements;
      const key = `${Math.floor(e[12] / this.cell)},${Math.floor(e[14] / this.cell)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(i);
    }
    const white = new THREE.Color(1, 1, 1);
    //const hasColor = this.colors.some(Boolean);
    const group = new THREE.Group();
    if (this.tag) group.userData.tag = this.tag;
    for (const list of cells.values()) {
      const mesh = new THREE.InstancedMesh(this.geometry, this.material, list.length);
      list.forEach((i, k) => {
        mesh.setMatrixAt(k, this.matrices[i]);
        if (this.hasColor) mesh.setColorAt(k, this.colors[i] ?? white);
      });
      // Varjot näkyvät vain, kun aurinko heittää varjoja (settings.js shadows: High-taso);
      // muuten liput eivät maksa mitään, koska varjokarttaa ei piirretä
      mesh.castShadow = this.castShadow;
      mesh.receiveShadow = this.receiveShadow;
      mesh.computeBoundingSphere();   // rajaus: ruudun kappaleiden yhteinen pallo
      group.add(mesh);
    }
    scene.add(group);
    return group;
  }
}

// Törmäysryhmät (Rapier: ylä 16 bittiä = jäsenyys, ala 16 = kenen kanssa törmää).
// Kaiteet (guardrails.js) ovat omassa ryhmässään, jota renkaiden säteet eivät näe: muuten
// kaidetta vasten nojaavan auton renkaat nousisivat kaiteen päälle ja auto kaatuisi.
export const RAIL_GROUPS = (0x0002 << 16) | 0xffff;
export const WHEEL_RAY_GROUPS = (0x0001 << 16) | (0xffff & ~0x0002);

/** Pystysuora sylinteri-törmäysmuoto (pohja kohdassa y). */
export function addCylinderCollider(world, RAPIER, body, x, y, z, height, radius) {
  if (treeSkip) return;   // harvennettu puu: ei törmäysmuotoa
  world.createCollider(
    RAPIER.ColliderDesc.cylinder(height / 2, radius).setTranslation(x, y + height / 2, z),
    body,
  );
}

/** Laatikko-törmäysmuoto, keskipiste (x, y, z), kierto pystyakselin ympäri. */
export function addBoxCollider(world, RAPIER, body, x, y, z, hx, hy, hz, rotY = 0) {
  const q = new THREE.Quaternion().setFromAxisAngle(UP, rotY);
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setTranslation(x, y, z)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    body,
  );
}

/** Laatikko, jonka yläosa kavennetaan harjakatoksi (harja x-suunnassa). */
export function gableRoofGeometry(w, h, d, overhang = 0.4) {
  const geo = new THREE.BoxGeometry(w + overhang * 2, h, d + overhang * 2);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > 0) pos.setZ(i, 0);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Kiviä maastoon. colorFn(rand) palauttaa värin. Kuperan kuoren törmäysmuoto.
 * clear = etäisyys tiehen, jonka sisälle ei sijoiteta.
 */
export function scatterRocks(scene, world, RAPIER, body, terrain, rand, { count, clear, limit, colorFn, sizeMax = 2.2, skip = null, batch: shared = null }) {
  // shared: valmis dodekaedri-InstanceBatch, johon kivet lisätään (kutsuja rakentaa sen itse):
  // samanmuotoiset kivet piirretään silloin yhdessä
  const geo = shared ? shared.geometry : new THREE.DodecahedronGeometry(1, 0);
  const batch = shared ?? new InstanceBatch(geo, flatMaterial('#ffffff'));
  const pos = geo.getAttribute('position');
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  let placed = 0;
  for (let attempt = 0; attempt < count * 30 && placed < count; attempt++) {
    const x = (rand() * 2 - 1) * limit;
    const z = (rand() * 2 - 1) * limit;
    const size = 0.5 + Math.pow(rand(), 2) * sizeMax;
    if (terrain.roadDistanceAt(x, z) < clear + size * 1.5) continue;
    if (skip && skip(x, z)) continue;
    s.set(size * (0.8 + rand() * 0.6), size * (0.5 + rand() * 0.4), size * (0.8 + rand() * 0.6));
    p.set(x, terrain.heightAt(x, z) - s.y * 0.3, z);
    q.setFromEuler(e.set(rand() * 0.6, rand() * Math.PI * 2, rand() * 0.6));
    m.compose(p, q, s);
    batch.add(m, colorFn(rand));
    const pts = new Float32Array(pos.count * 3);
    for (let k = 0; k < pos.count; k++) {
      tmp.fromBufferAttribute(pos, k).applyMatrix4(m);
      pts[k * 3] = tmp.x; pts[k * 3 + 1] = tmp.y; pts[k * 3 + 2] = tmp.z;
    }
    const desc = RAPIER.ColliderDesc.convexHull(pts);
    if (desc) world.createCollider(desc.setFriction(0.7), body);
    placed++;
  }
  if (!shared) batch.build(scene);
}

/**
 * Puiden sävyvaihtelu. Palauttaa funktion tint(color, x, z), joka sävyttää värin paikan mukaan:
 * alueittain (lähekkäiset puut samansävyisiä, tummempia/sinertäviä tai vaaleampia/kellertäviä
 * laikkuja) sekä puukohtaisesti. Ei käytä satunnaislukuja, joten puiden paikat eivät muutu.
 * amount = voimakkuus (0 = ei vaihtelua, 1 = oletus). Radan asetus: scenery.treeTint.
 */
export function treeTinter(seed, amount = 1) {
  const noise = createNoise2D(seed);
  return (col, x, z) => {
    if (!(amount > 0)) return col;
    const g = noise(x * 0.008, z * 0.008);                        // -1..1: alueen sävy
    let h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
    h = h - Math.floor(h) - 0.5;                                  // -0.5..0.5: puun oma sävy
    col.offsetHSL((g * 0.03 + h * 0.015) * amount, g * 0.06 * amount, (g * 0.035 + h * 0.06) * amount);
    return col;
  };
}
