// Super WRC:n ulkonäkö: matala ja leveä Rally1-tyylinen viistoperäsedan, iso takasiipi,
// ohut LED-valonauha keulassa ja perässä, mustat monipuolavanteet ja sininen väritys.
// Vain grafiikkaa, fysiikka (törmäyslaatikko, renkaiden paikat) tulee car.js:stä ja cars.js:stä.
//
// Auton paikallinen koordinaatisto: +X eteenpäin, +Y ylös, +Z oikealle.
// Värit (cars.js model): body = kori ja katto, color = vaaleansiniset tarrat ja korostukset.

import * as THREE from 'three';

const HALF_W = 0.97;       // leveä kori, renkaat 0.69–1.03
const BEVEL = 0.04;
const SILL = -0.5;
const ARCH_R = 0.58;

const BELT = 0.24;         // ikkunoiden alareuna
const ROOF = 0.84;
const GH_W = 0.8;          // lasikopin puolileveys vyötäröllä
const TUMBLE = 0.26;       // lasikoppi kapenee ylöspäin
const TUMBLE_ANGLE = Math.atan((GH_W * TUMBLE) / (ROOF - BELT));

const sideZ = (y) => GH_W * (1 - TUMBLE * Math.min(Math.max((y - BELT) / (ROOF - BELT), 0), 1));

function shapeFrom(points) {
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) s.lineTo(x, y);
  return s;
}

function mat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.6, metalness: 0.05, ...extra });
}

/** Korin sivuprofiili: pitkä matala keula, viistoperä ja lyhyt takaluukku. */
function bodyPoints(wheelX) {
  const pts = [[-2.14, -0.3], [-2.02, SILL]];
  const arch = (cx) => {
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI - (i * Math.PI) / 8;
      pts.push([cx + ARCH_R * Math.cos(a), SILL + ARCH_R * Math.sin(a)]);
    }
  };
  arch(-wheelX);
  arch(wheelX);
  pts.push(
    [1.98, SILL], [2.16, -0.38], [2.19, -0.14],   // matala, terävä keula
    [2.12, 0.0], [1.62, 0.12],                    // pitkä, loiva konepelti
    [0.86, 0.22],                                 // tuulilasin juuri
    [-1.62, 0.29],                                // vyötärö
    [-2.0, 0.31], [-2.1, 0.2], [-2.16, -0.06],    // lyhyt takaluukku ja perä
  );
  return pts;
}

/** Korin kavennus leveyssuunnassa kohdassa (x, y): keula, perä ja olkalinja. */
function bodyTaper(x, y) {
  let f = 1;
  if (x > 1.5) f -= 0.13 * Math.min(1, (x - 1.5) / 0.7) ** 1.4;
  if (x < -1.75) f -= 0.08 * Math.min(1, (-1.75 - x) / 0.42) ** 1.4;
  if (y > 0.14) f -= 0.1 * Math.min(1, (y - 0.14) / 0.18);
  return f;
}

/** Konepellin pinnan korkeus kohdassa x (tuulilasin juuresta 0.86 keulaan 2.12, + viiste). */
function hoodY(x) {
  if (x >= 1.62) return 0.12 + ((x - 1.62) / (2.12 - 1.62)) * (0.0 - 0.12) + BEVEL;
  return 0.12 + ((1.62 - x) / (1.62 - 0.86)) * (0.22 - 0.12) + BEVEL;
}
const HOOD_TILT = Math.atan2(0.22 - 0.12, 0.86 - 1.62) + Math.PI;

function bodyGeometry(points) {
  const depth = 2 * (HALF_W - BEVEL);
  const g = new THREE.ExtrudeGeometry(shapeFrom(points), {
    depth, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL, bevelSegments: 1, curveSegments: 1,
  });
  g.translate(0, 0, -depth / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * bodyTaper(p.getX(i), p.getY(i)));
  g.computeVertexNormals();
  return g;
}

/** Litteä tarra kyljen pystysuoralle osalle (y < 0.14). */
function sideDecal(points, s, lift = 0.006) {
  const g = new THREE.ShapeGeometry(shapeFrom(points));
  g.translate(0, 0, s * (HALF_W + lift));
  return g;
}

// Kilpailunumero takasivuikkunaan (luodaan kerran)
let numberTex = null;
function numberTexture() {
  if (numberTex) return numberTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.font = 'italic bold 88px Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('1', 32, 52);
  numberTex = new THREE.CanvasTexture(c);
  numberTex.colorSpace = THREE.SRGBColorSpace;
  return numberTex;
}

/**
 * parts = käytössä olevat viritysosat (upgrades.js): näkyvät muutokset
 *   engine  korotettu ilmanottoaukko konepellissä   gearbox  tuplapakoputki
 *   brakes  levikkeet ja leveät helmat              weight   hiilikuitukonepelti ja -katto
 *   wing    kaksitasoinen jättisiipi (vakiona yksitasoinen)   (tyres = kullanväriset vanteet)
 */
export function buildSuperWrcBody({ add, tagPart = () => {}, glass, headlight, taillight }, C, M, parts = []) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const has = (id) => parts.includes(id);
  const bodyMat = mat(M.body ?? '#1f56c4', { roughness: 0.35, metalness: 0.2 });
  const accent = mat(M.color ?? '#6cc4ff', { roughness: 0.4 });
  const carbon = mat('#15161a', { roughness: 0.6 });
  const black = mat('#0b0c0e', { roughness: 0.8 });
  const white = mat('#f4f6f8', { roughness: 0.5 });
  const decal = (m) => { const d = m.clone(); d.side = THREE.DoubleSide; return d; };
  const decalAccent = decal(accent);
  const decalWhite = decal(white);

  const beam = (a, b, t, material, w = t) => {
    const d = b.clone().sub(a);
    const m = add(new THREE.BoxGeometry(d.length(), t, w), material, 0, 0, 0);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(V(1, 0, 0), d.normalize());
    return m;
  };

  // --- Kori ------------------------------------------------------------------
  add(bodyGeometry(bodyPoints(C.wheelX)), bodyMat, 0, 0, 0);

  // --- Lasikoppi: pitkä viistoperä ------------------------------------------
  const greenhouse = new THREE.ExtrudeGeometry(shapeFrom([
    [0.88, 0.2], [-0.02, ROOF], [-0.86, ROOF], [-1.84, 0.33], [-1.7, 0.26],
  ]), { depth: 2 * GH_W, bevelEnabled: false });
  greenhouse.translate(0, 0, -GH_W);
  const gp = greenhouse.getAttribute('position');
  for (let i = 0; i < gp.count; i++) gp.setZ(i, Math.sign(gp.getZ(i)) * sideZ(gp.getY(i)));
  greenhouse.computeVertexNormals();
  add(greenhouse, glass, 0, 0, 0);

  // Katto korin värinen (Weight cut: hiilikuitua), kattoilmanotto
  const roofW = 2 * sideZ(ROOF) + 0.04;
  if (has('weight')) tagPart('weight');
  add(new THREE.BoxGeometry(0.9, 0.06, roofW), has('weight') ? carbon : bodyMat, -0.44, ROOF + 0.01, 0);
  const rear = add(new THREE.BoxGeometry(0.5, 0.05, roofW * 0.96), has('weight') ? carbon : bodyMat, -1.08, ROOF - 0.1, 0);
  rear.rotation.z = Math.atan2(ROOF - 0.33, 1.84 - 0.86) * 0.98;
  tagPart(null);
  add(new THREE.BoxGeometry(0.3, 0.09, 0.36), carbon, -0.12, ROOF + 0.08, 0);          // kattoilmanotto
  add(new THREE.BoxGeometry(0.02, 0.07, 0.3), black, 0.03, ROOF + 0.08, 0);
  add(new THREE.BoxGeometry(0.9, 0.008, 0.1), decalAccent, -0.44, ROOF + 0.044, 0);   // kattoraita

  // Pilarit ja sivuikkunoiden kehykset
  const pillarMat = decal(bodyMat);
  const cPillar = [[-1.0, 0.26], [-1.7, 0.26], [-1.8, 0.33], [-0.92, ROOF + 0.005], [-0.82, ROOF + 0.005], [-0.9, 0.5]];
  for (const s of [-1, 1]) {
    const g = new THREE.ShapeGeometry(shapeFrom(cPillar));
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setZ(i, s * (sideZ(p.getY(i)) + 0.008));
    add(g, pillarMat, 0, 0, 0);
    beam(V(-0.48, 0.26, s * (sideZ(0.26) + 0.012)), V(-0.5, ROOF - 0.03, s * (sideZ(ROOF) + 0.012)), 0.06, carbon); // B-pilari
    beam(V(0.88, 0.2, s * (sideZ(0.2) - 0.01)), V(-0.02, ROOF, s * (sideZ(ROOF) - 0.01)), 0.07, carbon);           // A-pilari
    const num = add(new THREE.PlaneGeometry(0.16, 0.24), new THREE.MeshBasicMaterial({ map: numberTexture(), transparent: true }),
      -0.72, 0.55, s * (sideZ(0.55) + 0.014));
    num.rotation.set(-TUMBLE_ANGLE, s < 0 ? Math.PI : 0, 0, 'YXZ');
  }

  // --- Keula: LED-nauha, iso musta säleikkö, splitteri ----------------------
  // Ohut valonauha koko keulan leveydeltä ja kulmissa vinot "kulmakarvat"
  add(new THREE.BoxGeometry(0.05, 0.1, 1.5), black, 2.155, -0.04, 0);          // valonauhan musta tausta
  add(new THREE.BoxGeometry(0.04, 0.035, 1.42), headlight, 2.18, -0.02, 0);
  for (const s of [-1, 1]) {
    const brow = add(new THREE.BoxGeometry(0.46, 0.06, 0.07), headlight, 1.98, 0.03, s * 0.73);
    brow.rotation.set(0, s * 0.62, -0.18, 'YZX');
    add(new THREE.BoxGeometry(0.08, 0.2, 0.22), black, 2.16, -0.3, s * 0.76);           // jarrujen jäähdytys
    const canard = add(new THREE.BoxGeometry(0.24, 0.02, 0.18), carbon, 2.06, -0.32, s * 0.9);
    canard.rotation.z = 0.16;
    // Peilit
    add(new THREE.BoxGeometry(0.2, 0.11, 0.14), carbon, 0.66, 0.33, s * 0.95);
    add(new THREE.BoxGeometry(0.1, 0.04, 0.14), carbon, 0.7, 0.27, s * 0.86);
    // Konepellin ritilät (Weight cut -pelti peittää)
    if (!has('weight')) {
      const vent = add(new THREE.BoxGeometry(0.4, 0.02, 0.24), black, 1.45, hoodY(1.45) + 0.008, s * 0.42);
      vent.rotation.z = HOOD_TILT - Math.PI;
    }
  }
  add(new THREE.BoxGeometry(0.08, 0.3, 1.2), black, 2.19, -0.25, 0);            // iso alasäleikkö
  for (const z of [-0.4, -0.2, 0, 0.2, 0.4]) add(new THREE.BoxGeometry(0.06, 0.28, 0.03), carbon, 2.215, -0.25, z);
  add(new THREE.BoxGeometry(0.44, 0.04, 2.02), carbon, 2.04, SILL - 0.02, 0);   // etusplitteri
  add(new THREE.BoxGeometry(0.04, 0.04, 1.9), decalAccent, 2.25, SILL - 0.02, 0);   // splitterin reuna

  // --- Kyljet: tarrat, kylkiritilät, helmat ----------------------------------
  for (const s of [-1, 1]) {
    if (!has('brakes')) {
      for (const cx of [-C.wheelX, C.wheelX]) {   // levikkeiden mustat reunukset
        const n = 7;
        for (let i = 0; i < n; i++) {
          const a0 = Math.PI - (i * Math.PI) / n;
          const a1 = Math.PI - ((i + 1) * Math.PI) / n;
          const r = ARCH_R - BEVEL + 0.035;
          beam(V(cx + r * Math.cos(a0), SILL + r * Math.sin(a0), s * (HALF_W + 0.03)),
            V(cx + r * Math.cos(a1), SILL + r * Math.sin(a1), s * (HALF_W + 0.03)), 0.07, carbon, 0.1);
        }
      }
      add(new THREE.BoxGeometry(1.4, 0.12, 0.12), carbon, 0, SILL + 0.02, s * (HALF_W + 0.02));   // helmasiivet
    }
    // Ilmanpoistoaukko etupyörän takana
    for (let k = 0; k < 3; k++) {
      add(new THREE.BoxGeometry(0.035, 0.24, 0.02), black, 0.5 - k * 0.07, -0.14, s * (HALF_W + 0.01));
    }
    // Vaaleansininen nuoli kyljessä ja valkoinen viiva sen alla
    add(sideDecal([[-1.62, -0.3], [-0.2, -0.3], [0.32, 0.1], [-0.05, 0.1], [-0.4, -0.18], [-1.62, -0.18]], s, 0.009), decalAccent, 0, 0, 0);
    add(sideDecal([[-1.62, -0.36], [-0.25, -0.36], [0.45, 0.1], [0.36, 0.1], [-0.3, -0.33], [-1.62, -0.33]], s, 0.01), decalWhite, 0, 0, 0);
    // Oven sauma
    beam(V(-0.48, -0.42, s * (HALF_W + 0.007)), V(-0.47, 0.13, s * (HALF_W + 0.007)), 0.012, carbon);
  }

  // --- Perä: valonauha, diffuusori, siipi ------------------------------------
  add(new THREE.BoxGeometry(0.04, 0.05, 1.5), taillight, -2.13, 0.2, 0);        // valonauha koko leveydeltä
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.1, 0.24), taillight, -2.12, 0.15, s * 0.68);
  add(new THREE.BoxGeometry(0.03, 0.05, 1.3), decalAccent, -2.165, -0.02, 0);   // raita perässä
  add(new THREE.BoxGeometry(0.2, 0.22, 1.76), carbon, -2.12, -0.38, 0);         // diffuusori
  for (const z of [-0.5, -0.17, 0.17, 0.5]) add(new THREE.BoxGeometry(0.26, 0.22, 0.02), black, -2.16, -0.4, z);

  // Iso takasiipi joutsenkaulakiinnikkeillä; Rear wing -osa lisää toisen tason ja isot päätylevyt
  if (has('wing')) tagPart('wing');
  const wingY = has('wing') ? 0.96 : 0.88;
  const main = add(new THREE.BoxGeometry(0.5, 0.045, 1.9), carbon, -1.98, wingY, 0);
  main.rotation.z = 0.08;
  add(new THREE.BoxGeometry(0.46, 0.012, 0.14), decalAccent, -1.98, wingY + 0.027, 0);
  for (const s of [-1, 1]) {
    // Joutsenkaula: tuki takaluukusta siiven yläpuolelle ja koukku alas siipeen
    beam(V(-1.84, 0.3, s * 0.4), V(-1.94, wingY + 0.1, s * 0.4), 0.05, carbon, 0.035);
    beam(V(-1.94, wingY + 0.1, s * 0.4), V(-1.98, wingY + 0.02, s * 0.4), 0.045, carbon, 0.035);
  }
  if (has('wing')) {
    const flap = add(new THREE.BoxGeometry(0.26, 0.03, 1.86), carbon, -2.2, wingY + 0.09, 0);
    flap.rotation.z = 0.42;
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(0.66, 0.4, 0.03), carbon, -2.03, wingY + 0.02, s * 0.945);
      add(new THREE.BoxGeometry(0.66, 0.06, 0.035), accent, -2.03, wingY - 0.15, s * 0.945);
    }
  } else {
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.5, 0.24, 0.03), carbon, -1.99, wingY + 0.01, s * 0.945);
  }
  tagPart(null);

  // Pakoputki (Seq. gearbox: tuplaputki)
  const chrome = mat('#8d8f94', { metalness: 0.6, roughness: 0.3 });
  if (has('gearbox')) {
    tagPart('gearbox');
    for (const z of [0.52, 0.74]) {
      add(new THREE.CylinderGeometry(0.08, 0.08, 0.2, 10).rotateZ(Math.PI / 2), chrome, -2.16, -0.22, z);
      add(new THREE.CylinderGeometry(0.058, 0.058, 0.02, 10).rotateZ(Math.PI / 2), black, -2.26, -0.22, z);
    }
    tagPart(null);
  } else {
    add(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 8).rotateZ(Math.PI / 2), chrome, -2.14, -0.22, 0.64);
  }
  const tow = add(new THREE.BoxGeometry(0.03, 0.1, 0.03), accent, -2.12, -0.28, -0.56);   // hinaussilmukka
  tow.rotation.z = 0.2;

  // Aurinkosuoja tuulilasin yläreunaan
  const sun = add(new THREE.BoxGeometry(0.2, 0.012, 2 * sideZ(0.8) - 0.02), white, 0.06, 0.79, 0);
  sun.rotation.z = -Math.atan2(ROOF - 0.2, 0.9);

  // --- Viritysosat -----------------------------------------------------------
  const T = 0.012;
  // Weight cut: hiilikuituinen konepelti (katto yllä)
  if (has('weight')) {
    tagPart('weight');
    const xs = [];
    for (let x = 0.86; x < 2.12; x += 0.08) xs.push(x);
    xs.push(2.12);
    const pts = [...xs.map((x) => [x, hoodY(x) + T]), ...xs.slice().reverse().map((x) => [x, hoodY(x) + T - 0.03])];
    const panel = new THREE.ExtrudeGeometry(shapeFrom(pts), { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
    const pp = panel.getAttribute('position');
    for (let i = 0; i < pp.count; i++) {
      const x = pp.getX(i);
      pp.setZ(i, pp.getZ(i) * 2 * (HALF_W - 0.035) * bodyTaper(x, hoodY(x) - BEVEL));
    }
    panel.computeVertexNormals();
    add(panel, mat('#141518', { roughness: 0.32, metalness: 0.35 }), 0, 0, 0);
    tagPart(null);
  }
  // Pellin keskiraita (vakiona)
  const stripe = add(new THREE.BoxGeometry(0.78, 0.006, 0.16), accent, 0, 0, 0);
  stripe.position.set(1.24, hoodY(1.24) + (has('weight') ? T : 0) + 0.004, 0);
  stripe.rotation.z = HOOD_TILT;

  // Engine tune: korotettu ilmanottoaukko konepellin keskellä
  if (has('engine')) {
    tagPart('engine');
    const sx = 1.08;
    const base = hoodY(sx) + (has('weight') ? T : 0.005);
    const place = (g) => g.rotateZ(HOOD_TILT).translate(sx, base, 0);
    const shape = shapeFrom([[0.3, 0], [-0.26, 0], [-0.26, 0.12], [0.12, 0.12]]);
    add(place(new THREE.ExtrudeGeometry(shape, { depth: 0.46, bevelEnabled: false }).translate(0, 0, -0.23)), carbon, 0, 0, 0);
    const n = Math.atan2(0.18, 0.12);
    add(place(new THREE.BoxGeometry(0.025, 0.11, 0.4).rotateZ(n).translate(0.21 + Math.cos(n) * 0.006, 0.06 + Math.sin(n) * 0.006, 0)), black, 0, 0, 0);
    add(place(new THREE.BoxGeometry(0.4, 0.006, 0.46).translate(-0.04, 0.122, 0)), accent, 0, 0, 0);
    tagPart(null);
  }

  // Brake kit: korin väriset levikkeet ja leveät helmat
  if (has('brakes')) {
    tagPart('brakes');
    const flare = new THREE.Shape();
    const RO = 0.72, RI = 0.58, N = 10;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI;
      if (i === 0) flare.moveTo(RO * Math.cos(a), RO * Math.sin(a)); else flare.lineTo(RO * Math.cos(a), RO * Math.sin(a));
    }
    for (let i = N; i >= 0; i--) {
      const a = (i / N) * Math.PI;
      flare.lineTo(RI * Math.cos(a), RI * Math.sin(a));
    }
    for (const s of [-1, 1]) {
      for (const wx of [-C.wheelX, C.wheelX]) {
        add(new THREE.ExtrudeGeometry(flare, { depth: 0.16, bevelEnabled: false }).translate(wx, SILL + 0.02, s > 0 ? 0.93 : -1.09), bodyMat, 0, 0, 0);
      }
      add(new THREE.BoxGeometry(2 * (C.wheelX - RO) + 0.02, 0.14, 0.16), bodyMat, 0, SILL + 0.04, s * 1.01);
      add(new THREE.BoxGeometry(2 * (C.wheelX - RO) + 0.02, 0.03, 0.17), accent, 0, SILL - 0.02, s * 1.01);
    }
    tagPart(null);
  }
}

/** Vakiona mustat kymmenpuolaiset vanteet; Rally tyres: kullanväriset. */
export function addSuperWrcRim(spin, C, parts = []) {
  const R = C.wheelRadius;
  const W = C.wheelWidth;
  const gold = parts.includes('tyres');
  const first = spin.children.length;
  const rimMat = gold ? mat('#c79a3a', { roughness: 0.35, metalness: 0.55 }) : mat('#3a3d44', { roughness: 0.4, metalness: 0.4 });
  spin.add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.76, R * 0.76, W + 0.02, 20).rotateX(Math.PI / 2), rimMat));
  const holeGeo = new THREE.BoxGeometry(R * 0.38, R * 0.08, W + 0.035);
  const holeMat = mat('#050506', { roughness: 0.9 });
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    const h = new THREE.Mesh(holeGeo, holeMat);
    h.position.set(Math.cos(a) * R * 0.47, Math.sin(a) * R * 0.47, 0);
    h.rotation.z = a;
    spin.add(h);
  }
  spin.add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.14, R * 0.14, W + 0.05, 6).rotateX(Math.PI / 2), mat('#6cc4ff')));
  if (gold) spin.children.slice(first).forEach((o) => { o.userData.part = 'tyres'; });
}
