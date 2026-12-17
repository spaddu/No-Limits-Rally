// =============================================================================
//  PELIRAHA – ansaitaan ajamalla etappeja maaliin, käytetään viritysosiin (upgrades.js)
// =============================================================================
//  Palkkio maaliin ajosta:
//    ajopalkkio = (finish + perStar × tämän ajon tähdet) × maan kerroin × auton kerroin
//      (tulosikkunassa eriteltynä: maaliin ajo ja tähdet)
//    + uusien tähtien bonus = newStar × uudet tähdet × maan kerroin   (kertaluontoinen:
//      vain tähdet, joita etapilta ei ole ennen saatu millään autolla)
//    + pokaalibonus = trophy × maan kerroin, kun etapin salainen pokaali saadaan ensi kertaa
//  Myöhemmät maat maksavat paremmin, samoin nopeampi auto. Viritys ei vaikuta palkkioon.
//
//  Mitoitus: kaikki osat FWD-, RWD- ja AWD-autoihin maksavat ~42 100 (upgrades.js). Super WRC
//  maksaa 75 000 ja sen osat 48 600. Uusien tähtien bonuksista kertyy koko pelissä ~45 700,
//  ja ajopalkkio on 200–1 600 ajoa kohden.
// =============================================================================

export const ECONOMY = {
  startMoney: 0,     // uuden pelin alkurahat (riittää ensimmäiseen osaan)
  finish: 200,          // maaliin ajosta
  perStar: 100,         // jokaisesta tämän ajon tähdestä
  newStar: 500,         // jokaisesta etapin uudesta tähdestä (kerran)
  trophy: 2000,         // salainen platinapokaali (stars.js), kerran etappia kohden
  country: { Finland: 1, Italy: 1.25, Egypt: 1.5, USA: 1.8, Bahamas: 2.1, Scotland: 2.5, Bonus: 3 },
  car: { etuveto: 1, takaveto: 1.15, wrc: 1.3, superwrc: 1.45 },   // cars.js: id
};

// Palkintomainokset (ads.js)
export const AD_REWARDS = {
  raceMultiplier: 2,    // tulosikkuna: ajopalkkio (maaliin ajo + tähdet) × tämä; kertabonukset eivät kerrannu
  cash: 1000,           // Tune-näkymä: ilmaista rahaa mainoksesta
  cashCooldown: 300,    // s: Tune-näkymän rahamainoksen väli
  // Rahamainokset (2× race pay, Free cash) piiloon, kun rahaa ei enää tarvita:
  hideAboveMoney: 100000,   // rahaa yli tämän (Super WRC maksaa 75 000, joten säästäjälle näytetään)
  hideWhenMaxed: 'superwrc',   // tai tämä auto (Super WRC) on viritetty täyteen (upgrades.js moneyAdsAllowed)
};
const AD_CASH_KEY = 'nlr-adcash-at';

/** Kisan palkintomainoksen lisäsumma (reward = raceReward-tulos). */
export const adRaceExtra = (reward) => round10((reward.finish + reward.starMoney) * (AD_REWARDS.raceMultiplier - 1));

/** Sekunnit, kunnes Tune-näkymän rahamainos on taas saatavilla (0 = nyt). */
export function adCashWait() {
  let at = 0;
  try { at = parseInt(localStorage.getItem(AD_CASH_KEY), 10) || 0; } catch { /* ei tallennusta */ }
  const left = AD_REWARDS.cashCooldown - (Date.now() - at) / 1000;
  return left > 0 && left <= AD_REWARDS.cashCooldown ? Math.ceil(left) : 0;
}

/** Tune-näkymän rahamainos katsottu: rahat ja odotusaika alkaa. */
export function claimAdCash() {
  try { localStorage.setItem(AD_CASH_KEY, String(Date.now())); } catch { /* ei tallennusta */ }
  addMoney(AD_REWARDS.cash);
}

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
 * newTrophy = etapin pokaali saatiin tällä ajolla ensimmäistä kertaa.
 * Palauttaa { finish, stars, starMoney, newStars, bonus, trophyBonus, total }.
 */
export function raceReward(track, carId, stars, before, newTrophy = false) {
  const k = (ECONOMY.country[track.country] ?? 1) * (ECONOMY.car[carId] ?? 1);
  const finish = round10(ECONOMY.finish * k);
  const starMoney = round10(ECONOMY.perStar * stars * k);
  const newStars = Math.max(0, stars - before);
  const bonus = round10(ECONOMY.newStar * newStars * (ECONOMY.country[track.country] ?? 1));
  const trophyBonus = newTrophy ? round10((ECONOMY.trophy ?? 0) * (ECONOMY.country[track.country] ?? 1)) : 0;
  return { finish, stars, starMoney, newStars, bonus, trophyBonus, total: finish + starMoney + bonus + trophyBonus };
}

export const formatMoney = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
