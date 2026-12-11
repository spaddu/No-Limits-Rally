// =============================================================================
//  MAINOKSET – CrazyGames SDK v3 (crazygames.com) ja testausta varten valemainokset
// =============================================================================
//  Tila (ads.mode):
//    'crazygames'  peli pyörii CrazyGamesissa: oikeat mainokset ja pelitapahtumat SDK:n kautta
//    'fake'        kaikkialla muualla (localhost, lähiverkko, oma sivusto): valemainokset
//                  (sulje-nappi 3 s jälkeen)
//    'none'        ?fakeads=0: ei mainoksia, palkintonapit piilossa
//  ?adblock=1 jäljittelee mainosestoa (vain valemainoksilla),
//  ?adcooldown=0 poistaa valemainosten välimainosrajan (testausta varten).
//
//  Säännöt (docs.crazygames.com/requirements/ads): välimainos vain kisojen välissä (ei ajon
//  aikana eikä navigointinapeista), peli seisoo ja käyttöliittymä on estetty mainoksen ajan,
//  äänet mykistetään vasta kun mainos alkaa, palkinto vain adFinished-tapahtumasta, bannerit
//  eivät saa peittää pelin käyttöliittymää millään näytön koolla.
// =============================================================================

/** Ominaisuudet päälle/pois (esim. Basic Launch -vaiheessa mainokset voi kytkeä pois). */
export const ADS_CONFIG = {
  midgame: true,          // välimainos kisojen välissä
  rewarded: true,         // palkintomainokset (rahat ×2, ilmaista rahaa, koeajo)
  banners: true,          // bannerit Tune-näkymässä ja tulosikkunassa
  midgameMinRaces: 2,     // välimainos vasta, kun sessiossa on ajettu näin monta kisaa maaliin
  bannerRefresh: 60,      // s: bannerin uusi pyyntö aikaisintaan näin usein (CrazyGames: 60 s)
  fakeCloseDelay: 3,      // s: valemainoksen sulje-nappi aktivoituu
  fakeMidgameCooldown: 180,   // s: valemainosten välimainosraja (CrazyGames: 1 / 3 min)
};

const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
const params = new URLSearchParams(location.search);

// Bannerikoot (CrazyGames), suurimmasta pienimpään
const BANNER_SIZES = [[300, 250], [728, 90], [468, 60], [320, 100], [320, 50]];

class Ads extends EventTarget {
  constructor() {
    super();
    this.mode = 'none';
    this.sdk = null;
    this.adblock = false;
    this.active = false;          // mainos pyydetty tai käynnissä: peli seisoo
    this.gameplay = null;         // viimeksi ilmoitettu pelitila (gameplayStart/Stop)
    this.lastMidgame = -Infinity; // valemainokset: välimainosraja
    this.banners = new Map();     // slot -> { el, size, requestedAt }
    this.ready = this.init();
  }

  // ------------------------------------------------------------------ Käynnistys

  async init() {
    const forced = params.get('fakeads');
    if (forced !== '0' && !params.has('video')) {   // videotilassa ei mainoksia
      // SDK ladataan aina (se tunnistaa itse, ollaanko CrazyGamesissa); epäonnistuminen ei haittaa
      try {
        await loadScript(SDK_URL, 5000);
        const sdk = window.CrazyGames?.SDK;
        if (sdk) {
          await withTimeout(sdk.init(), 5000);
          if (sdk.environment === 'crazygames') {
            this.sdk = sdk;
            this.mode = 'crazygames';
            try { this.adblock = await withTimeout(sdk.ad.hasAdblock(), 3000); } catch { this.adblock = false; }
          }
        }
      } catch { /* ei SDK:ta: oma sivusto tai ei verkkoa */ }
      // Muualla kuin CrazyGamesissa: valemainokset (testausta varten)
      if (this.mode === 'none') {
        this.mode = 'fake';
        this.adblock = params.get('adblock') === '1';
        if (params.get('adcooldown') === '0') ADS_CONFIG.fakeMidgameCooldown = 0;
      }
    }
    // Ilmoitukset, jotka tulivat ennen kuin SDK oli valmis
    if (this.pendingLoading !== undefined) this.loading(this.pendingLoading);
    if (this.gameplay !== null) { const g = this.gameplay; this.gameplay = null; this.setGameplay(g); }
    this.dispatchEvent(new Event('ready'));
    return this.mode;
  }

  /** Voiko palkintomainoksia tarjota (nappi näkyvissä)? */
  get rewardedAvailable() {
    return ADS_CONFIG.rewarded && this.mode !== 'none' && !this.adblock;
  }

  /** Näytetäänkö mainoseston ilmoitus palkintonapin tilalla? */
  get blockedNotice() {
    return ADS_CONFIG.rewarded && this.mode !== 'none' && this.adblock;
  }

  // ------------------------------------------------------------------ Pelitapahtumat

  /** Lataus alkaa / päättyy (pelin käynnistys, radan rakennus). */
  loading(on) {
    if (!this.sdk) { this.pendingLoading = on; return; }
    this.pendingLoading = undefined;
    try { on ? this.sdk.game.loadingStart() : this.sdk.game.loadingStop(); } catch { /* ohitetaan */ }
  }

  /** Pelaaja ajaa (true) tai peli on tauolla / valikossa / tulosikkunassa (false). */
  setGameplay(on) {
    on = !!on;
    if (this.gameplay === on) return;
    this.gameplay = on;
    if (!this.sdk) return;
    try { on ? this.sdk.game.gameplayStart() : this.sdk.game.gameplayStop(); } catch { /* ohitetaan */ }
  }

  /** Onnistumisen hetki (pokaali, täydet tähdet): CrazyGames näyttää juhlaefektin. */
  happytime() {
    try { this.sdk?.game.happytime(); } catch { /* ohitetaan */ }
  }

  // ------------------------------------------------------------------ Videomainokset

  /** Välimainos kisojen välissä. Palauttaa aina (true = mainos näytettiin). */
  midgame() {
    if (!ADS_CONFIG.midgame || this.mode === 'none' || this.active) return Promise.resolve(false);
    if (this.mode === 'fake') {
      const now = performance.now() / 1000;
      if (now - this.lastMidgame < ADS_CONFIG.fakeMidgameCooldown) return Promise.resolve(false);   // "adCooldown"
      this.lastMidgame = now;
    }
    return this.request('midgame');
  }

  /** Palkintomainos. Palauttaa true vain, jos mainos katsottiin loppuun (adFinished). */
  rewarded() {
    if (!this.rewardedAvailable || this.active) return Promise.resolve(false);
    return this.request('rewarded');
  }

  request(type) {
    this.active = true;
    this.hideBanners(true);
    this.blocker(true);
    this.dispatchEvent(new Event('ad-requested'));
    return new Promise((resolve) => {
      let started = false;
      const done = (ok) => {
        this.blocker(false);
        this.active = false;
        if (started) this.dispatchEvent(new Event('ad-ended'));   // äänet takaisin
        this.dispatchEvent(new Event('ad-done'));
        this.hideBanners(false);
        resolve(ok);
      };
      const callbacks = {
        adStarted: () => { started = true; this.dispatchEvent(new Event('ad-started')); },   // vasta nyt mykistys
        adFinished: () => done(true),
        adError: () => done(false),   // myös adCooldown ja täyttämätön mainos: peli jatkuu normaalisti
      };
      if (this.mode === 'crazygames') {
        try { this.sdk.ad.requestAd(type, callbacks); } catch { done(false); }
      } else showFakeAd(type, callbacks);
    });
  }

  /** Käyttöliittymän esto mainospyynnön ajaksi (läpinäkyvä kerros + latausrengas). */
  blocker(on) {
    let el = document.getElementById('ad-block');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ad-block';
      el.innerHTML = '<i></i>';
      document.body.appendChild(el);
    }
    el.hidden = !on;
  }

  // ------------------------------------------------------------------ Bannerit

  /**
   * Näyttää bannerin vapaaseen kohtaan: suurin koko, joka mahtuu ruudulle peittämättä yhtään
   * blockers-valitsimen elementtiä (pelin käyttöliittymä). anchor = elementti, jonka lähelle
   * banneri sijoitetaan. Jos mikään koko ei mahdu, banneria ei näytetä.
   */
  showBanner(slot, { blockers, anchor }) {
    if (!ADS_CONFIG.banners || this.mode === 'none') return;
    let b = this.banners.get(slot);
    if (!b) {
      const el = document.createElement('div');
      el.id = `banner-${slot}`;
      el.className = 'ad-banner';
      el.hidden = true;
      document.body.appendChild(el);
      b = { el, size: null, requestedAt: -Infinity, opts: null, shown: false };
      this.banners.set(slot, b);
    }
    b.opts = { blockers, anchor };
    b.shown = true;
    this.placeBanner(b);
  }

  hideBanner(slot) {
    const b = this.banners.get(slot);
    if (!b) return;
    b.shown = false;
    b.el.hidden = true;
  }

  /** Sijoittaa näkyvät bannerit uudelleen (ikkunan koko muuttui). */
  relayout() {
    for (const b of this.banners.values()) if (b.shown) this.placeBanner(b);
  }

  /** Mainoksen ajaksi bannerit piiloon (paused = true) ja sen jälkeen takaisin. */
  hideBanners(paused) {
    this.bannersPaused = paused;
    for (const b of this.banners.values()) {
      if (paused) b.el.hidden = true;
      else if (b.shown) this.placeBanner(b);
    }
  }

  placeBanner(b) {
    if (this.bannersPaused) return;
    const spot = findSpot(b.opts.blockers, b.opts.anchor);
    if (!spot) { b.el.hidden = true; return; }
    const [w, h] = spot.size;
    Object.assign(b.el.style, { left: `${spot.x}px`, top: `${spot.y}px`, width: `${w}px`, height: `${h}px` });
    b.el.hidden = false;
    const now = performance.now() / 1000;
    const sizeChanged = !b.size || b.size[0] !== w || b.size[1] !== h;
    if (!sizeChanged && now - b.requestedAt < ADS_CONFIG.bannerRefresh) return;   // sama banneri jää
    b.size = [w, h];
    b.requestedAt = now;
    if (this.mode === 'crazygames') {
      this.sdk.banner.requestBanner({ id: b.el.id, width: w, height: h }).catch(() => {});
    } else {
      b.el.innerHTML = `<span>Test banner<br>${w} × ${h}</span>`;
    }
  }
}

// --- Apufunktiot -------------------------------------------------------------------------

function loadScript(src, timeout) {
  return withTimeout(new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  }), timeout);
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

/** Näkyvien elementtien suorakulmiot (valitsimet). */
function rectsOf(selectors) {
  const out = [];
  for (const el of document.querySelectorAll(selectors.join(','))) {
    if (el.closest('[hidden]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) === 0) continue;
    out.push(r);
  }
  return out;
}

/** Bannerille vapaa paikka: { x, y, size } tai null. Haetaan ruudukosta lähin anchor-keskipisteeseen. */
function findSpot(blockers, anchor) {
  const M = 10, STEP = 6;
  const vw = innerWidth, vh = innerHeight;
  const rects = rectsOf(blockers);
  const a = (typeof anchor === 'string' ? document.querySelector(anchor) : anchor)?.getBoundingClientRect();
  const ax = a ? a.left + a.width / 2 : vw / 2, ay = a ? a.top + a.height / 2 : vh / 2;
  const free = (x, y, w, h) => rects.every((r) => x + w + M <= r.left || x - M >= r.right || y + h + M <= r.top || y - M >= r.bottom);
  for (const size of BANNER_SIZES) {
    const [w, h] = size;
    if (w + 2 * M > vw || h + 2 * M > vh) continue;
    let best = null, bestD = Infinity;
    for (let y = M; y + h + M <= vh; y += STEP) {
      for (let x = M; x + w + M <= vw; x += STEP) {
        if (!free(x, y, w, h)) continue;
        const d = Math.hypot(x + w / 2 - ax, y + h / 2 - ay);
        if (d < bestD) { bestD = d; best = { x, y }; }
      }
    }
    if (best) return { ...best, size };
  }
  return null;
}

/** Valemainos: koko ruudun kerros, sulje-nappi aktivoituu ADS_CONFIG.fakeCloseDelay s jälkeen. */
function showFakeAd(type, { adStarted, adFinished }) {
  const el = document.createElement('div');
  el.className = 'fake-ad';
  el.innerHTML = `
    <div class="fake-ad-box">
      <div class="fake-ad-tag">Test ad · ${type === 'rewarded' ? 'Rewarded' : 'Midgame'}</div>
      <div class="fake-ad-title">Your advert here</div>
      <div class="fake-ad-sub">Real ads appear only on CrazyGames.</div>
      <button type="button" class="fake-ad-close" disabled>Close in <b>${ADS_CONFIG.fakeCloseDelay}</b></button>
    </div>`;
  document.body.appendChild(el);
  const btn = el.querySelector('.fake-ad-close');
  fakeCloseBtn = btn;
  setTimeout(adStarted, 0);
  let left = ADS_CONFIG.fakeCloseDelay;
  const timer = setInterval(() => {
    left--;
    if (left > 0) { btn.querySelector('b').textContent = left; return; }
    clearInterval(timer);
    btn.disabled = false;
    btn.textContent = '✕ Close';
    btn.focus();
  }, 1000);
  btn.addEventListener('click', () => {
    fakeCloseBtn = null;
    el.remove();
    adFinished();
  });
}
let fakeCloseBtn = null;

// Mainoksen aikana näppäimet eivät päädy peliin eivätkä valikoihin (rekisteröidään ennen muita
// kuuntelijoita). Valemainoksen voi sulkea Enterillä, välilyönnillä tai Escillä, kun se on sallittu.
function swallowKeys(e) {
  if (!ads.active) return;
  e.stopImmediatePropagation();
  e.preventDefault();
  const btn = fakeCloseBtn;
  if (e.type === 'keydown' && !e.repeat && btn && !btn.disabled
    && ['Enter', 'NumpadEnter', 'Space', 'Escape'].includes(e.code)) btn.click();
}
addEventListener('keydown', swallowKeys, true);
addEventListener('keyup', swallowKeys, true);

export const ads = new Ads();
addEventListener('resize', () => requestAnimationFrame(() => ads.relayout()));
