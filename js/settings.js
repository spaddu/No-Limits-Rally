// Grafiikan oletusasetukset (testattu: hyvä suorituskyky). Kehittäjän paneelista (E)
// näitä voi muuttaa lennossa, ja paneeli aloittaa näistä arvoista.
//
// Jälkikäsittelyn (bloom, värisävy, vinjetti) saa päälle myös osoitteella ?fx=1
// ja pois osoitteella ?fx=0.

export const GRAPHICS = {
  postFx: false,        // jälkikäsittely (postfx.js)
  bloom: true,          // bloom, kun jälkikäsittely on päällä
  shadows: false,       // auringon varjot
  pixelRatio: 1,        // tarkkuus: enintään näin monta pikseliä per CSS-pikseli
  drawDistance: 200,    // m: kameran piirtoetäisyys (null = tunnelman oma, 1,25 × udun näkyvyys)
  fogVisibility: 220,   // m: udun näkyvyys (null = tunnelman oma, atmosphere.js fog.visibility)
};
