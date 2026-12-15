// =============================================================================
//  AUTOT – valikossa näkyvät autot
// =============================================================================
//  Jokaisella autolla on config-kohdassa kaikki ajosäädöt. Tärkeimmät erot:
//    driveFront  vetävien renkaiden jako: 1 = etuveto, 0 = takaveto, 0.4 = neliveto
//    engineForce moottorin voima (keskimäärin per rengas)
//    mass        massa (kg)
//    friction*   renkaiden pito
//    tractionControl luistonesto 0…1 (car.js)
//  model = placeholder-mallin tyyli ('hatch', 'retro', 'wrc') ja väri.
//  stats = valikon palkit (0–5), puhtaasti näyttöä varten.
//  tune = viritysosien (upgrades.js) arvot tälle autolle: { osa: { muuttuja: arvo } }.
//         tyres: gripFront / gripRear = renkaiden pidon kertoimet (1.2 = 20 % enemmän pitoa).
// =============================================================================

export const CARS = [
  {
    id: 'etuveto',
    name: 'FWD Hatchback',
    drive: 'Front-wheel drive',
    description: 'Light and grippy, easy to drive, but the least power.',
    color: '#2350b8',
    model: { style: 'hatch', color: '#2350b8' },
    stats: { power: 2, grip: 3, agility: 3 },
    // Moottorin ääni (audio.js): kireä ja kirkas nelonen
    sound: { cylinders: 4, idle: 950, redline: 7400, tone: 1.15, rough: 0.12, volume: 0.9, turbo: 0, pops: 0.15 },
    config: {
        mass: 1100,
        centerOfMassY: -0.7,          // epärealistisen matala painopiste = auto ei kaadu helposti
        chassisHalf: { x: 1.9, y: 0.25, z: 0.8 },

        wheelRadius: 0.42,
        wheelWidth: 0.34,
        wheelX: 1.25,                 // akselien etäisyys keskeltä
        wheelZ: 0.86,                 // renkaiden etäisyys keskeltä sivulle
        wheelY: -0.25,                // jousituksen kiinnityskohta

        suspensionRest: 0.45,         // jousen lepopituus
        suspensionTravel: 0.3,        // suurin joustomatka
        suspensionStiffness: 30,
        suspensionCompression: 3.2,   // vaimennus puristuessa (pienempi = pomppivampi)
        suspensionRelaxation: 3.6,    // vaimennus palautuessa
        maxSuspensionForce: 100000,

        // Renkaiden pito tilanteen mukaan (car.js): rullatessa (ei kaasua eikä jarrua),
        // jarruttaessa ja kaasulla. Viritysosa Rally tyres nostaa kaikkia samassa suhteessa.
        frictionFront: 0.9,             // etupito rullatessa
        frictionRear: 0.8,              // takapito rullatessa
        frictionFrontBrake: 0.9,        // etupito jarruttaessa
        frictionRearBrake: 0.8,         // takapito jarruttaessa
        frictionFrontThrottle: 0.9,     // etupito kaasulla
        frictionRearThrottle: 0.8,      // takapito kaasulla
        frictionHandbrake: 0.4,

        driveFront: 1.0,              // vetävien renkaiden jako: 1 = etuveto, 0 = takaveto
        tractionControl: 0,           // luistonesto 0…1 (0 = pois, 1 = puolet pidosta varataan ohjaukselle)
        engineForce: 4000,            // keskimäärin per rengas (koko voima = 4 ×)
        reverseForce: 2200,
        maxSpeed: 25,                 // m/s (~115 km/h)
        maxReverseSpeed: 8,

        brake: 50,
        coastBrake: 1.2,              // hidastuu itsestään kun kaasu ei ole pohjassa
        holdBrake: 40,                // pitää auton paikallaan rinteessä
        handbrake: 50,

        maxSteer: 0.55,               // rad paikallaan
        minSteer: 0.1,                // rad vähintään
        steerFalloff: 25,             // m/s; kääntökulma puolittuu tällä nopeudella
        steerSpeed: 10,

        airLevel: 4000,               // Nm, ilmassa auto oikaisee itseään
        airLevelDamping: 1200,
        airYaw: 0,                 // Nm, ilmassa A/D kääntää autoa
        airPitch: 1500,               // Nm, ilmassa kaasu nostaa keulaa ja jarru laskee (0 = pois)

        // Alusta: soratiellä käytetään yllä olevia pitoarvoja, maastossa näitä kertoimia
        offroadGrip: 0.75,            // pidon kerroin tien ulkopuolella
        offroadDrag: 0.12,            // vierintävastus tien ulkopuolella (1/s): hidastaa ja laskee huippunopeutta
        // Sivuluisun apu (car.js, SLIDE_DEFAULTS): puuttuvat arvot tulevat oletuksista
        slide: {
            slipStart: 0.1,           // rad (~6°): tähän asti rengas pitää täysin
            slipFull: 0.42,           // rad (~24°): tästä eteenpäin pito on slideGrip
            slideGrip: 0.55,          // eturenkaiden sivupito täydessä luisussa (1 = normaali)
            slideGripRear: 0.75,       // takarenkaiden sama (suurempi = vakaampi)
            yawTolerance: 0.80,       // rad/s: sallittu ylimääräinen kiertyminen (luisutteluvara)
            yawDamping: 7.5,            // 1/s: ylimenevän kiertymisen vaimennus
            gripRecovery: 0.3,        // 1/s: pidon palautuminen luisun jälkeen
            slideAlign: 0.4,          // rad/s: nopeusvektorin kääntyminen kohti keulaa luisussa
            slideAlignThrottle: 0.5,  // kaasun lisävaikutus suuntaukseen
            slideSpeedKeep: 0.985,    // nopeudesta säilyvä osuus suuntauksessa (per radiaani)
            // Kääntöapu (car.js): rungolle kääntömomenttia kohti ohjauksen tavoitetta
            turnAssist: 2,            // 1/s: kuinka nopeasti apu vetää kohti tavoitetta (0 = pois)
            turnGrip: 1.5,            // kuinka tiukasti auto voi kääntyä ilman käsijarrua (isompi = tiukemmin)
            turnCoast: 1.4,          // kerroin ilman kaasua ja jarrua (terävämpi kuin kaasulla)
            turnBrake: 1.7,           // kerroin jarruttaessa (jarrutus mutkaan, terävin)
            turnBlend: 0.25,          // s: kertoimen pehmeä siirtymä tilanteesta toiseen
            steerSlipWeight: 0.35,    // osuus ohjauskulmasta etupidon heikkenemisessä (pienempi = vähemmän aliohjausta)
        },
    },
    // Viritysosien arvot (upgrades.js, Tune car): osan ollessa ostettu config-arvot korvataan näillä.
    // Puuttuva osa tai arvo = upgrades.js:n oletuskerroin.
    tune: {
        engine:  { maxSpeed: 26 },                                   // huippunopeus
        gearbox: { engineForce: 4300 },                              // kiihtyvyys
        tyres:   { gripFront: 1.11, gripRear: 1.13, offroadGrip: 0.85 },   // pitokertoimet: 1.0 = kuin ilman viritystä
        brakes:  { brake: 65, handbrake: 65 },
        wing:    { slide: { slideGripRear: 0.8, yawDamping: 8 } },
        weight:  { mass: 1000 },                                       // −7 %
    },
  },
  {
    id: 'takaveto',
    name: 'Retro RWD',
    drive: 'Rear-wheel drive',
    description: 'A wild and powerful 80s beast with a lively rear end.',
    color: '#c51f2a',
    // color = korin pohjaväri, accent = katto, konepelti ja kylkiraita, accent2 = takakyljen raita
    model: { style: 'retro', color: '#f1efe8', accent: '#c51f2a', accent2: '#1d4ea3' },
    stats: { power: 3, grip: 3, agility: 5 },
    // Moottorin ääni: matala, rouhea ja epätasaisesti käyvä 70-luvun kone
    sound: { cylinders: 4, idle: 780, redline: 6300, tone: 0.75, rough: 0.85, volume: 1.05, turbo: 0, pops: 1.0 },
    config: {
        mass: 1300,
        centerOfMassY: -0.7,          // epärealistisen matala painopiste = auto ei kaadu helposti
        chassisHalf: { x: 1.9, y: 0.25, z: 0.8 },

        wheelRadius: 0.42,
        wheelWidth: 0.34,
        wheelX: 1.25,                 // akselien etäisyys keskeltä
        wheelZ: 0.86,                 // renkaiden etäisyys keskeltä sivulle
        wheelY: -0.25,                // jousituksen kiinnityskohta

        suspensionRest: 0.45,         // jousen lepopituus
        suspensionTravel: 0.3,        // suurin joustomatka
        suspensionStiffness: 30,
        suspensionCompression: 3.2,   // vaimennus puristuessa (pienempi = pomppivampi)
        suspensionRelaxation: 3.6,    // vaimennus palautuessa
        maxSuspensionForce: 100000,

        // Renkaiden pito tilanteen mukaan (car.js): rullatessa (ei kaasua eikä jarrua),
        // jarruttaessa ja kaasulla. Viritysosa Rally tyres nostaa kaikkia samassa suhteessa.
        frictionFront: 0.9,             // etupito rullatessa
        frictionRear: 0.75,             // takapito rullatessa
        frictionFrontBrake: 0.95,        // etupito jarruttaessa
        frictionRearBrake: 0.7,        // takapito jarruttaessa
        frictionFrontThrottle: 0.9,     // etupito kaasulla
        frictionRearThrottle: 0.75,     // takapito kaasulla
        frictionHandbrake: 0.35,

        driveFront: 0.1,              // vetävien renkaiden jako: 1 = etuveto, 0 = takaveto
        tractionControl: 0.4,           // luistonesto 0…1 (0 = pois, 1 = puolet pidosta varataan ohjaukselle)
        engineForce: 4600,            // keskimäärin per rengas (koko voima = 4 ×)
        reverseForce: 3200,
        maxSpeed: 26,                 // m/s (~115 km/h)
        maxReverseSpeed: 8,

        brake: 70,
        coastBrake: 1.2,              // hidastuu itsestään kun kaasu ei ole pohjassa
        holdBrake: 40,                // pitää auton paikallaan rinteessä
        handbrake: 50,

        maxSteer: 0.65,               // rad paikallaan
        minSteer: 0.1,                // rad vähintään
        steerFalloff: 25,             // m/s; kääntökulma puolittuu tällä nopeudella
        steerSpeed: 11,

        airLevel: 4000,               // Nm, ilmassa auto oikaisee itseään
        airLevelDamping: 1200,
        airYaw: 0,                 // Nm, ilmassa A/D kääntää autoa
        airPitch: 1500,               // Nm, ilmassa kaasu nostaa keulaa ja jarru laskee (0 = pois)

        // Alusta: soratiellä käytetään yllä olevia pitoarvoja, maastossa näitä kertoimia
        offroadGrip: 0.75,            // pidon kerroin tien ulkopuolella
        offroadDrag: 0.12,            // vierintävastus tien ulkopuolella (1/s): hidastaa ja laskee huippunopeutta
        // Sivuluisun apu (car.js, SLIDE_DEFAULTS). Takaveto ilman luistonestoa: perä lähtee
        // kaasulla helposti, joten takapito pidetään luisussa vahvempana ja se palautuu
        // nopeammin (ei peräkkäisiä heilahduksia), etupyörillä on enemmän pitoa vastaohjaukseen,
        // luistokulma kasvaa pehmeämmin ja kaasu oikaisee luisusta ulos voimakkaammin.
        slide: {
            slipStart: 0.1,           // rad (~6°): tähän asti rengas pitää täysin
            slipFull: 0.5,            // rad (~29°): pito heikkenee loivemmin = luisu ennakoitavampi
            slideGrip: 0.7,           // etupyörät pitävät paremmin: vastaohjaus purree
            slideGripRear: 0.65,      // perä ei karkaa täysin, vaikka kaasu on pohjassa
            yawTolerance: 0.7,        // hieman enemmän luisutteluvaraa kuin muilla
            yawDamping: 6,            // pyörähdyssuoja vähän pehmeämpi, mutta ottaa vielä kiinni
            gripRecovery: 0.1,        // pito palaa nopeammin: ei jälkiheilahdusta toiseen suuntaan
            slideAlign: 0.5,          // auto oikaisee luisusta hieman nopeammin
            slideAlignThrottle: 0.8,  // kaasulla ulos luisusta (takavedon tapa ajaa)
            slideSpeedKeep: 0.99,     // luisu syö vähemmän vauhtia
            // Kääntöapu (car.js): rungolle kääntömomenttia kohti ohjauksen tavoitetta
            turnAssist: 2,            // 1/s: kuinka nopeasti apu vetää kohti tavoitetta (0 = pois)
            turnGrip: 1.4,            // kuinka tiukasti auto voi kääntyä ilman käsijarrua (isompi = tiukemmin)
            turnCoast: 1.2,          // kerroin ilman kaasua ja jarrua (terävämpi kuin kaasulla)
            turnBrake: 1.4,           // kerroin jarruttaessa (jarrutus mutkaan, terävin)
            turnBlend: 0.25,          // s: kertoimen pehmeä siirtymä tilanteesta toiseen
            steerSlipWeight: 0.35,    // osuus ohjauskulmasta etupidon heikkenemisessä (pienempi = vähemmän aliohjausta)
        },
    },
    tune: {
        engine:  { maxSpeed: 28 },                                   // huippunopeus
        gearbox: { engineForce: 5300 },                              // kiihtyvyys
        tyres:   { gripFront: 1.11, gripRear: 1.13, offroadGrip: 0.85 },   // pitokertoimet: 1.0 = kuin ilman viritystä
        brakes:  { brake: 85, handbrake: 65 },
        wing:    { slide: { slideGripRear: 0.75, yawDamping: 7 } },
        weight:  { mass: 1150 },
    },
  },
  {
    id: 'wrc',
    name: 'WRC AWD',
    drive: 'All-wheel drive',
    description: 'Modern rally weapon: fast, agile and controllable.',
    color: '#d8342c',
    // color = keula ja punaiset raidat, body = muu kori, roof = katto
    model: { style: 'wrc', color: '#d8262c', body: '#25272c', roof: '#f1f1ef' },
    stats: { power: 4, grip: 4, agility: 4 },
    // Moottorin ääni: korkeat kierrokset, turbon vihellys ja pamahdukset kaasua nostettaessa
    sound: { cylinders: 4, idle: 1100, redline: 8200, tone: 1, rough: 0.42, volume: 1, turbo: 1, pops: 1 },
    config: {
        mass: 1300,
        centerOfMassY: -0.7,          // epärealistisen matala painopiste = auto ei kaadu helposti
        chassisHalf: { x: 1.9, y: 0.25, z: 0.8 },

        wheelRadius: 0.42,
        wheelWidth: 0.34,
        wheelX: 1.25,                 // akselien etäisyys keskeltä
        wheelZ: 0.86,                 // renkaiden etäisyys keskeltä sivulle
        wheelY: -0.25,                // jousituksen kiinnityskohta

        suspensionRest: 0.45,         // jousen lepopituus
        suspensionTravel: 0.3,        // suurin joustomatka
        suspensionStiffness: 30,
        suspensionCompression: 3.2,   // vaimennus puristuessa (pienempi = pomppivampi)
        suspensionRelaxation: 3.6,    // vaimennus palautuessa
        maxSuspensionForce: 100000,

        // Renkaiden pito tilanteen mukaan (car.js): rullatessa (ei kaasua eikä jarrua),
        // jarruttaessa ja kaasulla. Viritysosa Rally tyres nostaa kaikkia samassa suhteessa.
        frictionFront: 0.85,             // etupito rullatessa
        frictionRear: 0.75,              // takapito rullatessa
        frictionFrontBrake: 0.85,        // etupito jarruttaessa
        frictionRearBrake: 0.75,         // takapito jarruttaessa
        frictionFrontThrottle: 0.85,     // etupito kaasulla
        frictionRearThrottle: 0.75,      // takapito kaasulla
        frictionHandbrake: 0.4,

        driveFront: 0.4,              // vetävien renkaiden jako: 1 = etuveto, 0 = takaveto
        tractionControl: 0.4,           // luistonesto 0…1 (0 = pois, 1 = puolet pidosta varataan ohjaukselle)
        engineForce: 5100,            // keskimäärin per rengas (koko voima = 4 ×)
        reverseForce: 3200,
        maxSpeed: 30,                 // m/s (~115 km/h)
        maxReverseSpeed: 15,

        brake: 70,
        coastBrake: 1.2,              // hidastuu itsestään kun kaasu ei ole pohjassa
        holdBrake: 40,                // pitää auton paikallaan rinteessä
        handbrake: 50,

        maxSteer: 0.58,               // rad paikallaan
        minSteer: 0.1,                // rad vähintään
        steerFalloff: 25,             // m/s; kääntökulma puolittuu tällä nopeudella
        steerSpeed: 10,

        airLevel: 4000,               // Nm, ilmassa auto oikaisee itseään
        airLevelDamping: 1200,
        airYaw: 0,                 // Nm, ilmassa A/D kääntää autoa
        airPitch: 1500,               // Nm, ilmassa kaasu nostaa keulaa ja jarru laskee (0 = pois)

        // Alusta: soratiellä käytetään yllä olevia pitoarvoja, maastossa näitä kertoimia
        offroadGrip: 0.70,            // pidon kerroin tien ulkopuolella
        offroadDrag: 0.12,            // vierintävastus tien ulkopuolella (1/s): hidastaa ja laskee huippunopeutta
        // Sivuluisun apu (car.js, SLIDE_DEFAULTS): puuttuvat arvot tulevat oletuksista
        slide: {
            slipStart: 0.1,           // rad (~6°): tähän asti rengas pitää täysin (0.1)
            slipFull: 0.45,           // rad (~24°): tästä eteenpäin pito on slideGrip (0.42)
            slideGrip: 0.65,          // eturenkaiden sivupito täydessä luisussa (1 = normaali)
            slideGripRear: 0.65,       // takarenkaiden sama (suurempi = vakaampi)
            yawTolerance: 0.75,       // rad/s: sallittu ylimääräinen kiertyminen (luisutteluvara)
            yawDamping: 7,            // 1/s: ylimenevän kiertymisen vaimennus
            gripRecovery: 0.2,        // 1/s: pidon palautuminen luisun jälkeen
            slideAlign: 0.45,          // rad/s: nopeusvektorin kääntyminen kohti keulaa luisussa
            slideAlignThrottle: 0.6,  // kaasun lisävaikutus suuntaukseen
            slideSpeedKeep: 0.985,    // nopeudesta säilyvä osuus suuntauksessa (per radiaani)
            // Kääntöapu (car.js): rungolle kääntömomenttia kohti ohjauksen tavoitetta
            turnAssist: 1.5,            // 1/s: kuinka nopeasti apu vetää kohti tavoitetta (0 = pois)
            turnGrip: 1.5,            // kuinka tiukasti auto voi kääntyä ilman käsijarrua (isompi = tiukemmin)
            turnCoast: 1.25,          // kerroin ilman kaasua ja jarrua (terävämpi kuin kaasulla)
            turnBrake: 1.5,           // kerroin jarruttaessa (jarrutus mutkaan, terävin)
            turnBlend: 0.25,          // s: kertoimen pehmeä siirtymä tilanteesta toiseen
            steerSlipWeight: 0.35,    // osuus ohjauskulmasta etupidon heikkenemisessä (pienempi = vähemmän aliohjausta)
        },
    },
    tune: {
        engine:  { maxSpeed: 32 },                                   // huippunopeus
        gearbox: { engineForce: 5400 },                              // kiihtyvyys
        tyres:   { gripFront: 1.22, gripRear: 1.25, offroadGrip: 0.80 },   // pitokertoimet: 1.0 = kuin ilman viritystä
        brakes:  { brake: 100, handbrake: 65 },
        wing:    { slide: { slideGripRear: 0.75, yawDamping: 9 } },
        weight:  { mass: 1150 },
    },
  },
  {
    // Pelin paras auto: ostetaan rahalla (price), kun requires-auto on avattu (progression.js).
    // Fysiikka on aluksi suora kopio WRC AWD:stä; säädä vapaasti.
    id: 'superwrc',
    name: 'Super WRC',
    drive: 'All-wheel drive',
    description: 'The ultimate rally machine: wild power and huge grip.',
    color: '#ff6a10',   // valikon korostusväri (kori on musta)
    price: 75000,
    requires: 'wrc',
    // body = kori ja katto, stripe = oranssit raidat, color = valkoiset raidat (js/modelSuperWrc.js)
    model: { style: 'superwrc', body: '#585858', stripe: '#ff6a10', color: '#f6f6f2' },
    stats: { power: 5, grip: 5, agility: 4 },
    // Moottorin ääni: korkeat kierrokset, turbon vihellys ja pamahdukset kaasua nostettaessa
    sound: { cylinders: 5, idle: 1200, redline: 9200, tone: 1, rough: 0.42, volume: 1, turbo: 1, pops: 1 },
    config: {
        mass: 1100,
        centerOfMassY: -0.7,          // epärealistisen matala painopiste = auto ei kaadu helposti
        chassisHalf: { x: 1.9, y: 0.25, z: 0.8 },

        wheelRadius: 0.42,
        previewSuspension: 0.34,      // valikon kuvissa renkaat samalla korkeudella kuin ajossa (pienet pyöräaukot)
        wheelWidth: 0.34,
        wheelX: 1.25,                 // akselien etäisyys keskeltä
        wheelZ: 0.86,                 // renkaiden etäisyys keskeltä sivulle
        wheelY: -0.25,                // jousituksen kiinnityskohta

        suspensionRest: 0.45,         // jousen lepopituus
        suspensionTravel: 0.3,        // suurin joustomatka
        suspensionStiffness: 30,
        suspensionCompression: 3.2,   // vaimennus puristuessa (pienempi = pomppivampi)
        suspensionRelaxation: 3.6,    // vaimennus palautuessa
        maxSuspensionForce: 100000,

        // Renkaiden pito tilanteen mukaan (car.js): rullatessa (ei kaasua eikä jarrua),
        // jarruttaessa ja kaasulla. Viritysosa Rally tyres nostaa kaikkia samassa suhteessa.
        frictionFront: 0.85,             // etupito rullatessa
        frictionRear: 0.75,              // takapito rullatessa
        frictionFrontBrake: 0.9,        // etupito jarruttaessa
        frictionRearBrake: 0.75,         // takapito jarruttaessa
        frictionFrontThrottle: 0.85,     // etupito kaasulla
        frictionRearThrottle: 0.75,      // takapito kaasulla
        frictionHandbrake: 0.4,

        driveFront: 0.4,              // vetävien renkaiden jako: 1 = etuveto, 0 = takaveto
        tractionControl: 0.4,           // luistonesto 0…1 (0 = pois, 1 = puolet pidosta varataan ohjaukselle)
        engineForce: 5200,            // keskimäärin per rengas (koko voima = 4 ×)
        reverseForce: 3200,
        maxSpeed: 31,                 // m/s (~115 km/h)
        maxReverseSpeed: 15,

        brake: 70,
        coastBrake: 1.2,              // hidastuu itsestään kun kaasu ei ole pohjassa
        holdBrake: 40,                // pitää auton paikallaan rinteessä
        handbrake: 50,

        maxSteer: 0.58,               // rad paikallaan
        minSteer: 0.1,                // rad vähintään
        steerFalloff: 25,             // m/s; kääntökulma puolittuu tällä nopeudella
        steerSpeed: 10,

        airLevel: 4000,               // Nm, ilmassa auto oikaisee itseään
        airLevelDamping: 1200,
        airYaw: 0,                 // Nm, ilmassa A/D kääntää autoa
        airPitch: 1500,               // Nm, ilmassa kaasu nostaa keulaa ja jarru laskee (0 = pois)

        // Alusta: soratiellä käytetään yllä olevia pitoarvoja, maastossa näitä kertoimia
        offroadGrip: 0.70,            // pidon kerroin tien ulkopuolella
        offroadDrag: 0.12,            // vierintävastus tien ulkopuolella (1/s): hidastaa ja laskee huippunopeutta
        // Sivuluisun apu (car.js, SLIDE_DEFAULTS): puuttuvat arvot tulevat oletuksista
        slide: {
            slipStart: 0.1,           // rad (~6°): tähän asti rengas pitää täysin (0.1)
            slipFull: 0.45,           // rad (~24°): tästä eteenpäin pito on slideGrip (0.42)
            slideGrip: 0.65,          // eturenkaiden sivupito täydessä luisussa (1 = normaali)
            slideGripRear: 0.65,       // takarenkaiden sama (suurempi = vakaampi)
            yawTolerance: 0.75,       // rad/s: sallittu ylimääräinen kiertyminen (luisutteluvara)
            yawDamping: 7,            // 1/s: ylimenevän kiertymisen vaimennus
            gripRecovery: 0.2,        // 1/s: pidon palautuminen luisun jälkeen
            slideAlign: 0.45,          // rad/s: nopeusvektorin kääntyminen kohti keulaa luisussa
            slideAlignThrottle: 0.6,  // kaasun lisävaikutus suuntaukseen
            slideSpeedKeep: 0.985,    // nopeudesta säilyvä osuus suuntauksessa (per radiaani)
            // Kääntöapu (car.js): rungolle kääntömomenttia kohti ohjauksen tavoitetta
            turnAssist: 1.5,            // 1/s: kuinka nopeasti apu vetää kohti tavoitetta (0 = pois)
            turnGrip: 1.5,            // kuinka tiukasti auto voi kääntyä ilman käsijarrua (isompi = tiukemmin)
            turnCoast: 1.25,          // kerroin ilman kaasua ja jarrua (terävämpi kuin kaasulla)
            turnBrake: 1.5,           // kerroin jarruttaessa (jarrutus mutkaan, terävin)
            turnBlend: 0.25,          // s: kertoimen pehmeä siirtymä tilanteesta toiseen
            steerSlipWeight: 0.35,    // osuus ohjauskulmasta etupidon heikkenemisessä (pienempi = vähemmän aliohjausta)
        },
    },
    tune: {
        engine:  { maxSpeed: 33 },                                   // huippunopeus
        gearbox: { engineForce: 5500 },                              // kiihtyvyys
        tyres:   { gripFront: 1.27, gripRear: 1.3, offroadGrip: 0.85 },   // pitokertoimet: 1.0 = kuin ilman viritystä
        brakes:  { brake: 100, handbrake: 65 },
        wing:    { slide: { slideGripRear: 0.75, yawDamping: 9 } },
        weight:  { mass: 950 },
    },
  },
];
