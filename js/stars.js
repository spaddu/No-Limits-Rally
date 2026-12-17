// Tähdet: jokaisesta etapista saa ajan mukaan 0–3 tähteä. Auto ei vaikuta: tähdet tulevat
// parhaasta ajasta millä tahansa autolla. Tähdet lasketaan aina tallennetuista ajoista, joten
// rajoja voi muuttaa milloin tahansa ja valikko päivittyy niiden mukaan.
//
// STAR_TIMES: etapin aikarajat sekunteina [1 tähti, 2 tähteä, 3 tähteä, pokaali]. Aika on etapin
// ajanoton aika (pelin aika, session.js TIME_SCALE ei vaikuta siihen). Alle 1 tähden rajan
// ajettu aika = 0 tähteä. Alustavat rajat on arvioitu radan pituudesta ja mutkista.
// Huom: jos radan reittiä muutetaan editorissa, sen ennätykset (ja tähdet) nollautuvat.
//
// Pokaali (neljäs aika): salainen platinapokaali, joka näkyy vasta kun sen saa. Ei vaikuta
// tähtiin eikä avauksiin. Alustavat rajat = 3 tähden aika − 5 %; säädä omien ennätysten mukaan.

export const MAX_STARS = 3;

export const STAR_TIMES = {
  FIN1: [ 92.0,  71.0,  62.0,  51.0 ],   // Harju
  FIN2: [110.0,  89.0,  80.0,  70.1 ],   // Päijälä
  FIN3: [124.0,  99.0,  89.0,  78.2 ],   // Ouninpohja
  ITA1: [110.0,  87.0,  80.0,  72.6 ],   // Torrevecchia
  ITA2: [111.0,  88.0,  81.0,  75.0 ],   // Tricarico
  ITA3: [103.0,  80.0,  73.0,  66.0 ],   // Durazzano
  EGY1: [ 88.0,  69.0,  64.0,  58.7 ],   // Bawiti
  EGY2: [100.0,  79.0,  74.0,  69.7 ],   // Giza
  EGY3: [ 96.0,  78.0,  71.0,  64.5 ],   // Ghamrin
  USA1: [ 99.0,  85.0,  79.0,  74.6 ],   // Flagstaff
  USA2: [ 98.0,  83.0,  77.0,  70.5 ],   // Bull Mountain
  USA3: [105.0,  90.0,  84.0,  75.6 ],   // Beaver Valley
  BAH1: [ 92.0,  81.0,  75.0,  69.8 ],   // Long Cay
  BAH2: [ 87.0,  76.0,  70.0,  64.4 ],   // Bullet Hill
  BAH3: [ 87.0,  76.0,  70.0,  64.2 ],   // Treasure Cay
  SCO1: [ 85.0,  77.0,  73.0,  67.6 ],   // Loch Ness
  SCO2: [ 91.0,  83.0,  79.0,  72.7 ],   // Fort William
  SCO3: [ 84.0,  76.0,  72.0,  67.5 ],   // Skelwick
  NEP1: [104.0,  94.0,  89.0,  84.5 ],   // Neptune (bonus, alustavat)
};

/** Tähtien määrä (0–3) etapin ajasta; time = null (ei aikaa) → 0. */
export function starsFor(trackId, time) {
  const limits = STAR_TIMES[trackId];
  if (!limits || !(time > 0)) return 0;
  let stars = 0;
  limits.slice(0, MAX_STARS).forEach((limit, i) => { if (time <= limit) stars = i + 1; });
  return stars;
}

/** Pokaalin aikaraja (s) tai null. */
export function trophyTime(trackId) {
  return STAR_TIMES[trackId]?.[MAX_STARS] ?? null;
}

/** Onko etapin ajalla pokaali (time = null → ei). */
export function hasTrophy(trackId, time) {
  const t = trophyTime(trackId);
  return t !== null && time > 0 && time <= t;
}

/** Kiiltävä pokaali (SVG); cls = lisäluokka. Liukuvärit #tr-gold ja #tr-shine: index.html. */
export function trophyHtml(cls = '') {
  return `<span class="trophy ${cls}" aria-label="Platinum trophy"><svg viewBox="0 0 64 64" aria-hidden="true">
    <path class="tr-handle" d="M17 14H8c0 12 6 18 13 19M47 14h9c0 12-6 18-13 19"/>
    <g class="tr-body"><path d="M16 8h32v12c0 11-7 19-16 19S16 31 16 20z"/><path d="M28 38h8l2 10H26z"/><path d="M19 48h26v8H19z"/></g>
    <g class="tr-gleam"><path d="M16 8h32v12c0 11-7 19-16 19S16 31 16 20z"/><path d="M28 38h8l2 10H26z"/><path d="M19 48h26v8H19z"/></g>
    <path class="tr-star" d="M32 14.5l2.3 4.6 5.1.7-3.7 3.6.9 5.1-4.6-2.4-4.6 2.4.9-5.1-3.7-3.6 5.1-.7z"/>
  </svg></span>`;
}

/** Seuraavan tähden aikaraja (s) tai null, jos tähdet ovat jo täynnä. */
export function nextStarTime(trackId, time) {
  const limits = STAR_TIMES[trackId];
  if (!limits) return null;
  const stars = starsFor(trackId, time);
  return stars < MAX_STARS ? limits[stars] : null;
}

/** Tähtirivi HTML:nä (n täyttä tähteä, loput tyhjiä). */
export function starsHtml(n, cls = 'stars') {
  const star = (on) => `<i class="star${on ? ' on' : ''}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z"/></svg></i>`;
  return `<span class="${cls}" aria-label="${n} of ${MAX_STARS} stars">${Array.from({ length: MAX_STARS }, (_, i) => star(i < n)).join('')}</span>`;
}
