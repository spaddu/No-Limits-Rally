// Rallipätkän ajanotto: lähtö- ja maaliportit, ajastin, ennätys ja oikaisun esto.
//
// Eteneminen mitataan tien näytepisteinä: auto "etenee" vain, kun se on lähellä
// tietä eikä hyppää kerralla kauas eteenpäin. Näin mutkia ei voi oikaista maaston kautta.

import * as THREE from 'three';
import { CARS } from './cars.js';
import { starsFor, hasTrophy, starsHtml, trophyHtml } from './stars.js';

/** Uusintaohje: taukovalikon Restart (kosketuslaitteella PAUSE-nappi, muuten Esc). */
const retryHint = () => (document.body.classList.contains('touch') ? 'Tap PAUSE › Restart to try again' : 'Esc › Restart to try again');

const NEAR_ROAD = 7;   // m: tätä kauempana tiestä eteneminen ei kasva
const MAX_SKIP = 25;    // m: suurin sallittu hyppäys eteenpäin kerralla
const MISSED_DELAY = 0.4;   // s: näin kauan reitiltä edellä ennen varoitusta (ei välähdä turhaan)
// "Wrong way": auto liikkuu tiellä (tai sen vieressä) ajosuuntaa vastaan
const WRONG_SPEED = 15 / 3.6;   // m/s: tätä hitaammin ei varoiteta (pyörähdykset, pakitus paikallaan)
const WRONG_DOT = -0.5;         // liikesuunnan ja tien suunnan pistetulo (< -0.5 = yli 120° väärään)
const WRONG_DELAY = 1.5;        // s: näin kauan väärään suuntaan ennen varoitusta (ei luisuista)
const WRONG_NEAR = 15;          // m: kauempana tiestä ei varoiteta (silloin näkyy "Missed the route")
// Lähtölaskenta: COUNT_DELAY s taukoa, sitten 3 → 2 → 1 (1 s välein) ja GO; ohjaus ja ajanotto
// alkavat GO-hetkellä. Laskenta kulkee pelin ajassa (pysähtyy tauolla ja kartan ajaksi).
const COUNT_FROM = 2;
const COUNT_DELAY = 0.6;

export function formatTime(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

/** Ennätyksen tallennusavain: rata + auto. Reitin muuttaminen aloittaa puhtaalta pöydältä. */
export function routeKey(road, carId) {
  const str = JSON.stringify([road.points, road.startAt, Math.round(road.finishAt)]);
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return `autopeli-ennatys-${(h >>> 0).toString(16)}-${carId}`;
}

/** Lukee tallennetun ennätyksen (sekunteina) tai null. */
export function loadBest(key) {
  try {
    const v = parseFloat(localStorage.getItem(key));
    return v > 0 ? v : null;
  } catch {
    return null;   // selain ei salli tallennusta
  }
}

function bannerTexture(text, bg) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 96);
  // Ruutulippukuvio reunoihin
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 3; x++) {
      ctx.fillStyle = (x + y) % 2 ? '#111' : '#fff';
      ctx.fillRect(x * 32, y * 48, 32, 48);
      ctx.fillRect(512 - (x + 1) * 32, y * 48, 32, 48);
    }
  }
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 60px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 52);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Stage {
  constructor(scene, world, RAPIER, road, carId = 'wrc', trackId = null) {
    this.road = road;
    this.trackId = trackId;   // tähdet ja pokaali ennätyksen alle (stars.js)
    this.startS = Math.round(road.startAt / road.spacing);
    this.finishS = Math.min(road.count - 1, Math.round(road.finishAt / road.spacing));
    this.spawnS = Math.max(0, this.startS - Math.round(2 / road.spacing)); // auto lähtöviivalla (keskikohta 2 m ennen)
    this.length = (this.finishS - this.startS) * road.spacing;

    this.timeEl = document.getElementById('time');
    this.bestEl = document.getElementById('best');
    this.recordEl = document.getElementById('record');
    this.ratingEl = document.getElementById('record-rating');
    this.pbFill = document.querySelector('#progress .pb-fill');
    this.pbCar = document.querySelector('#progress .pb-car');
    this.pbFrac = -1;
    this.msgEl = document.getElementById('message');
    this.warnEl = document.getElementById('route-warning');
    this.warnDistEl = this.warnEl.querySelector('.rw-dist');
    this.countEl = document.getElementById('countdown');
    this.onCount = null;   // (n) => {}: lähtölaskennan äänimerkki (n = 3, 2, 1, 0 = GO)
    // Lapun nappi: auto takaisin reitille (session.js: returnToRoute, sama kuin B)
    this.warnBtn = this.warnEl.querySelector('.rw-back');
    this.backRequested = false;
    this.warnBtn.onclick = () => { this.warnBtn.blur(); this.backRequested = true; };
    this.wrongEl = document.getElementById('wrong-way');

    this.key = routeKey(road, carId);
    this.best = loadBest(this.key);
    this.recordKeys = CARS.map((c) => routeKey(road, c.id));   // radan ennätys millä tahansa autolla

    const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.metalColliders = new Set();
    this.buildGate(scene, world, RAPIER, fixed, this.startS, 'START', '#1f7a3a');
    this.buildGate(scene, world, RAPIER, fixed, this.finishS, 'FINISH', '#b3202a');

    this.reset();
  }

  buildGate(scene, world, RAPIER, body, s, text, color) {
    const r = this.road;
    const half = r.halfWidth + 1.0;
    const height = 4.2;
    const right = new THREE.Vector3(-r.tz[s], 0, r.tx[s]);
    const up = new THREE.Vector3(0, 1, 0);
    const back = new THREE.Vector3().crossVectors(right, up); // osoittaa tulosuuntaan päin

    const group = new THREE.Group();
    group.position.set(r.xs[s], r.hs[s], r.zs[s]);
    group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, back));

    const postMat = new THREE.MeshStandardMaterial({ color: '#e8e8e8', flatShading: true, roughness: 0.7 });
    const postGeo = new THREE.CylinderGeometry(0.14, 0.18, height, 6).translate(0, height / 2, 0);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.x = side * half;
      post.castShadow = true;
      group.add(post);
      // Törmäysmuoto tolpalle
      const p = new THREE.Vector3(side * half, 0, 0).applyQuaternion(group.quaternion).add(group.position);
      const postCollider = world.createCollider(
        RAPIER.ColliderDesc.cylinder(height / 2, 0.18).setTranslation(p.x, p.y + height / 2, p.z),
        body,
      );
      this.metalColliders.add(postCollider.handle);   // törmäysääni: metallia
    }

    const tex = bannerTexture(text, color);
    const bannerMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
    const edgeMat = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(half * 2, 0.75, 0.08),
      [edgeMat, edgeMat, edgeMat, edgeMat, bannerMat, bannerMat],
    );
    banner.position.y = height - 0.45;
    banner.castShadow = true;
    group.add(banner);

    // Viiva tien poikki
    const line = new THREE.Mesh(
      new THREE.PlaneGeometry(r.width, 0.5).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: '#f4f4f4', roughness: 0.9,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      }),
    );
    line.position.y = 0.07;
    line.receiveShadow = true;
    group.add(line);

    scene.add(group);
  }

  /** Uusi yritys: ajastin nollaan ja lähtölaskenta alkaa. */
  reset() {
    this.state = 'countdown';
    this.countdown = COUNT_FROM + COUNT_DELAY;
    this.countShown = null;
    this.showCount(null);
    this.time = 0;
    this.result = null;
    this.furthest = this.spawnS;
    this.hint = this.spawnS;
    this.missed = 0;        // m: kuinka paljon auto on hyväksytyn etenemisen edellä (oikaisu)
    this.missedTime = 0;
    this.wrongTime = 0;
    this.prevPos = null;
    this.vx = this.vz = 0;
    this.setWarning(false);
    this.setWrongWay(false);
    this.timeEl.textContent = formatTime(0);
    this.timeEl.classList.remove('finished');
    this.showRecord();
    this.recordEl.classList.remove('new');
    this.setProgress(0);
    this.msgEl.classList.remove('show');
  }

  /** Lähtölaskennan numero ruudun keskelle (null = piiloon, 0 = GO!). */
  showCount(n) {
    clearTimeout(this.countTimer);
    const el = this.countEl;
    if (n === null) { el.className = ''; el.textContent = ''; return; }
    el.textContent = n > 0 ? String(n) : 'GO!';
    el.className = '';
    void el.offsetWidth;   // animaatio alusta
    el.className = n > 0 ? 'show' : 'show go';
    if (n === 0) this.countTimer = setTimeout(() => { el.className = ''; }, 900);
  }

  showMessage(text, seconds = 3) {
    this.msgEl.innerHTML = text;
    this.msgEl.classList.add('show');
    clearTimeout(this.msgTimer);
    if (seconds > 0) this.msgTimer = setTimeout(() => this.msgEl.classList.remove('show'), seconds * 1000);
  }

  nearestSample(x, z) {
    const r = this.road;
    let best = this.hint;
    let bestD = Infinity;
    for (let o = -60; o <= 60; o++) {
      const s = this.hint + o;
      if (s < 0 || s >= r.count) continue;
      const d = (r.xs[s] - x) ** 2 + (r.zs[s] - z) ** 2;
      if (d < bestD) { bestD = d; best = s; }
    }
    if (bestD > 20 * 20) {                       // auto siirtyi kauas (esim. T-näppäin): haetaan koko tieltä
      for (let s = 0; s < r.count; s++) {
        const d = (r.xs[s] - x) ** 2 + (r.zs[s] - z) ** 2;
        if (d < bestD) { bestD = d; best = s; }
      }
    }
    this.hint = best;
    return [best, Math.sqrt(bestD)];
  }

  /** Kutsutaan jokaisella fysiikka-askeleella. */
  update(dt, pos) {
    if (this.state === 'finished' || this.state === 'failed') return;
    const [s, d] = this.nearestSample(pos.x, pos.z);
    const maxSkip = Math.round(MAX_SKIP / this.road.spacing);
    if (d < NEAR_ROAD && s > this.furthest && s <= this.furthest + maxSkip) this.furthest = s;
    // Oikaisu: auto on tiellä (tai sen kohdalla) selvästi hyväksytyn etenemisen edellä.
    // Varoitus pysyy, kunnes auto palaa kohtaan, josta reitti jäi kesken.
    const ahead = s - this.furthest;
    if (this.state === 'running' && ahead > maxSkip) {
      this.missedTime += dt;
      this.missed = ahead * this.road.spacing;
    } else {
      this.missedTime = 0;
      this.missed = 0;
    }

    // Ajosuunta: liikesuunta (paikan muutoksesta, tasoitettu) verrattuna tien suuntaan
    if (this.prevPos && dt > 0) {
      const k = Math.min(1, dt * 8);
      this.vx += ((pos.x - this.prevPos.x) / dt - this.vx) * k;
      this.vz += ((pos.z - this.prevPos.z) / dt - this.vz) * k;
    }
    (this.prevPos ??= { x: 0, z: 0 }).x = pos.x;
    this.prevPos.z = pos.z;
    const v = Math.hypot(this.vx, this.vz);
    const dot = v > 0.01 ? (this.vx * this.road.tx[s] + this.vz * this.road.tz[s]) / v : 0;
    if (this.state === 'running' && d < WRONG_NEAR && v > WRONG_SPEED && dot < WRONG_DOT) this.wrongTime += dt;
    else if (dot > 0 || v < 1) this.wrongTime = 0;   // oikeaan suuntaan tai pysähtyi: varoitus pois

    if (this.state === 'countdown') {
      this.countdown -= dt;
      const n = this.countdown > COUNT_FROM ? null : Math.max(0, Math.ceil(this.countdown));
      if (n !== this.countShown) {
        this.countShown = n;
        if (n !== null) { this.showCount(n); this.onCount?.(n); }
      }
      if (this.countdown <= 0) {
        this.state = 'running';   // GO: ohjaus ja ajanotto käyntiin
        this.time = 0;
      }
      return;
    }
    if (this.state === 'running') {
      this.time += dt;
      if (this.furthest >= this.finishS) this.finish();
    }
  }

  finish() {
    this.state = 'finished';
    this.setWarning(false);
    this.setWrongWay(false);
    const t = this.time;
    // Tulos tulosikkunaa varten (pauseMenu.js: ResultsMenu); prevBest = ennätys ennen tätä ajoa
    this.result = { time: t, prevBest: this.best };
    if (!this.best || t < this.best) {
      this.best = t;
      try { localStorage.setItem(this.key, String(t)); } catch { /* ei tallennusta */ }
    }
    this.showMessage(`FINISH! <b>${formatTime(t)}</b>`, 1.3);
    this.timeEl.textContent = formatTime(t);
    this.timeEl.classList.add('finished');
    // RECORD-laatikko (aika, tähdet, pokaali) ei päivity tällä ajokerralla: uusi ennätys näkyy
    // tulosikkunassa ja RECORDissa vasta seuraavalla yrityksellä (reset → showRecord).
    this.setProgress(1);
  }

  /** Yritys päättyi kesken (esim. auto ajoi veteen): ajastin pysähtyy, vain uusi yritys. */
  fail(text) {
    if (this.state === 'finished' || this.state === 'failed') return;
    this.state = 'failed';
    this.setWarning(false);
    this.showMessage(`${text}<br><small>${retryHint()}</small>`, 0);
  }

  dispose() {
    clearTimeout(this.msgTimer);
    this.showCount(null);
    this.msgEl.classList.remove('show');
    this.setWarning(false);
    this.setWrongWay(false);
  }

  /** Vilkkuva "Wrong way" -varoitus ruudun yläreunassa. */
  setWrongWay(on) {
    if (on === this.wrongOn) return;
    this.wrongOn = on;
    this.wrongEl?.classList.toggle('show', on);
  }

  /** Vilkkuva "Missed the route" -varoitus ruudun yläreunassa (dist = matka takaisin, m). */
  setWarning(on, dist = 0) {
    if (on !== this.warnOn) {
      this.warnOn = on;
      this.warnEl.classList.toggle('show', on);
    }
    const text = on ? `Go back ${Math.max(10, Math.round(dist / 10) * 10)} m` : '';
    if (text !== this.warnText) {
      this.warnText = text;
      this.warnDistEl.textContent = text;
    }
  }

  /** Radan ennätys (paras aika millä tahansa autolla) aikanäytön viereen; piilossa, jos ei ole.
   *  Ajan alla etapin tähdet ja pokaali, jos se on ansaittu. */
  showRecord() {
    let record = null;
    for (const key of this.recordKeys) {
      const t = loadBest(key);
      if (t && (record === null || t < record)) record = t;
    }
    this.recordEl.hidden = record === null;
    if (record !== null) {
      this.bestEl.textContent = formatTime(record);
      this.ratingEl.innerHTML = starsHtml(starsFor(this.trackId, record))
        + (hasTrophy(this.trackId, record) ? trophyHtml() : '');
    }
    return record;
  }

  /** Etenemispalkki: f = 0 (lähtö) … 1 (maali). */
  setProgress(f) {
    f = Math.min(1, Math.max(0, f));
    if (Math.abs(f - this.pbFrac) < 0.0005) return;
    this.pbFrac = f;
    this.pbFill.style.transform = `scaleX(${f})`;
    this.pbCar.style.left = `${f * 100}%`;
  }

  /** Päivittää ajastimen näytön (kerran ruudunpäivityksessä). */
  updateHud() {
    if (this.state === 'running') {
      this.timeEl.textContent = formatTime(this.time);
      this.setProgress((this.furthest - this.startS) / (this.finishS - this.startS));
    }
    const missed = this.state === 'running' && this.missedTime >= MISSED_DELAY;
    this.setWarning(missed, this.missed);
    // "Missed the route" on tärkeämpi: molemmat eivät näy yhtä aikaa
    this.setWrongWay(this.state === 'running' && !missed && this.wrongTime >= WRONG_DELAY);
  }
}
