// Valikon Upgrade-näkymä: auto pyörii keskellä omalla pienellä 3D-näkymällään, viritysosat
// (upgrades.js) molemmin puolin ja ominaisuuspalkit auton alla. Osan valinta näyttää sen
// vaikutuksen palkeissa (ja takasiiven mallissa) ennen ostoa.

import { carLockText } from './progression.js';
import * as THREE from 'three';
import { CARS } from './cars.js';
import { buildCarModel } from './car.js';
import { ads } from './ads.js';
import { AD_REWARDS, adCashWait, claimAdCash, formatMoney } from './economy.js';

const VIDEO_ICON = '<svg class="ad-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="14" height="14" rx="2.5"/><path d="M16.5 10.2 21.5 7v10l-5-3.2z"/></svg>';
import {
  PARTS, STAT_ROWS, isOwned, isActive, activeParts, canBuy, buy, applyUpgrades, carStats, partPrice,
  moneyAdsAllowed,
} from './upgrades.js';

const SUSPENSION = 0.2;   // jousen pituus levossa (kuten carPreview.js)
const SPIN = 0.45;        // rad/s: auton pyörimisnopeus
const FIT = 1.6;          // kameran etäisyys suhteessa auton rajauslaatikon lävistäjään

const fmtPrice = (n) => `$${n.toLocaleString('en-US')}`;

// Osien kuvakkeet (24 × 24, viivapiirros)
const ICONS = {
  engine: '<path d="M4 9h3l2-2h5l2 2h2v3h2v4h-2v2h-3l-2 2H9l-2-2H4z"/><path d="M8 4h6M11 4v3"/>',
  turbo: '<circle cx="12" cy="12" r="7"/><path d="M12 12 8.5 6.5M12 12l6 1M12 12l-3 5.5"/><circle cx="12" cy="12" r="1.5"/>',
  gearbox: '<circle cx="6" cy="6" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="12" cy="18" r="2"/><path d="M6 8v8M12 8v8M18 8v4H6"/>',
  tyres: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 4v3M12 17v3M4 12h3M17 12h3M6.3 6.3l2.1 2.1M15.6 15.6l2.1 2.1M6.3 17.7l2.1-2.1M15.6 8.4l2.1-2.1"/>',
  suspension: '<path d="M12 2v3M12 19v3M8 5h8M8 19h8M9 7l6 2-6 2 6 2-6 2 6 2"/>',
  brakes: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M5 7.5a8 8 0 0 1 5-3.3l1 4.3a4 4 0 0 0-2.4 1.6z"/>',
  wing: '<path d="M3 8h18l-2 3H5z"/><path d="M7 11v6M17 11v6M5 17h4M15 17h4"/>',
  weight: '<path d="M8 8a4 4 0 1 1 8 0"/><path d="M5 9h14l2 11H3z"/><path d="M9 14h6"/>',
};
const icon = (id) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[id] ?? ''}</svg>`;
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="1"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';

// Palkkien skaala: perusautojen pienimmästä täysin viritetyn suurimpaan
const RANGES = (() => {
  const all = CARS.flatMap((c) => [carStats(c), carStats(applyUpgrades(c, PARTS.map((p) => p.id)))]);
  return Object.fromEntries(STAT_ROWS.map(({ key }) => {
    const v = all.map((s) => s[key]);
    return [key, [Math.min(...v) * 0.6, Math.max(...v) * 1.04]];
  }));
})();

export class UpgradeView {
  /** root = näkymän <section>, getCar/setCar = valikon valittu auto, isLocked(i) = auton lukko. */
  constructor(root, { getCar, setCar, isLocked }) {
    this.root = root;
    this.getCar = getCar;
    this.setCar = setCar;
    this.isLocked = isLocked;
    this.selected = 0;
    this.visible = false;

    root.innerHTML = `
      <div class="upg-layout">
        <div class="upg-col upg-left"></div>
        <div class="upg-center">
          <div class="upg-view">
            <canvas class="upg-canvas"></canvas>
            <div class="upg-lock" hidden>${LOCK}<span></span></div>
          </div>
          <div class="upg-car">
            <button type="button" class="upg-arrow" data-d="-1" aria-label="Previous car">&#9664;</button>
            <span class="upg-car-name"></span>
            <button type="button" class="upg-arrow" data-d="1" aria-label="Next car">&#9654;</button>
          </div>
          <div class="upg-stats"></div>
        </div>
        <div class="upg-col upg-right"></div>
      </div>
      <div class="upg-confirm" hidden>
        <div class="upg-dialog" role="dialog" aria-modal="true">
          <div class="upg-dialog-title">Buy part?</div>
          <div class="upg-dialog-part"><span class="upg-icon"></span><span class="upg-text"><b class="upg-name"></b><span class="upg-effect"></span></span></div>
          <div class="upg-dialog-car"></div>
          <div class="upg-dialog-btns">
            <button type="button" class="btn upg-no">Cancel</button>
            <button type="button" class="btn primary upg-yes"></button>
          </div>
        </div>
      </div>`;
    this.canvas = root.querySelector('.upg-canvas');
    this.lockEl = root.querySelector('.upg-lock');
    this.nameEl = root.querySelector('.upg-car-name');
    this.statsEl = root.querySelector('.upg-stats');
    // Vahvistusikkuna koko valikon päälle (valikkopaneelin clip-path rajaisi sen muuten)
    this.confirmEl = root.querySelector('.upg-confirm');
    (root.closest('#menu') ?? document.body).appendChild(this.confirmEl);
    this.confirmEl.querySelector('.upg-no').addEventListener('click', () => this.closeConfirm());
    this.confirmEl.querySelector('.upg-yes').addEventListener('click', () => this.confirmBuy());
    this.confirmEl.addEventListener('click', (e) => { if (e.target === this.confirmEl) this.closeConfirm(); });
    this.arrows = [...root.querySelectorAll('.upg-arrow')];
    this.arrows.forEach((b) => b.addEventListener('click', () => this.cycleCar(+b.dataset.d)));

    // Osat: puolet vasemmalle, puolet oikealle
    const half = Math.ceil(PARTS.length / 2);
    this.tiles = PARTS.map((p, i) => {
      const tile = document.createElement('div');
      tile.className = 'upg-part';
      tile.tabIndex = -1;
      tile.innerHTML = `
        <span class="upg-icon">${icon(p.icon)}</span>
        <span class="upg-text"><b class="upg-name">${p.name}</b><span class="upg-effect">${p.effect}</span></span>
        <button type="button" class="upg-btn"></button>`;
      tile.title = p.desc;
      // Klikkaus valitsee osan ja avaa ostovahvistuksen (jos osan voi ostaa)
      tile.addEventListener('click', () => { this.select(i); this.action(); });
      root.querySelector(i < half ? '.upg-left' : '.upg-right').appendChild(tile);
      return tile;
    });

    // Palkintomainos: ilmaista rahaa (economy.js AD_REWARDS), sen jälkeen odotusaika
    this.adCash = document.createElement('div');
    this.adCash.className = 'upg-adcash';
    this.adCash.hidden = true;
    root.querySelector('.upg-left').appendChild(this.adCash);
    ads.addEventListener('ready', () => this.updateAdCash());

    this.statsEl.innerHTML = STAT_ROWS.map((r) => `
      <div class="upg-stat" data-k="${r.key}"><span>${r.label}</span>
        <div class="upg-bar"><i class="base"></i><i class="gain"></i><i class="preview"></i></div><b></b></div>`).join('');

    // Pyörittäminen vetämällä
    this.yaw = -0.6;
    this.drag = null;
    this.canvas.addEventListener('pointerdown', (e) => { this.drag = e.clientX; this.canvas.setPointerCapture(e.pointerId); });
    this.canvas.addEventListener('pointermove', (e) => {
      if (this.drag == null) return;
      this.yaw += (e.clientX - this.drag) * 0.012;
      this.drag = e.clientX;
      this.idle = 0;
    });
    const end = () => { this.drag = null; };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
    addEventListener('upgrades-changed', () => this.visible && this.refresh());
    addEventListener('money-changed', () => this.visible && this.refresh());
  }

  get car() { return this.getCar(); }

  /** Kutsutaan valikon update():sta: näkymä näkyviin/piiloon ja tiedot ajan tasalle. */
  show(on) {
    if (on !== this.visible) {
      this.visible = on;
      if (on) this.start(); else { this.stop(); this.closeConfirm(); }
      clearInterval(this.adTimer);
      if (on) this.adTimer = setInterval(() => this.updateAdCash(), 1000);   // odotusajan laskuri
    }
    if (on) { this.refresh(); this.updateAdCash(); }
  }

  /** Rahamainoksen nappi: saatavilla, odotusaika tai mainoseston ilmoitus. */
  updateAdCash() {
    const el = this.adCash;
    if (this.adBusy) return;
    // Ei rahamainosta, jos rahaa on jo paljon tai AWD on viritetty täyteen (tarkistetaan joka kerta)
    if (!moneyAdsAllowed() || (!ads.rewardedAvailable && !ads.blockedNotice)) { el.hidden = true; el.dataset.state = ''; return; }
    el.hidden = false;
    if (ads.blockedNotice) {
      if (el.dataset.state !== 'blocked') {
        el.dataset.state = 'blocked';
        el.innerHTML = '<span class="ad-note">Video rewards are unavailable with an ad blocker.</span>';
      }
      return;
    }
    const wait = adCashWait();
    const state = wait > 0 ? 'wait' : 'ready';
    if (el.dataset.state !== state) {
      el.dataset.state = state;
      el.innerHTML = `<button type="button" class="btn ad-btn">${VIDEO_ICON}<span class="ad-label">Free cash</span><b>+${formatMoney(AD_REWARDS.cash)}</b></button><span class="ad-note"></span>`;
      el.querySelector('button').addEventListener('click', () => this.watchAdCash());
    }
    const btn = el.querySelector('button');
    btn.disabled = wait > 0;
    el.querySelector('.ad-label').textContent = wait > 0 ? `Next in ${Math.floor(wait / 60)}:${String(wait % 60).padStart(2, '0')}` : 'Free cash';
  }

  async watchAdCash() {
    if (this.adBusy || adCashWait() > 0) return;
    this.adBusy = true;
    this.adCash.querySelector('button').disabled = true;
    const ok = await ads.rewarded();
    this.adBusy = false;
    if (ok) claimAdCash();   // rahat näkyvät yläreunan summassa (välähdys)
    this.adCash.dataset.state = '';
    this.updateAdCash();
    this.adCash.querySelector('.ad-note').textContent = ok ? `+${formatMoney(AD_REWARDS.cash)} added!` : 'No video available right now. Try again later.';
    this.adCash.classList.toggle('ok', ok);
    this.refresh();
  }

  select(i) {
    this.selected = (i + PARTS.length) % PARTS.length;
    this.refresh();
  }

  /** Edellinen / seuraava auto (ei kierrä ympäri: ensimmäisestä ei siirrytä viimeiseen). */
  cycleCar(d) {
    const i = this.car + d;
    if (i >= 0 && i < CARS.length) this.setCar(i);
  }

  /** Valitun osan osto: vahvistusikkuna, jos osan voi ostaa (ei ostettu, rahat riittävät). */
  action() {
    const def = CARS[this.car];
    const p = PARTS[this.selected];
    if (this.isLocked(this.car) || isOwned(def.id, p.id)) return;
    if (!canBuy(def.id, p)) {
      // Rahat eivät riitä: ei ikkunaa, hinta tärähtää
      const tile = this.tiles[this.selected];
      tile.classList.remove('nope');
      void tile.offsetWidth;
      tile.classList.add('nope');
      return;
    }
    const c = this.confirmEl;
    c.querySelector('.upg-icon').innerHTML = icon(p.icon);
    c.querySelector('.upg-name').textContent = p.name;
    c.querySelector('.upg-effect').textContent = p.effect;
    c.querySelector('.upg-dialog-car').textContent = `For ${def.name}`;
    c.querySelector('.upg-yes').innerHTML = `Buy ${fmtPrice(partPrice(p, def.id))}`;
    this.confirmPart = p.id;
    c.hidden = false;
    c.querySelector('.upg-yes').focus({ preventScroll: true });
  }

  get confirmOpen() { return !this.confirmEl.hidden; }

  closeConfirm() {
    this.confirmEl.hidden = true;
    this.confirmPart = null;
  }

  confirmBuy() {
    const id = this.confirmPart;
    this.closeConfirm();
    if (id && buy(CARS[this.car].id, id)) {
      const tile = this.tiles[PARTS.findIndex((p) => p.id === id)];
      tile.classList.remove('bought');
      void tile.offsetWidth;
      tile.classList.add('bought');
      this.playInstall(id);
    }
  }

  // --- Asennusanimaatio: auto kääntyy osa kameraan päin, osa välähtää keltaisena, pölypöllähdys
  //     ja asennusääni (main.js: 'part-installed' → audio.partInstalled) ----------------------
  playInstall(partId) {
    if (!this.model) return;
    this.endInstall();
    const meshes = [];
    this.model.traverse((o) => { if (o.isMesh && o.userData.part === partId) meshes.push(o); });
    if (!meshes.length) return;
    // Kohta, jota näytetään: symmetrisissä osissa (vanteet, levikkeet) oikea etukulma
    this.model.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.model.matrixWorld).invert();
    const centerOf = (m) => new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()).applyMatrix4(inv);
    const all = new THREE.Box3();
    meshes.forEach((m) => all.expandByObject(m));
    let anchor = all.getCenter(new THREE.Vector3()).applyMatrix4(inv);
    if (Math.hypot(anchor.x, anchor.z) < 0.6) {
      anchor = meshes.map(centerOf).reduce((a, b) => (b.x * 0.6 + b.z > a.x * 0.6 + a.z ? b : a));
    }
    // Kääntö lyhintä reittiä niin, että kohta on kameraan päin hieman viistosti
    const target = 0.5 - Math.atan2(anchor.x, anchor.z);
    let d = (target - this.yaw) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    this.install = { meshes, anchor, t: 0, yaw0: this.yaw, yaw1: this.yaw + d, hit: false, puffs: [] };
  }

  /** Animaation vaihe (dt sekunteina); palauttaa false, kun animaatio on ohi. */
  stepInstall(dt) {
    const A = this.install;
    A.t += dt;
    const TURN = 0.6, FLASH = 1.0, HOLD = 2.2;
    const k = Math.min(1, A.t / TURN);
    this.yaw = A.yaw0 + (A.yaw1 - A.yaw0) * (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
    if (!A.hit && A.t >= TURN) {
      A.hit = true;
      // Osa keltaiseksi hehkuvaksi (materiaalit kopioidaan, ettei muu kori välähdä)
      A.orig = A.meshes.map((m) => m.material);
      A.meshes.forEach((m) => {
        m.material = m.material.clone();
        if (!m.material.emissive) m.material.emissive = new THREE.Color();
      });
      this.spawnPuff(A);
      dispatchEvent(new Event('part-installed'));
    }
    if (A.hit) {
      const f = Math.min(1, (A.t - TURN) / FLASH);
      const glow = Math.max(0, Math.sin(f * Math.PI * 3)) * (1 - f) * 2.2 + (f < 1 ? 0 : 0);
      A.meshes.forEach((m) => {
        m.material.emissive.setRGB(1, 0.78, 0.1);
        m.material.emissiveIntensity = glow;
      });
      if (f >= 1 && A.orig) {
        A.meshes.forEach((m, i) => { m.material.dispose(); m.material = A.orig[i]; });
        A.orig = null;
      }
      this.stepPuff(A, dt);
    }
    if (A.t >= HOLD) { this.endInstall(); return false; }
    return true;
  }

  /** Valkoinen pölypöllähdys ja keltaisia kipinöitä osan kohdalta. */
  spawnPuff(A) {
    const geo = (this.puffGeo ??= new THREE.IcosahedronGeometry(0.09, 0));
    const out = new THREE.Vector3(A.anchor.x, 0, A.anchor.z).normalize();
    for (let i = 0; i < 26; i++) {
      const spark = i >= 18;
      const mat = new THREE.MeshBasicMaterial({ color: spark ? 0xffc21a : 0xffffff, transparent: true, opacity: spark ? 1 : 0.85, depthWrite: false });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(A.anchor);
      const v = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.2 + 0.3, (Math.random() - 0.5) * 2)
        .addScaledVector(out, 1.2).normalize().multiplyScalar(spark ? 3 + Math.random() * 2 : 1 + Math.random() * 1.4);
      m.scale.setScalar(spark ? 0.35 : 0.6 + Math.random() * 0.6);
      m.userData = { v, spark, life: spark ? 0.5 + Math.random() * 0.3 : 0.9 + Math.random() * 0.4, age: 0 };
      this.model.add(m);
      A.puffs.push(m);
    }
  }

  stepPuff(A, dt) {
    for (const m of A.puffs) {
      const u = m.userData;
      if (!m.visible) continue;
      u.age += dt;
      const k = u.age / u.life;
      if (k >= 1) { m.visible = false; continue; }
      m.position.addScaledVector(u.v, dt);
      if (u.spark) u.v.y -= 9 * dt;
      else { u.v.multiplyScalar(1 - 2.5 * dt); m.scale.multiplyScalar(1 + 1.8 * dt); }
      m.material.opacity = (u.spark ? 1 : 0.85) * (1 - k);
    }
  }

  endInstall() {
    const A = this.install;
    if (!A) return;
    if (A.orig) A.meshes.forEach((m, i) => { m.material.dispose(); m.material = A.orig[i]; });
    for (const m of A.puffs) { m.removeFromParent(); m.material.dispose(); }
    this.install = null;
  }

  /** Näppäimet: ↑↓ osa, ←→ sarake, Q/E auto, Enter/Space osta. Vahvistusikkunassa Enter = osta,
   *  Esc = peru. true = käsitelty. */
  onKey(e) {
    if (this.confirmOpen) {
      if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') this.confirmBuy();
      else if (e.code === 'Escape' || e.code === 'Backspace') this.closeConfirm();
      return true;   // muut näppäimet eivät tee mitään ikkunan ollessa auki
    }
    const half = Math.ceil(PARTS.length / 2);
    const i = this.selected;
    switch (e.code) {
      case 'ArrowUp': case 'KeyW': this.select(i % half === 0 ? i + half - 1 : i - 1); break;
      case 'ArrowDown': case 'KeyS': this.select(i % half === half - 1 ? i - half + 1 : i + 1); break;
      case 'ArrowLeft': case 'KeyA': case 'ArrowRight': case 'KeyD': this.select((i + half) % PARTS.length); break;
      case 'KeyQ': this.cycleCar(-1); break;
      case 'KeyE': this.cycleCar(1); break;
      case 'Enter': case 'NumpadEnter': case 'Space': this.action(); break;
      default: return false;
    }
    return true;
  }

  refresh() {
    const def = CARS[this.car];
    const locked = this.isLocked(this.car);
    const sel = PARTS[this.selected];
    this.nameEl.textContent = def.name;
    this.arrows.forEach((b) => { const i = this.car + +b.dataset.d; b.disabled = i < 0 || i >= CARS.length; });
    this.lockEl.hidden = !locked;
    if (locked) this.lockEl.querySelector('span').textContent = carLockText(locked);

    this.tiles.forEach((tile, i) => {
      const p = PARTS[i];
      const owned = isOwned(def.id, p.id);
      const on = isActive(def.id, p.id);
      tile.classList.toggle('selected', i === this.selected);
      tile.classList.toggle('owned', owned);
      tile.classList.toggle('on', on);
      tile.classList.toggle('locked', !!locked);
      const btn = tile.querySelector('.upg-btn');
      const poor = !owned && !canBuy(def.id, p);   // rahat eivät riitä
      tile.classList.toggle('poor', poor && !locked);
      btn.disabled = !!locked || poor || owned;
      btn.innerHTML = owned ? '<span class="upg-check">&#10003;</span>' : `<em>${fmtPrice(partPrice(p, def.id))}</em>`;
      btn.title = owned ? 'Installed' : '';
    });

    // Palkit: perusauto, käytössä olevat osat ja valitun osan esikatselu
    const active = activeParts(def.id);
    const base = carStats(def);
    const now = carStats(applyUpgrades(def, active));
    const previewParts = active.includes(sel.id) ? active : [...active, sel.id];
    const preview = carStats(applyUpgrades(def, previewParts));
    for (const r of STAT_ROWS) {
      const row = this.statsEl.querySelector(`[data-k="${r.key}"]`);
      const [lo, hi] = RANGES[r.key];
      const f = (v) => Math.max(0, Math.min(1, r.lowerIsBetter ? (hi - v) / (hi - lo) : (v - lo) / (hi - lo)));
      const fb = f(base[r.key]), fn = f(now[r.key]), fp = f(preview[r.key]);
      row.querySelector('.base').style.width = `${Math.min(fb, fn) * 100}%`;
      const gain = row.querySelector('.gain');
      gain.style.left = `${Math.min(fb, fn) * 100}%`;
      gain.style.width = `${Math.abs(fn - fb) * 100}%`;
      const pv = row.querySelector('.preview');
      pv.style.left = `${fn * 100}%`;
      pv.style.width = `${Math.max(0, fp - fn) * 100}%`;
      const changing = fp - fn > 0.001;
      row.classList.toggle('changing', changing);
      row.querySelector('b').textContent = r.fmt(changing ? preview[r.key] : now[r.key]);
    }

    // Malli: käytössä olevat osat + valitun osan esikatselu (näkyvä osa, esim. siipi)
    const visual = isActive(def.id, sel.id) || isOwned(def.id, sel.id) ? active : previewParts;
    const sig = `${def.id}|${visual.join(',')}`;
    if (sig !== this.modelSig) {
      this.modelSig = sig;
      this.setModel(applyUpgrades(def, visual));
    }
  }

  // --- 3D-näkymä --------------------------------------------------------------------------
  initRenderer() {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true }));
    r.setClearColor(0x000000, 0);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = (this.scene = new THREE.Scene());
    scene.add(new THREE.HemisphereLight(0xdfe9f5, 0x4a4036, 1.6));
    const sun = new THREE.DirectionalLight(0xfff2dd, 2.6);
    sun.position.set(3, 8, -5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 });
    sun.shadow.radius = 4;
    scene.add(sun);
    const rim = new THREE.DirectionalLight(0xffd27a, 1.4);
    rim.position.set(-6, 3, 4);
    scene.add(rim);
    // Pyörivä levy auton alla ja pelkkä varjo
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(3.1, 3.2, 0.08, 48),
      new THREE.MeshStandardMaterial({ color: 0x1a1b1f, roughness: 0.8, metalness: 0.2 }),
    );
    disc.position.y = -0.04;
    disc.receiveShadow = true;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.15, 0.025, 6, 64).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffc21a }),
    );
    this.turntable = new THREE.Group();
    this.turntable.add(disc, ring);
    scene.add(this.turntable);
    this.camera = new THREE.PerspectiveCamera(26, 2, 0.5, 60);
  }

  setModel(def) {
    if (!this.renderer) this.initRenderer();
    this.endInstall();
    if (this.model) {
      this.turntable.remove(this.model);
      disposeTree(this.model);
    }
    const C = def.config;
    const { group, wheels } = buildCarModel(def);
    const corners = [[1, -1], [1, 1], [-1, -1], [-1, 1]];
    wheels.forEach(({ pivot }, i) => {
      const [sx, sz] = corners[i];
      pivot.position.set(sx * C.wheelX, C.wheelY - (C.previewSuspension ?? SUSPENSION), sz * C.wheelZ);
    });
    group.position.y = -(C.wheelY - (C.previewSuspension ?? SUSPENSION) - C.wheelRadius);
    group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.model = group;
    this.turntable.add(group);
    // Kamera: sivuviisto hieman ylhäältä, etäisyys auton koon mukaan
    const box = new THREE.Box3().setFromObject(group);
    const size = box.getSize(new THREE.Vector3());
    const center = new THREE.Vector3(0, size.y * 0.2, 0);
    this.camera.position.copy(center).addScaledVector(new THREE.Vector3(0, 0.46, 1).normalize(), size.length() * FIT);
    this.camera.lookAt(center);
  }

  start() {
    if (!this.renderer) this.initRenderer();
    this.last = performance.now();
    const loop = (t) => {
      if (!this.visible) return;
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (t - this.last) / 1000);
      this.last = t;
      if (this.install) {
        if (this.stepInstall(dt)) this.drag = null;
      } else if (this.drag == null) this.yaw += dt * SPIN;
      this.turntable.rotation.y = this.yaw;
      this.resize();
      this.renderer.render(this.scene, this.camera);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.raf);
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    const pr = Math.min(devicePixelRatio, 2);
    if (w !== this.w || h !== this.h || pr !== this.pr) {
      this.w = w; this.h = h; this.pr = pr;
      this.renderer.setPixelRatio(pr);
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      // Kapeassa näkymässä kamera kauemmas, jotta auto mahtuu leveyssuunnassa
      this.camera.zoom = Math.min(1, (w / h) / 1.6);
      this.camera.updateProjectionMatrix();
    }
  }
}

function disposeTree(root) {
  const mats = new Set();
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) mats.add(o.material);
  });
  mats.forEach((m) => m.dispose());
}
