// =============================================================================
//  CRAZYGAMES – SDK:n lataus ja pelin tilatiedot alustalle (SDK v3)
// =============================================================================
//  Nämä eivät ole analytiikkaa: ne kertovat CrazyGamesille, missä tilassa peli on, jotta
//  alusta osaa mitata latausajan, ajoittaa mainokset ja näyttää juhlaefektit.
//    loading(true/false)     lataus alkaa / päättyy (käynnistys, radan rakennus)
//    setGameplay(true/false) pelaaja ajaa / peli tauolla, valikossa tai tulosikkunassa
//    happytime()             onnistumisen hetki (pokaali, ensimmäiset täydet tähdet)
//    reportProgress(pct)     pelaajan kokonaisedistyminen 0–100 (kerätyt tähdet)
//  Mainokset ovat ads.js:ssä (käyttää täällä alustettua SDK:ta), oma analytiikka myöhemmin
//  analytics-game.js:ssä.
//
//  Kun CRAZYGAMES_ENABLED = true, SDK ladataan aina (se tunnistaa itse, ollaanko CrazyGamesissa).
//  Muualla (oma sivusto, localhost) ja videotilassa (?video=1) kaikki kutsut ovat tyhjiä.
// =============================================================================

// Pois käytöstä: SDK:ta ei ladata eikä mitään lähetetä (kaikki kutsut ovat tyhjiä, mainokset
// toimivat ads.js:n feikkitilassa). Vaihda true, kun peli julkaistaan CrazyGamesissa.
export const CRAZYGAMES_ENABLED = false;

const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
const params = new URLSearchParams(location.search);

class CrazyGames {
  constructor() {
    this.sdk = null;              // window.CrazyGames.SDK, kun peli pyörii CrazyGamesissa
    this.gameplay = null;         // viimeksi ilmoitettu pelitila
    this.pendingLoading = undefined;
    this.progress = -1;           // viimeksi ilmoitettu edistyminen (%)
    this.ready = this.init();     // Promise: true = CrazyGames-ympäristö
  }

  /** Peli pyörii CrazyGamesissa ja SDK on käytössä. */
  get active() { return !!this.sdk; }

  async init() {
    if (!CRAZYGAMES_ENABLED) return false;   // pois käytöstä (ks. yllä)
    if (params.has('video')) return false;   // videotila: ei alustaa
    try {
      await loadScript(SDK_URL, 5000);
      const sdk = window.CrazyGames?.SDK;
      if (sdk) {
        await withTimeout(sdk.init(), 5000);
        if (sdk.environment === 'crazygames') this.sdk = sdk;
      }
    } catch { /* ei SDK:ta: oma sivusto tai ei verkkoa */ }
    // Ilmoitukset, jotka tulivat ennen kuin SDK oli valmis
    if (this.pendingLoading !== undefined) this.loading(this.pendingLoading);
    if (this.gameplay !== null) { const g = this.gameplay; this.gameplay = null; this.setGameplay(g); }
    return this.active;
  }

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

  /** Pelaajan kokonaisedistyminen 0–100 (ilmoitetaan vain, kun arvo muuttuu). */
  reportProgress(pct) {
    pct = Math.max(0, Math.min(100, Math.round(pct)));
    if (pct === this.progress) return;
    this.progress = pct;
    try { this.sdk?.game.reportGameCompletedPercentage(pct); } catch { /* ohitetaan */ }
  }
}

export function loadScript(src, timeout) {
  return withTimeout(new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  }), timeout);
}

export function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

export const crazygames = new CrazyGames();
