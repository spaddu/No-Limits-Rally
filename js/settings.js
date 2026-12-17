// Grafiikka-asetukset. Pelaaja valitsee tason (Low / Medium / High) päävalikon Settings-
// näkymässä; valinta tallennetaan localStorageen, joten se säilyy samalla laitteella.
// GRAPHICS sisältää valitun tason arvot. Kehittäjän paneelista (E) arvoja voi muuttaa
// lennossa, ja paneeli aloittaa näistä arvoista.
//
// Jälkikäsittelyn (bloom, värisävy, vinjetti) saa päälle myös osoitteella ?fx=1
// ja pois osoitteella ?fx=0 (ohittaa tason asetuksen).

/** Grafiikkatasot. label ja desc näkyvät valikossa. */
export const GRAPHICS_PRESETS = {
  low: {
    label: 'Low',
    desc: 'Best performance for older phones and laptops',
    postFx: false,        // jälkikäsittely (postfx.js)
    bloom: false,          // bloom, kun jälkikäsittely on päällä
    shadows: false,       // auringon varjot
    pixelRatio: 0.5,     // tarkkuus: enintään näin monta pikseliä per CSS-pikseli
    drawDistance: 120,    // m: kameran piirtoetäisyys (null = tunnelman oma, 1,25 × udun näkyvyys); oltava luku
    viewLabel: 'Min',     // valikossa näkyvä teksti näköetäisyydelle (pelkkä näyttöteksti)
    fogVisibility: 170,   // m: udun näkyvyys (null = tunnelman oma, atmosphere.js fog.visibility)
    clouds: false,        // pilvet taivaalla (atmosphere.js: taivaan shader laskee kohinaa joka pikselille)
    roadside: true,      // tienvarren ruohotupsut ja pikkukivet (roadside.js)
    antialias: false,     // reunanpehmennys (MSAA); vaihtuu vasta kun peli käynnistetään uudelleen
    particles: 0.5,       // pölyn ja sorahiukkasten määrän kerroin (dust.js)
    exhaust: false,       // pakokaasu pakoputkista (dust.js)
    auroraMotion: false,  // revontulet aaltoilevat (atmosphere.js); muuten paikallaan, kevyempi
    lambert: true,        // kevyemmät materiaalit (lowMaterials.js); vaihtuu seuraavalla radalla
    opaqueWater: true,    // järvi/meri läpinäkymättömänä (läpikuultava pinta on raskas pikseleille)
    treeDensity: 0.7,     // puiden määrän kerroin (osa puista jätetään pois, myös törmäysmuodot)
    roadsideDensity: 0.7, // tienpientareen kasvien määrän kerroin (roadside.js; kivet ennallaan)
    instanceCell: 160,     // m: maisemaobjektien ryhmäruudun koko (pienempi = piirtoetäisyyden takana olevat puut jäävät oikeasti piirtämättä); null = sceneryKit.js:n oletus
  },
  medium: {
    label: 'Medium',
    desc: 'Balanced quality and smooth frame rate',
    postFx: false,
    bloom: true,
    shadows: false,
    pixelRatio: 1,
    drawDistance: 200,
    viewLabel: 'Medium',
    fogVisibility: 220,
    clouds: true,
    roadside: true,
    antialias: true,
    particles: 1,
    exhaust: true,
    auroraMotion: false,
    lambert: false,
    opaqueWater: false,
    treeDensity: 1,
    roadsideDensity: 1,
    instanceCell: null,
  },
  high: {
    label: 'High',
    desc: 'Longer view and cinematic post-processing',
    postFx: true,
    bloom: true,
    shadows: false,
    pixelRatio: 1,
    drawDistance: 200,
    viewLabel: 'Max',
    fogVisibility: 250,
    clouds: true,
    roadside: true,
    antialias: true,
    particles: 1,
    exhaust: true,
    auroraMotion: true,
    lambert: false,
    opaqueWater: false,
    treeDensity: 1,
    roadsideDensity: 1,
    instanceCell: null,
  },
};
export const DEFAULT_PRESET = 'medium';
const SAVE_KEY = 'nlr-graphics';

function loadPreset() {
  try {
    const saved = localStorage.getItem(SAVE_KEY);
    if (saved in GRAPHICS_PRESETS) return saved;
  } catch { /* ei tallennusta */ }
  return DEFAULT_PRESET;
}

const pick = ({ postFx, bloom, shadows, pixelRatio, drawDistance, fogVisibility, clouds, roadside, antialias, particles, exhaust, auroraMotion, lambert, opaqueWater, treeDensity, roadsideDensity, instanceCell }) =>
  ({ postFx, bloom, shadows, pixelRatio, drawDistance, fogVisibility, clouds, roadside, antialias, particles, exhaust, auroraMotion, lambert, opaqueWater, treeDensity, roadsideDensity, instanceCell });

/** Valittu taso ('low' | 'medium' | 'high'). */
export let graphicsPreset = loadPreset();
/** Valitun tason arvot (muut moduulit lukevat nämä). */
export const GRAPHICS = pick(GRAPHICS_PRESETS[graphicsPreset]);
/** Reunanpehmennys, jolla peli käynnistettiin (WebGL-kontekstin asetus, ei vaihdu lennossa). */
export const STARTUP_ANTIALIAS = GRAPHICS.antialias;

/** Vaihtaa tason ja tallentaa sen. Palauttaa true, jos taso vaihtui. */
export function setGraphicsPreset(name) {
  if (!(name in GRAPHICS_PRESETS) || name === graphicsPreset) return false;
  graphicsPreset = name;
  Object.assign(GRAPHICS, pick(GRAPHICS_PRESETS[name]));
  try { localStorage.setItem(SAVE_KEY, name); } catch { /* ei tallennusta */ }
  return true;
}
