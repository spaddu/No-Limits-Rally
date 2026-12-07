// Mittaristo peliruudun vasemmassa alakulmassa: nopeusmittari ja kierroslukumittari
// (viisarimittarit SVG:nä). Kierrosluku ja vaihde tulevat moottoriäänen näennäisestä
// vaihteistosta (audio.js), joten mittari ja ääni ovat aina samassa tahdissa.
//
// Säädöt:
//   SPEED_HEADROOM  nopeusmittarin asteikko = auton huippunopeus × tämä (pyöristys 20 km/h)
//   SWEEP           viisarin kääntökulma asteina (270 = klassinen mittari)

const SPEED_SCALE = 1.2;
const SPEED_HEADROOM = 1.5;
const SWEEP = 270;
const START = 90 + (360 - SWEEP) / 2;   // nolla vasemmalla alhaalla (SVG:ssä kulma myötäpäivään)
const NS = 'http://www.w3.org/2000/svg';

const rad = (deg) => (deg * Math.PI) / 180;
const pt = (deg, r) => [Math.cos(rad(deg)) * r, Math.sin(rad(deg)) * r];
const f1 = (v) => v.toFixed(1);

/** Kaari kulmasta a0 kulmaan a1 (asteina) säteellä r. */
function arc(a0, a1, r) {
  const [x0, y0] = pt(a0, r), [x1, y1] = pt(a1, r);
  return `M${f1(x0)} ${f1(y0)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${f1(x1)} ${f1(y1)}`;
}

/**
 * Yksi viisarimittari. max = asteikon yläpää, major/minor = isojen ja pienten viivojen väli,
 * label(v) = numero isolle viivalle, red = punaisen alueen alku (tai null).
 */
class Dial {
  constructor(el, { max, major, minor, label, red = null, caption }) {
    this.max = max;
    const ang = (v) => START + (Math.min(v, max) / max) * SWEEP;
    let s = `<circle class="g-face" r="96"/>`;
    s += `<path class="g-rim" d="${arc(START, START + SWEEP, 91)}"/>`;
    if (red !== null) s += `<path class="g-red" d="${arc(ang(red), START + SWEEP, 84)}"/>`;
    for (let v = 0; v <= max + 1e-6; v += minor) {
      const isMajor = Math.abs(v / major - Math.round(v / major)) < 1e-6;
      const a = ang(v);
      const [x0, y0] = pt(a, isMajor ? 72 : 78), [x1, y1] = pt(a, 87);
      const hot = red !== null && v >= red - 1e-6;
      s += `<line class="${isMajor ? 'g-major' : 'g-minor'}${hot ? ' hot' : ''}" x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x1)}" y2="${f1(y1)}"/>`;
      if (isMajor) {
        const [tx, ty] = pt(a, 58);
        s += `<text class="g-num${hot ? ' hot' : ''}" x="${f1(tx)}" y="${f1(ty)}">${label(v)}</text>`;
      }
    }
    s += `<text class="g-caption" x="0" y="-30">${caption}</text>`;
    s += `<g class="g-needle"><path d="M-14 -4.5 L80 -1.4 L84 0 L80 1.4 L-14 4.5 Z"/></g>`;
    s += `<circle class="g-cap" r="9"/>`;
    el.innerHTML = s;
    this.needle = el.querySelector('.g-needle');
    this.angle = null;
  }

  set(value) {
    // Pyöristetään kymmenesosa-asteisiin: DOMia ei kosketa, jos viisari ei liiku
    const a = Math.round((START + (Math.max(0, Math.min(value, this.max * 1.02)) / this.max) * SWEEP) * 10) / 10;
    if (a === this.angle) return;
    this.angle = a;
    this.needle.setAttribute('transform', `rotate(${a})`);
  }
}

export class Gauges {
  constructor() {
    this.root = document.getElementById('gauges');
    this.speedSvg = this.root.querySelector('.gauge-speed svg');
    this.rpmSvg = this.root.querySelector('.gauge-rpm svg');
    this.speedText = this.root.querySelector('.gauge-speed .g-value');
    this.gearText = this.root.querySelector('.gauge-rpm .g-value');
    this.carDef = null;
    this.shown = { speed: null, gear: null };
  }

  /** Rakentaa asteikot auton mukaan (huippunopeus ja moottorin rajoitin). */
  setCar(carDef, redline) {
    this.carDef = carDef;
    const top = carDef.config?.maxSpeed ?? 30;
    const maxKmh = Math.ceil((top * 3.6 * SPEED_SCALE * SPEED_HEADROOM) / 20) * 20;
    this.speed = new Dial(this.speedSvg, {
      max: maxKmh, major: 20, minor: 10, label: (v) => v, caption: 'km/h',
    });
    const maxRpm = Math.ceil(redline / 1000) + 1;
    this.rpm = new Dial(this.rpmSvg, {
      max: maxRpm, major: 1, minor: 0.5, label: (v) => v, red: redline / 1000, caption: '×1000',
    });
    this.shown.speed = this.shown.gear = null;
  }

  /** Päivittää viisarit: car = Car (nopeus), audio = GameAudio (kierrokset ja vaihde). */
  update(car, audio) {
    if (!this.speed) return;
    const kmh = Math.abs(car.speed) * 3.6 * SPEED_SCALE;
    this.speed.set(kmh);
    this.rpm.set(audio.rpm / 1000);
    const shownKmh = Math.round(kmh);
    if (shownKmh !== this.shown.speed) {
      this.shown.speed = shownKmh;
      this.speedText.textContent = shownKmh;
    }
    const gear = car.speed < -0.5 ? 'R' : String(audio.gear + 1);
    if (gear !== this.shown.gear) {
      this.shown.gear = gear;
      this.gearText.textContent = gear;
    }
  }
}
