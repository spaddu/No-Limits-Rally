// =============================================================================
//  ANALYTIIKKA TESTAUSTA VARTEN – Artedoksen tapahtumapalvelin (readme.txt)
// =============================================================================
//  Jokainen tapahtuma lähetetään heti, kun se tapahtuu (ei niputusta), navigator.sendBeacon:lla:
//  vastausta ei odoteta, eikä palvelimen ongelma näy pelaajalle. Ei henkilötietoja: vain
//  satunnainen istuntotunnus (uusi joka sivunlatauksella).
//
//  Tapahtumat (type):
//    start-game     sivu avautui (main.js:n alussa, ennen ratojen latausta)
//    start-level    ajo alkoi (lähtölaskenta päättyi; myös Retry ja Restart)   { level, vehicle }
//    finish-level   maaliin       { level, vehicle, stars, coins, result, result_type: 'seconds' }
//                   coins = ajon rahapalkkio (economy.js raceReward, ilman mainostuplausta)
//    quit-level     ajo päättyi kesken   { level, vehicle, result, result_type, reason }
//                   reason: restart | menu | page-closed | failed (esim. auto ajoi veteen)
//    open-level     etappi aukesi (myös maan 1. etappi ja bonuspätkä)   { level }
//    open-vehicle   auto aukesi (tähdillä tai ostamalla)   { vehicle }
//
//  Osoite: localhost → paikallinen palvelin, lähiverkko (esim. puhelin wifissä) → saman koneen
//  palvelin, muuten tuotanto. Videotilassa (?video=1) ei lähetetä mitään.
//  Testaus: ?analytics=log tulostaa jokaisen tapahtuman konsoliin, ?analytics=off ei lähetä.
// =============================================================================

import { TRACKS } from './tracks.js';
import { CARS } from './cars.js';
import { getProgress } from './progression.js';

const GAME = 'no-limits-rally';
const params = new URLSearchParams(location.search);
const host = location.hostname;
const LOCALHOST = ['localhost', '127.0.0.1', '[::1]'].includes(host);
const LAN = /^(192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(host);
const API_URL = LOCALHOST ? 'http://localhost/no-limits-games/api/save-event.php'
  : LAN ? `http://${host}/no-limits-games/api/save-event.php`
  : 'https://games.artedos.fi/api/save-event.php';
const LOG = params.get('analytics') === 'log';
const ENABLED = !params.has('video') && params.get('analytics') !== 'off';

const session = Array.from(crypto.getRandomValues(new Uint8Array(8)),
  (b) => b.toString(16).padStart(2, '0')).join('');

/** Lähettää yhden tapahtuman heti. Ei koskaan heitä virhettä peliin. */
export function saveEvent(type, data = {}) {
  if (!ENABLED) return;
  try {
    const body = new URLSearchParams({ game: GAME, session, type });
    for (const [key, value] of Object.entries(data)) {
      if (value != null) body.set(key, value);
    }
    if (LOG) console.log(`[analytics] ${type} ${JSON.stringify(Object.fromEntries(body))}`);
    // Lomakemuoto: ei CORS-esikyselyä. Varalla fetch, jos beaconia ei ole tai se ei mennyt jonoon.
    if (!navigator.sendBeacon?.(API_URL, body)) {
      fetch(API_URL, { method: 'POST', body, keepalive: true, mode: 'no-cors' }).catch(() => {});
    }
  } catch { /* analytiikka ei saa häiritä peliä */ }
}

// --- Ajon tila: quit-level tarvitsee radan ja auton ----------------------------------------
let run = null;   // { level, vehicle }

/** Ajo alkoi (lähtölaskenta päättyi). */
export function levelStart(trackIdx, carIdx) {
  run = { level: TRACKS[trackIdx].id, vehicle: CARS[carIdx].id };
  saveEvent('start-level', run);
}

/** Maaliin. time = s, stars 0–3, coins = ajon palkkio. */
export function levelFinish({ time, stars, coins }) {
  if (!run) return;
  saveEvent('finish-level', { ...run, stars, coins, result: time.toFixed(2), result_type: 'seconds' });
  run = null;
  checkUnlocks();   // tähdet tallentuivat: aukesiko jotain
}

/** Ajo päättyi kesken. time = ajettu aika (s). Ei tee mitään, jos ajoa ei ole käynnissä. */
export function levelQuit(time, reason) {
  if (!run) return;
  saveEvent('quit-level', { ...run, result: Number.isFinite(time) ? time.toFixed(2) : null, result_type: 'seconds', reason });
  run = null;
}

// --- Avautuneet etapit ja autot -------------------------------------------------------------
let known = null;

/** Vertaa edistymistä edelliseen tarkistukseen ja lähettää open-level / open-vehicle. */
export function checkUnlocks() {
  const now = getProgress();
  const before = known;
  known = now;
  if (!before || now.all) return;   // ensimmäinen tarkistus tai kehittäjän "Unlock all": ei tapahtumia
  TRACKS.forEach((t, i) => {
    if (before.trackLock[i] && !now.trackLock[i]) saveEvent('open-level', { level: t.id });
  });
  CARS.forEach((c, i) => {
    if (before.carNeed[i] !== null && now.carNeed[i] === null) saveEvent('open-vehicle', { vehicle: c.id });
  });
}

/** Pelin käynnistys: start-game ja lähtötilanne avauksille. */
export function startGame() {
  saveEvent('start-game');
  known = getProgress();
  addEventListener('progress-changed', checkUnlocks);   // auton osto, "Unlock all"
}
