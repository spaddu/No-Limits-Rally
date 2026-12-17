// Neptunus (bonuspätkä NEP1): kuviteltu jääplaneetan pinta. Maaston muoto tulee
// korkeuskartasta (tools/neptuneTerrain.mjs); täällä ovat värit. Kaiteita, opasteita,
// rakennuksia ja kristalleja ei vielä ole.

import * as THREE from 'three';
import { createNoise2D, smoothstep } from './noise.js';

/** Ei maisemasuunnitelmaa (ei peltoja, kyliä tms.). */
export function planNeptune() {
  return {};
}

/** Maaston väritys: siniset ja sinivihreät jääsävyt, kirkkaat harjat, tummat jyrkät seinämät. */
export function neptuneColorFn() {
  const patchNoise = createNoise2D(7071);
  const bandNoise = createNoise2D(7072);
  const cIceA = new THREE.Color('#7db4da');     // perussininen
  const cIceB = new THREE.Color('#68bfc4');     // sinivihreä
  const cLow = new THREE.Color('#4f86b8');      // syvät laaksot
  const cHigh = new THREE.Color('#c2e6f3');     // korkeat jäiset huiput
  const cFrost = new THREE.Color('#eaf8fc');    // kuura piikkien kärjissä
  const cCliff = new THREE.Color('#40709f');    // jyrkkä rinne
  const cCliffDeep = new THREE.Color('#2d5288'); // hyvin jyrkkä
  const cTeal = new THREE.Color('#3f9eab');     // jyrkkä sinivihreä juova
  const cVerge = new THREE.Color('#8fa9c0');    // tien piennar (kulunut kuura)
  const cWorn = new THREE.Color('#6fa3cc');
  return (col, t) => {
    const p = patchNoise(t.x * 0.018, t.z * 0.018) * 0.5 + 0.5;
    col.copy(cIceA).lerp(cIceB, smoothstep(0.35, 0.75, p));
    col.lerp(cLow, smoothstep(-8, -24, t.h) * 0.5);
    col.lerp(cHigh, smoothstep(55, 85, t.h) * 0.7);
    // Jyrkät rinteet: tummaa sinistä ja sinivihreitä juovia
    const steep = smoothstep(0.9, 0.62, t.slope);
    const band = bandNoise(t.x * 0.02, t.z * 0.02) * 0.5 + 0.5;
    col.lerp(cCliff, steep);
    col.lerp(cTeal, steep * smoothstep(0.45, 0.7, band) * 0.8);
    col.lerp(cCliffDeep, smoothstep(0.62, 0.38, t.slope) * 0.7);
    col.lerp(cFrost, smoothstep(80, 120, t.h) * 0.75);
    // Tien varsi
    col.lerp(cWorn, smoothstep(t.flat + 6, t.flat + 1, t.rd) * 0.75);
    col.lerp(cVerge, smoothstep(t.flat + 0.8, t.flat - 0.4, t.rd));
    col.multiplyScalar(0.92 + t.rand() * 0.14);
  };
}

/** Ei vielä maisemaelementtejä. */
export function buildNeptune() {}
