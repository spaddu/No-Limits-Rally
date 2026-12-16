// =============================================================================
//  VIDEOTILA (?video=1): esittelyvideon kuvaaminen
// =============================================================================
//  1. Aja normaalisti: jokainen ajo tallentuu (auton asento, renkaat, pöly, jarruvalot).
//     Maaliin ajettu ajo tallentuu otokseksi automaattisesti, F9 tallentaa kesken ajon.
//  2. Ohjaaja (paneeli tai F10): uusinta eri kameroista, automaattiohjaaja tai oma kamera,
//     hidastus, alku- ja loppukohta (I / O).
//  3. Vienti: uusinta piirretään kuva kerrallaan suoraan MP4-tiedostoksi (60 FPS,
//     1920×1080 tai 1080×1620), koneen nopeudesta riippumatta, ilman käyttöliittymää.
//
//  Näppäimet ohjaajassa: välilyönti toisto/tauko, ← → ±1 s, , . kuva kerrallaan,
//  0 automaattiohjaaja, 1–9 kamerat, C vapaa kamera, I / O alku / loppu, S hidastus,
//  H paneeli piiloon, Esc takaisin ajamaan.
//  Vapaa kamera (C): WASD liikkuu, R / F ylös / alas, Shift nopeammin, hiirellä vetäen
//  katsesuunta, rulla zoom. Kameran paikka tallentuu otokseen ja on mukana viennissä.
//  Drooni (7): W / S lähemmäs / kauemmas, R / F ylös / alas (tallentuu otokseen).
// =============================================================================
import * as THREE from 'three';
import { STEP, timeControl } from './session.js';
import { TRACKS } from './tracks.js';
import { CARS } from './cars.js';
import { Mp4Writer } from './mp4mux.js';

const FPS = 60;
const AFTER_FINISH = 2.5;          // s: tallennus jatkuu maalin jälkeen
const SLOWMO = 0.35;               // hidastuksen nopeus
const NF = 19 + 4 * 9;             // liukulukuja / fysiikka-askel (ks. capture)
const SIZES = { landscape: [1920, 1080], portrait: [1080, 1620] };

// Kamerat: näppäin, nimi
const CAMS = [
  ['chase', 'Game'],
  ['low', 'Low chase'],
  ['hood', 'Hood'],
  ['front', 'Front'],
  ['side', 'Side'],
  ['trackside', 'Trackside'],
  ['drone', 'Drone'],
  ['heli', 'Heli'],
  ['wheel', 'Wheel'],
];

const DRONE_DEFAULT = { radius: 12, height: 7 };   // drooni: etäisyys autosta ja korkeus (m)
const FREE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'KeyF', 'ShiftLeft', 'ShiftRight'];
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

// --- Tallennukset (IndexedDB) ------------------------------------------------------------
const DB = 'nlr-video';
function db() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('takes', { keyPath: 'id', autoIncrement: true });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function dbDo(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction('takes', mode);
    const req = fn(tx.objectStore('takes'));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
  });
}
const listTakes = () => dbDo('readonly', (s) => s.getAll());
const saveTake = (take) => dbDo('readwrite', (s) => s.put(take));
const deleteTake = (id) => dbDo('readwrite', (s) => s.delete(id));

// --- Satunnaisluvut automaattiohjaajalle (sama otos = sama leikkaus) ------------------
function mulberry(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (cur, target, k, dt) => cur.lerp(target, 1 - Math.exp(-k * dt));

// =============================================================================
export function initVideoMode(game) {
  const vm = new VideoMode(game);
  document.body.classList.add('video-mode');
  return vm;
}

class VideoMode {
  constructor(game) {
    this.game = game;
    this.active = false;       // ohjaaja (uusinta) käynnissä: main.js ei aja peliä
    this.exporting = false;
    this.rec = [];             // nykyisen ajon tallennus (numerot)
    this.recSession = null;
    this.afterFinish = 0;
    this.takes = [];
    this.take = null;          // { data: Float32Array, count, ... }
    this.t = 0;                // otoksen aika (s)
    this.playing = true;
    this.cam = 'auto';
    this.slow = false;         // käsin valittu hidastus
    this.autoSlow = true;      // hidastus hypyissä (automaattiohjaaja)
    this.inT = 0;
    this.outT = 0;
    this.text = '';
    this.textPos = 'top';
    this.guide = false;        // 2:3-rajausapu
    this.camState = { key: null };
    this.free = null;          // vapaa kamera { pos, yaw, pitch, fov, aim, autoZoom, size }
    this.keys = new Set();     // vapaan kameran liikenäppäimet
    this.patchSession();
    this.buildPanel();
    this.refreshTakes();
    addEventListener('keydown', (e) => this.onKey(e), true);
    addEventListener('keyup', (e) => { this.keys.delete(e.code); }, true);
    addEventListener('blur', () => this.keys.clear());
    this.mouseLook();
  }

  get session() { return this.game.session; }

  // ------------------------------------------------------------------ Tallennus

  /** Tallennus jokaisen fysiikka-askeleen jälkeen (RaceSession.stepPhysics). */
  patchSession() {
    const vm = this;
    const hook = () => {
      const s = this.session;
      if (!s) { setTimeout(hook, 200); return; }
      const proto = Object.getPrototypeOf(s);
      if (proto.__videoPatched) return;
      proto.__videoPatched = true;
      const step = proto.stepPhysics;
      proto.stepPhysics = function (inputState) {
        step.call(this, inputState);
        vm.capture(this);
      };
      const restart = proto.restart;
      proto.restart = function () {
        restart.call(this);
        vm.resetRec(this);
      };
    };
    hook();
  }

  resetRec(session) {
    this.rec = [];
    this.recSession = session;
    this.afterFinish = 0;
    this.autoSaved = false;
  }

  capture(session) {
    if (this.active) return;
    if (session !== this.recSession) this.resetRec(session);
    const st = session.stage.state;
    if (st === 'finished') {
      this.afterFinish += STEP;
      if (this.afterFinish > AFTER_FINISH) {
        if (!this.autoSaved && this.rec.length) { this.autoSaved = true; this.saveCurrent(true); }
        return;
      }
    } else if (st !== 'running') return;
    const car = session.car, v = car.vehicle, b = car.body;
    const lv = b.linvel(), av = b.angvel();
    const r = this.rec;
    r.push(car.currPos.x, car.currPos.y, car.currPos.z,
      car.currQuat.x, car.currQuat.y, car.currQuat.z, car.currQuat.w,
      lv.x, lv.y, lv.z, av.x, av.y, av.z,
      car.steer, car.throttle, car.braking ? 1 : 0, car.handbraking ? 1 : 0, car.brakeGlow, car.speed);
    for (let i = 0; i < 4; i++) {
      const contact = v.wheelIsInContact(i);
      const cp = contact ? v.wheelContactPoint(i) : null;
      r.push(cp ? 1 : 0, cp?.x ?? 0, cp?.y ?? 0, cp?.z ?? 0, car.wheelOnRoad[i] ? 1 : 0,
        v.wheelSuspensionLength(i) ?? car.config.suspensionRest, v.wheelSteering(i) ?? 0, v.wheelRotation(i) ?? 0, 0);
    }
    if (r.length > NF * 60 * 60 * 10) r.splice(0, NF * 60);   // enintään 10 min
  }

  async saveCurrent(auto = false) {
    const s = this.session;
    if (!s || this.rec.length < NF * 60) { this.flash('Nothing to save yet (drive at least 1 s)'); return; }
    const track = TRACKS[s.choice.track], car = CARS[s.choice.car];
    const count = this.rec.length / NF;
    const take = {
      name: `${track.id} · ${car.name ?? car.id} · ${(count * STEP).toFixed(1)} s · ${new Date().toTimeString().slice(0, 5)}`,
      track: track.id, car: car.id, date: Date.now(), count, data: new Float32Array(this.rec),
    };
    await saveTake(take);
    await this.refreshTakes();
    this.flash(auto ? `Finished run saved: ${take.name}` : `Saved: ${take.name}`);
  }

  async refreshTakes() {
    try { this.takes = (await listTakes()).sort((a, b) => b.date - a.date); } catch { this.takes = []; }
    const sel = this.ui.takes;
    const prev = sel.value;
    sel.innerHTML = this.takes.map((t) => `<option value="${t.id}">${t.name}</option>`).join('');
    if (prev && this.takes.some((t) => String(t.id) === prev)) sel.value = prev;
    this.ui.count.textContent = `${this.takes.length} take${this.takes.length === 1 ? '' : 's'}`;
  }

  // ------------------------------------------------------------------ Uusinta

  async openDirector() {
    const id = Number(this.ui.takes.value);
    const take = this.takes.find((t) => t.id === id);
    if (!take) { this.flash('No take selected'); return; }
    this.active = false;   // vanhaa otosta ei piirretä uuden radan latauksen aikana
    const ti = TRACKS.findIndex((t) => t.id === take.track);
    const ci = CARS.findIndex((c) => c.id === take.car);
    const s = this.session;
    if (!s || s.choice.track !== ti || s.choice.car !== ci) {
      this.flash('Loading stage…');
      await this.game.menu.onStart(ti, ci);
    }
    if (this.game.menu.isOpen) this.game.menu.close();
    // Maalin tulosikkuna ja tauko pois (ohjaaja avattiin ajon jälkeen)
    if (this.game.results.isOpen) this.game.results.close();
    if (this.game.pause.isOpen) this.game.pause.close();
    this.game.ads.hideBanner('results');
    this.take = take;
    this.free = take.freeCam ? { ...take.freeCam, pos: new THREE.Vector3().fromArray(take.freeCam.pos) } : null;
    this.drone = { ...DRONE_DEFAULT, ...take.droneCam };
    this.dur = (take.count - 1) * STEP;
    this.t = 0;
    this.inT = 0;
    this.outT = this.dur;   // koko otos; leike rajataan I / O -näppäimillä
    this.playing = true;
    this.analyse();
    this.buildShots();
    this.active = true;
    this.camState = { key: null };
    this.game.audio.setPaused(true);
    document.body.classList.add('video-replay');
    this.ui.root.classList.add('director');
    this.ui.seek.max = String(this.dur);
    this.updateUi();
  }

  closeDirector() {
    this.active = false;
    this.keys.clear();
    this.session?.chase.resetFov();
    document.body.classList.remove('video-replay');
    this.ui.root.classList.remove('director');
    this.game.audio.setPaused(false);
    this.game.input.releaseAll();
    this.game.input.clearEvents();
    this.session?.restart();
  }

  /** Lukee otoksen tilan ajassa t (lineaarinen interpolointi askelten välillä). */
  stateAt(t, out = {}) {
    const d = this.take.data, n = this.take.count;
    const x = Math.min(Math.max(t / STEP, 0), n - 1.0001);
    const k = Math.floor(x), f = x - k;
    const a = k * NF, b = Math.min(k + 1, n - 1) * NF;
    const L = (i) => d[a + i] + (d[b + i] - d[a + i]) * f;
    out.pos ??= new THREE.Vector3();
    out.quat ??= new THREE.Quaternion();
    out.vel ??= new THREE.Vector3();
    out.ang ??= new THREE.Vector3();
    out.fwd ??= new THREE.Vector3();
    out.right ??= new THREE.Vector3();
    out.up ??= new THREE.Vector3();
    out.wheels ??= [0, 1, 2, 3].map(() => ({ cp: new THREE.Vector3() }));
    out.pos.set(L(0), L(1), L(2));
    out.quat.set(d[a + 3], d[a + 4], d[a + 5], d[a + 6]);
    _q.set(d[b + 3], d[b + 4], d[b + 5], d[b + 6]);
    out.quat.slerp(_q, f);
    out.vel.set(L(7), L(8), L(9));
    out.ang.set(L(10), L(11), L(12));
    out.steer = L(13);
    out.throttle = L(14);
    out.braking = d[a + 15] > 0.5;
    out.handbraking = d[a + 16] > 0.5;
    out.brakeGlow = L(17);
    out.speed = L(18);
    out.fwd.set(1, 0, 0).applyQuaternion(out.quat);
    out.right.set(0, 0, 1).applyQuaternion(out.quat);
    out.up.set(0, 1, 0).applyQuaternion(out.quat);
    let contacts = 0;
    for (let i = 0; i < 4; i++) {
      const o = 19 + i * 9, w = out.wheels[i];
      w.contact = d[a + o] > 0.5;
      if (w.contact) contacts++;
      w.cp.set(L(o + 1), L(o + 2), L(o + 3));
      w.onRoad = d[a + o + 4] > 0.5;
      w.susp = L(o + 5);
      w.steer = L(o + 6);
      w.rot = L(o + 7);
    }
    out.air = contacts === 0;
    out.t = t;
    return out;
  }

  /** Hypyt ja luisut koko otoksesta (automaattiohjaajaa varten). */
  analyse() {
    const n = this.take.count, d = this.take.data;
    this.air = new Uint8Array(n);
    this.slip = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const a = k * NF;
      let c = 0;
      for (let i = 0; i < 4; i++) c += d[a + 19 + i * 9] > 0.5 ? 1 : 0;
      this.air[k] = c === 0 ? 1 : 0;
      _q.set(d[a + 3], d[a + 4], d[a + 5], d[a + 6]);
      const r = _v.set(0, 0, 1).applyQuaternion(_q);
      const sp = Math.hypot(d[a + 7], d[a + 9]);
      this.slip[k] = sp > 6 ? Math.abs(d[a + 7] * r.x + d[a + 9] * r.z) / sp : 0;
    }
  }

  /** Automaattiohjaajan kuvat: 2–3,4 s mittaisia, tapahtumien mukaan. */
  buildShots() {
    const rnd = mulberry(this.take.id * 7919 + 17);
    const shots = [];
    const calm = ['chase', 'drone', 'front', 'heli', 'hood', 'low', 'wheel', 'side'];
    let t = 0, prev = null;
    while (t < this.dur) {
      const len = 2 + rnd() * 1.4;
      const k0 = Math.floor(t / STEP), k1 = Math.min(Math.floor((t + len) / STEP), this.take.count - 1);
      let air = 0, slip = 0;
      for (let k = k0; k <= k1; k++) { air += this.air[k]; slip = Math.max(slip, this.slip[k]); }
      let cam;
      if (air > 12) cam = rnd() < 0.6 ? 'side' : 'trackside';
      else if (slip > 0.35) cam = ['trackside', 'low', 'side', 'front'][Math.floor(rnd() * 4)];
      else { do cam = calm[Math.floor(rnd() * calm.length)]; while (cam === prev); }
      if (cam === prev) cam = cam === 'trackside' ? 'low' : 'trackside';
      shots.push({ t, end: t + len, cam, side: rnd() < 0.5 ? -1 : 1, seed: rnd() });
      prev = cam;
      t += len;
    }
    this.shots = shots;
  }

  shotAt(t) {
    if (this.cam !== 'auto') return { t: 0, end: Infinity, cam: this.cam, side: 1, seed: 0.3, manual: true };
    return this.shots.find((s) => t < s.end) ?? this.shots[this.shots.length - 1];
  }

  /** Toistonopeus hetkellä t: käsin valittu hidastus tai automaattinen hypyissä. */
  speedAt(t) {
    if (this.slow) return SLOWMO;
    if (!this.autoSlow) return 1;
    // Pehmeä hidastus, kun auto on ilmassa (0,25 s ennen ja jälkeen)
    const k = Math.floor(t / STEP), w = Math.round(0.25 / STEP);
    let near = 0;
    for (let j = Math.max(0, k - w); j <= Math.min(this.take.count - 1, k + w); j++) if (this.air[j]) { near = 1; break; }
    return near ? SLOWMO : 1;
  }

  /** Asettaa auton otoksen tilaan (kori, renkaat, jarruvalot) ja pölyn. */
  applyState(s, dt) {
    const session = this.session, car = session.car;
    car.group.position.copy(s.pos);
    car.group.quaternion.copy(s.quat);
    car.position.copy(s.pos);
    car.forward.copy(s.fwd);
    const v = car.vehicle;
    for (let i = 0; i < 4; i++) {
      const { pivot, spin } = car.wheels[i];
      const c = v.wheelChassisConnectionPointCs(i), w = s.wheels[i];
      pivot.position.set(c.x, c.y - w.susp, c.z);
      pivot.rotation.y = w.steer;
      spin.rotation.z = -w.rot;
    }
    car.brakeGlow = s.brakeGlow;
    car.applyLights();
    if (dt > 0) {
      const proxy = this.proxyCar(s, car);
      session.dust.emit(proxy, dt);
      session.dust.emitExhaust(proxy, dt);
    }
    session.dust.update(dt, session.camera.position);
    session.followSun();
  }

  /** Pölylle auton näköinen olio otoksen tilasta (dust.js emit). */
  proxyCar(s, car) {
    const p = this._proxy ??= { body: {}, vehicle: {}, wheelOnRoad: [true, true, true, true] };
    p.config = car.config;
    p.exhausts = car.exhausts;
    p.steer = s.steer;
    p.throttle = s.throttle;
    p.braking = s.braking;
    p.handbraking = s.handbraking;
    p.body.translation = () => s.pos;
    p.body.rotation = () => s.quat;
    p.body.linvel = () => s.vel;
    p.body.angvel = () => s.ang;
    p.vehicle.wheelIsInContact = (i) => s.wheels[i].contact;
    p.vehicle.wheelContactPoint = (i) => s.wheels[i].cp;
    for (let i = 0; i < 4; i++) p.wheelOnRoad[i] = s.wheels[i].onRoad;
    return p;
  }

  // ------------------------------------------------------------------ Kamerat

  /** Asettaa kameran: kuva (shot) + auton tila. portrait = pystykuva (2:3). */
  placeCamera(cam, s, shot, dt, portrait) {
    const terrain = this.session.terrain;
    const st = this.camState;
    const key = `${shot.cam}:${shot.t}`;
    const cut = st.key !== key;
    if (cut) { st.key = key; st.pos = null; st.look = null; st.anchor = null; st.t0 = s.t; }
    const P = s.pos, F = s.fwd, R = s.right, Uc = s.up;
    const flatF = _w.set(F.x, 0, F.z).normalize();
    const target = new THREE.Vector3();
    const look = new THREE.Vector3();
    let fov = 60, k = 0, ground = true;
    switch (shot.cam) {
      case 'chase': {
        // Pelin oma takakamera (camera.js): sama näkymä kuin ajaessa
        const ch = this.session.chase;
        if (cut) { ch.snap(P, F); cam.fov = ch.baseFov; cam.updateProjectionMatrix(); }
        let contact = 0, off = 0;
        for (const w of s.wheels) if (w.contact) { contact++; if (!w.onRoad) off++; }
        ch.update(dt, P, F, {
          speed: Math.abs(s.speed),
          maxSpeed: this.session.car.config.maxSpeed,
          rough: contact ? (contact / 4) * (1 + 0.8 * (off / contact)) : 0,
        });
        return;
      }
      case 'free': {
        const f = this.free ?? this.initFree(cam);
        target.copy(f.pos);
        if (f.aim) look.copy(P).addScaledVector(UP, 0.6);
        else look.copy(f.pos).add(_v.set(Math.cos(f.pitch) * Math.cos(f.yaw), Math.sin(f.pitch), Math.cos(f.pitch) * -Math.sin(f.yaw)));
        fov = f.aim && f.autoZoom
          ? THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(f.size / Math.max(1, target.distanceTo(look)))), 6, 90)
          : f.fov;
        ground = false;
        break;
      }
      case 'low':
        target.copy(P).addScaledVector(flatF, -4.6).addScaledVector(UP, 0.8);
        look.copy(P).addScaledVector(flatF, 6).addScaledVector(UP, 0.6);
        fov = 72; k = 10; break;
      case 'hood':
        target.copy(P).addScaledVector(F, 0.35).addScaledVector(Uc, 1.12);
        look.copy(P).addScaledVector(F, 25).addScaledVector(Uc, 0.9);
        fov = 80; ground = false; break;
      case 'front':
        target.copy(P).addScaledVector(flatF, 9).addScaledVector(UP, 1.5);
        look.copy(P).addScaledVector(UP, 0.6);
        fov = 55; k = 5; break;
      case 'side': {
        const side = shot.side;
        target.copy(P).addScaledVector(R, side * 7).addScaledVector(flatF, 1.5).addScaledVector(UP, 1.3);
        look.copy(P).addScaledVector(flatF, 1).addScaledVector(UP, 0.5);
        fov = 52; k = 4; break;
      }
      case 'trackside': {
        if (!st.anchor || (shot.manual && st.anchor.distanceTo(P) > 70)) {
          // Kamera sinne, missä auto on kuvan puolivälissä, tien sivuun
          const mid = shot.manual ? s.t + 2.2 : (shot.t + Math.min(shot.end, this.dur)) / 2;
          const m = this.stateAt(Math.min(mid, this.dur), {});
          // Tien reunaan (puut ovat yleensä kauempana tiestä), vähintään 5 m auton reitistä
          st.anchor = m.pos.clone().addScaledVector(m.right, shot.side * 6.5);
          st.anchor.y = terrain.heightAt(st.anchor.x, st.anchor.z) + 1.8;
        }
        target.copy(st.anchor);
        look.copy(P).addScaledVector(UP, 0.6);
        const dist = target.distanceTo(look);
        fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(5 / dist)), 12, 55);
        break;
      }
      case 'drone': {
        const a = shot.seed * Math.PI * 2 + (s.t - st.t0) * 0.35;
        const dr = this.drone ?? DRONE_DEFAULT;   // säädettävä: W / S etäisyys, R / F korkeus
        target.set(P.x + Math.cos(a) * dr.radius, P.y + dr.height, P.z + Math.sin(a) * dr.radius);
        look.copy(P);
        fov = 52; k = 8; break;
      }
      case 'heli':
        target.copy(P).addScaledVector(flatF, -26).addScaledVector(UP, 19);
        look.copy(P).addScaledVector(flatF, 14);
        fov = 46; k = 2.5; break;
      case 'wheel':
        target.copy(P).addScaledVector(F, 1.9).addScaledVector(R, shot.side * 1.75).addScaledVector(Uc, 0.35);
        look.copy(P).addScaledVector(F, -1.6).addScaledVector(R, shot.side * 1.0).addScaledVector(Uc, 0.2);
        fov = 72; ground = false; break;
    }
    if (ground) {
      const g = terrain.heightAt(target.x, target.z) + 0.45;
      if (target.y < g) target.y = g;
    }
    if (!st.pos || k === 0) st.pos = target.clone(); else smooth(st.pos, target, k, dt);
    if (!st.look || k === 0) st.look = look.clone(); else smooth(st.look, look, k * 1.5, dt);
    cam.position.copy(st.pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(st.look);
    if (portrait) fov = Math.min(fov * 1.35, 95);
    if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }

  // ------------------------------------------------------------------ Vapaa kamera

  /** Vapaa kamera aloittaa nykyisestä kuvakulmasta. */
  initFree(cam) {
    const dir = cam.getWorldDirection(new THREE.Vector3());
    this.free = {
      pos: cam.position.clone(),
      yaw: Math.atan2(-dir.z, dir.x),
      pitch: Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)),
      fov: cam.fov,
      aim: true,
      autoZoom: true,
      size: 6,
    };
    this.syncFreeUi();
    this.saveFree();
    return this.free;
  }

  /** WASD + R/F liikuttaa kameraa (todellinen aika, toimii myös tauolla). */
  moveFree(dt) {
    const f = this.free;
    if (!f || !this.keys.size) return;
    const k = this.keys;
    const speed = (k.has('ShiftLeft') || k.has('ShiftRight') ? 30 : 8) * dt;
    const fx = Math.cos(f.yaw), fz = -Math.sin(f.yaw);
    // Kun kamera tähtää autoon, eteenpäin = kohti autoa vaakatasossa
    let dx = fx, dz = fz;
    if (f.aim && this._s?.pos) {
      dx = this._s.pos.x - f.pos.x; dz = this._s.pos.z - f.pos.z;
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    }
    const mv = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    const st = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const up = (k.has('KeyR') ? 1 : 0) - (k.has('KeyF') ? 1 : 0);
    f.pos.x += (dx * mv - dz * st) * speed;
    f.pos.z += (dz * mv + dx * st) * speed;
    f.pos.y += up * speed;
    this.saveFree();
  }

  /** Drooni: W / S etäisyys autosta, R / F lentokorkeus (Shift nopeammin). */
  moveDrone(dt) {
    const k = this.keys, d = this.drone;
    if (!d || !k.size) return;
    const fast = k.has('ShiftLeft') || k.has('ShiftRight') ? 3 : 1;
    d.radius = THREE.MathUtils.clamp(d.radius + ((k.has('KeyS') ? 1 : 0) - (k.has('KeyW') ? 1 : 0)) * 6 * fast * dt, 3, 80);
    d.height = THREE.MathUtils.clamp(d.height + ((k.has('KeyR') ? 1 : 0) - (k.has('KeyF') ? 1 : 0)) * 5 * fast * dt, 0.8, 60);
    this.ui.drone.textContent = `Distance ${d.radius.toFixed(1)} m · height ${d.height.toFixed(1)} m · W/S distance · R/F height`;
    clearTimeout(this.droneTimer);
    this.droneTimer = setTimeout(() => {
      if (!this.take) return;
      this.take.droneCam = { ...this.drone };
      saveTake(this.take).catch(() => {});
    }, 600);
  }

  /** Hiirellä vetäen katsesuunta (kun ei tähdätä autoon), rulla zoom. */
  mouseLook() {
    const el = this.game.renderer.domElement;
    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      if (!this.active || this.cam !== 'free' || !this.free) return;
      drag = { x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
      if (this.free.aim) {
        // Vetäminen lopettaa tähtäyksen: kamera jää nykyiseen suuntaan
        const dir = this.session.camera.getWorldDirection(new THREE.Vector3());
        this.free.yaw = Math.atan2(-dir.z, dir.x);
        this.free.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
        this.free.fov = this.session.camera.fov;
        this.free.aim = false;
        this.syncFreeUi();
      }
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || !this.free) return;
      const f = this.free;
      f.yaw -= (e.clientX - drag.x) * 0.004;
      f.pitch = THREE.MathUtils.clamp(f.pitch - (e.clientY - drag.y) * 0.004, -1.5, 1.5);
      drag = { x: e.clientX, y: e.clientY };
      this.saveFree();
    });
    el.addEventListener('pointerup', () => { drag = null; });
    el.addEventListener('contextmenu', (e) => { if (this.active) e.preventDefault(); });
    el.addEventListener('wheel', (e) => {
      if (!this.active || this.cam !== 'free' || !this.free) return;
      e.preventDefault();
      const f = this.free, z = Math.exp(e.deltaY * 0.001);
      if (f.aim && f.autoZoom) f.size = THREE.MathUtils.clamp(f.size * z, 1.5, 60);
      else f.fov = THREE.MathUtils.clamp(f.fov * z, 6, 100);
      this.saveFree();
    }, { passive: false });
  }

  /** Tallentaa vapaan kameran otokseen (viiveellä). */
  saveFree() {
    if (!this.take || !this.free) return;
    clearTimeout(this.freeTimer);
    this.freeTimer = setTimeout(() => {
      const f = this.free;
      this.take.freeCam = { ...f, pos: f.pos.toArray() };
      saveTake(this.take).catch(() => {});
    }, 600);
  }

  syncFreeUi() {
    const r = this.ui.root;
    r.querySelector('.vp-aim').checked = !!this.free?.aim;
    r.querySelector('.vp-autozoom').checked = !!this.free?.autoZoom;
  }

  // ------------------------------------------------------------------ Silmukka

  /** main.js kutsuu joka ruudulla, kun ohjaaja on auki. */
  frame(dt) {
    if (this.exporting) return;
    const s0 = this.session;
    if (!s0 || !this.take) return;
    const adv = this.playing && !this.seeking ? dt * timeControl.scale * this.speedAt(this.t) : 0;
    const before = this.t;
    this.t += adv;
    // Silmukka vain, kun toisto ylittää loppukohdan (kelaus sen yli on sallittu)
    if (this.loop && this.playing && before <= this.outT && this.t > this.outT) { this.t = this.inT; this.camState = { key: null }; }
    if (this.t >= this.dur) { this.t = this.dur; this.playing = false; }
    if (this.cam === 'free') this.moveFree(dt);
    if (this.cam === 'drone') this.moveDrone(dt);
    const s = this.stateAt(this.t, this._s ??= {});
    this.applyState(s, adv);
    this.placeCamera(s0.camera, s, this.shotAt(this.t), Math.max(adv, 1e-4), false);
    this.drawText(this.t);
    s0.render(this.game.postfx, dt);
    this.updateUi();
  }

  // ------------------------------------------------------------------ Vienti MP4:ksi

  async exportClip(orient) {
    if (this.exporting) return;
    const [W, H] = SIZES[orient];
    const from = Math.min(this.inT, this.outT), to = Math.max(this.inT, this.outT);
    if (to - from < 0.2) { this.flash('Set In and Out first (I / O)'); return; }
    if (!('VideoEncoder' in window)) { this.flash('This browser cannot encode video (use Chrome or Edge)'); return; }
    const codecs = ['avc1.640033', 'avc1.4D0033', 'avc1.42E033', 'avc1.640028'];
    let config = null;
    for (const codec of codecs) {
      const c = { codec, width: W, height: H, bitrate: 14e6, framerate: FPS, avc: { format: 'avc' } };
      try { if ((await VideoEncoder.isConfigSupported(c)).supported) { config = c; break; } } catch { /* seuraava */ }
    }
    if (!config) { this.flash('H.264 encoding is not supported in this browser'); return; }

    this.exporting = true;
    this.playing = false;
    const { renderer, postfx } = this.game;
    const session = this.session, cam = session.camera;
    const prevPR = renderer.getPixelRatio();
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    postfx.setSize(W, H);
    cam.aspect = W / H;
    cam.updateProjectionMatrix();
    const chaseFov = session.chase.baseFov;
    if (orient === 'portrait') session.chase.baseFov = Math.min(chaseFov * 1.35, 95);
    // Kooste: 3D-kuva + teksti
    const comp = document.createElement('canvas');
    comp.width = W; comp.height = H;
    const ctx = comp.getContext('2d');

    const mp4 = new Mp4Writer(W, H, FPS);
    let failed = null;
    const encoder = new VideoEncoder({ output: (chunk, meta) => mp4.add(chunk, meta), error: (e) => { failed = e; } });
    encoder.configure(config);

    const dtVideo = 1 / FPS;
    let t = from, i = 0;
    this.camState = { key: null };
    // Lämmittely: kamera ja pöly asettuvat ennen ensimmäistä kuvaa
    for (let w = 0; w < 30; w++) {
      const tw = Math.max(0, from - (30 - w) * dtVideo * timeControl.scale);
      const s = this.stateAt(tw, this._s ??= {});
      this.applyState(s, dtVideo * timeControl.scale);
      this.placeCamera(cam, s, this.shotAt(tw), dtVideo * timeControl.scale, orient === 'portrait');
    }
    const total = Math.ceil(((to - from) / timeControl.scale) * FPS);   // arvio (hidastus pidentää)
    try {
      while (t <= to && !failed) {
        const s = this.stateAt(t, this._s ??= {});
        const adv = dtVideo * timeControl.scale * this.speedAt(t);
        this.applyState(s, adv);
        this.placeCamera(cam, s, this.shotAt(t), adv, orient === 'portrait');
        session.render(postfx, dtVideo);
        ctx.drawImage(renderer.domElement, 0, 0, W, H);
        this.paintText(ctx, W, H, t - from);
        const frame = new VideoFrame(comp, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
        encoder.encode(frame, { keyFrame: i % FPS === 0 });
        frame.close();
        i++;
        t += adv;
        if (encoder.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 5));
        if (i % 10 === 0) {
          this.ui.status.textContent = `Rendering ${orient} ${W}×${H}: frame ${i} (~${Math.min(99, Math.round((100 * i) / total))} %)`;
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      await encoder.flush();
      if (failed) throw failed;
      const blob = mp4.finish();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `NoLimitsRally_${this.take.track}_${orient}_${from.toFixed(1)}-${to.toFixed(1)}s.mp4`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      this.flash(`Saved ${a.download} (${(i / FPS).toFixed(1)} s, ${(blob.size / 1e6).toFixed(1)} MB)`);
    } catch (e) {
      this.flash(`Export failed: ${e.message ?? e}`);
    } finally {
      encoder.close?.();
      session.chase.baseFov = chaseFov;
      renderer.setPixelRatio(prevPR);
      renderer.setSize(innerWidth, innerHeight);
      postfx.setSize(innerWidth, innerHeight);
      session.resize();
      this.exporting = false;
      this.ui.status.textContent = '';
      this.t = from;
      this.camState = { key: null };
    }
  }

  // ------------------------------------------------------------------ Teksti

  /** Ruudulla (esikatselu): HTML-elementti samalla tyylillä kuin videossa. */
  drawText(t) {
    const el = this.ui.textEl;
    const on = !!this.text && t >= this.inT && t <= this.outT;
    el.hidden = !on;
    if (on) {
      el.textContent = this.text;
      el.dataset.pos = this.textPos;
    }
  }

  /** Videokuvaan: pelin tyylinen keltainen vino laatta, tumma kursiivi teksti. */
  paintText(ctx, W, H, tClip) {
    if (!this.text) return;
    const size = Math.round(Math.min(W, H) * 0.085);
    ctx.save();
    ctx.font = `italic 900 ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    const text = this.text.toUpperCase();
    const tw = ctx.measureText(text).width;
    const padX = size * 0.45, bh = size * 1.2, bw = tw + padX * 2;
    const k = Math.min(1, tClip / 0.25);                // liukuu sisään 0,25 s
    const ease = 1 - (1 - k) ** 3;
    const x = W / 2 - bw / 2 + (1 - ease) * -W * 0.6;
    const y = this.textPos === 'top' ? H * 0.08 : H * 0.92 - bh;
    ctx.globalAlpha = ease;
    ctx.translate(x, y);
    ctx.transform(1, 0, -0.25, 1, bh * 0.25, 0);        // vino kuten pelin napit
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(size * 0.12, size * 0.12, bw, bh);
    ctx.fillStyle = '#ffc21a';
    ctx.fillRect(0, 0, bw, bh);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = ease;
    ctx.fillStyle = '#0d0e10';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + padX, y + bh / 2 + size * 0.04);
    ctx.restore();
  }

  // ------------------------------------------------------------------ Paneeli

  buildPanel() {
    const root = document.createElement('div');
    root.id = 'video-panel';
    root.innerHTML = `
      <div class="vp-row vp-rec"><b>● REC</b> <span class="vp-count"></span>
        <button data-a="save" title="F9">Save run</button>
        <button data-a="director" title="F10">Director ▸</button></div>
      <div class="vp-row"><select class="vp-takes"></select>
        <button data-a="del" title="Delete take">✕</button>
        <button data-a="dl" title="Download take file">⬇</button>
        <label class="vp-up" title="Load take file">⬆<input type="file" accept=".nlrtake" hidden></label></div>
      <div class="vp-dir">
        <div class="vp-row"><button data-a="play">⏯</button><input class="vp-seek" type="range" min="0" step="0.01" value="0"><span class="vp-time"></span></div>
        <div class="vp-row vp-cams"><button data-cam="auto">0 Auto</button>${CAMS.map(([id, n], i) => `<button data-cam="${id}">${i + 1} ${n}</button>`).join('')}<button data-cam="free">C Free</button></div>
        <div class="vp-row vp-free"><label><input type="checkbox" class="vp-aim"> Aim at car</label>
          <label><input type="checkbox" class="vp-autozoom"> Auto zoom</label>
          <button data-a="freehere">Start from current view</button>
          <span class="vp-hint">WASD move · R/F up/down · Shift fast · drag to look · wheel zoom</span></div>
        <div class="vp-row vp-drone"><span class="vp-hint vp-dronetxt"></span></div>
        <div class="vp-row"><label><input type="checkbox" class="vp-autoslow" checked> Slow-mo on jumps</label>
          <label><input type="checkbox" class="vp-slow"> Slow-mo (S)</label>
          <label><input type="checkbox" class="vp-loop" checked> Loop In–Out</label>
          <label><input type="checkbox" class="vp-guide"> 2:3 frame</label></div>
        <div class="vp-row"><button data-a="in">I In</button><span class="vp-in"></span><button data-a="out">O Out</button><span class="vp-out"></span></div>
        <div class="vp-row"><input class="vp-text" placeholder="Overlay text (optional)" maxlength="40">
          <select class="vp-textpos"><option value="top">Top</option><option value="bottom">Bottom</option></select></div>
        <div class="vp-row"><button data-a="land" class="vp-main">Render 16:9 (1920×1080)</button><button data-a="port" class="vp-main">Render 2:3 (1080×1620)</button></div>
        <div class="vp-row"><button data-a="exit">Esc Back to driving</button></div>
      </div>
      <div class="vp-status"></div>`;
    document.body.appendChild(root);
    const guide = document.createElement('div');
    guide.id = 'video-guide';
    guide.hidden = true;
    document.body.appendChild(guide);
    const textEl = document.createElement('div');
    textEl.id = 'video-text';
    textEl.hidden = true;
    document.body.appendChild(textEl);
    const q = (s) => root.querySelector(s);
    this.ui = {
      root, guide, textEl,
      takes: q('.vp-takes'), count: q('.vp-count'), seek: q('.vp-seek'), time: q('.vp-time'),
      in: q('.vp-in'), out: q('.vp-out'), status: q('.vp-status'), drone: q('.vp-dronetxt'),
    };
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      b.blur();
      if (b.dataset.cam) { this.setCam(b.dataset.cam); return; }
      ({
        save: () => this.saveCurrent(),
        director: () => this.openDirector(),
        del: () => this.removeTake(),
        dl: () => this.downloadTake(),
        play: () => this.togglePlay(),
        in: () => this.setIn(),
        out: () => this.setOut(),
        land: () => this.exportClip('landscape'),
        port: () => this.exportClip('portrait'),
        exit: () => this.closeDirector(),
        freehere: () => { this.initFree(this.session.camera); this.setCam('free'); },
      })[b.dataset.a]?.();
    });
    // Liukusäädin: vedon aikana toisto ei siirrä nuppia; irrotettaessa fokus pois (muuten nuppi jäisi paikalleen)
    const seek = this.ui.seek;
    seek.addEventListener('pointerdown', () => { this.seeking = true; });
    const release = () => { this.seeking = false; seek.blur(); };
    seek.addEventListener('pointerup', release);
    seek.addEventListener('pointercancel', release);
    seek.addEventListener('change', release);
    seek.addEventListener('input', () => { this.t = Number(seek.value); this.camState = { key: null }; });
    q('.vp-autoslow').addEventListener('change', (e) => { this.autoSlow = e.target.checked; });
    q('.vp-slow').addEventListener('change', (e) => { this.slow = e.target.checked; });
    q('.vp-loop').addEventListener('change', (e) => { this.loop = e.target.checked; });
    this.loop = true;
    q('.vp-guide').addEventListener('change', (e) => { this.guide = e.target.checked; this.ui.guide.hidden = !this.guide; });
    q('.vp-aim').addEventListener('change', (e) => { if (this.free) { this.free.aim = e.target.checked; this.saveFree(); } });
    q('.vp-autozoom').addEventListener('change', (e) => { if (this.free) { this.free.autoZoom = e.target.checked; this.saveFree(); } });
    q('.vp-text').addEventListener('input', (e) => { this.text = e.target.value.trim(); });
    q('.vp-textpos').addEventListener('change', (e) => { this.textPos = e.target.value; });
    q('.vp-up input').addEventListener('change', (e) => this.uploadTake(e.target.files?.[0]));
    // Ohjaajassa otoksen vaihto listasta avaa sen heti (lataa radan ja auton tarvittaessa)
    this.ui.takes.addEventListener('change', () => { this.ui.takes.blur(); if (this.active) this.openDirector(); });
    // Paneelin kentissä kirjoittaminen ei ohjaa peliä
    root.addEventListener('keydown', (e) => { if (e.target.matches('input[type=text], input:not([type]), select')) e.stopPropagation(); });
  }

  setCam(cam) {
    if (cam === 'free' && !this.free) this.initFree(this.session.camera);
    this.cam = cam;
    this.camState = { key: null };
    this.ui.root.classList.toggle('free', cam === 'free');
    this.ui.root.classList.toggle('drone', cam === 'drone');
    const d = this.drone ?? DRONE_DEFAULT;
    this.ui.drone.textContent = `Distance ${d.radius.toFixed(1)} m · height ${d.height.toFixed(1)} m · W/S distance · R/F height`;
    this.syncFreeUi();
    this.updateUi();
  }

  togglePlay() {
    if (this.t >= this.dur) this.t = this.inT;
    this.playing = !this.playing;
  }

  setIn() { this.inT = this.t; if (this.outT < this.inT) this.outT = Math.min(this.dur, this.inT + 3); this.updateUi(); }
  setOut() { this.outT = this.t; if (this.inT > this.outT) this.inT = Math.max(0, this.outT - 3); this.updateUi(); }

  async removeTake() {
    const id = Number(this.ui.takes.value);
    if (!id || !confirm('Delete this take?')) return;
    await deleteTake(id);
    await this.refreshTakes();
  }

  downloadTake() {
    const take = this.takes.find((t) => t.id === Number(this.ui.takes.value));
    if (!take) return;
    const head = new TextEncoder().encode(JSON.stringify({ name: take.name, track: take.track, car: take.car, date: take.date, count: take.count, nf: NF }) + '\n');
    const blob = new Blob([head, take.data.buffer]);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${take.name.replace(/[^\w.-]+/g, '_')}.nlrtake`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  async uploadTake(file) {
    if (!file) return;
    const buf = new Uint8Array(await file.arrayBuffer());
    const nl = buf.indexOf(10);
    const head = JSON.parse(new TextDecoder().decode(buf.slice(0, nl)));
    if (head.nf !== NF) { this.flash('Take file is from a different version'); return; }
    const raw = buf.slice(nl + 1);
    const data = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4));
    await saveTake({ name: head.name, track: head.track, car: head.car, date: head.date ?? Date.now(), count: head.count, data: new Float32Array(data) });
    await this.refreshTakes();
    this.flash(`Loaded ${head.name}`);
  }

  onKey(e) {
    if (e.target.matches?.('input[type=text], input:not([type]), select')) return;
    if (e.code === 'F9') { e.preventDefault(); if (!this.active) this.saveCurrent(); return; }
    if (e.code === 'F10') { e.preventDefault(); if (!this.active) this.openDirector(); return; }
    if (!this.active) return;
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if ((this.cam === 'free' || this.cam === 'drone') && FREE_KEYS.includes(e.code)) { stop(); this.keys.add(e.code); return; }
    if (e.code === 'KeyC') { stop(); this.setCam('free'); return; }
    const digit = /^(Digit|Numpad)(\d)$/.exec(e.code);
    if (digit) { stop(); const n = Number(digit[2]); this.setCam(n === 0 ? 'auto' : CAMS[n - 1]?.[0] ?? this.cam); return; }
    switch (e.code) {
      case 'Space': stop(); this.togglePlay(); break;
      case 'ArrowLeft': stop(); this.t = Math.max(0, this.t - 1); this.camState = { key: null }; break;
      case 'ArrowRight': stop(); this.t = Math.min(this.dur, this.t + 1); this.camState = { key: null }; break;
      case 'Comma': stop(); this.playing = false; this.t = Math.max(0, this.t - STEP); break;
      case 'Period': stop(); this.playing = false; this.t = Math.min(this.dur, this.t + STEP); break;
      case 'KeyI': stop(); this.setIn(); break;
      case 'KeyO': stop(); this.setOut(); break;
      case 'KeyS': stop(); this.slow = !this.slow; this.ui.root.querySelector('.vp-slow').checked = this.slow; break;
      case 'KeyH': stop(); this.ui.root.classList.toggle('hidden'); break;
      case 'Escape': stop(); this.closeDirector(); break;
      default: stop();   // muut näppäimet eivät ohjaa peliä uusinnan aikana
    }
  }

  updateUi() {
    if (!this.active) return;
    const f = (x) => `${x.toFixed(2)} s`;
    this.ui.time.textContent = `${f(this.t)} / ${f(this.dur)}`;
    if (!this.seeking) this.ui.seek.value = String(this.t);
    this.ui.in.textContent = f(this.inT);
    this.ui.out.textContent = `${f(this.outT)} (${(this.outT - this.inT).toFixed(1)} s)`;
    for (const b of this.ui.root.querySelectorAll('[data-cam]')) {
      const live = this.cam === 'auto' ? this.shotAt(this.t)?.cam : null;
      b.classList.toggle('on', b.dataset.cam === this.cam);
      b.classList.toggle('live', b.dataset.cam === live);
    }
  }

  flash(msg) {
    this.ui.status.textContent = msg;
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => { if (!this.exporting) this.ui.status.textContent = ''; }, 5000);
  }
}
