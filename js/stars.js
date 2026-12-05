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
  FIN1: [ 106.0,   91.5,   81.5],   // Harju, 1522 m  (1:46.00 / 1:31.50 / 1:21.50)
  FIN2: [ 132.0,  113.5,  101.5],   // Päijälä, 1687 m  (2:12.00 / 1:53.50 / 1:41.50)
  FIN3: [ 167.5,  144.5,  129.0],   // Ouninpohja, 2767 m  (2:47.50 / 2:24.50 / 2:09.00)
  ITA1: [ 119.0,  102.5,   91.5],   // Torrevecchia, 1711 m  (1:59.00 / 1:42.50 / 1:31.50)
  ITA2: [ 119.0,  102.5,   91.5],   // Tricarico, 1614 m  (1:59.00 / 1:42.50 / 1:31.50)
  ITA3: [ 114.0,   98.0,   87.5],   // Durazzano, 1547 m  (1:54.00 / 1:38.00 / 1:27.50)
  EGY1: [  96.0,   83.0,   74.0],   // Bawiti, 1425 m  (1:36.00 / 1:23.00 / 1:14.00)
  EGY2: [ 103.5,   89.0,   79.5],   // Giza, 1522 m  (1:43.50 / 1:29.00 / 1:19.50)
  EGY3: [ 106.5,   92.0,   82.0],   // Ghamrin, 1616 m  (1:46.50 / 1:32.00 / 1:22.00)
  USA1: [ 114.0,   98.0,   87.5],   // Flagstaff, 1719 m  (1:54.00 / 1:38.00 / 1:27.50)
  USA2: [ 104.5,   90.0,   80.5],   // Bull Mountain, 1615 m  (1:44.50 / 1:30.00 / 1:20.50)
  USA3: [ 113.0,   97.5,   87.0],   // Beaver Valley, 1763 m  (1:53.00 / 1:37.50 / 1:27.00)
  BAH1: [ 113.0,   97.5,   87.0],   // Long Cay, 1732 m  (1:53.00 / 1:37.50 / 1:27.00)
  BAH2: [ 101.0,   87.0,   77.5],   // Bullet Hill, 1602 m  (1:41.00 / 1:27.00 / 1:17.50)
  BAH3: [ 102.5,   88.5,   79.0],   // Treasure Cay, 1589 m  (1:42.50 / 1:28.50 / 1:19.00)
  SCO1: [ 122.0,  105.5,   94.0],   // Loch Ness, 1762 m  (2:02.00 / 1:45.50 / 1:34.00)
  SCO2: [ 117.5,  101.5,   90.5],   // Fort William, 1648 m  (1:57.50 / 1:41.50 / 1:30.50)
  SCO3: [ 110.5,   95.0,   85.0],   // Skelwick, 1611 m  (1:50.50 / 1:35.00 / 1:25.00)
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
