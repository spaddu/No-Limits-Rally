// =============================================================================
//  SKELWICK (Skotlanti)
// =============================================================================
//  Pohjois-Skotlannin karu rannikko: tie mutkittelee meren rannalla ja matalilla
//  kukkuloilla. Kylä lahden pohjukassa n. 740–880 m kohdalla. Pidä tie vähintään
//  ~25 m päässä vesirajasta: syvään veteen ajava auto hyytyy.
//  Sama muoto kuin roadPath_FIN1.js:ssä (katso ohjeet sieltä). Maaston ja maiseman
//  asetukset ovat tracks.js:ssä.
// =============================================================================

export const ROAD = {
  closed: false,
  startAt: 15,
  finishAt: -45,

  width: 6.5,
  shoulder: 1.5,
  blend: 8,
  smoothing: 4,
  maxGrade: 0.3,
  spacing: 1,

  points: [
    [-290, 320], // 0
    [-320, 275], // 1
    [-295, 240], // 2
    [-325, 200], // 3
    [-335, 155], // 4
    [-300, 120], // 5
    [-320, 75], // 6
    [-295, 35], // 7
    [-318, -10], // 8
    [-280, -65], // 9
    [-240, -50], // 10
    [-215, -100], // 11
    [-170, -80], // 12
    [-135, -115], // 13
    [-95, -95], // 14
    [-60, -125], // 15
    [-20, -110], // 16
    [20, -125], // 17
    [60, -105], // 18
    [95, -70],  // 19
    [80, -25],  // 20
    [120, 5],   // 21
    [160, -20], // 22
    [190, -60], // 23
    [230, -85], // 24
    [270, -55], // 25
    [310, -20], // 26
    [330, 25],  // 27
    [300, 65],  // 28
    [330, 110], // 29
    [305, 155], // 30
    [330, 200], // 31
    [300, 245], // 32
    [320, 290], // 33
  ],
};
