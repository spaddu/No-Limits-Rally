// =============================================================================
//  VIRITYSOSAT – valikon Upgrade-näkymä (upgradeView.js)
// =============================================================================
//  Jokaiseen autoon voi ostaa alla olevat osat. Ostettu osa on autokohtainen ja aina
//  käytössä. Osan vaikutus (applyUpgrades):
//    1. cars.js: auton tune-lohkon arvot, esim. tune.engine = { maxSpeed: 26 }
//    2. muuten (puuttuva osa tai arvo) oletuskerroin tästä tiedostosta: PARTS[].apply
//
//  Raha: osat ostetaan pelirahalla (economy.js). Hinta autokohtaisesti: price_fwd / price_rwd /
//  price_awd / price_super (PRICE_KEY: cars.js id → hinta-avain). Super WRC = 2 × AWD.
// =============================================================================

import * as THREE from 'three';
import { canAfford, spend, getMoney, AD_REWARDS } from './economy.js';

/** Kertoo arvon (puuttuvaa arvoa ei luoda). */
const mul = (o, key, f) => { if (typeof o[key] === 'number') o[key] *= f; };

export const PARTS = [
  {
    id: 'engine',
    name: 'Engine tune',
    desc: 'Ported head, hotter cams and a new ECU map',
    effect: 'Higher top speed',
    price_fwd: 1000,
    price_rwd: 2600,
    price_awd: 5200,
    price_super: 10400,
    icon: 'engine',
    apply(C) { mul(C, 'maxSpeed', 1.06); },
  },
  {
    id: 'gearbox',
    name: 'Seq. gearbox',
    desc: 'Close-ratio gears and lightning-fast shifts',
    effect: 'Quicker acceleration',
    price_fwd: 900,
    price_rwd: 2200,
    price_awd: 4200,
    price_super: 8400,
    icon: 'gearbox',
    apply(C) { mul(C, 'engineForce', 1.12); },
  },
  {
    id: 'tyres',
    name: 'Rally tyres',
    desc: 'Soft compound gravel tyres that bite on any surface',
    effect: '+6 % grip, better off-road',
    price_fwd: 600,
    price_rwd: 1400,
    price_awd: 3000,
    price_super: 6000,
    icon: 'tyres',
    apply(C) {
      mul(C, 'frictionFront', 1.06);
      mul(C, 'frictionRear', 1.06);
      if (typeof C.offroadGrip === 'number') C.offroadGrip = Math.min(1, C.offroadGrip + 0.05);
    },
  },
  {
    id: 'brakes',
    name: 'Brake kit',
    desc: 'Bigger discs, four-pot calipers and race pads',
    effect: '+30 % braking',
    price_fwd: 500,
    price_rwd: 1200,
    price_awd: 3000,
    price_super: 6000,
    icon: 'brakes',
    apply(C) { mul(C, 'brake', 1.3); mul(C, 'handbrake', 1.1); },
  },
  {
    id: 'wing',
    name: 'Rear wing',
    desc: 'Downforce keeps the rear planted in fast corners',
    effect: 'More stable rear end',
    price_fwd: 800,
    price_rwd: 2000,
    price_awd: 4200,
    price_super: 8400,
    icon: 'wing',
    apply(C) {
      C.slide = { ...(C.slide ?? {}) };
      C.slide.slideGripRear = Math.min(1, (C.slide.slideGripRear ?? 0.8) + 0.08);
      C.slide.yawDamping = (C.slide.yawDamping ?? 8) * 1.15;
    },
  },
  {
    id: 'weight',
    name: 'Weight cut',
    desc: 'Stripped interior, carbon panels and plastic windows',
    effect: '−7 % weight',
    price_fwd: 1000,
    price_rwd: 2200,
    price_awd: 4700,
    price_super: 9400,
    icon: 'weight',
    apply(C) { mul(C, 'mass', 0.93); },
  },
];

// Auton hinta-avain (cars.js id)
const PRICE_KEY = { etuveto: 'price_fwd', takaveto: 'price_rwd', wrc: 'price_awd', superwrc: 'price_super' };

/** Osan hinta tälle autolle. */
export function partPrice(part, carId) {
  return part[PRICE_KEY[carId] ?? 'price_awd'] ?? 0;
}

// --- Tallennus: { [autoId]: { owned: [osaId] } } ------------------------------------------
const KEY = 'nlr-upgrades';
let data = null;

function load() {
  if (data) return data;
  try { data = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { data = {}; }
  if (typeof data !== 'object' || Array.isArray(data)) data = {};
  return data;
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* ei tallennusta */ }
}

function entry(carId) {
  const d = load();
  return (d[carId] ??= { owned: [] });
}

export function isOwned(carId, partId) {
  return load()[carId]?.owned.includes(partId) ?? false;
}

/**
 * Näytetäänkö rahamainokset (tulosikkunan 2× race pay ja Tune-näkymän Free cash)?
 * Ei, jos rahaa on yli AD_REWARDS.hideAboveMoney tai AWD on viritetty täyteen.
 * Tarkistetaan aina, kun nappeja näytetään.
 */
export function moneyAdsAllowed() {
  if (getMoney() > AD_REWARDS.hideAboveMoney) return false;
  const car = AD_REWARDS.hideWhenMaxed;
  return !(car && PARTS.every((p) => isOwned(car, p.id)));
}

/** Ostettu osa on aina käytössä. */
export function isActive(carId, partId) {
  return isOwned(carId, partId);
}

/** Auton käytössä olevat osat PARTS-järjestyksessä. */
export function activeParts(carId) {
  return PARTS.filter((p) => isActive(carId, p.id)).map((p) => p.id);
}

/** Voiko osan ostaa: ei vielä ostettu ja rahat riittävät. */
export function canBuy(carId, part) {
  return !isOwned(carId, part.id) && canAfford(partPrice(part, carId));
}

function pay(part, carId) {
  return spend(partPrice(part, carId));
}

export function buy(carId, partId) {
  const part = PARTS.find((p) => p.id === partId);
  if (!part || !canBuy(carId, part) || !pay(part, carId)) return false;
  const e = entry(carId);
  e.owned.push(partId);
  save();
  dispatchEvent(new Event('upgrades-changed'));
  return true;
}

// --- NEW-merkki Tune car -napissa ------------------------------------------------------------
/** Onko autolle ostettavissa olevia osia (ei vielä ostettu ja rahat riittävät)? */
export function hasNewParts(carId) {
  return PARTS.some((p) => !isOwned(carId, p.id) && canAfford(partPrice(p, carId)));
}

/** Tallennettu tila tyhjäksi (kehittäjän paneelin "Clear saved data" tyhjentää koko localStoragen). */
export function resetUpgrades() {
  data = {};
  save();
}

/**
 * Auto, jonka arvoihin käytössä olevat osat on laskettu. parts = osalista (oletus: tallennetut).
 * Alkuperäistä CARS-määrittelyä ei muuteta.
 */
export function applyUpgrades(def, parts = activeParts(def.id)) {
  const out = { ...def, config: structuredClone(def.config), upgrades: [...parts] };
  const baseF = def.config.frictionFront, baseR = def.config.frictionRear;
  for (const p of PARTS) {
    if (!parts.includes(p.id)) continue;
    p.apply(out.config, out);                         // oletuskerroin
    const tuned = def.tune?.[p.id];
    if (tuned) {
      // gripFront / gripRear: renkaiden pidon kertoimet (1.2 = 20 % enemmän pitoa kuin ilman
      // viritystä); koskevat kaikkia pitoarvoja (rullaus, jarrutus, kaasu), ks. alla
      const { gripFront, gripRear, ...rest } = tuned;
      assignDeep(out.config, rest);                     // auton omat arvot (cars.js: tune)
      if (gripFront !== undefined) out.config.frictionFront = baseF * gripFront;
      if (gripRear !== undefined) out.config.frictionRear = baseR * gripRear;
    }
  }
  // Jarrutus- ja kaasupito seuraavat rullauspidon muutosta samassa suhteessa (esim. Rally tyres),
  // ellei viritysosa aseta niitä itse
  const C = out.config, kF = C.frictionFront / baseF, kR = C.frictionRear / baseR;
  for (const [key, k] of [['frictionFrontBrake', kF], ['frictionFrontThrottle', kF], ['frictionRearBrake', kR], ['frictionRearThrottle', kR]]) {
    const own = parts.some((id) => def.tune?.[id]?.[key] !== undefined);
    if (typeof C[key] === 'number' && !own) C[key] = def.config[key] * k;
  }
  return out;
}

/** Kopioi arvot kohteeseen; sisäkkäiset oliot (esim. slide) yhdistetään. */
function assignDeep(target, src) {
  for (const [k, v] of Object.entries(src)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) assignDeep((target[k] ??= {}), v);
    else target[k] = v;
  }
}

/** Tunniste käytössä olevista osista (main.js: rakennetaanko ajo uudelleen). */
export function upgradeSignature(carId) {
  return activeParts(carId).join(',');
}

// --- Valikon ominaisuuspalkit ------------------------------------------------------------
/** Auton ominaisuudet vertailtavina lukuina. */
export function carStats(def) {
  const C = def.config;
  const grip = ((C.frictionFront + C.frictionRear) / 2) * (0.85 + 0.15 * (C.offroadGrip ?? 0.85));
  return {
    power: (C.engineForce * 4) / C.mass,                     // kiihtyvyys (m/s²)
    top: C.maxSpeed * 3.6,                                    // km/h
    grip,
    braking: C.brake,
    stability: (C.slide?.slideGripRear ?? 0.8) * (C.slide?.yawDamping ?? 8) * (C.suspensionCompression ?? 3.2),
    weight: C.mass,
  };
}

export const STAT_ROWS = [
  { key: 'power', label: 'Acceleration', fmt: (v) => `${v.toFixed(1)} m/s²` },
  { key: 'top', label: 'Top speed', fmt: (v) => `${Math.round(v)} km/h` },
  { key: 'grip', label: 'Grip', fmt: (v) => `${Math.round(v * 100)}` },
  { key: 'braking', label: 'Braking', fmt: (v) => `${Math.round(v)}` },
  { key: 'stability', label: 'Stability', fmt: (v) => `${Math.round(v)}` },
  { key: 'weight', label: 'Weight', fmt: (v) => `${Math.round(v)} kg`, lowerIsBetter: true },
];

// --- Näkyvät osat mallissa (car.js: buildModel) -------------------------------------------
// Takasiipi: paikka mallityylin mukaan (auton +X = eteen, y = korin koordinaatit)
const WING_MOUNT = {
  hatch: { x: -1.66, y: 1.04, base: [-1.58, 0.66], width: 1.66 },
  // wrc: iso takasiipi piirretään mallissa (modelWrc.js)
  retro: { x: -1.9, y: 0.56, base: [-1.86, 0.3], width: 1.5 },
};

/** Lisää käytössä olevien osien näkyvät osat autoon. */
export function addUpgradeVisuals(add, style, parts, mats) {
  if (!parts?.includes('wing')) return;
  const W = WING_MOUNT[style];
  if (!W) return;
  const carbon = mats.carbon;
  // Siipi hieman kallellaan, päätylevyt ja kaksi tukea
  const wing = add(new THREE.BoxGeometry(0.42, 0.045, W.width), carbon, W.x, W.y, 0);
  wing.rotation.z = 0.12;
  const flap = add(new THREE.BoxGeometry(0.12, 0.03, W.width - 0.04), mats.paint, W.x - 0.2, W.y + 0.05, 0);
  flap.rotation.z = 0.5;
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.5, 0.2, 0.025), carbon, W.x - 0.03, W.y + 0.01, s * (W.width / 2 + 0.012));
    const [bx, by] = W.base;
    const len = Math.hypot(W.x - bx, W.y - by);
    const strut = add(new THREE.BoxGeometry(0.05, len, 0.04), carbon, (W.x + bx) / 2, (W.y + by) / 2, s * W.width * 0.28);
    strut.rotation.z = Math.atan2(bx - W.x, W.y - by);
  }
}
