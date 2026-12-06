// Tähdet: jokaisesta etapista saa ajan mukaan 0–3 tähteä. Auto ei vaikuta: tähdet tulevat
// parhaasta ajasta millä tahansa autolla. Tähdet lasketaan aina tallennetuista ajoista, joten
// rajoja voi muuttaa milloin tahansa ja valikko päivittyy niiden mukaan.
//
// STAR_TIMES: etapin aikarajat sekunteina [1 tähti, 2 tähteä, 3 tähteä]. Aika on etapin
// ajanoton aika (pelin aika, session.js TIME_SCALE ei vaikuta siihen). Alle 1 tähden rajan
// ajettu aika = 0 tähteä. Alustavat rajat on arvioitu radan pituudesta ja mutkista.
// Huom: jos radan reittiä muutetaan editorissa, sen ennätykset (ja tähdet) nollautuvat.

export const MAX_STARS = 3;

export const STAR_TIMES = {
  FIN1: [ 100.0,   85.0,   78.0],   // Harju
  FIN2: [ 100.0,  85.0,  78.0],   // Päijälä
  FIN3: [ 118.0,  108.0,  100.0],   // Ouninpohja
  ITA1: [ 92.0,  86.0,   80.0],   // Torrevecchia
  ITA2: [ 93.0,  87.0,   81.0],   // Tricarico
  ITA3: [ 85.0,   79.0,   73.0],   // Durazzano
  EGY1: [ 79.0,   73.0,   68.0],   // Bawiti
  EGY2: [ 87.0,   82.0,   77.0],   // Giza
  EGY3: [ 82.0,   77.0,   72.0],   // Ghamrin
  USA1: [ 114.0,   98.0,   87.0],   // Flagstaff
  USA2: [ 104.0,   90.0,   80.0],   // Bull Mountain
  USA3: [ 113.0,   97.0,   87.0],   // Beaver Valley
  BAH1: [ 113.0,   97.0,   87.0],   // Long Cay
  BAH2: [ 101.0,   87.0,   77.0],   // Bullet Hill
  BAH3: [ 102.0,   88.0,   79.0],   // Treasure Cay
  SCO1: [ 122.0,  105.0,   94.0],   // Loch Ness
  SCO2: [ 117.0,  101.0,   90.0],   // Fort William
  SCO3: [ 110.0,   95.0,   85.0],   // Skelwick
};

/** Tähtien määrä (0–3) etapin ajasta; time = null (ei aikaa) → 0. */
export function starsFor(trackId, time) {
  const limits = STAR_TIMES[trackId];
  if (!limits || !(time > 0)) return 0;
  let stars = 0;
  limits.forEach((limit, i) => { if (time <= limit) stars = i + 1; });
  return stars;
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
