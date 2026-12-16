// Super WRC:n ulkonäkö: matala, leveä ja virtaviivainen Rally1-tyylinen viistoperäsedan.
// Pyöreät muodot: kori ja lasikoppi tehdään sivuprofiilin splinikäyristä, kori pyöristyy
// reunoiltaan (iso viiste) ja kapenee keulaa ja perää kohti pyöreästi; lokasuojat pullistuvat
// pyörien kohdalla ja vyötärö kapenee niiden välissä. Iso takasiipi, LED-valonauhat,
// tummat vanteet ja sininen väritys.
// Vain grafiikkaa, fysiikka (törmäyslaatikko, renkaiden paikat) tulee car.js:stä ja cars.js:stä.
//
// Auton paikallinen koordinaatisto: +X eteenpäin, +Y ylös, +Z oikealle.
// Väritys (cars.js model): body = kori ja katto (musta), stripe = raidat ja korostukset (oranssi),
// color = ohuet raidat ja yksityiskohdat (valkoinen).

import * as THREE from 'three';

const HALF_W = 0.97;       // korin puolileveys (renkaat 0.69–1.03)
const SILL = -0.5;
const ARCH_R = 0.52;       // pyöräaukon säde (rengas 0.42)
const ARCH_CY = -0.59;     // pyöräaukon keskipiste = renkaan keskikohta ajossa (jousitus levossa)
const ARCH_A = Math.asin((SILL - ARCH_CY) / ARCH_R);   // kulma, jossa aukon kaari kohtaa kynnyksen

const GH_W = 0.8;          // lasikopin puolileveys alareunassa
const GH_BASE = 0.22;      // lasikopin alareuna (keskimäärin)
const ROOF = 0.84;         // katon korkein kohta
const CABIN_N = 3;         // lasikopin kylkien pyöreys (superellipsi: 2 = ellipsi, isompi = pystympi kylki)
const CABIN_FLAT = 5.2;    // katon tasaisuus poikkisuunnassa (2 = pyöreä kupu, isompi = tasaisempi katto)

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Splini kontrollipisteiden kautta: [[x, y], ...] n + 1 pisteenä. */
function spline(ctrl, n) {
  return new THREE.SplineCurve(ctrl.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(n).map((v) => [v.x, v.y]);
}

function shapeFrom(points) {
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) s.lineTo(x, y);
  return s;
}

function mat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.6, metalness: 0.05, ...extra });
}

/** Lineaarinen interpolointi pisteiden [[a, b]] läpi (pisteet a:n mukaan järjestyksessä). */
function interp(pts, a) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [a0, b0] = pts[i];
    const [a1, b1] = pts[i + 1];
    if ((a - a0) * (a - a1) <= 0 && a0 !== a1) return b0 + ((a - a0) / (a1 - a0)) * (b1 - b0);
  }
  return pts[a < pts[0][0] ? 0 : pts.length - 1][1];
}
const byX = (pts) => pts.slice().sort((a, b) => a[0] - b[0]);

// --- Korin sivuprofiili --------------------------------------------------------------------
// Keulasta yli katon perään: pyöreä keula, pitkä loiva konepelti, vyötärö ja pyöreä perä.
const BODY_TOP = spline([
  [1.98, SILL], [2.16, -0.42], [2.23, -0.25], [2.2, -0.08], [2.08, 0.03], [1.8, 0.1],
  [1.3, 0.16], [0.86, 0.2], [0.0, 0.25], [-1.0, 0.28], [-1.72, 0.3], [-2.02, 0.27],
  [-2.16, 0.16], [-2.2, -0.02], [-2.16, -0.24], [-2.06, -0.42], [-1.96, SILL],
], 80);
const I_FRONT = BODY_TOP.reduce((m, p, i) => (p[0] > BODY_TOP[m][0] ? i : m), 0);
const I_BACK = BODY_TOP.reduce((m, p, i) => (p[0] < BODY_TOP[m][0] ? i : m), 0);
const X_FRONT = BODY_TOP[I_FRONT][0];
const X_BACK = BODY_TOP[I_BACK][0];
const UPPER = byX(BODY_TOP.slice(I_FRONT, I_BACK + 1));           // yläpinta keulasta perään
const LOWER_F = byX(BODY_TOP.slice(0, I_FRONT + 1));              // keulan alaosa
const LOWER_B = byX(BODY_TOP.slice(I_BACK));                      // perän alaosa

/** Korin yläpinnan korkeus kohdassa x (keskellä). */
const topY = (x) => interp(UPPER, x);

/** Korin alareuna kohdassa x: keulan ja perän kaari, pyöräaukot, muuten kynnys. */
function bottomY(x, wheelX) {
  if (x > LOWER_F[0][0]) return interp(LOWER_F, x);
  if (x < LOWER_B[LOWER_B.length - 1][0]) return interp(LOWER_B, x);
  for (const cx of [-wheelX, wheelX]) {
    const d = x - cx;
    if (Math.abs(d) < ARCH_R) return Math.max(SILL, ARCH_CY + Math.sqrt(ARCH_R * ARCH_R - d * d));
  }
  return SILL;
}

/** Korin leveys kohdassa (x, y) suhteessa HALF_W:hen: pyöreä keula ja perä, lokasuojien
 *  pullistumat pyörien kohdalla, kapeampi vyötärö niiden välissä ja pyöristyvä olkalinja. */
function bodyTaper(x, y, wheelX) {
  let f = 1;
  f -= 0.2 * smoothstep(1.35, 2.25, x) ** 1.6 + 0.25 * smoothstep(2.0, X_FRONT, x) ** 2;   // keula pyöristyy
  f -= 0.13 * smoothstep(-1.55, -2.22, x) ** 1.6 + 0.22 * smoothstep(-1.98, X_BACK, x) ** 2; // perä pyöristyy
  const low = 1 - smoothstep(-0.05, 0.22, y);               // pullistumat vain alaosassa
  const hip = Math.max(Math.exp(-(((x - wheelX) / 0.55) ** 2)), Math.exp(-(((x + wheelX) / 0.55) ** 2)));
  f += 0.02 * hip * low - 0.03 * (1 - hip) * low * smoothstep(1.9, 0.4, Math.abs(x));
  f -= 0.08 * smoothstep(0.0, 0.32, y) ** 1.3;              // olkalinja kaartuu sisään
  return f;
}

/** Yläreunan pyöristyksen säde kohdassa x (korin korkeuden mukaan). */
const cornerR = (x, wheelX) => Math.min(0.2, Math.max(0.002, (topY(x) - bottomY(x, wheelX)) * 0.45));

/** Korin puolileveys kohdassa (x, y), yläreunan pyöristys mukaan lukien. */
function halfWidth(x, y, wheelX) {
  const yt = topY(x);
  const rr = cornerR(x, wheelX);
  const yc = yt - rr;
  const w = HALF_W * bodyTaper(x, Math.min(y, yc), wheelX);
  if (y <= yc) return w;
  const d = Math.min(rr, y - yc);
  return w - rr + Math.sqrt(rr * rr - d * d);
}

/** Korin pinnan x keulassa (front = true) tai perässä kohdassa (y, z). */
function surfaceX(y, z, wheelX, front) {
  const step = front ? -0.004 : 0.004;
  for (let x = front ? X_FRONT : X_BACK; front ? x > 1.0 : x < -1.0; x += step) {
    if (y >= bottomY(x, wheelX) && y <= topY(x) && Math.abs(z) <= halfWidth(x, y, wheelX)) return x;
  }
  return front ? 1.0 : -1.0;
}

/**
 * Kori viipaleista (loft): jokaisessa x-kohdassa poikkileikkaus alareunasta yläpintaan,
 * pystysuora kylki ja pyöreä yläkulma. Pinnat kaartuvat näin tasaisesti joka suuntaan.
 */
function bodyGeometry(wheelX) {
  const N = 90;
  const xs = [];
  for (let i = 0; i <= N; i++) xs.push(X_BACK + ((X_FRONT - X_BACK) * (1 - Math.cos((Math.PI * i) / N))) / 2);
  const NS = 4, NC = 6, NT = 3;
  const ring = (x) => {
    const yb = bottomY(x, wheelX);
    const yt = Math.max(topY(x), yb + 0.002);
    const rr = cornerR(x, wheelX);
    const rb = Math.min(0.05, (yt - yb) * 0.2);
    const w = (y) => HALF_W * bodyTaper(x, y, wheelX);
    const right = [[0, yb], [w(yb) - rb, yb]];
    for (let k = 0; k <= NS; k++) { const y = yb + rb + ((yt - rr - yb - rb) * k) / NS; right.push([w(y), y]); }
    const yc = yt - rr;
    const zc = w(yc) - rr;
    for (let k = 1; k <= NC; k++) { const a = (k / NC) * (Math.PI / 2); right.push([zc + rr * Math.cos(a), yc + rr * Math.sin(a)]); }
    for (let k = 1; k <= NT; k++) right.push([zc * (1 - k / NT), yt]);
    const left = right.slice(1, -1).reverse().map(([z, y]) => [-z, y]);
    return [...right, ...left].map(([z, y]) => [x, y, z]);
  };
  const rings = xs.map(ring);
  const K = rings[0].length;
  const pos = [];
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < K; j++) {
      const a = rings[i][j], b = rings[i][(j + 1) % K], c = rings[i + 1][(j + 1) % K], d = rings[i + 1][j];
      tri(a, c, b);
      tri(a, d, c);
    }
  }
  // Päädyt kiinni
  for (const [r, flip] of [[rings[0], false], [rings[rings.length - 1], true]]) {
    const c = r.reduce((m, p) => [m[0] + p[0] / K, m[1] + p[1] / K, m[2] + p[2] / K], [0, 0, 0]);
    for (let j = 0; j < K; j++) flip ? tri(c, r[(j + 1) % K], r[j]) : tri(c, r[j], r[(j + 1) % K]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// --- Lasikoppi: pyöreä kupu, loiva tuulilasi ja pitkä viistoperä ---------------------------
const CABIN_TOP = spline([
  [0.92, GH_BASE - 0.02], [0.55, 0.47], [0.12, 0.74], [-0.35, ROOF], [-0.85, 0.81],
  [-1.32, 0.64], [-1.72, 0.42], [-1.92, 0.31],
], 40);
const CABIN_SORTED = byX(CABIN_TOP);
const CABIN_X0 = CABIN_SORTED[CABIN_SORTED.length - 1][0];   // tuulilasin juuri
const CABIN_X1 = CABIN_SORTED[0][0];                        // viistoperän pää
const roofY = (x) => interp(CABIN_SORTED, x);
const cabinBase = (x) => topY(x) - 0.006;

/** Lasikopin puolileveys alareunassa kohdassa x (kapenee päistään). */
const cabinW = (x) => GH_W * (1 - 0.12 * smoothstep(0.3, 0.95, x) - 0.12 * smoothstep(-1.35, -1.95, x));

/** Lasikopin pinnan piste: x, kulma t (0 = kylki alhaalla, π/2 = katon keskilinja), puoli s, etäisyys pinnasta. */
function cabinPoint(x, t, s, off = 0) {
  const yb = cabinBase(x);
  const h = Math.max(roofY(x) - yb, 0.001);
  const W = cabinW(x);
  const sy = Math.sin(t) ** (2 / CABIN_N), cz = Math.cos(t) ** (2 / CABIN_FLAT);
  return [x, yb + (h + off) * sy, s * (W + off) * cz];
}

/** Lasikopin kylki korkeudella y kohdassa x: [z, kallistus (rad)]. */
function cabinSide(x, y) {
  const yb = cabinBase(x);
  const h = Math.max(roofY(x) - yb, 0.001);
  const v = Math.min(1, Math.max(0, (y - yb) / h));
  const t = Math.asin(v ** (CABIN_N / 2));
  const p0 = cabinPoint(x, t, 1), p1 = cabinPoint(x, Math.min(t + 0.05, Math.PI / 2), 1);
  return [p0[2], Math.atan2(p0[2] - p1[2], p1[1] - p0[1])];
}

/** Lasikopin pinnan kaistale: x-väli [x0 → x1], kulmaväli [t0, π/2] molemmin puolin. */
function cabinStrip(x0, x1, t0, off, nx = 24, nt = 8) {
  const rows = [];
  for (let i = 0; i <= nx; i++) {
    const x = x0 + ((x1 - x0) * i) / nx;
    const row = [];
    for (let k = 0; k <= nt; k++) row.push(cabinPoint(x, t0 + ((Math.PI / 2 - t0) * k) / nt, 1, off));
    for (let k = nt - 1; k >= 0; k--) row.push(cabinPoint(x, t0 + ((Math.PI / 2 - t0) * k) / nt, -1, off));
    rows.push(row);
  }
  const pos = [];
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < rows[i].length - 1; j++) {
      const a = rows[i][j], b = rows[i][j + 1], c = rows[i + 1][j + 1], d = rows[i + 1][j];
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Ohut kerros korin yläpinnan tasaisella osalla x-välillä [x0, x1] (konepelti, raita). */
function hoodShell(x0, x1, thick, lift, wheelX, widthScale = 1, center = 0) {
  const xs = [];
  for (let x = x0; x < x1; x += 0.05) xs.push(x);
  xs.push(x1);
  const pts = [...xs.map((x) => [x, topY(x) + lift]), ...xs.slice().reverse().map((x) => [x, topY(x) + lift - thick])];
  const g = new THREE.ExtrudeGeometry(shapeFrom(pts), { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const flat = HALF_W * bodyTaper(x, topY(x) - cornerR(x, wheelX), wheelX) - cornerR(x, wheelX);
    p.setZ(i, (p.getZ(i) * 2 * widthScale + center) * Math.max(0.01, flat));
  }
  g.computeVertexNormals();
  return g;
}

/** Tarra kyljen pystysuoralle osalle (y < 0): reunat tihennetään ja jokainen piste asetetaan
 *  kyljen pinnalle (zAt(x, y)), jotta tarra myötäilee lokasuojien pullistumia. */
function sideDecal(points, s, zAt) {
  const dense = [];
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.08));
    for (let k = 0; k < n; k++) dense.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });
  const g = new THREE.ShapeGeometry(shapeFrom(dense));
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setZ(i, s * zAt(p.getX(i), p.getY(i)));
  return g;
}

/** Kaistale lasikopin pinnalla toisella puolella (s): x-väli [x0 → x1], leveyssuunnassa z-väli [z0, z1]. */
function cabinBand(x0, x1, z0, z1, s, off, nx = 24) {
  const tAt = (x, z) => {
    const W = cabinW(x) + off;
    return Math.acos(Math.min(1, Math.max(0, z / W)) ** (CABIN_FLAT / 2));
  };
  const pos = [];
  let prev = null;
  for (let i = 0; i <= nx; i++) {
    const x = x0 + ((x1 - x0) * i) / nx;
    const cur = [cabinPoint(x, tAt(x, z1), s, off), cabinPoint(x, tAt(x, z0), s, off)];
    if (prev) {
      const [a, b] = prev, [d, c] = cur;
      if (s > 0) pos.push(...a, ...b, ...c, ...a, ...c, ...d); else pos.push(...a, ...c, ...b, ...a, ...d, ...c);
    }
    prev = cur;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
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
 *   wing    kaksitasoinen jättisiipi (vakiona yksitasoinen)   (tyres = valkoiset vanteet)
 */
export function buildSuperWrcBody({ add, tagPart = () => {}, exhaust = () => {}, glass, headlight, taillight }, C, M, parts = []) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const has = (id) => parts.includes(id);
  const WX = C.wheelX;
  const bodyMat = mat(M.body ?? '#111214', { roughness: 0.26, metalness: 0.3 });
  const accent = mat(M.color ?? '#f6f6f2', { roughness: 0.45 });                  // valkoiset raidat
  const stripeMat = mat(M.stripe ?? '#ff6a10', { roughness: 0.4 });                 // oranssit raidat
  const carbonLight = mat('#2b2d33', { roughness: 0.32, metalness: 0.35 });          // Weight cut: hiilikuitu (erottuu mustasta korista)
  const carbon = mat('#15161a', { roughness: 0.55, metalness: 0.2 });
  const black = mat('#0b0c0e', { roughness: 0.8 });
  const white = mat('#f4f6f8', { roughness: 0.5 });
  const decal = (m) => { const d = m.clone(); d.side = THREE.DoubleSide; return d; };
  const decalAccent = decal(accent);
  const decalWhite = decal(white);
  const decalStripe = decal(stripeMat);
  const sideAt = (lift) => (x, y) => halfWidth(x, y, WX) + lift;   // kyljen pinta tarroille
  const sideZ = (x, y) => halfWidth(x, y, WX);   // kyljen pinta
  const noseX = (y, z = 0) => surfaceX(y, z, WX, true) + 0.004;
  const tailX = (y, z = 0) => surfaceX(y, z, WX, false) - 0.004;
  const surfY = (x) => topY(x);

  const beam = (a, b, t, material, w = t) => {
    const d = b.clone().sub(a);
    const m = add(new THREE.BoxGeometry(d.length(), t, w), material, 0, 0, 0);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(V(1, 0, 0), d.normalize());
    return m;
  };

  // --- Kori ------------------------------------------------------------------
  add(bodyGeometry(WX), bodyMat, 0, 0, 0);

  // --- Lasikoppi ja katto --------------------------------------------------------
  add(cabinStrip(CABIN_X0, CABIN_X1, 0, 0, 40, 10), glass, 0, 0, 0);

  // Musta (Weight cut: hiilikuituinen) katto, jonka keskellä konepellin oranssi raita valkoisin reunaraidoin
  if (has('weight')) tagPart('weight');
  add(cabinStrip(0.18, -1.25, 0.95, 0.008), decal(has('weight') ? carbonLight : bodyMat), 0, 0, 0);
  tagPart(null);
  for (const s of [-1, 1]) {
    add(cabinBand(0.16, -1.22, 0, 0.15, s, 0.014), decalStripe, 0, 0, 0);
    add(cabinBand(0.16, -1.22, 0.18, 0.21, s, 0.014), decalAccent, 0, 0, 0);
  }
  add(new THREE.BoxGeometry(0.3, 0.08, 0.34), carbon, -0.2, roofY(-0.2) + 0.06, 0);   // kattoilmanotto
  add(new THREE.BoxGeometry(0.02, 0.06, 0.28), black, -0.04, roofY(-0.04) + 0.06, 0);

  // Musta B-pilari ja numero takasivuikkunaan (lasikupu yhtenäinen kuin kilpa-autoissa)
  for (const s of [-1, 1]) {
    // B-pilari kuvun pintaa pitkin
    for (let k = 0; k < 4; k++) {
      const a = cabinPoint(-0.44, (k / 4) * 0.95, s, 0.006), b = cabinPoint(-0.44, ((k + 1) / 4) * 0.95, s, 0.006);
      beam(V(...a), V(...b), 0.06, carbon, 0.03);
    }
    const ny = 0.5;
    const [nz, tilt] = cabinSide(-0.8, ny);
    const num = add(new THREE.PlaneGeometry(0.15, 0.22), new THREE.MeshBasicMaterial({ map: numberTexture(), transparent: true }),
      -0.8, ny, s * (nz + 0.012));
    num.rotation.set(-tilt, s < 0 ? Math.PI : 0, 0, 'YXZ');
    // Peilit
    add(new THREE.BoxGeometry(0.2, 0.1, 0.14), carbon, 0.68, 0.34, s * 0.92);
    add(new THREE.BoxGeometry(0.1, 0.04, 0.12), carbon, 0.72, 0.28, s * 0.83);
  }

  // --- Keula: LED-nauha, iso musta säleikkö, splitteri ----------------------
  const ledY = -0.04;
  for (const s of [-1, 1]) {   // kaksi kapeaa ajovaloa keulan kaarta pitkin
    for (let k = 0; k < 4; k++) {
      const z = s * (0.3 + k * 0.09);
      add(new THREE.BoxGeometry(0.05, 0.075, 0.1), black, noseX(ledY, z) - 0.012, ledY, z);
      add(new THREE.BoxGeometry(0.04, 0.035, k === 0 ? 0.08 : 0.1), headlight, noseX(ledY, z), ledY, z + (k === 0 ? s * 0.01 : 0));
    }
  }
  for (const s of [-1, 1]) {
    const brow = add(new THREE.BoxGeometry(0.3, 0.05, 0.06), headlight, noseX(ledY + 0.04, s * 0.66) - 0.1, ledY + 0.04, s * 0.66);
    brow.rotation.set(0, s * 0.72, -0.2, 'YZX');
    add(new THREE.BoxGeometry(0.1, 0.18, 0.2), black, noseX(-0.3, s * 0.7) - 0.04, -0.3, s * 0.7);   // jarrujen jäähdytys
    const canard = add(new THREE.BoxGeometry(0.24, 0.02, 0.18), carbon, noseX(-0.34, s * 0.8) - 0.1, -0.34, s * 0.86);
    canard.rotation.z = 0.16;
    if (!has('weight')) {   // konepellin ritilät (Weight cut -pelti peittää)
      const vent = add(new THREE.BoxGeometry(0.36, 0.02, 0.22), black, 1.4, surfY(1.4) + 0.002, s * 0.4);
      vent.rotation.z = Math.atan2(surfY(1.58) - surfY(1.22), 0.36);
    }
  }
  for (let z = -0.45; z <= 0.451; z += 0.1) {   // iso alasäleikkö keulan kaarta pitkin
    add(new THREE.BoxGeometry(0.06, 0.26, 0.11), black, noseX(-0.24, z) - 0.02, -0.24, z);
  }
  for (const z of [-0.36, -0.18, 0, 0.18, 0.36]) add(new THREE.BoxGeometry(0.05, 0.24, 0.03), carbon, noseX(-0.24, z), -0.24, z);
  add(new THREE.BoxGeometry(0.44, 0.04, 1.86), carbon, 2.02, SILL - 0.02, 0);   // etusplitteri
  add(new THREE.BoxGeometry(0.04, 0.04, 1.76), decalStripe, 2.24, SILL - 0.02, 0);

  // --- Kyljet: tarrat, kylkiritilät, helmat ----------------------------------
  for (const s of [-1, 1]) {
    if (!has('brakes')) {
      for (const cx of [-WX, WX]) {   // levikkeiden mustat reunukset
        const n = 9;
        const zz = s * (sideZ(cx, -0.3) + 0.01);
        const r = ARCH_R + 0.02;
        const ang = (i) => Math.PI - ARCH_A - (i * (Math.PI - 2 * ARCH_A)) / n;
        for (let i = 0; i < n; i++) {
          beam(V(cx + r * Math.cos(ang(i)), ARCH_CY + r * Math.sin(ang(i)), zz),
            V(cx + r * Math.cos(ang(i + 1)), ARCH_CY + r * Math.sin(ang(i + 1)), zz), 0.06, carbon, 0.08);
        }
      }
      add(new THREE.BoxGeometry(1.26, 0.1, 0.1), carbon, 0, SILL + 0.02, s * (sideZ(0, -0.45) - 0.02));   // helmasiivet
    }
    // Ilmanpoistoaukko etupyörän takana
    for (let k = 0; k < 3; k++) {
      const x = 0.52 - k * 0.07;
      add(new THREE.BoxGeometry(0.035, 0.22, 0.02), black, x, -0.16, s * (sideZ(x, -0.16) + 0.004));
    }
    // Kylki: oranssi helmaraita ja sen yllä valkoinen viiva pyöräaukkojen välissä, ovessa
    // valkoinen ja oranssi vinoraita (pysty kylki y ≈ -0.47…0)
    const reach = Math.sqrt(ARCH_R * ARCH_R - (SILL - ARCH_CY) ** 2);   // aukon puolileveys kynnyksellä
    const xr = -WX + reach + 0.03, xf = WX - reach - 0.03;
    add(sideDecal([[xr, -0.47], [xf, -0.47], [xf, -0.34], [xr, -0.34]], s, sideAt(0.008)), decalStripe, 0, 0, 0);
    add(sideDecal([[xr, -0.32], [xf - 0.04, -0.32], [xf - 0.04, -0.295], [xr, -0.295]], s, sideAt(0.008)), decalWhite, 0, 0, 0);
    add(sideDecal([[0.0, -0.32], [0.2, -0.32], [-0.1, -0.02], [-0.3, -0.02]], s, sideAt(0.01)), decalWhite, 0, 0, 0);
    add(sideDecal([[0.25, -0.32], [0.33, -0.32], [0.03, -0.02], [-0.05, -0.02]], s, sideAt(0.01)), decalStripe, 0, 0, 0);
  }

  // --- Perä: valonauha, diffuusori, siipi ------------------------------------
  for (let z = -0.65; z <= 0.651; z += 0.1) {   // valonauha koko leveydeltä perän kaarta pitkin
    add(new THREE.BoxGeometry(0.04, 0.045, 0.11), taillight, tailX(0.14, z), 0.14, z);
    if (Math.abs(z) < 0.56) add(new THREE.BoxGeometry(0.03, 0.045, 0.11), decalStripe, tailX(-0.06, z), -0.06, z);
  }
  add(new THREE.BoxGeometry(0.2, 0.2, 1.7), carbon, tailX(-0.38) + 0.06, -0.38, 0);   // diffuusori
  for (const z of [-0.5, -0.17, 0.17, 0.5]) add(new THREE.BoxGeometry(0.24, 0.2, 0.02), black, tailX(-0.38) + 0.03, -0.4, z);

  // Iso takasiipi joutsenkaulakiinnikkeillä; Rear wing -osa lisää toisen tason ja isot päätylevyt
  if (has('wing')) tagPart('wing');
  const wingY = has('wing') ? 0.96 : 0.88;
  const wingX = -2.0;
  const main = add(new THREE.BoxGeometry(0.5, 0.045, 1.9), carbon, wingX, wingY, 0);
  main.rotation.z = 0.08;
  add(new THREE.BoxGeometry(0.46, 0.012, 0.24), stripeMat, wingX, wingY + 0.028, 0);   // oranssi raita siivessä
  for (const s of [-1, 1]) {
    beam(V(-1.84, surfY(-1.84) - 0.02, s * 0.4), V(wingX + 0.06, wingY + 0.1, s * 0.4), 0.05, carbon, 0.035);
    beam(V(wingX + 0.06, wingY + 0.1, s * 0.4), V(wingX, wingY + 0.02, s * 0.4), 0.045, carbon, 0.035);
  }
  if (has('wing')) {
    const flap = add(new THREE.BoxGeometry(0.26, 0.03, 1.9), carbon, wingX - 0.22, wingY + 0.09, 0);
    flap.rotation.z = 0.42;
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(0.66, 0.4, 0.03), carbon, wingX - 0.05, wingY + 0.02, s * 0.965);
      add(new THREE.BoxGeometry(0.66, 0.06, 0.035), accent, wingX - 0.05, wingY - 0.15, s * 0.965);
    }
  } else {
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.5, 0.22, 0.03), carbon, wingX - 0.01, wingY + 0.01, s * 0.965);
  }
  tagPart(null);

  // Pakoputki (Seq. gearbox: tuplaputket molemmille puolille, yhteensä neljä)
  const chrome = mat('#8d8f94', { metalness: 0.6, roughness: 0.3 });
  const ex = tailX(-0.22, 0.6);
  if (has('gearbox')) {
    tagPart('gearbox');
    for (const z of [-0.7, -0.48, 0.48, 0.7]) {
      const x = tailX(-0.22, z);
      add(new THREE.CylinderGeometry(0.08, 0.08, 0.22, 12).rotateZ(Math.PI / 2), chrome, x, -0.22, z);
      add(new THREE.CylinderGeometry(0.058, 0.058, 0.02, 12).rotateZ(Math.PI / 2), black, x - 0.11, -0.22, z);
      exhaust(x - 0.12, -0.22, z);
    }
    tagPart(null);
  } else {
    add(new THREE.CylinderGeometry(0.07, 0.07, 0.18, 10).rotateZ(Math.PI / 2), chrome, ex, -0.22, 0.6);
    exhaust(ex - 0.1, -0.22, 0.6);
  }

  // --- Viritysosat -----------------------------------------------------------
  const T = 0.012;
  // Weight cut: hiilikuituinen konepelti (katto yllä)
  if (has('weight')) {
    tagPart('weight');
    add(hoodShell(0.9, 2.08, 0.03, T, WX), carbonLight, 0, 0, 0);
    tagPart(null);
  }
  // Konepellissä leveä oranssi keskiraita ja sen reunoilla valkoiset raidat (jatkuvat katolle)
  const hl = (has('weight') ? T : 0) + 0.004;
  add(hoodShell(0.95, 2.04, 0.006, hl, WX, 0.2), stripeMat, 0, 0, 0);
  for (const c of [-0.25, 0.25]) add(hoodShell(0.95, 2.04, 0.006, hl + 0.002, WX, 0.025, c), accent, 0, 0, 0);

  // Engine tune: korotettu ilmanottoaukko konepellin keskellä
  if (has('engine')) {
    tagPart('engine');
    const sx = 1.1;
    const tilt = Math.atan2(surfY(sx + 0.2) - surfY(sx - 0.2), 0.4);
    const base = surfY(sx) + (has('weight') ? T : 0.003);
    const place = (g) => g.rotateZ(tilt).translate(sx, base, 0);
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
    // Kapea kaari pyöräaukon reunaan kyljen pinnalle, ulospäin pyöristyvä
    const flare = new THREE.Shape();
    const RI = ARCH_R + 0.005, RO = ARCH_R + 0.1, N = 14;
    const ang = (i) => ARCH_A + (i / N) * (Math.PI - 2 * ARCH_A);
    for (let i = 0; i <= N; i++) {
      const a = ang(i);
      if (i === 0) flare.moveTo(RO * Math.cos(a), RO * Math.sin(a)); else flare.lineTo(RO * Math.cos(a), RO * Math.sin(a));
    }
    for (let i = N; i >= 0; i--) flare.lineTo(RI * Math.cos(ang(i)), RI * Math.sin(ang(i)));
    for (const s of [-1, 1]) {
      for (const wx of [-WX, WX]) {
        const z0 = sideZ(wx, -0.3) - 0.03;
        const g = new THREE.ExtrudeGeometry(flare, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 });
        add(g.translate(wx, ARCH_CY, s > 0 ? z0 : -z0 - 0.06), bodyMat, 0, 0, 0);
      }
      // Leveä helma pyöräaukkojen välissä
      const len = 2 * (WX - ARCH_R - 0.1);
      const z = sideZ(0, -0.45) + 0.02;
      add(new THREE.BoxGeometry(len, 0.13, 0.1), bodyMat, 0, SILL + 0.04, s * z);
      add(new THREE.BoxGeometry(len, 0.03, 0.11), stripeMat, 0, SILL - 0.02, s * z);
    }
    tagPart(null);
  }
}

/** Vakiona grafiitinharmaat kymmenpuolaiset vanteet; Rally tyres: valkoiset. Keskiö oranssi. */
export function addSuperWrcRim(spin, C, parts = [], M = {}) {
  const R = C.wheelRadius;
  const W = C.wheelWidth;
  const tuned = parts.includes('tyres');
  const first = spin.children.length;
  const rimMat = tuned ? mat('#f2f2ee', { roughness: 0.35, metalness: 0.2 }) : mat('#3a3d44', { roughness: 0.4, metalness: 0.4 });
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
  spin.add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.14, R * 0.14, W + 0.05, 6).rotateX(Math.PI / 2), mat(M.stripe ?? '#ff6a10')));
  if (tuned) spin.children.slice(first).forEach((o) => { o.userData.part = 'tyres'; });
}
