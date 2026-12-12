// =============================================================================
//  ANALYTIIKKA – ratakohtaiset laskurit (oma palvelin, PHP + MySQL myöhemmin)
// =============================================================================
//  Ei henkilötietoja: vain laskureita muodossa rata · auto · tapahtuma · määrä.
//  Tapahtumat kerätään muistiin ja lähetetään nippuina (ei jokaisesta erikseen):
//  maaliintulon jälkeen, ANALYTICS_CONFIG.flushInterval välein ja kun sivu suljetaan.
//  Lähetys ei odota vastausta (navigator.sendBeacon), joten palvelimen ongelmat eivät
//  näy pelaajalle.
//
//  Tapahtumat (event):
//    start         ajo alkaa (lähtölaskenta päättyi; myös Retry ja Restart)
//    finish        maaliin
//    abort         ajo keskeytettiin (Restart, valikkoon tai sivu suljettiin kesken ajon)
//    fail          yritys päättyi kesken (esim. auto ajoi veteen)
//    star1..star3  maaliintulon tähdet (jokaisesta maaliintulosta yksi näistä, 0 tähteä = ei mitään)
//    trophy        maaliintulo pokaaliajassa
//    first_star1..first_star3, first_trophy
//                  pelaaja saavutti tason tällä radalla ensimmäistä kertaa (millä tahansa autolla)
//
//  Lähetettävä nippu (JSON, text/plain):
//    { "v": 1, "events": [ { "track": "FIN1", "car": "etuveto", "event": "start", "n": 2 }, … ] }
//
//  Testaus: ?analytics=log tulostaa tapahtumat ja niput konsoliin (myös localhostissa).
//  Videotilassa (?video=1) analytiikka on pois päältä.
// =============================================================================

export const ANALYTICS_CONFIG = {
  endpoint: null,         // esim. 'https://oma-palvelin.fi/nlr/api.php' – null = ei lähetetä
  flushInterval: 60,      // s: kertyneet laskurit lähetetään viimeistään näin usein
};

const params = new URLSearchParams(location.search);
const LOG = params.get('analytics') === 'log';
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)$/.test(location.hostname);
// Testiajot eivät sotke lukuja: ei lähetystä videotilassa eikä omalla koneella (paitsi ?analytics=log)
const ENABLED = !params.has('video') && (!LOCAL || LOG);

class Analytics {
  constructor() {
    this.counts = new Map();   // "track|car|event" -> määrä
    this.run = null;           // käynnissä oleva ajo { track, car }
    if (!ENABLED) return;
    setInterval(() => this.flush(), ANALYTICS_CONFIG.flushInterval * 1000);
    // Sivu suljetaan tai siirretään taustalle: kesken jäänyt ajo keskeytykseksi, laskurit matkaan
    addEventListener('pagehide', () => { this.raceAbort(); this.flush(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.flush(); });
  }

  count(track, car, event, n = 1) {
    if (!ENABLED) return;
    const key = `${track}|${car}|${event}`;
    this.counts.set(key, (this.counts.get(key) ?? 0) + n);
    if (LOG) console.log(`[analytics] ${track} · ${car} · ${event}`);
  }

  /** Ajo alkoi (lähtölaskenta päättyi). */
  raceStart(track, car) {
    this.run = { track, car };
    this.count(track, car, 'start');
  }

  /** Ajo keskeytettiin (Restart, valikkoon, sivu suljettiin). Ei tee mitään, jos ajoa ei ole. */
  raceAbort() {
    if (!this.run) return;
    this.count(this.run.track, this.run.car, 'abort');
    this.run = null;
  }

  /** Yritys päättyi kesken (stage.js fail, esim. auto ajoi veteen). */
  raceFail() {
    if (!this.run) return;
    this.count(this.run.track, this.run.car, 'fail');
    this.run = null;
  }

  /**
   * Maaliin. stars = tämän ajon tähdet (0–3), trophy = pokaaliaika, prevStars / prevTrophy =
   * radan paras tulos ennen tätä ajoa (millä tahansa autolla): uudet tasot first_-tapahtumiksi.
   */
  raceFinish({ track, car, stars, trophy, prevStars, prevTrophy }) {
    this.run = null;
    this.count(track, car, 'finish');
    if (stars > 0) this.count(track, car, `star${stars}`);
    if (trophy) this.count(track, car, 'trophy');
    for (let s = prevStars + 1; s <= stars; s++) this.count(track, car, `first_star${s}`);
    if (trophy && !prevTrophy) this.count(track, car, 'first_trophy');
    this.flush();
  }

  /** Lähettää kertyneet laskurit (tai tulostaa ne, ?analytics=log). */
  flush() {
    if (!ENABLED || !this.counts.size) return;
    const events = [...this.counts].map(([key, n]) => {
      const [track, car, event] = key.split('|');
      return { track, car, event, n };
    });
    this.counts.clear();
    const body = JSON.stringify({ v: 1, events });
    if (LOG) console.log('[analytics] flush', body);
    if (!ANALYTICS_CONFIG.endpoint) return;   // palvelinta ei vielä ole
    try {
      // text/plain: ei CORS-esikyselyä; vastausta ei odoteta
      const blob = new Blob([body], { type: 'text/plain' });
      if (!navigator.sendBeacon?.(ANALYTICS_CONFIG.endpoint, blob)) {
        fetch(ANALYTICS_CONFIG.endpoint, { method: 'POST', body, keepalive: true, mode: 'no-cors' }).catch(() => {});
      }
    } catch { /* analytiikka ei saa koskaan häiritä peliä */ }
  }
}

export const analytics = new Analytics();
