// =============================================================================
//  PELIRAHA – ansaitaan ajamalla etappeja maaliin, käytetään viritysosiin (upgrades.js)
// =============================================================================
//  Palkkio maaliin ajosta:
//    ajopalkkio = (finish + perStar × tämän ajon tähdet) × maan kerroin × auton kerroin
//      (tulosikkunassa eriteltynä: maaliin ajo ja tähdet)
//    + uusien tähtien bonus = newStar × uudet tähdet × maan kerroin   (kertaluontoinen:
//      vain tähdet, joita etapilta ei ole ennen saatu millään autolla)
//  Myöhemmät maat maksavat paremmin, samoin nopeampi auto. Viritys ei vaikuta palkkioon.
//
//  Mitoitus: kaikki osat kaikkiin autoihin maksavat ~42 100 (upgrades.js). Uusien tähtien
//  bonuksista kertyy koko pelissä ~45 700, ja ajopalkkio on 200–1 600 ajoa kohden.
// =============================================================================

/*export const ECONOMY = {
  startMoney: 0,     // uuden pelin alkurahat (riittää ensimmäiseen osaan)
  finish: 200,          // maaliin ajosta
  perStar: 100,         // jokaisesta tämän ajon tähdestä
  newStar: 500,         // jokaisesta etapin uudesta tähdestä (kerran)
  country: { Finland: 1, Italy: 1.25, Egypt: 1.5, USA: 1.8, Bahamas: 2.1, Scotland: 2.5 },
  car: { etuveto: 1, takaveto: 1.15, wrc: 1.3 },   // cars.js: id
};*/

export const ECONOMY = {
  startMoney: 100000,     // uuden pelin alkurahat (riittää ensimmäiseen osaan)
  finish: 200,          // maaliin ajosta
  perStar: 100,         // jokaisesta tämän ajon tähdestä
  newStar: 500,         // jokaisesta etapin uudesta tähdestä (kerran)
  country: { Finland: 1, Italy: 1.25, Egypt: 1.5, USA: 1.8, Bahamas: 2.1, Scotland: 2.5 },
  car: { etuveto: 1, takaveto: 1.15, wrc: 1.3 },   // cars.js: id
};

const KEY = 'nlr-money';
const round10 = (v) => Math.round(v / 10) * 10;

export function getMoney() {
  try {
    const v = parseInt(localStorage.getItem(KEY), 10);
    return Number.isFinite(v) ? v : ECONOMY.startMoney;
  } catch { return ECONOMY.startMoney; }
}

function setMoney(v) {
  try { localStorage.setItem(KEY, String(Math.max(0, Math.round(v)))); } catch { /* ei tallennusta */ }
  dispatchEvent(new Event('money-changed'));
}

export function addMoney(amount) {
  setMoney(getMoney() + amount);
}

export function canAfford(amount) {
  return getMoney() >= amount;
}

/** Veloittaa summan, jos rahat riittävät. */
export function spend(amount) {
  if (!canAfford(amount)) return false;
  setMoney(getMoney() - amount);
  return true;
}

/**
 * Maaliin ajon palkkio: track = tracks.js, carId = cars.js id, stars = tämän ajon tähdet,
 * before = etapin tähdet ennen ajoa (millä tahansa autolla).
 * Palauttaa { finish, stars, starMoney, newStars, bonus, total }.
 */
export function raceReward(track, carId, stars, before) {
  const k = (ECONOMY.country[track.country] ?? 1) * (ECONOMY.car[carId] ?? 1);
  const finish = round10(ECONOMY.finish * k);
  const starMoney = round10(ECONOMY.perStar * stars * k);
  const newStars = Math.max(0, stars - before);
  const bonus = round10(ECONOMY.newStar * newStars * (ECONOMY.country[track.country] ?? 1));
  return { finish, stars, starMoney, newStars, bonus, total: finish + starMoney + bonus };
}

export const formatMoney = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
