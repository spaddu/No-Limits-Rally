// =============================================================================
//  VIRITYSOSAT – valikon Upgrade-näkymä (upgradeView.js)
// =============================================================================
//  Jokaiseen autoon voi ostaa alla olevat osat. Ostettu osa on autokohtainen ja sen voi
//  kytkeä pois ja takaisin päälle. Osien vaikutus lasketaan auton cars.js-arvoista
//  (applyUpgrades), joten säätö tehdään tässä tiedostossa: PARTS[].apply.
//
//  Raha: osat ostetaan pelirahalla (economy.js), price = hinta.
// =============================================================================

import * as THREE from 'three';
import { canAfford, spend } from './economy.js';

/** Kertoo arvon (puuttuvaa arvoa ei luoda). */
const mul = (o, key, f) => { if (typeof o[key] === 'number') o[key] *= f; };

export const PARTS = [
  {
    id: 'engine',
    name: 'Engine tune',
    desc: 'Ported head, hotter cams and a new ECU map',
    effect: '+12 % power',
    price: 3000,
    icon: 'engine',
    apply(C) { mul(C, 'engineForce', 1.12); },
  },
  {
    id: 'turbo',
    name: 'Big turbo',
    desc: 'Larger turbo and intercooler, with a proper whistle',
    effect: '+8 % power',
    price: 4500,
    icon: 'turbo',
    apply(C, def) {
      mul(C, 'engineForce', 1.08);
      def.sound = { ...def.sound, turbo: Math.max(def.sound?.turbo ?? 0, 0.8) };   // turbon vihellys
    },
  },
  {
    id: 'gearbox',
    name: 'Seq. gearbox',
    desc: 'Taller final drive and lightning-fast shifts',
    effect: '+6 % top speed',
    price: 3500,
    icon: 'gearbox',
    apply(C) { mul(C, 'maxSpeed', 1.06); },
  },
  {
    id: 'tyres',
    name: 'Rally tyres',
    desc: 'Soft compound gravel tyres that bite on any surface',
    effect: '+6 % grip, better off-road',
    price: 1500,
    icon: 'tyres',
    apply(C) {
      mul(C, 'frictionFront', 1.06);
      mul(C, 'frictionRear', 1.06);
      if (typeof C.offroadGrip === 'number') C.offroadGrip = Math.min(1, C.offroadGrip + 0.05);
    },
  },
  {
    id: 'suspension',
    name: 'Suspension',
    desc: 'Adjustable dampers that soak up jumps and bumps',
    effect: 'Firmer, calmer landings',
    price: 2500,
    icon: 'suspension',
    apply(C) {
      mul(C, 'suspensionStiffness', 1.12);
      mul(C, 'suspensionCompression', 1.2);
      mul(C, 'suspensionRelaxation', 1.15);
    },
  },
  {
    id: 'brakes',
    name: 'Brake kit',
    desc: 'Bigger discs, four-pot calipers and race pads',
    effect: '+30 % braking',
    price: 1200,
    icon: 'brakes',
    apply(C) { mul(C, 'brake', 1.3); mul(C, 'handbrake', 1.1); },
  },
  {
    id: 'wing',
    name: 'Rear wing',
    desc: 'Downforce keeps the rear planted in fast corners',
    effect: 'More stable rear end',
    price: 2000,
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
    price: 4000,
    icon: 'weight',
    apply(C) { mul(C, 'mass', 0.93); },
  },
];

// --- Tallennus: { [autoId]: { owned: [osaId], off: [osaId] } } ----------------------------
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
  return (d[carId] ??= { owned: [], off: [] });
}

export function isOwned(carId, partId) {
  return load()[carId]?.owned.includes(partId) ?? false;
}

/** Ostettu ja päällä. */
export function isActive(carId, partId) {
  const e = load()[carId];
  return !!e && e.owned.includes(partId) && !e.off.includes(partId);
}

/** Auton käytössä olevat osat PARTS-järjestyksessä. */
export function activeParts(carId) {
  return PARTS.filter((p) => isActive(carId, p.id)).map((p) => p.id);
}

/** Voiko osan ostaa: ei vielä ostettu ja rahat riittävät. */
export function canBuy(carId, part) {
  return !isOwned(carId, part.id) && canAfford(part.price);
}

function pay(part) {
  return spend(part.price);
}

export function buy(carId, partId) {
  const part = PARTS.find((p) => p.id === partId);
  if (!part || !canBuy(carId, part) || !pay(part)) return false;
  const e = entry(carId);
  e.owned.push(partId);
  e.off = e.off.filter((id) => id !== partId);
  save();
  dispatchEvent(new Event('upgrades-changed'));
  return true;
}

/** Kytkee ostetun osan päälle tai pois. */
export function toggle(carId, partId) {
  const e = entry(carId);
  if (!e.owned.includes(partId)) return false;
  if (e.off.includes(partId)) e.off = e.off.filter((id) => id !== partId);
  else e.off.push(partId);
  save();
  dispatchEvent(new Event('upgrades-changed'));
  return true;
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
  for (const p of PARTS) if (parts.includes(p.id)) p.apply(out.config, out);
  return out;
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
  hatch: { x: -1.66, y: 1.02, base: [-1.58, 0.66], width: 1.62 },
  // wrc: mallissa on jo iso takasiipi (modelWrc.js), joten erillistä siipeä ei lisätä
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
