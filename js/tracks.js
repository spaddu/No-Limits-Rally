// =============================================================================
//  RADAT – valikossa näkyvät radat maittain
// =============================================================================
//  Jokaisella radalla on reitti (tracks/<id>.json), oma maasto ja teema.
//  id: maatunnus + radan numero (FIN1, ITA2, …). Koodissa ja tiedostonimissä käytetään
//      id:tä, pelaajalle näytetään name. Maiseman koodi on maittain scenery<maatunnus>.js.
//  country: valikon ryhmä. theme: 'forest' (Suomi), 'tuscany' (Italia), 'desert' (Egypti),
//  'arizona' (USA), 'tropical' (Bahama: saaret ja meri, syvään veteen ajava auto hyytyy).
//
//  Maaston muoto on radan korkeuskartassa tracks/<id>.height.bin (js/terrainData.js),
//  tien reitti tiedostossa tracks/<id>.json. Täällä ovat maisema, tunnelma ja vesi.
//
//  scenery-asetukset riippuvat teemasta:
//    forest:  trees, rocks, forestCover (tiheys), treeScale (kuusten koko, oletus 2),
//             clearcuts ja fields [[x, z, säde], …],
//             edgeTrees = puita myös alueen reunakaistalle (radoille ilman reunavuoria),
//             farmsteads [{ at, side }] = pihapiiri (2 vanhaa taloa, koivut, maitolaituri)
//             cottages [{ at, side }] = mummonmökki (mökki, puuvaja, lipputanko, koivut)
//             logcamps [{ at, side }] = tukkikämppä (kämppä, tukkipinot, kärry, työkalut)
//             yellowHouses [{ at, side }] = Ouninpohjan keltainen talo
//             at metreinä tien alusta, side 1 = tien oikealla, -1 = vasemmalla puolella,
//             legacyDistance (vain Harju)
//    tuscany: houses, vineyards, landmark [x, z], village { from, to } (m tien alusta),
//             meadow (niittyjen osuus), groves, pines, cypressRows, bales, rocks,
//             woods (tammimetsiköitä), shrubs (pensaita aukeille), moreHouses (taloja tien lähelle),
//             edgeWoods / edgeShrubs (metsiköitä ja pensaita alueen reunakaistalle),
//             roadWoods (metsiköitä tien lähelle), villageHouses (taloja kylän ympärille)
//    desert:  pyramids [[x, z, kanta, korkeus], …], houses, palms, rocks,
//             oases [[x, z, säde], …] (keitaat: palmut ja kasvillisuus),
//             delta [dx, dz, siirtymä, leveys] (Niilin suiston pellot suunnan (dx, dz) puolella),
//             canalShrubs = pensaiden väli (m) peltolohkojen välisillä kanavilla
//    arizona: forest { from, to, radius }, houses [{ at, side }], overpass { at, height },
//             sawmill { at, side, off } (vanha hylätty saha, off = etäisyys tiestä),
//             pines, shrubs, rocks, formations (kalliomuodostelmat)
//             guardrails (puukaiteet jyrkkien pudotusten kohdalle, katso guardrails.js):
//               { drop, minLength, extra, gap, add: [{ from, to, side }], skip: [[from, to]] }
//    tropical: palms, jungle (0…1), trees, bushes, rocks, huts (olkikattomajat),
//             formations (kalkkikivimuodostelmat), village { from, to }
//    highlands (Skotlanti): heather, grass, gorse, birches, rocks, pebbles, cairns, outcrops,
//             walls (kiviaidat tien varrella), fieldWalls, houses [{ at, side }], castle { at, side, off },
//             village { from, to }, bare (korkeus, jonka yläpuolella karumpaa), wind (0…1),
//             rocky (0…1 kalliopintalaikkujen määrä)
//  env: taivaan tai sumun muutos, esim. { fog: [lähellä, kaukana] }, ja oma vesi:
//       sea = { level, color, deep, opacity, name } (name näkyy viestissä "stalled in the …").
//  color = valikon kortin väri.
// =============================================================================

// Reitit ovat JSON-tiedostoissa tracks/<id>.json (muokattavissa käsin tai editorilla)
import FIN1 from '../tracks/FIN1.json' with { type: 'json' };
import FIN2 from '../tracks/FIN2.json' with { type: 'json' };
import FIN3 from '../tracks/FIN3.json' with { type: 'json' };
import ITA1 from '../tracks/ITA1.json' with { type: 'json' };
import ITA2 from '../tracks/ITA2.json' with { type: 'json' };
import ITA3 from '../tracks/ITA3.json' with { type: 'json' };
import EGY1 from '../tracks/EGY1.json' with { type: 'json' };
import EGY2 from '../tracks/EGY2.json' with { type: 'json' };
import EGY3 from '../tracks/EGY3.json' with { type: 'json' };
import USA1 from '../tracks/USA1.json' with { type: 'json' };
import USA2 from '../tracks/USA2.json' with { type: 'json' };
import USA3 from '../tracks/USA3.json' with { type: 'json' };
import BAH1 from '../tracks/BAH1.json' with { type: 'json' };
import BAH2 from '../tracks/BAH2.json' with { type: 'json' };
import BAH3 from '../tracks/BAH3.json' with { type: 'json' };
import SCO1 from '../tracks/SCO1.json' with { type: 'json' };
import SCO2 from '../tracks/SCO2.json' with { type: 'json' };
import SCO3 from '../tracks/SCO3.json' with { type: 'json' };
import NEP1 from '../tracks/NEP1.json' with { type: 'json' };

export const COUNTRIES = ['Finland', 'Italy', 'Egypt', 'USA', 'Bahamas', 'Scotland'];

export const TRACKS = [
  // --- Finland -------------------------------------------------------------------
  {
    id: 'FIN1',
    country: 'Finland',
    name: 'Harju',
    description: 'Hilly, twisty forest stage with big climbs and an old farm halfway',
    color: '#3f8f4a',
    theme: 'forest',
    road: FIN1,
    scenery: {
      treeTint: 1, treeMinDist: 2,   // puiden sävyvaihtelu (0 = pois), vähimmäisväli m (0 = pois)
      trees: 2600, seed: 99, legacyDistance: true, farmsteads: [{ at: 519, side: -1 }],
      cottages: [{ at: 1497, side: -1 }],  // mummonmökki maalin jälkeen vasemmalla
    },
  },
  {
    id: 'FIN2',
    country: 'Finland',
    name: 'Päijälä',
    description: 'Dense forest, short steep crests, tight bends and clear-cuts',
    color: '#2d6a3a',
    theme: 'forest',
    road: FIN2,
    scenery: {
      treeTint: 1, treeMinDist: 2,   // puiden sävyvaihtelu (0 = pois), vähimmäisväli m (0 = pois)
      trees: 4200, seed: 41, forestCover: 0.25,
      clearcuts: [[-130, 150, 45], [20, 15, 42], [120, -110, 45], [70, -200, 40], [-135, -125, 42]],
      logcamps: [{ at: 576, side: -1 }],   // vanha tukkikämppä hakkuuaukealla
    },
  },
  {
    id: 'FIN3',
    country: 'Finland',
    name: 'Ouninpohja',
    description: 'The long one: fast straights, tight corners, forests and open fields',
    color: '#5c8a3c',
    theme: 'forest',
    road: FIN3,
    scenery: {
      treeTint: 1, treeMinDist: 2,   // puiden sävyvaihtelu (0 = pois), vähimmäisväli m (0 = pois)
      trees: 9000, edgeTrees: 5000, rocks: 540, seed: 77, forestCover: 0.15,
      fields: [[-120, 236, 62], [70, 60, 58], [110, -14, 62], [-110, -152, 55], [325, 215, 60], [40, 330, 60], [-320, 170, 55]],
      clearcuts: [[-200, -95, 40], [330, -200, 40], [-250, 330, 40]],
      yellowHouses: [{ at: 1765, side: -1 }],   // keltaisen talon hyppy
    },
  },

  // --- Italy -----------------------------------------------------------------------
  {
    id: 'ITA1',
    country: 'Italy',
    name: 'Torrevecchia',
    description: 'A long climb through the Italian hills past vineyards and farmhouses to the old tower',
    color: '#c27a43',
    theme: 'tuscany',
    road: ITA1,
    scenery: {
      treeTint: 1,   // puiden sävyvaihtelu (0 = pois)
      seed: 12, houses: 10, vineyards: 15, cypressRows: 7, groves: 8, pines: 45, bales: 70, rocks: 80, landmark: [-55, -110],
      woods: 350, shrubs: 1700, moreHouses: 15,   // metsiköt, pensaat aukeille ja lisää taloja tien lähelle
      edgeWoods: 60, edgeShrubs: 400,   // reunakaista (vuoret poistettu)
    },
  },
  {
    id: 'ITA2',
    country: 'Italy',
    name: 'Tricarico',
    description: 'Narrow mountain roads over the ridge and down the western slopes, vineyards on the hillsides',
    color: '#9a6a48',
    theme: 'tuscany',
    road: ITA2,
    scenery: {
      treeTint: 1,   // puiden sävyvaihtelu (0 = pois)
      seed: 23, houses: 5, vineyards: 20, meadow: 0.6, groves: 5, pines: 24, cypressRows: 4, bales: 18, rocks: 200,
      woods: 60, roadWoods: 80, shrubs: 900,   // metsiköt (erityisesti tien lähelle) ja pensaat
    },
  },
  {
    id: 'ITA3',
    country: 'Italy',
    name: 'Durazzano',
    description: 'A hilltop village with a narrow, winding alley, then on through the eastern vineyards',
    color: '#b8893f',
    theme: 'tuscany',
    road: ITA3,
    scenery: {
      treeTint: 1,   // puiden sävyvaihtelu (0 = pois)
      seed: 17, houses: 7, vineyards: 20, meadow: 0.45, cypressRows: 7, groves: 8, pines: 45, bales: 70, rocks: 80,
      village: { from: 222, to: 348 },
      villageHouses: 6,                                      // taloja kylän ympärille
      woods: 120, roadWoods: 80, shrubs: 1200,               // metsiköt (myös tien lähelle) ja pensaat
      edgeWoods: 60, edgeShrubs: 400,                        // reunakaista (vuoret poistettu)
    },
  },

  // --- Egypt ------------------------------------------------------------------------
  {
    id: 'EGY1',
    country: 'Egypt',
    name: 'Bawiti',
    description: 'A long run over the dunes of the Egyptian desert and through its oases',
    color: '#d6a95a',
    theme: 'desert',
    road: EGY1,
    scenery: { treeTint: 1, seed: 31, oases: [[-82, 38, 40], [102, 76, 40], [196, -122, 38]] },
  },
  {
    id: 'EGY2',
    country: 'Egypt',
    name: 'Giza',
    description: 'Steep slopes and big dunes, then a long loop past the pyramids',
    color: '#c99a5c',
    theme: 'desert',
    road: EGY2,
    scenery: { treeTint: 1, seed: 61, pyramids: [[190, -190, 100, 64], [112, -242, 80, 52], [246, -128, 44, 28]] },
    env: { fog: [220, 820] },
  },
  {
    id: 'EGY3',
    country: 'Egypt',
    name: 'Ghamrin',
    description: 'Nile Delta farm roads lined with houses, in and out of the desert dunes',
    color: '#7f9f4a',
    theme: 'desert',
    road: EGY3,
    scenery: { treeTint: 1, seed: 19, houses: 28, palms: 160, delta: [-0.95, 0.31, 10, 90], canalShrubs: 2.4 },
  },

  // --- USA ----------------------------------------------------------------------------
  {
    id: 'USA1',
    country: 'USA',
    name: 'Flagstaff',
    description: 'Twisty pine forest past a couple of houses, then out into the rugged desert',
    color: '#6d7a45',
    theme: 'arizona',
    road: USA1,
    scenery: {
      treeTint: 1,   // puiden sävyvaihtelu (0 = pois)
      seed: 71, forest: { from: 0, to: 1050, radius: 110 },
      houses: [{ at: 405, side: 1 }, { at: 635, side: -1 }],
      pines: 1800, shrubs: 1300, rocks: 450, formations: 10,
    },
  },
  {
    id: 'USA2',
    country: 'USA',
    name: 'Bull Mountain',
    description: 'Rugged rocky mountains, steep climbs and drops, and a wooden bridge over a canyon',
    color: '#a5532f',
    theme: 'arizona',
    road: USA2,
    scenery: { treeTint: 1, seed: 83, shrubs: 1300, rocks: 650, formations: 18, guardrails: { drop: 7 } },
  },
  {
    id: 'USA3',
    country: 'USA',
    name: 'Beaver Valley',
    description: 'Along a winding red rock canyon under an old railway bridge, then up into dense pine forest',
    color: '#b06a3c',
    theme: 'arizona',
    road: USA3,
    scenery: {
      treeTint: 1,   // puiden sävyvaihtelu (0 = pois)
      seed: 97, forest: { from: 880, to: 1800, radius: 120 }, overpass: { at: 330, height: 13 },
      pines: 3800, shrubs: 1200, rocks: 550, formations: 12,
      sawmill: { at: 1010, side: 1, off: 30 }, houses: [{ at: 1117, side: -1 }],
    },
  },

  // --- Bahamas ------------------------------------------------------------------------
  {
    id: 'BAH1',
    country: 'Bahamas',
    name: 'Long Cay',
    description: 'Out and back along a long, narrow island past beaches, palms and thatched huts',
    color: '#2fb5c0',
    theme: 'tropical',
    road: BAH1,
    scenery: { treeTint: 1, seed: 29, palms: 1700, jungle: 0.25, trees: 1200, bushes: 1400, rocks: 150, huts: 10 },
  },
  {
    id: 'BAH2',
    country: 'Bahamas',
    name: 'Bullet Hill',
    description: 'From the shore up a steep island mountain past limestone pinnacles and back down',
    color: '#4f9a6a',
    theme: 'tropical',
    road: BAH2,
    scenery: { treeTint: 1, seed: 37, palms: 500, jungle: 0.4, trees: 350, bushes: 1700, rocks: 160, formations: 22 },
  },
  {
    id: 'BAH3',
    country: 'Bahamas',
    name: 'Treasure Cay',
    description: 'Jungle hills and sandy dunes, straight through a colourful Bahamian village',
    color: '#d9b84a',
    theme: 'tropical',
    road: BAH3,
    scenery: { treeTint: 1, seed: 43, palms: 1250, jungle: 1, trees: 1200, bushes: 1500, rocks: 100, village: { from: 815, to: 950 } },
  },

  // --- Scotland -----------------------------------------------------------------------
  {
    id: 'SCO1',
    country: 'Scotland',
    name: 'Loch Ness',
    description: 'Winding moorland road along a long, dark loch past castle ruins and stone cottages',
    color: '#4f6f7a',
    theme: 'highlands',
    road: SCO1,
    scenery: {
      treeTint: 1,   // puiden sävyvaihtelu (0 = pois)
      seed: 53, heather: 4000, grass: 4000, gorse: 220, birches: 150, rocks: 300, pebbles: 3000, rocky: 0.2,
      cairns: 14, outcrops: 25, walls: 18, fieldWalls: 10, folds: 3,
      roadBirches: 80, pines: 50, woodland: { count: 1000, nearRoad: 380, maxAbove: 13 }, sheep: 9,
      houses: [{ at: 150, side: -1 }, { at: 610, side: -1 }, { at: 1000, side: 1 }, { at: 1430, side: -1 }],
      crofts: [{ at: 470, side: 1, off: 22 }, { at: 800, side: -1, off: 20 }, { at: 1250, side: 1, off: 22 }, { at: 1620, side: 1, off: 20, wooden: true }],
      castle: { at: 340, side: -1, off: 34 },
      nessie: { x: 106, z: -6, yaw: 0.6, scale: 1.6, chance: 0.5, jitter: 8 },
      jetties: [{ at: 610, side: -1 }, { at: 150, side: -1 }],
    },
    env: { sea: { level: -16, color: '#3a6478', deep: '#132634', opacity: 0.82, name: 'loch' } },
  },
  {
    id: 'SCO2',
    country: 'Scotland',
    name: 'Fort William',
    description: 'A narrow glen between high hills, then a climb onto the bare, rocky tops',
    color: '#6b6e5a',
    theme: 'highlands',
    road: SCO2,
    scenery: {
      treeTint: 1,   // puiden sävyvaihtelu (0 = pois)
      seed: 59, heather: 3500, grass: 3000, gorse: 120, birches: 80, rocks: 400, pebbles: 4000, rocky: 0.5,
      cairns: 18, outcrops: 70, walls: 12, fieldWalls: 6, bare: 8, folds: 2,
      roadBirches: 70, pines: 180, sheep: 5, cattle: 4, deer: 6,
      crofts: [{ at: 120, side: 1, off: 20 }, { at: 420, side: -1, off: 20 }, { at: 760, side: 1, off: 22 }, { at: 1500, side: -1, off: 18, size: 0.7 }],
      viaduct: { at: 985, height: 20, span: 16 },
    },
    env: {},
  },
  {
    id: 'SCO3',
    country: 'Scotland',
    name: 'Skelwick',
    description: 'The bleakest corner of the north: treeless, wind-swept coast and a tiny village',
    color: '#7d8c84',
    theme: 'highlands',
    road: SCO3,
    scenery: {
      treeTint: 1,   // puiden sävyvaihtelu (0 = pois)
      seed: 67, heather: 1500, grass: 7000, rocks: 500, pebbles: 5000,
      cairns: 16, outcrops: 90, walls: 14, fieldWalls: 12, folds: 4, wind: 1, rocky: 1, sheep: 14,
      village: { from: 740, to: 880 },
      crofts: [{ at: 300, side: 1, off: 20, wooden: true }, { at: 520, side: -1, off: 22 }, { at: 1100, side: 1, off: 20, wooden: true }, { at: 1350, side: -1, off: 20 }],
      lighthouse: { x: 205, z: -255, radius: 50 },
      stoneCircle: { x: -120, z: 120, radius: 220 },
      boats: 5,
    },
    env: { sea: { level: 0, color: '#3e7590', deep: '#173244', opacity: 0.78, name: 'sea' } },
  },

  // --- Bonuspätkä (aukeaa kaikkien tavallisten etappien pokaaleilla, progression.js) -------
  // bonus: true = ei kuulu mihinkään maahan, valikossa oma rivi maavälilehtien alla.
  {
    id: 'NEP1',
    country: 'Bonus',
    bonus: true,
    name: 'Neptune',
    description: 'An icy alien world: the road winds through valleys between sharp, towering ice spikes',
    color: '#2f6fa8',
    theme: 'neptune',
    road: NEP1,
    scenery: { seed: 71, crystals: 420, chunks: 380, slabs: 150,   // jääkivet (sceneryNEP.js)
      base: { at: 630, side: 1, off: 26 } },                    // hylätty tukikohta: at = m tien alusta, side, off = m tiestä
    env: {},
  },
];
