// Päävalikko kahdessa vaiheessa: 1) auto, 2) etappi (maa valitaan välilehdeltä, sen alla etapit).
// Yläreunan Settings-napista aukeaa asetusnäkymä (grafiikkataso, settings.js).
// HTML-elementit canvaksen päällä.
// Näppäimet: ←/→ valitsee etapin tai auton, Q/E, Tab tai ↑/↓ vaihtaa maata,
// Enter = seuraava / aja, Esc = takaisin autovalintaan (etappivaiheessa).
// Ajon aikainen taukovalikko on pauseMenu.js:ssä.

import { TRACKS, COUNTRIES } from './tracks.js';
import { CARS } from './cars.js';
import { buildRoad } from './road.js';
import { routeKey, loadBest, formatTime } from './stage.js';
import { starsFor, nextStarTime, starsHtml, MAX_STARS, hasTrophy, trophyHtml } from './stars.js';
import { getMoney, formatMoney, canAfford } from './economy.js';
import { hasNewParts, applyUpgrades } from './upgrades.js';
import { INGAME_MUSIC_KEY } from './audio.js';
import { UpgradeView } from './upgradeView.js';
import { ads } from './ads.js';
import { getProgress, newUnlocks, isNew, markSeen, countryCode, carLockText, buyCar, BONUS_TRACK, UNLOCKS } from './progression.js';
// Bonuspätkään tarvittavat pokaalit (progression.js UNLOCKS.bonusTrophies, enintään tavallisten etappien määrä)
const BONUS_TROPHIES = Math.min(UNLOCKS.bonusTrophies, TRACKS.filter((t) => !t.bonus).length);

const NEW_BADGE = '<span class="new-badge">New</span>';
const UNLOCK_TEXT = { country: 'New country unlocked', car: 'New car unlocked', stage: 'New stage unlocked' };

const VIDEO_ICON = '<svg class="ad-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="14" height="14" rx="2.5"/><path d="M16.5 10.2 21.5 7v10l-5-3.2z"/></svg>';
// Tune-näkymän banneri: ei saa peittää valikkoa (ads.js etsii vapaan paikan)
const TUNE_BANNER = { anchor: '#menu .menu-shell', blockers: ['#menu .menu-shell', '#unlock-toast'] };
const LOCK_ICON = '<svg class="lock-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>';
import { renderCarThumbnails } from './carPreview.js';
import { GRAPHICS_PRESETS, GRAPHICS, STARTUP_ANTIALIAS, graphicsPreset, setGraphicsPreset } from './settings.js';

const SAVE_KEY = 'autopeli-valinta';
const DRIVE_SHORT = { 'Front-wheel drive': 'FWD', 'Rear-wheel drive': 'RWD', 'All-wheel drive': 'AWD' };
const STAT_NAMES = { power: 'Power', grip: 'Grip', agility: 'Agility' };
// Teeman mukainen alusta korttien alalaitaan
const SURFACE = {
  forest: 'Gravel',
  tuscany: 'Gravel · Tarmac',
  desert: 'Sand',
  arizona: 'Gravel · Rock',
  tropical: 'Sand · Gravel',
  highlands: 'Gravel',
  neptune: 'Ice gravel',
};

/** Pieni SVG-kuva reitin muodosta. */
function routeSvg(points) {
  const xs = points.map((p) => p[0]);
  const zs = points.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const size = Math.max(maxX - minX, maxZ - minZ) || 1;
  const pad = 10;
  const sx = (x) => pad + ((x - minX) / size) * (100 - 2 * pad) + ((size - (maxX - minX)) / size) * (50 - pad);
  const sz = (z) => pad + ((z - minZ) / size) * (100 - 2 * pad) + ((size - (maxZ - minZ)) / size) * (50 - pad);
  const pts = points.map(([x, z]) => `${sx(x).toFixed(1)},${sz(z).toFixed(1)}`).join(' ');
  const [x0, z0] = points[0];
  const [x1, z1] = points[points.length - 1];
  return `<svg viewBox="0 0 100 100" aria-hidden="true">
    <polyline points="${pts}" fill="none" stroke="rgba(0,0,0,.45)" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>
    <polyline points="${pts}" fill="none" stroke="#f6ead0" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${sx(x0)}" cy="${sz(z0)}" r="4.5" fill="#2fbf5a" stroke="#111" stroke-width="1.5"/>
    <rect x="${sx(x1) - 4.5}" y="${sz(z1) - 4.5}" width="9" height="9" fill="#fff" stroke="#111" stroke-width="1.5"/>
    <rect x="${sx(x1) - 4.5}" y="${sz(z1) - 4.5}" width="4.5" height="4.5" fill="#111"/>
    <rect x="${sx(x1)}" y="${sz(z1)}" width="4.5" height="4.5" fill="#111"/>
  </svg>`;
}

const flag = (country) => `<i class="flag flag-${country.toLowerCase()}"></i>`;
const TRACK_IMAGE_DIR = 'images/track-images/';
const km = (m) => `${(m / 1000).toFixed(2)} km`;

export class Menu {
  constructor({ onStart, onGraphics }) {
    this.onStart = onStart;
    this.onGraphics = onGraphics;   // kutsutaan, kun grafiikkataso vaihtuu
    this.stepSettings = document.getElementById('step-settings');
    this.settingsWrap = document.getElementById('settings-cards');
    this.settingsBtn = document.getElementById('menu-settings');
    this.upgradeBtn = document.getElementById('menu-upgrade');
    this.stepUpgrade = document.getElementById('step-upgrade');
    this.prevStep = 'car';          // mihin vaiheeseen asetuksista palataan
    this.shell = document.querySelector('#menu .menu-shell');
    this.starTotal = document.getElementById('star-total');
    this.trophyTotal = document.getElementById('trophy-total');
    this.moneyEl = document.getElementById('money');
    addEventListener('money-changed', () => { this.showMoney(true); this.updateTuneBadge(); });
    this.root = document.getElementById('menu');
    this.stepStage = document.getElementById('step-stage');
    this.stepCar = document.getElementById('step-car');
    this.tabWrap = document.getElementById('country-tabs');
    this.stageWrap = document.getElementById('stage-cards');
    this.carWrap = document.getElementById('car-cards');
    this.chip = document.getElementById('stage-chip');
    this.nextBtn = document.getElementById('menu-next');
    this.backBtn = document.getElementById('menu-back');
    this.isOpen = false;
    this.step = 'car';
    this.current = null;     // käynnissä olevan session valinnat { track, car }
    // Lukitun auton koeajo palkintomainoksella: { car, used } (yksi kisa; uusinnat samassa ajossa sallittu)
    this.testDrive = null;

    // Tallennettu valinta (oletuksena ensimmäinen rata ja WRC-auto)
    this.track = 0;
    this.car = Math.max(0, CARS.findIndex((c) => c.id === 'wrc'));
    try {
      const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
      const t = TRACKS.findIndex((x) => x.id === saved?.track);
      const c = CARS.findIndex((x) => x.id === saved?.car);
      if (t >= 0) this.track = t;
      if (c >= 0) this.car = c;
    } catch { /* ei tallennettua valintaa */ }

    // Ratojen pituudet ja ennätysavaimet (korkeuksia ei tarvita)
    this.trackRoads = TRACKS.map((t) => buildRoad(t.road, () => 0));
    // Maittain: etappien indeksit TRACKS-listaan
    this.countries = COUNTRIES.map((c) => TRACKS.map((t, i) => (t.country === c ? i : -1)).filter((i) => i >= 0));
    // Viimeksi valittu etappi kussakin maassa (välilehteä vaihdettaessa palataan siihen)
    this.lastInCountry = this.countries.map((list) => list[0]);
    this.lastInCountry[this.countryOf(this.track)] = this.track;
    // Bonuspätkän rivi valittuna (maavälilehtien alla). Ennen kuin rata on tracks.js:ssä,
    // näkyy paikkakortti eikä RACE-nappi toimi.
    this.bonusSel = false;
    if (TRACKS[this.track]?.bonus) this.bonusSel = true;

    this.buildTabs();
    this.buildStageCards();
    this.buildCarCards();
    this.buildSettingsCards();
    // Audio: musiikki ajon aikana (audio.js lukee saman tallennuksen)
    const ingame = document.getElementById('ingame-music');
    try { ingame.checked = localStorage.getItem(INGAME_MUSIC_KEY) !== 'off'; } catch { ingame.checked = true; }
    ingame.addEventListener('change', () => {
      try { localStorage.setItem(INGAME_MUSIC_KEY, ingame.checked ? 'on' : 'off'); } catch { /* ei tallennusta */ }
      dispatchEvent(new Event('ingame-music-changed'));
    });
    this.upgradeView = new UpgradeView(this.stepUpgrade, {
      getCar: () => this.car,
      setCar: (i) => { this.car = i; this.update(); },
      isLocked: (i) => this.progress?.carNeed[i] ?? null,
    });
    this.settingsBtn.addEventListener('click', () => (this.step === 'settings' ? this.closeSettings() : this.openSettings()));
    this.upgradeBtn.addEventListener('click', () => (this.step === 'upgrade' ? this.closeSettings() : this.openSettings('upgrade')));
    this.nextBtn.addEventListener('click', () => {
      if (this.step === 'settings' || this.step === 'upgrade') this.closeSettings();
      else if (this.step === 'car') {
        if (this.canBuy()) this.buy();
        else if (this.canTestDrive()) this.watchTestDrive();
        else this.goStage();
      }
      else this.start();
    });
    ads.addEventListener('ready', () => { if (this.isOpen) this.update(); });
    this.backBtn.addEventListener('click', () => this.goCar());
    addEventListener('keydown', (e) => this.onKey(e), true);
    // Valikon korkeus pysyy samana kaikissa näkymissä (mitataan uudelleen ikkunan koon muuttuessa)
    addEventListener('resize', () => requestAnimationFrame(() => this.fitHeight()));
    window.visualViewport?.addEventListener('resize', () => requestAnimationFrame(() => this.fitHeight()));
    document.fonts?.ready.then(() => this.fitHeight());
    addEventListener('progress-changed', () => {
      if (this.progressAtClose) this.progressAtClose = getProgress();
      if (this.isOpen) { this.fixSelection(); this.update(); }
    });
    this.toast = document.getElementById('unlock-toast');
    this.toast.addEventListener('click', () => this.hideToast());
    this.root.addEventListener('pointerdown', (e) => { this.lastPointer = e.pointerType; }, true);
    this.update();
  }

  countryOf(trackIdx) {
    return this.countries.findIndex((list) => list.includes(trackIdx));
  }

  bestOnTrack(i, carIdx) {
    return loadBest(routeKey(this.trackRoads[i], CARS[carIdx].id));
  }

  /** Paras aika radalla millä tahansa autolla: [aika, auton nimi] tai null. */
  bestAnyCar(i) {
    let best = null;
    CARS.forEach((c, ci) => {
      const t = this.bestOnTrack(i, ci);
      if (t && (!best || t < best[0])) best = [t, c.name];
    });
    return best;
  }

  /** Etapin tähdet (0–3) parhaasta ajasta millä tahansa autolla. */
  starsOn(i) {
    return this.progress ? this.progress.stars[i] : starsFor(TRACKS[i].id, this.bestAnyCar(i)?.[0] ?? null);
  }

  /** Lukon syy tekstinä (progression.js), null = auki. */
  trackLockText(i) {
    const lock = this.progress.trackLock[i];
    if (!lock) return null;
    if (lock.bonus) return `Get ${lock.bonus} trophies`;
    if (!lock.country) return `Get ★ on SS ${lock.prevStage}`;
    const { stars, clear } = lock.country;
    if (stars !== null && clear) return `★ ${stars} + ★ on all ${countryCode(clear)} stages`;
    return stars !== null ? `Unlocks at ★ ${stars}` : `Get ★ on all ${countryCode(clear)} stages`;
  }

  /** Jos valittu auto tai etappi on lukossa, valitaan lähin avoin (valikkoa avattaessa). */
  /** Onko auto ajettavissa: avattu tai koeajo katsottu? */
  carOpen(i) {
    return this.progress?.carNeed[i] === null || this.testDrive?.car === i;
  }

  /** Voiko valitun (lukitun) auton koeajaa palkintomainoksella? */
  canTestDrive() {
    return this.step === 'car' && !this.carOpen(this.car) && ads.rewardedAvailable;
  }

  /** Onko auto i ostettavissa nyt (hinta, edellytysauto auki ja rahat riittävät)? */
  canAffordCar(i) {
    const need = this.progress?.carNeed[i];
    return !!need?.price && canAfford(need.price);
  }

  /** NEW-merkki: rahat riittävät autoon, eikä sitä ole vielä katsottu autovalikossa. */
  buyIsNew(i) {
    return this.canAffordCar(i) && isNew(this.progress, 'buy', CARS[i].id);
  }

  /** Voiko valitun auton ostaa nyt rahalla (cars.js price; edellytysauto auki, rahat riittävät)? */
  canBuy() {
    const need = this.progress?.carNeed[this.car];
    return this.step === 'car' && !!need?.price && canAfford(need.price);
  }

  /** Auton osto: ensimmäinen painallus pyytää vahvistuksen, toinen ostaa. */
  buy() {
    const car = this.car;
    if (this.buyConfirm !== car) {
      this.buyConfirm = car;
      this.update();
      return;
    }
    this.buyConfirm = null;
    if (buyCar(car)) {
      this.progress = getProgress();
      if (this.testDrive?.car === car) this.testDrive = null;
      this.showUnlockToast([{ kind: 'car', name: CARS[car].name, label: CARS[car].name }]);
      this.showMoney(true);
    }
    this.update();
  }

  /** Koeajo: palkintomainos, sitten etapin valintaan lukitulla autolla (yksi kisa). */
  async watchTestDrive() {
    const car = this.car;
    this.nextBtn.disabled = true;
    const ok = await ads.rewarded();
    if (ok) {
      this.testDrive = { car, used: false };
      if (this.car === car) this.goStage();
      else this.update();
    } else {
      this.update();
      this.nextBtn.innerHTML = 'No video available, try later';
    }
  }

  fixSelection() {
    const P = (this.progress = getProgress());
    if (!this.carOpen(this.car)) this.car = Math.max(0, P.carNeed.findIndex((n) => n === null));
    if (P.trackLock[this.track] && !TRACKS[this.track].bonus) {
      const list = this.countries[this.countryOf(this.track)].filter((i) => !P.trackLock[i]);
      this.selectTrack(list.length ? list[list.length - 1] : 0);
    }
  }

  stageLength(i) {
    const r = this.trackRoads[i];
    return Math.round(r.finishAt - r.startAt);
  }

  /** Etapin numero maan sisällä (SS 1, SS 2…). */
  stageNum(i) {
    if (TRACKS[i].bonus) return 'Bonus';
    return this.countries[this.countryOf(i)].indexOf(i) + 1;
  }

  buildTabs() {
    this.tabEls = COUNTRIES.map((country, ci) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'tab';
      tab.setAttribute('role', 'tab');
      tab.innerHTML = `${flag(country)}<span>${country}</span>${NEW_BADGE}<span class="tab-count"></span>`;
      tab.addEventListener('click', () => { this.selectCountry(ci); this.update(); });
      this.tabWrap.appendChild(tab);
      return tab;
    });
    // Bonuspätkän leveä rivi maiden alla
    const bonus = (this.bonusTab = document.createElement('button'));
    bonus.type = 'button';
    bonus.className = 'tab bonus-tab';
    bonus.setAttribute('role', 'tab');
    bonus.innerHTML = `<b class="bonus-icon">★</b><span>Bonus stage</span>${NEW_BADGE}<span class="tab-count"></span>`;
    bonus.addEventListener('click', () => { this.selectBonus(); this.update(); });
    this.tabWrap.appendChild(bonus);
  }

  /** Valitsee bonuspätkän rivin (ja radan, jos se on jo tracks.js:ssä). */
  selectBonus() {
    this.bonusSel = true;
    if (BONUS_TRACK >= 0) this.track = BONUS_TRACK;
  }

  /** Kaikki etappikortit rakennetaan kerran; näkyvissä vain valitun maan kortit. */
  buildStageCards() {
    this.trackCards = TRACKS.map((t, i) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = TRACKS[i].bonus ? 'card stage-card bonus-track' : 'card stage-card';
      // Bonuspätkä: leveä kortti (kuva, iso reittikartta, tiedot), muut tavallisia kortteja
      if (t.bonus) card.innerHTML = `
        <div class="bonus-ribbon"><span>★ Bonus stage ★</span></div>
        <div class="thumb" style="--c:${t.color}">
          <span class="ss">★ Bonus</span>${NEW_BADGE}
          <span class="card-stars"></span>
          <span class="card-trophy">${trophyHtml()}</span>
          <span class="lock-badge"></span>
        </div>
        <div class="bonus-map">
          <span class="bonus-label">Track map</span>
          ${routeSvg(t.road.points)}
          <span class="bonus-map-meta"><span class="surface">${SURFACE[t.theme] ?? 'Gravel'}</span><span>${km(this.stageLength(i))}</span></span>
        </div>
        <div class="card-body">
          <div class="card-name">${t.name}</div>
          <div class="bonus-sub">Reward for ${BONUS_TROPHIES} trophies</div>
          <div class="card-desc">${t.description}</div>
          <div class="bonus-rows">
            <div class="card-meta"><span class="surface">Best time</span><span class="best"></span></div>
            <div class="next-star"></div>
          </div>
        </div>`;
      else card.innerHTML = `
        <div class="thumb" style="--c:${t.color}"><span class="route-map">${routeSvg(t.road.points)}</span>
          <span class="ss">${TRACKS[i].bonus ? '★ Bonus' : `SS ${this.stageNum(i)}`}</span>${NEW_BADGE}
          <span class="len">${km(this.stageLength(i))}</span>
          <span class="card-stars"></span>
          <span class="card-trophy">${trophyHtml()}</span>
          <span class="lock-badge"></span>
        </div>
        <div class="card-body">
          <div class="card-name">${t.name}</div>
          <div class="card-desc">${t.description}</div>
          <div class="card-meta"><span class="surface">${SURFACE[t.theme] ?? 'Gravel'}</span><span class="best"></span></div>
          <div class="next-star"></div>
        </div>`;
      // Kosketuksella jo valitun kortin napautus siirtää eteenpäin (tuplaklikkaus on kosketuksella hankala)
      card.addEventListener('click', () => {
        if (this.lastPointer === 'touch' && this.track === i) return this.start();
        this.selectTrack(i);
        this.update();
      });
      card.addEventListener('dblclick', () => { this.selectTrack(i); this.start(); });
      // Radan kuva taustaksi, jos images/track-images/<id>.webp löytyy (muuten väri ja ruudukko)
      const src = `${TRACK_IMAGE_DIR}${t.id}.webp`;
      const img = new Image();
      img.onload = () => {
        const thumb = card.querySelector('.thumb');
        thumb.style.setProperty('--img', `url("${src}")`);
        thumb.classList.add('has-image');
      };
      img.src = src;
      this.stageWrap.appendChild(card);
      return card;
    });
    // Bonuspätkän paikkakortti, kunnes rata lisätään tracks.js:ään (bonus: true)
    if (BONUS_TRACK < 0) {
      const card = (this.bonusCard = document.createElement('div'));
      card.className = 'card stage-card bonus-card';
      card.innerHTML = `
        <div class="thumb"><span class="bonus-big">★</span>
          <span class="ss">★ Bonus</span>${NEW_BADGE}
          <span class="lock-badge"></span>
        </div>
        <div class="card-body">
          <div class="card-name">Bonus stage</div>
          <div class="card-desc">A reward for the true rally master: collect every star to unlock it.</div>
          <div class="card-meta"><span class="surface">???</span><span class="best none">No time</span></div>
          <div class="next-star"></div>
        </div>`;
      this.stageWrap.appendChild(card);
    }
  }

  buildCarCards() {
    // Pelin automallit kuvina; jos WebGL-kuvan teko epäonnistuu, näytetään vanha palikka
    // Kuvissa näkyvät ostetut viritysosat (upgrades.js); kuvat tehdään uudelleen ostettaessa
    let shots = [];
    try { shots = renderCarThumbnails(CARS.map((c) => applyUpgrades(c))); } catch (err) { console.warn('Autokuvat epäonnistuivat', err); }
    this.carShots = shots;
    // Kuvien teko vie hetken, joten se tehdään vasta Tune car -näkymästä poistuttaessa
    // (muuten ostoanimaatio nykii)
    addEventListener('upgrades-changed', () => { this.shotsDirty = true; });
    this.carCards = CARS.map((c, i) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'card car-card';
      const bars = Object.entries(c.stats).map(([k, v]) => {
        const segs = Array.from({ length: 5 }, (_, s) => `<i${s < v ? ' class="on"' : ''}></i>`).join('');
        return `<div class="stat"><span>${STAT_NAMES[k] ?? k}</span><div class="segs">${segs}</div></div>`;
      }).join('');
      card.innerHTML = `
        <div class="thumb car-thumb" style="--c:${c.color}">
          ${shots[i] ? `<img class="car-shot" src="${shots[i]}" alt="">`
            : '<div class="car-block"><b></b><em></em><em class="rear"></em></div>'}
          <span class="drive-badge">${DRIVE_SHORT[c.drive] ?? ''}</span>${NEW_BADGE}
          <span class="lock-badge"></span>
        </div>
        <div class="card-body">
          <div class="card-name">${c.name}</div>
          <div class="card-desc">${c.drive} · ${c.description}</div>
          <div class="stats">${bars}</div>
          <div class="card-meta"><span class="surface">Stages with a time</span><span class="best"></span></div>
        </div>`;
      card.addEventListener('click', () => {
        if (this.lastPointer === 'touch' && this.car === i) return this.goStage();
        this.car = i;
        this.update();
      });
      card.addEventListener('dblclick', () => { this.car = i; this.goStage(); });
      this.carWrap.appendChild(card);
      return card;
    });
  }

  /** Autokuvat uudelleen (viritysosat muuttuivat). */
  refreshCarShots() {
    let shots;
    try { shots = renderCarThumbnails(CARS.map((c) => applyUpgrades(c))); } catch { return; }
    this.carShots = shots;
    this.carCards.forEach((card, i) => {
      const img = card.querySelector('.car-shot');
      if (img && shots[i]) img.src = shots[i];
    });
    if (this.isOpen) this.update();
  }

  /** Grafiikkatasojen kortit: nimi, kuvaus ja lista käytössä olevista ominaisuuksista. */
  buildSettingsCards() {
    const onOff = (v) => (v ? 'On' : 'Off');
    this.presetKeys = Object.keys(GRAPHICS_PRESETS);
    this.presetCards = this.presetKeys.map((key) => {
      const p = GRAPHICS_PRESETS[key];
      const rows = [
        ['Resolution', `${Math.round(p.pixelRatio * 100)} %`],
        ['View distance', p.viewLabel ?? `${p.drawDistance} m`],
        ['Post-processing', onOff(p.postFx), 'Bloom, colour grading and vignette'],
        ['Shadows', onOff(p.shadows), 'Trees, buildings and the car cast shadows'],
        ['Clouds', onOff(p.clouds)],
        ['Anti-aliasing', onOff(p.antialias), 'Smooth edges (applies after restarting the game)'],
      ];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'card settings-card';
      card.innerHTML = `
        <div class="card-body">
          <div class="card-name">${p.label}${key === 'medium' ? ' <span class="preset-tag">Default</span>' : ''}</div>
          <div class="card-desc">${p.desc}</div>
          <ul class="preset-list">${rows.map(([k, v, title]) =>
            `<li${v === 'Off' ? ' class="off"' : ''}${title ? ` title="${title}"` : ''}><span>${k}</span><b>${v}</b></li>`).join('')}</ul>
        </div>`;
      card.addEventListener('click', () => this.selectPreset(key));
      this.settingsWrap.appendChild(card);
      return card;
    });
    this.settingsNote = document.querySelector('#step-settings .settings-note');
  }

  selectPreset(key) {
    if (setGraphicsPreset(key)) this.onGraphics?.();
    this.update();
  }

  /** Avaa asetukset tai virityksen (view = 'settings' | 'upgrade'); sulkiessa palataan edelliseen vaiheeseen. */
  openSettings(view = 'settings') {
    if (this.step === 'car' || this.step === 'stage') this.prevStep = this.step;
    this.step = view;
    this.update();
    this.nextBtn.focus({ preventScroll: true });
  }

  closeSettings() {
    // Virityksestä aina etapin valintaan (lukitulla autolla autonvalintaan), asetuksista takaisin
    if (this.step === 'upgrade') this.step = this.progress?.carNeed[this.car] != null ? 'car' : 'stage';
    else this.step = this.prevStep;
    this.update();
    this.nextBtn.focus({ preventScroll: true });
  }

  selectTrack(i) {
    this.track = i;
    this.lastInCountry[this.countryOf(i)] = i;
  }

  selectCountry(ci) {
    this.bonusSel = false;
    this.selectTrack(this.lastInCountry[ci]);
  }

  /** Päivittää valinnat, ennätykset, vaiheen ja napit. */
  update() {
    // Vaihe 1 = auto, vaihe 2 = etappi
    const onStage = this.step === 'stage';
    const onUpgrade = this.step === 'upgrade';
    const onSettings = this.step === 'settings' || onUpgrade;   // sivunäkymä: Done-nappi
    const P = (this.progress = getProgress());   // tähdet ja lukot (progression.js)
    // Valittu (avoin) auto, etappi ja maa on nähty: niiden NEW-merkki poistuu
    if (this.isOpen) {
      const t = TRACKS[this.track];
      if (P.carNeed[this.car] === null) markSeen(P, 'car', CARS[this.car].id);
      // Ostettavissa oleva auto (rahat riittävät) on nähty, kun se valitaan autovalikossa
      if (this.step === 'car' && this.canAffordCar(this.car)) markSeen(P, 'buy', CARS[this.car].id);
      if (this.bonusSel) {
        if (P.bonusNeed === null) markSeen(P, 'stage', 'bonus');
      } else if (P.countryNeed[t.country] === null) markSeen(P, 'country', t.country);
      if (!P.trackLock[this.track] && (!t.bonus || this.bonusSel)) markSeen(P, 'stage', t.id);
    }
    this.stepStage.hidden = !onStage;
    this.stepCar.hidden = this.step !== 'car';
    this.stepSettings.hidden = this.step !== 'settings';
    this.stepUpgrade.hidden = !onUpgrade;
    this.upgradeBtn.hidden = onSettings;   // asetuksissa ja virityksessä Done riittää
    this.upgradeView.show(onUpgrade && this.isOpen);
    if (this.shotsDirty && !onUpgrade) {
      this.shotsDirty = false;
      setTimeout(() => this.refreshCarShots(), 0);
    }
    this.settingsBtn.classList.toggle('active', this.step === 'settings');
    this.presetCards.forEach((card, k) => card.classList.toggle('selected', this.presetKeys[k] === graphicsPreset));
    const restart = GRAPHICS.antialias !== STARTUP_ANTIALIAS;
    this.settingsNote.textContent = restart
      ? 'Saved. Restart the game (reload the page) to apply the anti-aliasing change; everything else applies right away.'
      : 'Changes apply right away and are saved on this device.';
    this.settingsNote.classList.toggle('warn', restart);

    const ci = this.bonusSel ? -1 : this.countryOf(this.track);
    this.tabEls.forEach((tab, k) => {
      tab.classList.toggle('active', k === ci);
      tab.setAttribute('aria-selected', k === ci);
      // Maan tähdet: kaikki täynnä = kultainen välilehti
      const got = this.countries[k].reduce((n, i) => n + this.starsOn(i), 0);
      const max = this.countries[k].length * MAX_STARS;
      tab.querySelector('.tab-count').innerHTML = `<b class="tab-star">★</b>${got}/${max}`;
      tab.classList.toggle('complete', got === max);
      // Kaikki tähdet ja pokaalit = vihreä välilehti
      tab.classList.toggle('mastered', got === max && this.countries[k].every((i) => P.trophy[i]));
      // Lukittu maa: lukko ja tarvittavat tähdet
      const need = P.countryNeed[COUNTRIES[k]];
      tab.classList.toggle('locked', need !== null);
      tab.classList.toggle('is-new', need === null && isNew(P, 'country', COUNTRIES[k]));
      // Tähtiraja ensin (vaatii enemmän ajamista); jos se on täynnä, puuttuva edellisen maan läpäisy
      if (need !== null) {
        tab.querySelector('.tab-count').innerHTML = need.stars !== null
          ? `${LOCK_ICON}★ ${need.stars}` : `${LOCK_ICON}Clear ${countryCode(need.clear)}`;
      }
    });
    const total = TRACKS.reduce((n, _, i) => n + this.starsOn(i), 0);
    const totalMax = TRACKS.length * MAX_STARS;
    this.starTotal.innerHTML = `<b>★</b><span>${total}</span><em>/ ${totalMax}</em>`;
    this.starTotal.classList.toggle('complete', total === totalMax);
    // Bonusrivi: lukittuna kerätyt / tarvittavat tähdet, auki ollessa radan tähdet tai "Soon"
    const bt = this.bonusTab;
    bt.classList.toggle('active', this.bonusSel);
    bt.setAttribute('aria-selected', this.bonusSel);
    bt.classList.toggle('locked', P.bonusNeed !== null);
    bt.classList.toggle('is-new', P.bonusNeed === null && isNew(P, 'stage', 'bonus'));
    const bGot = BONUS_TRACK >= 0 ? this.starsOn(BONUS_TRACK) : 0;
    bt.classList.toggle('complete', BONUS_TRACK >= 0 && bGot === MAX_STARS);
    bt.classList.toggle('mastered', BONUS_TRACK >= 0 && bGot === MAX_STARS && !!P.trophy[BONUS_TRACK]);
    bt.querySelector('.tab-count').innerHTML = P.bonusNeed !== null
      ? `${LOCK_ICON}${trophyHtml('mini')}${P.bonusGot}/${P.bonusNeed}`
      : BONUS_TRACK >= 0 ? `<b class="tab-star">★</b>${bGot}/${MAX_STARS}` : 'Soon';
    if (this.bonusCard) {
      const card = this.bonusCard;
      card.hidden = !this.bonusSel;
      card.classList.toggle('selected', this.bonusSel);
      card.classList.toggle('locked', P.bonusNeed !== null);
      card.classList.toggle('is-new', P.bonusNeed === null && isNew(P, 'stage', 'bonus'));
      const lockText = P.bonusNeed !== null ? `Get ${P.bonusNeed} trophies` : '';
      card.querySelector('.lock-badge').innerHTML = lockText ? `${LOCK_ICON}<span>${lockText}</span>` : '';
      card.querySelector('.next-star').innerHTML = lockText
        ? `<span class="locked-text">Locked</span><span>${lockText}</span>`
        : '<span class="all">Unlocked!</span><span>Coming soon</span>';
    }
    // Pokaalilaskuri näkyy vasta ensimmäisen pokaalin jälkeen
    this.trophyTotal.hidden = !P.trophies;
    if (P.trophies) this.trophyTotal.innerHTML = `${trophyHtml('mini')}<span>${P.trophies}</span><em>/ ${TRACKS.length}</em>`;
    this.trophyTotal.classList.toggle('complete', P.trophies === TRACKS.length);
    this.showMoney();
    if (this.isOpen) (this.bonusSel ? this.bonusTab : this.tabEls[ci]).scrollIntoView({ block: 'nearest', inline: 'nearest' });

    TRACKS.forEach((t, i) => {
      const card = this.trackCards[i];
      card.hidden = t.bonus ? !this.bonusSel : this.countryOf(i) !== ci;
      card.classList.toggle('selected', i === this.track);
      // Etapin paras aika millä tahansa autolla (autokohtaiset ajat tallessa: /results)
      const bestAny = this.bestAnyCar(i);
      const anyBest = bestAny?.[0] ?? null;
      const el = card.querySelector('.best');
      el.textContent = anyBest ? formatTime(anyBest) : 'No time';
      el.title = bestAny ? `Best time (${bestAny[1]})` : '';
      el.classList.toggle('none', !anyBest);
      // Tähdet ja seuraavan tähden aikaraja
      const stars = starsFor(t.id, anyBest);
      card.querySelector('.card-stars').innerHTML = starsHtml(stars);
      card.classList.toggle('full-stars', stars === MAX_STARS);
      card.classList.toggle('has-trophy', hasTrophy(t.id, anyBest));   // salainen pokaali
      const next = nextStarTime(t.id, anyBest);
      const lockText = this.trackLockText(i);
      card.classList.toggle('locked', !!lockText);
      card.classList.toggle('is-new', !lockText && isNew(P, 'stage', t.id));
      card.querySelector('.lock-badge').innerHTML = lockText ? `${LOCK_ICON}<span>${lockText}</span>` : '';
      card.querySelector('.next-star').innerHTML = lockText ? `<span class="locked-text">Locked</span><span>${lockText}</span>` : next === null
        ? (hasTrophy(t.id, anyBest)
          ? '<span class="all">All stars collected</span>'
          : `<span class="next-trophy">Next ${trophyHtml('mini')}</span>`)   // 3 tähteä, pokaali puuttuu
        : `<span>Next <b class="tab-star">★</b></span><span>under ${formatTime(next)}</span>`;
    });
    if (onStage && this.isOpen) (this.bonusSel && this.bonusCard ? this.bonusCard : this.trackCards[this.track]).scrollIntoView({ block: 'nearest' });

    this.carCards.forEach((c, i) => {
      c.classList.toggle('selected', i === this.car);
      const done = TRACKS.filter((_, ti) => this.bestOnTrack(ti, i)).length;
      const el = c.querySelector('.best');
      el.textContent = `${done}/${TRACKS.length}`;
      el.classList.toggle('none', !done);
      const need = P.carNeed[i];
      c.classList.toggle('locked', need !== null);
      c.classList.toggle('is-new', (need === null && isNew(P, 'car', CARS[i].id)) || this.buyIsNew(i));
      c.querySelector('.lock-badge').innerHTML = need === null ? ''
        : this.testDrive?.car === i ? `${VIDEO_ICON}<span>Test drive ready</span>`
        : `${LOCK_ICON}<span>${carLockText(need)}</span>`;
    });

    // Etappivaiheen yläreunassa valittu auto
    const c = CARS[this.car];
    const shot = this.carShots[this.car];
    this.chip.innerHTML = `<div class="chip-thumb car-chip" style="--c:${c.color}">${shot ? `<img src="${shot}" alt="">` : ''}</div>
      <div class="chip-main">
        <span class="chip-country">${this.testDrive?.car === this.car && P.carNeed[this.car] !== null ? 'Test drive' : 'Your car'} · ${DRIVE_SHORT[c.drive] ?? ''}</span>
        <span class="chip-name">${c.name}</span>
      </div>
      <div class="chip-facts">
        <div>Stages done<b>${TRACKS.filter((_, ti) => this.bestOnTrack(ti, this.car)).length}/${TRACKS.length}</b></div>
        <div>Stars<b>★ ${total}/${totalMax}</b></div>
      </div>`;

    // Lukittu auto tai etappi: eteenpäin-nappi pois käytöstä
    const carLocked = !this.carOpen(this.car);
    // Bonuspätkä ilman rataa (paikkakortti): ei voi ajaa
    const bonusEmpty = onStage && this.bonusSel && BONUS_TRACK < 0;
    const bonusSoon = bonusEmpty && P.bonusNeed === null;
    const locked = !onSettings && (carLocked || (onStage && (bonusEmpty || !!P.trackLock[this.track])));
    // Rahalla ostettava auto (cars.js price): Buy-nappi, kun rahat riittävät (2. painallus vahvistaa)
    const carNeed = P.carNeed[this.car];
    if (this.buyConfirm !== this.car) this.buyConfirm = null;
    const buy = this.canBuy();
    // Lukittu auto: koeajo palkintomainoksella (jos mainokset ovat käytössä)
    const testDrive = !buy && !onSettings && !onStage && carLocked && ads.rewardedAvailable;
    const short = !onSettings && !onStage && carLocked && carNeed?.price ? carNeed.price - getMoney() : 0;
    this.nextBtn.disabled = locked && !testDrive && !buy;
    this.nextBtn.classList.toggle('locked', locked && !testDrive && !buy);
    this.nextBtn.classList.toggle('ad-offer', testDrive);
    this.nextBtn.classList.toggle('buy-offer', buy);
    this.nextBtn.innerHTML = buy ? (this.buyConfirm === this.car ? `Confirm ${formatMoney(carNeed.price)}?` : `Buy ${formatMoney(carNeed.price)}`)
      : testDrive ? `${VIDEO_ICON} Test drive`
      : short > 0 ? `${LOCK_ICON} Need ${formatMoney(short)} more`
      : bonusSoon && !carLocked ? 'Soon'
      : locked ? `${LOCK_ICON} Locked`
      : onSettings ? 'Done' : onStage ? 'Race &#9656;' : 'Select stage &#9656;';
    this.backBtn.hidden = !onStage;
    this.backBtn.querySelector('.back-car').textContent = `◀ ${CARS[this.car].name}`;   // matalalla näytöllä
    // Uusi auto auennut, mutta sitä ei ole vielä valittu: NEW "Select car" -napin kulmaan
    // Samoin, kun rahat riittävät ostettavaan autoon (esim. Super WRC), jota ei ole vielä katsottu
    this.backBtn.classList.toggle('is-new', CARS.some((c, i) => (P.carNeed[i] === null && isNew(P, 'car', c.id)) || this.buyIsNew(i)));
    this.updateTuneBadge();
    // Tune-näkymän banneri (paikka lasketaan, kun valikon koko on asettunut)
    if (this.isOpen && onUpgrade) requestAnimationFrame(() => { if (this.isOpen && this.step === 'upgrade') ads.showBanner('tune', TUNE_BANNER); });
    else ads.hideBanner('tune');

    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ track: TRACKS[this.track].id, car: CARS[this.car].id }));
    } catch { /* ei tallennusta */ }
  }

  /**
   * Avaa valikon. current = käynnissä olevan session valinnat, step = 'car' (pelin alussa)
   * tai 'stage' (ajosta palattaessa suoraan etapin valintaan).
   */
  open({ current = null, step = 'car' } = {}) {
    this.prevStep = step;
    this.isOpen = true;
    this.current = current;
    if (this.testDrive?.used) this.testDrive = null;   // koeajo käytetty: auto taas lukossa
    if (current) { this.selectTrack(current.track); this.car = current.car; this.bonusSel = !!TRACKS[current.track].bonus; }
    this.fixSelection();
    // Mitä on auennut valikon edellisen sulkemisen jälkeen: ilmoitus yläreunaan
    if (this.progressAtClose) this.showUnlockToast(newUnlocks(this.progressAtClose, this.progress));
    this.progressAtClose = null;
    this.step = step;
    this.root.hidden = false;
    document.body.classList.add('menu-open');
    this.update();
    this.fitHeight();
    this.nextBtn.focus({ preventScroll: true });
  }

  /**
   * Asettaa valikolle vähimmäiskorkeuden, joka on korkeimman näkymän (auto, etappi, asetukset)
   * korkeus, jotta paneeli ei hypi näkymää vaihdettaessa. Painikkeet pysyvät alareunassa.
   */
  fitHeight() {
    if (!this.isOpen) return;
    const shell = this.shell;
    const steps = [this.stepCar, this.stepStage, this.stepSettings, this.stepUpgrade];
    const was = steps.map((s) => s.hidden);
    const scroll = shell.scrollTop;
    shell.style.minHeight = '';
    let max = 0;
    for (const s of steps) {
      steps.forEach((o) => { o.hidden = o !== s; });
      max = Math.max(max, shell.offsetHeight);
    }
    steps.forEach((s, i) => { s.hidden = was[i]; });
    const cap = parseFloat(getComputedStyle(shell).maxHeight);
    if (Number.isFinite(cap)) max = Math.min(max, cap);
    // min() pitää paneelin näkyvän alueen sisällä, vaikka osoitepalkki ilmestyisi myöhemmin
    shell.style.minHeight = `min(${max}px, var(--shell-cap))`;
    shell.scrollTop = scroll;
  }

  /** NEW Tune car -napin kulmaan aina, kun valitulle (avoimelle) autolle on ostettavissa osia. */
  updateTuneBadge() {
    const open = this.progress?.carNeed[this.car] === null;
    this.upgradeBtn.classList.toggle('is-new', open && this.step !== 'upgrade' && hasNewParts(CARS[this.car].id));
  }

  /** Pelirahat yläreunaan (economy.js); bump = pieni välähdys summan muuttuessa. */
  showMoney(bump = false) {
    const v = getMoney();
    if (v === this.moneyShown) return;
    this.moneyShown = v;
    this.moneyEl.querySelector('span').textContent = formatMoney(v);
    if (bump) {
      this.moneyEl.classList.remove('bump');
      void this.moneyEl.offsetWidth;
      this.moneyEl.classList.add('bump');
    }
  }

  /** Yläreunan ilmoitus uusista avauksista (häviää itsestään, klikkaus sulkee heti). */
  showUnlockToast(list) {
    if (!list.length) return;
    const el = this.toast;
    el.innerHTML = `<div class="toast-title">Congratulations!</div>${list.map((u) =>
      `<div class="toast-line">${UNLOCK_TEXT[u.kind]}: <b>${u.name}</b></div>`).join('')}`;
    el.hidden = false;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.hideToast(), 3500 + list.length * 1200);
  }

  hideToast() {
    clearTimeout(this.toastTimer);
    this.toast.classList.remove('show');
    this.toastTimer = setTimeout(() => { this.toast.hidden = true; }, 400);
  }

  close() {
    this.progressAtClose = getProgress();   // avaukset lasketaan tästä seuraavalla avauksella
    this.hideToast();
    this.isOpen = false;
    this.root.hidden = true;
    this.upgradeView.show(false);
    ads.hideBanner('tune');
    document.body.classList.remove('menu-open');
    document.activeElement?.blur();
  }

  goCar() {
    this.step = 'car';
    this.update();
    this.nextBtn.focus({ preventScroll: true });
  }

  goStage() {
    if (!this.carOpen(this.car)) return;   // lukittu auto (ei koeajoa)
    this.step = 'stage';
    this.update();
    this.nextBtn.focus({ preventScroll: true });
  }

  start() {
    const P = this.progress;
    if (this.bonusSel && BONUS_TRACK < 0) return;   // bonuspätkää ei vielä ole
    if (P && (!this.carOpen(this.car) || P.trackLock[this.track])) return;   // lukossa
    if (this.testDrive?.car === this.car) this.testDrive.used = true;   // koeajo alkaa
    if (this.isOpen) this.onStart(this.track, this.car);
  }

  /** Vaihtaa maavälilehteä (d = ±1). */
  moveCountry(d) {
    // Maat ja niiden perässä bonusrivi (indeksi n)
    const n = this.countries.length;
    const k = ((this.bonusSel ? n : this.countryOf(this.track)) + d + n + 1) % (n + 1);
    if (k === n) this.selectBonus();
    else this.selectCountry(k);
  }

  /** Siirtää etappivalintaa valitun maan sisällä (d = ±1). */
  moveStage(d) {
    if (this.bonusSel) return;   // bonuksessa vain yksi pätkä
    const list = this.countries[this.countryOf(this.track)];
    const k = list.indexOf(this.track);
    this.selectTrack(list[(k + d + list.length) % list.length]);
  }

  onKey(e) {
    if (!this.isOpen || (e.repeat && e.code !== 'Tab')) return;
    if (this.step === 'settings') return this.onSettingsKey(e);
    if (this.step === 'upgrade') {
      if (this.upgradeView.onKey(e)) e.preventDefault();
      else if (e.code === 'Escape' || e.code === 'Backspace') { e.preventDefault(); this.closeSettings(); }
      return;
    }
    const onStage = this.step === 'stage';
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA':
        if (onStage) this.moveStage(-1); else this.car = (this.car - 1 + CARS.length) % CARS.length;
        break;
      case 'ArrowRight': case 'KeyD':
        if (onStage) this.moveStage(1); else this.car = (this.car + 1) % CARS.length;
        break;
      case 'ArrowUp': case 'KeyW': case 'KeyQ':
        if (onStage) this.moveCountry(-1);
        break;
      case 'ArrowDown': case 'KeyS': case 'KeyE':
        if (onStage) this.moveCountry(1);
        break;
      case 'Tab':
        if (!onStage) return;            // autovaiheessa Tab liikkuu nappien välillä normaalisti
        this.moveCountry(e.shiftKey ? -1 : 1);
        break;
      case 'Enter': case 'NumpadEnter':
        e.preventDefault();
        if (onStage) this.start(); else this.goStage();
        return;
      case 'Escape': case 'Backspace':
        e.preventDefault();
        if (onStage) this.goCar();
        return;
      default:
        return;
    }
    e.preventDefault();
    this.update();
  }

  onSettingsKey(e) {
    const k = this.presetKeys.indexOf(graphicsPreset);
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA': case 'ArrowUp': case 'KeyW':
        this.selectPreset(this.presetKeys[Math.max(0, k - 1)]);
        break;
      case 'ArrowRight': case 'KeyD': case 'ArrowDown': case 'KeyS':
        this.selectPreset(this.presetKeys[Math.min(this.presetKeys.length - 1, k + 1)]);
        break;
      case 'Enter': case 'NumpadEnter': case 'Escape': case 'Backspace':
        this.closeSettings();
        break;
      default:
        return;
    }
    e.preventDefault();
  }
}
