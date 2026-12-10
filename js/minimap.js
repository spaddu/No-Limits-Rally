// Minikartta peliruudun oikeaan alakulmaan: auton ympäristö reitistä valkoisena viivana
// tummalla pyöreällä pohjalla. Auto (keltainen nuoli) pysyy paikallaan keskikohdan alapuolella
// keula ylöspäin, ja rata liikkuu ja kääntyy sen ympärillä. Ratataso on kallistettu
// perspektiiviin (CSS 3D, ks. style.css .mm-tilt), joten edessä oleva tie näkyy kauemmas.
// Samaa kokoa ja tyyliä kuin nopeusmittari (gauges.js). Mobiilissa piilossa (CSS).

const SCALE = 0.7;     // kartan yksikköä metriä kohden (kartan säde 96 ≈ 190 m ilman kallistusta)
const STEP_M = 4;      // m: reitin pisteväli kartalla
// Auton paikka keskikohdan alapuolella: --mm-car-y (style.css) kartan yksiköissä

export class Minimap {
  constructor() {
    this.root = document.getElementById('minimap');
    this.root.innerHTML = `
      <svg class="mm-face" viewBox="-100 -100 200 200" aria-hidden="true">
        <circle class="g-face" r="96"/>
      </svg>
      <div class="mm-clip"><div class="mm-tilt">
        <svg class="mm-map" viewBox="-500 -500 1000 1000" aria-hidden="true"><g class="mm-world"></g></svg>
      </div></div>
      <svg class="mm-over" viewBox="-100 -100 200 200" aria-hidden="true">
        <circle class="mm-rim" r="91"/>
        <g class="mm-car"><path d="M0 -14 L10 10 L0 5 L-10 10 Z"/></g>
      </svg>`;
    this.world = this.root.querySelector('.mm-world');
    this.shown = null;
  }

  /** Uusi rata: road = road.js, startS/finishS = lähdön ja maalin näytteet (stage.js). */
  setRoad(road, startS, finishS) {
    const step = Math.max(1, Math.round(STEP_M / road.spacing));
    const map = (s) => `${(road.xs[s] * SCALE).toFixed(1)},${(road.zs[s] * SCALE).toFixed(1)}`;
    const pts = [];
    for (let s = startS; s < finishS; s += step) pts.push(map(s));
    pts.push(map(finishS));
    const line = pts.join(' ');
    const [sx, sy] = map(startS).split(',');
    const [fx, fy] = map(finishS).split(',');
    this.world.innerHTML = `
      <polyline class="mm-road-edge" points="${line}"/>
      <polyline class="mm-road" points="${line}"/>
      <circle class="mm-start" cx="${sx}" cy="${sy}" r="6"/>
      <circle class="mm-finish" cx="${fx}" cy="${fy}" r="6"/>`;
    this.shown = null;
  }

  /** Rata auton ympärille: auto kiinteänä keskellä ratatasoa, keula ylöspäin (kerran ruudussa). */
  update(car) {
    const p = car.currPos, f = car.forward;
    const rot = -90 - Math.atan2(f.z, f.x) * 180 / Math.PI;
    const t = `rotate(${rot.toFixed(1)}) translate(${(-p.x * SCALE).toFixed(1)} ${(-p.z * SCALE).toFixed(1)})`;
    if (t !== this.shown) {
      this.shown = t;
      this.world.setAttribute('transform', t);
    }
  }
}
