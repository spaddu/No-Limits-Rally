// =============================================================================
//  LONG CAY (Bahama)
// =============================================================================
//  Pitkä kapea saari: tie kulkee pohjoispuolta itäpäähän ja palaa eteläpuolta,
//  mutkitellen saaren keskellä ja rantojen tuntumassa. Alue on 800 m (tracks.js).
//  Sama muoto kuin roadPath_FIN1.js:ssä (katso ohjeet sieltä). Maaston ja maiseman
//  asetukset ovat tracks.js:ssä. Pidä tie vähintään ~20 m päässä vesirajasta:
//  syvään veteen ajava auto hyytyy.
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
    [-265, -195], // 0 lähtöalue (saaren länsipää)
    [-232, -189], // 1
    [-220, -143], // 2
    [-195, -121], // 3
    [-151, -138], // 4
    [-120, -128], // 5
    [-108, -81],  // 6
    [-81, -64],   // 7
    [-39, -84],   // 8
    [-9, -72],    // 9
    [6, -26],     // 10
    [35, -13],    // 11
    [79, -33],    // 12
    [107, -17],   // 13
    [124, 30],    // 14
    [154, 43],    // 15
    [200, 30],    // 16
    [223, 53],    // 17
    [232, 100],   // 18
    [264, 110],   // 19
    [309, 98],    // 20
    [330, 189],   // 21 saaren itäpää, käännös
    [281, 182],   // 22
    [239, 188],   // 23
    [201, 189],   // 24
    [183, 157],   // 25
    [171, 115],   // 26
    [142, 102],   // 27
    [99, 111],    // 28
    [74, 108],    // 29
    [55, 71],     // 30
    [35, 37],     // 31
    [-1, 39],     // 32
    [-42, 53],    // 33
    [-70, 37],    // 34
    [-86, -4],    // 35
    [-112, -28],  // 36
    [-152, -20],  // 37
    [-191, -15],  // 38
    [-212, -44],  // 39
    [-226, -85],  // 40
    [-256, -98],  // 41
    [-299, -85],  // 42 tien loppu (maali ennen tätä)
  ],
};
