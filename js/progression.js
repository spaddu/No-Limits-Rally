// Pelin eteneminen: mitkä maat, etapit ja autot ovat auki. Kaikki aukeaa tähdillä (stars.js),
// jotka lasketaan tallennetuista parhaista ajoista, joten tilaa ei tallenneta erikseen.
//
// UNLOCKS: montako tähteä yhteensä tarvitaan maan tai auton avaamiseen (0 = auki alusta asti).
// Maa aukeaa vasta, kun lisäksi edellisen maan (COUNTRIES-järjestys) jokaisesta etapista on
// vähintään clearStars tähteä. Maan sisällä on ensin auki vain 1. etappi; seuraava aukeaa, kun
// edellisestä on vähintään nextStageStars tähteä.
//
// Bonuspätkä (palkintopätkä): aukeaa, kun tavallisilta etapeilta on saatu UNLOCKS.bonusTrophies pokaalia. Valikossa oma rivi
// maavälilehtien alla. Rata tracks.js:ssä merkinnällä bonus: true (ei kuulu mihinkään maahan).
// Ennen kuin rata on lisätty, valikossa näkyy paikkakortti eikä sitä voi ajaa.
//
// Rahalla ostettavat autot (cars.js price + requires, esim. Super WRC): näkyvät valikossa
// lukittuina. Ostettavissa, kun requires-auto on auki; ostot tallennetaan (BOUGHT_KEY).

import { TRACKS, COUNTRIES } from './tracks.js';
import { CARS } from './cars.js';
import { buildRoad } from './road.js';
import { routeKey, loadBest } from './stage.js';
import { starsFor, hasTrophy } from './stars.js';
import { spend, formatMoney } from './economy.js';

export const UNLOCKS = {
  countries: { Finland: 0, Italy: 3, Egypt: 10, USA: 15, Bahamas: 22, Scotland: 30 },
  cars: { etuveto: 0, takaveto: 7, wrc: 20 },   // cars.js: id
  clearStars: 1,       // edellisen maan jokaisesta etapista vähintään näin monta tähteä
  nextStageStars: 1,
  bonusTrophies: 10,   // bonuspätkän (Neptune) avaamiseen tarvittavat pokaalit tavallisilta etapeilta
};

/** Bonuspätkän indeksi TRACKS-listassa (tracks.js bonus: true) tai -1, jos rataa ei vielä ole. */
export const BONUS_TRACK = TRACKS.findIndex((t) => t.bonus);

// Kehittäjän paneelin "Unlock all" (perfHud.js): kaikki auki tallentamatta tähtiä
const UNLOCK_ALL_KEY = 'nlr-unlock-all';
export function isUnlockAll() {
  try { return localStorage.getItem(UNLOCK_ALL_KEY) === '1'; } catch { return false; }
}
export function setUnlockAll(on) {
  try { if (on) localStorage.setItem(UNLOCK_ALL_KEY, '1'); else localStorage.removeItem(UNLOCK_ALL_KEY); } catch { /* ei tallennusta */ }
  dispatchEvent(new Event('progress-changed'));
}

// --- Rahalla ostetut autot --------------------------------------------------------------------
const BOUGHT_KEY = 'nlr-cars-bought';
function boughtCars() {
  try { const v = JSON.parse(localStorage.getItem(BOUGHT_KEY)); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function isCarBought(id) {
  return boughtCars().includes(id);
}

/** Ostaa auton (cars.js indeksi), jos se on ostettavissa ja rahat riittävät. Palauttaa true/false. */
export function buyCar(i) {
  const c = CARS[i];
  const need = getProgress().carNeed[i];
  if (!c?.price || !need?.price || !spend(c.price)) return false;
  try { localStorage.setItem(BOUGHT_KEY, JSON.stringify([...boughtCars(), c.id])); } catch { /* ei tallennusta */ }
  dispatchEvent(new Event('progress-changed'));
  return true;
}

/** Auton lukon teksti: tähtiraja, edellytysauto tai hinta (carNeed-arvosta). */
export function carLockText(need) {
  if (need === null || need === undefined) return '';
  if (typeof need === 'number') return `Unlocks at ★ ${need}`;
  if (need.requires) return `Unlock ${need.requires} first`;
  return `Buy for ${formatMoney(need.price)}`;
}

let roads = null;
/** Ratojen tiet ennätysavaimia varten (korkeuksia ei tarvita), rakennetaan kerran. */
export function trackRoads() {
  return (roads ??= TRACKS.map((t) => buildRoad(t.road, () => 0)));
}

/** Etapin paras aika millä tahansa autolla: [aika, auton indeksi] tai null. */
export function bestAnyCar(i) {
  let best = null;
  CARS.forEach((c, ci) => {
    const t = loadBest(routeKey(trackRoads()[i], c.id));
    if (t && (!best || t < best[0])) best = [t, ci];
  });
  return best;
}

/** Maan lyhenne ratojen tunnuksista (FIN1 → FIN). */
export const countryCode = (c) => TRACKS.find((t) => t.country === c)?.id.replace(/\d+$/, '') ?? c;

/**
 * Nykyinen eteneminen: tähdet etapeittain ja yhteensä sekä mitkä maat, etapit ja autot ovat auki.
 * countryNeed[c] = null (auki) tai { stars: puuttuva tähtiraja tai null, clear: edellinen maa,
 * jonka kaikista etapeista puuttuu tähti, tai null }. carNeed[i] = null (auki), tähtiraja,
 * { requires: auton nimi } (ostettava auto, edellytys lukossa) tai { price } (ostettavissa).
 * trackLock[i] = null tai { country: countryNeed } / { prevStage: SS-numero } / { bonus: pokaalimäärä }.
 * bonusNeed = null (bonuspätkä auki) tai tarvittava pokaalimäärä (UNLOCKS.bonusTrophies);
 * bonusGot = saadut pokaalit tavallisilta etapeilta.
 */
export function getProgress() {
  const all = isUnlockAll();
  const best = TRACKS.map((_, i) => bestAnyCar(i));
  const stars = TRACKS.map((t, i) => starsFor(t.id, best[i]?.[0] ?? null));
  const total = stars.reduce((a, b) => a + b, 0);
  const need = (n) => (all || total >= n ? null : n);
  const cleared = (c) => TRACKS.every((t, i) => t.country !== c || stars[i] >= UNLOCKS.clearStars);
  const countryNeed = Object.fromEntries(COUNTRIES.map((c, k) => {
    const s = need(UNLOCKS.countries[c] ?? 0);
    const prev = COUNTRIES[k - 1];
    const clear = !all && prev && !cleared(prev) ? prev : null;
    return [c, s === null && clear === null ? null : { stars: s, clear }];
  }));
  const carNeed = CARS.map((c) => (c.price ? null : need(UNLOCKS.cars[c.id] ?? 0)));
  CARS.forEach((c, i) => {
    if (!c.price || all || isCarBought(c.id)) return;
    const req = CARS.findIndex((x) => x.id === c.requires);
    carNeed[i] = req >= 0 && carNeed[req] !== null ? { requires: CARS[req].name } : { price: c.price };
  });
  // Salaiset pokaalit (stars.js). Bonuspätkä aukeaa UNLOCKS.bonusTrophies pokaalilla.
  const trophy = TRACKS.map((t, i) => hasTrophy(t.id, best[i]?.[0] ?? null));
  const trophies = trophy.filter(Boolean).length;
  // Enintään tavallisten etappien määrä (ettei raja voi olla saavuttamaton)
  const needTrophies = Math.min(UNLOCKS.bonusTrophies, TRACKS.filter((t) => !t.bonus).length);
  const bonusGot = TRACKS.filter((t, i) => !t.bonus && trophy[i]).length;
  const bonusNeed = all || bonusGot >= needTrophies ? null : needTrophies;
  const trackLock = TRACKS.map((t, i) => {
    if (all) return null;
    if (t.bonus) return bonusNeed === null ? null : { bonus: bonusNeed };
    if (countryNeed[t.country] !== null) return { country: countryNeed[t.country] };
    const list = TRACKS.map((x, k) => (x.country === t.country ? k : -1)).filter((k) => k >= 0);
    const pos = list.indexOf(i);
    if (pos > 0 && stars[list[pos - 1]] < UNLOCKS.nextStageStars) return { prevStage: pos };   // SS pos
    return null;
  });
  return { best, stars, total, countryNeed, carNeed, trackLock, bonusNeed, bonusGot, all, trophy, trophies };
}

/**
 * Mitä aukesi edellisen ja nykyisen tilan välillä:
 * [{ kind: 'country' | 'car' | 'stage', name, label }] (label = lyhyt teksti tulosikkunaan).
 */
export function newUnlocks(before, after) {
  const out = [];
  for (const c of COUNTRIES) {
    if (before.countryNeed[c] !== null && after.countryNeed[c] === null) out.push({ kind: 'country', name: c, label: c });
  }
  CARS.forEach((c, i) => {
    if (before.carNeed[i] !== null && after.carNeed[i] === null) out.push({ kind: 'car', name: c.name, label: c.name });
  });
  if (before.bonusNeed !== null && after.bonusNeed === null) out.push({ kind: 'stage', name: 'Bonus stage', label: 'Bonus stage' });
  TRACKS.forEach((t, i) => {
    // Uuden maan 1. etappi näkyy jo maan nimenä, bonuspätkä yllä
    if (before.trackLock[i] && !after.trackLock[i] && !before.trackLock[i].country && !t.bonus) {
      out.push({ kind: 'stage', name: t.name, label: `${t.country} · ${t.name}` });
    }
  });
  return out;
}

// --- NEW-merkit: avautuneet asiat, joita pelaaja ei ole vielä valinnut valikossa ------------
// Tallennetaan nähdyt (valitut) asiat. Ensimmäisellä kerralla kaikki jo auki oleva on "nähty".
const SEEN_KEY = 'nlr-seen';
let seen = null;

function loadSeen(P) {
  if (seen) return seen;
  try { seen = JSON.parse(localStorage.getItem(SEEN_KEY)); } catch { seen = null; }
  if (!seen || !Array.isArray(seen.items)) {
    seen = { items: [] };
    for (const c of COUNTRIES) if (P.countryNeed[c] === null) seen.items.push(`country:${c}`);
    CARS.forEach((c, i) => { if (P.carNeed[i] === null) seen.items.push(`car:${c.id}`); });
    TRACKS.forEach((t, i) => { if (!P.trackLock[i]) seen.items.push(`stage:${t.id}`); });
    if (P.bonusNeed === null) seen.items.push('stage:bonus');
    saveSeen();
  }
  return seen;
}

function saveSeen() {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { /* ei tallennusta */ }
}

/** Onko avoin asia uusi (ei vielä valittu)? kind = 'country' | 'car' | 'stage', id = nimi / cars.js id / tracks.js id. */
export function isNew(P, kind, id) {
  if (P.all) return false;   // "Unlock all" -tilassa ei NEW-merkkejä
  return !loadSeen(P).items.includes(`${kind}:${id}`);
}

/** Merkitsee asian nähdyksi (pelaaja valitsi sen). */
export function markSeen(P, kind, id) {
  if (P.all) return;
  const s = loadSeen(P);
  const key = `${kind}:${id}`;
  if (!s.items.includes(key)) { s.items.push(key); saveSeen(); }
}
