import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Input } from './input.js';
import { Menu } from './menu.js';
import { PauseMenu, ResultsMenu } from './pauseMenu.js';
import { Gauges } from './gauges.js';
import { Minimap } from './minimap.js';
import { loadTrackHeightmap } from './terrainData.js';
import { TouchControls } from './touchControls.js';
import { GameAudio } from './audio.js';
import { RaceSession } from './session.js';
import { TRACKS } from './tracks.js';
import { CARS } from './cars.js';
import { PostFX } from './postfx.js';
import { GRAPHICS, graphicsPreset } from './settings.js';
import { PerfHud } from './perfHud.js';
import { applyUpgrades, upgradeSignature } from './upgrades.js';
import { raceReward, addMoney, adRaceExtra } from './economy.js';
import { ads, ADS_CONFIG } from './ads.js';
import { crazygames } from './crazygames.js';
import { startGame, levelStart, levelFinish, levelQuit } from './analytics-artedos.js';   // vanha analytics.js ei käytössä
import { DevCamera } from './devCamera.js';
import { initVideoMode } from './videoMode.js';
import { SLIDE_ASSIST } from './car.js';
import { routeKey, loadBest } from './stage.js';
import { showResultsView } from './resultsView.js';
import { getProgress, newUnlocks, bestAnyCar } from './progression.js';
import { starsFor, hasTrophy } from './stars.js';

// Kehityskäyttöön: /results tai ?results näyttää kaikkien etappien ja autojen parhaat ajat
// (resultsView.js) eikä peliä käynnistetä lainkaan.
if (/\/results\/?$/.test(location.pathname) || new URLSearchParams(location.search).has('results')) {
  showResultsView();
  await new Promise(() => {});   // pysäytetään moduulin suoritus tähän
}

startGame();   // analytiikka: start-game heti, ennen ratojen latausta (analytics-artedos.js)
crazygames.loading(true);   // CrazyGames: pelin lataus alkaa (crazygames.js)

const gauges = new Gauges();   // nopeus- ja kierroslukumittari (gauges.js)
const minimap = new Minimap();   // reittikartta oikeassa alakulmassa (minimap.js)

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

// --- Latausruutu ---------------------------------------------------------------
const loader = document.getElementById('loader');
const loaderImg = document.getElementById('loader-image');
const loaderText = document.getElementById('loader-text');
const loaderTip = document.getElementById('loader-tip');
const TIPS = [
  'Tip: Space pulls the handbrake. Use it to swing the car around hairpins.',
  'Tip: Missed the route? Press B or tap the button on the warning to get back on track.',
  'Tip: Stars unlock new countries and cars. Beat the clock to earn up to three per stage.',
  'Tip: Rear-wheel drive loves to slide. Feather the throttle out of corners.',
  'Tip: Off the road the car loses grip and speed. Stay on the gravel.',
  'Tip: In the Bahamas, keep out of the sea. It ends your run.',
  'Tip: Spend your prize money on upgrades. A better engine and tyres make every stage faster.',
];
let tipIndex = Math.floor(Math.random() * TIPS.length);

/** Näyttää latausruudun (sama kuva kaikilla etapeilla). */
function showLoader(text) {
  loaderText.textContent = text;
  loaderTip.textContent = TIPS[tipIndex++ % TIPS.length];
  loader.classList.remove('hide', 'error');
  loader.hidden = false;
}

function hideLoader() {
  loader.classList.add('hide');
}

/** Odottaa kuvan latautumista (enintään hetken), jotta se ehtii ruudulle ennen raskasta rakennusta. */
async function loaderReady() {
  await Promise.race([loaderImg.decode().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
  await nextFrame();
  await nextFrame();
}

function showError(err) {
  console.error(err);
  loader.hidden = false;
  loader.classList.remove('hide');
  loader.classList.add('error');
  loaderText.textContent = 'Game error:\n' + (err?.message ?? err);
  loaderTip.textContent = '';
}
addEventListener('error', (e) => showError(e.error ?? e.message));
addEventListener('unhandledrejection', (e) => showError(e.reason));

await RAPIER.init();

// --- Renderöinti -------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: GRAPHICS.antialias });   // settings.js (vaatii uudelleenkäynnistyksen)
renderer.setPixelRatio(Math.min(devicePixelRatio, GRAPHICS.pixelRatio));   // settings.js
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;   // valotus radan tunnelman mukaan (atmosphere.js)
document.body.appendChild(renderer.domElement);
const postfx = new PostFX(renderer);                   // bloom ja vinjetti (postfx.js), ?fx=0 = pois
const perf = new PerfHud(renderer, postfx);            // suorituskykymittarit: E-näppäin tai ?perf

const input = new Input();
const touch = new TouchControls(input);   // kosketusohjaimet puhelimille (näkyvät vain kosketuslaitteilla)
const audio = new GameAudio();            // syntetisoidut äänet (käynnistyvät ensimmäisestä painalluksesta)
let session = null;
let loading = false;   // radan lataus käynnissä (onStart): pelisilmukka seisoo
let menuBlank = false; // ajosta päävalikkoon palattu: canvas tyhjä, edellistä ajoa ei piirretä
let canvasCleared = false;   // valikon tyhjä tausta jo tyhjennetty

/** Tyhjentää canvasin mustaksi (ei jätä edellistä peliruutua näkyviin). */
function clearCanvas() {
  const prev = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  renderer.setRenderTarget(null);
  renderer.setClearColor(0x000000, 1);
  renderer.clear(true, true, true);
  renderer.setClearColor(prev, prevAlpha);
}

/** Purkaa vanhan session ja rakentaa uuden (rata + auto). */
function buildSession(trackIdx, carIdx) {
  session?.dispose();
  session = null;
  const carDef = applyUpgrades(CARS[carIdx]);   // viritysosat (upgrades.js)
  session = new RaceSession(RAPIER, TRACKS[trackIdx], carDef);
  session.choice = { track: trackIdx, car: carIdx, upgrades: upgradeSignature(CARS[carIdx].id) };
  session.onImpact = (strength, material) => audio.impact(strength, material);
  session.stage.onCount = (n) => audio.countBeep(n === 0);   // lähtölaskennan piippaukset
  audio.setCar(carDef, TRACKS[trackIdx].theme);
  gauges.setCar(carDef, audio.profile.redline);
  minimap.setRoad(session.road, session.stage.startS, session.stage.finishS);
  postfx.configure(session.atmo);
}

/** Ottaa valikossa valitun grafiikkatason käyttöön heti (settings.js). */
function applyGraphics() {
  perf.setPixelRatio(Math.min(devicePixelRatio, GRAPHICS.pixelRatio));
  if (new URLSearchParams(location.search).get('fx') == null) perf.setPostFx(GRAPHICS.postFx);
  perf.setBloom(GRAPHICS.bloom && (postfx.bloom?.strength ?? 1) > 0);
  perf.setShadows(GRAPHICS.shadows);
  if (session) {
    session.setRoadside(GRAPHICS.roadside);
    session.sky.setClouds(GRAPHICS.clouds);
    const visibility = Number.isFinite(GRAPHICS.fogVisibility) ? GRAPHICS.fogVisibility : session.atmo.fog.visibility;
    session.setFogVisibility(visibility);
    session.setDrawDistance(Number.isFinite(GRAPHICS.drawDistance) ? GRAPHICS.drawDistance : visibility * 1.25);
  }
}

// Tune car: osan asennuksen ääni (upgradeView.js)
addEventListener('part-installed', () => audio.partInstalled());

// --- Mainokset (ads.js) ------------------------------------------------------------
// Mainoksen ajaksi peli seisoo (pelisilmukka: ads.active), näppäimet vapautetaan ja äänet
// mykistetään vasta, kun mainos oikeasti alkaa.
ads.addEventListener('ad-started', () => {
  audio.setAdMuted(true);
  touch.releaseAll();
  input.releaseAll();
});
ads.addEventListener('ad-ended', () => audio.setAdMuted(false));
ads.addEventListener('ad-done', () => {
  input.releaseAll();
  input.clearEvents();
  last = performance.now();
});
/** Paras aika ennen tätä ajoa millä tahansa autolla (tähdet ja pokaali ovat autosta riippumattomia). */
function bestBefore(stage) {
  const c = session.choice;
  let best = null;
  CARS.forEach((car, ci) => {
    const t = ci === c.car ? stage.result.prevBest : loadBest(routeKey(session.road, car.id));
    if (t && (best === null || t < best)) best = t;
  });
  return best;
}

// Analytiikka (analytics-artedos.js): ajon alku lähtölaskennan päättyessä, maali heti maalissa,
// epäonnistuminen (esim. veteen) heti
let watchedSession = null, watchedState = null, runTime = 0;
function watchStage() {
  const st = session.stage.state;
  if (session !== watchedSession) { watchedSession = session; watchedState = null; }
  if (st === 'running') runTime = session.stage.time;   // viimeisin ajoaika (R-näppäimen uusinta)
  if (st === watchedState) return;
  const prev = watchedState;
  watchedState = st;
  const c = session.choice, t = TRACKS[c.track], track = t.id, car = CARS[c.car].id;
  // Ajo aloitettiin alusta kesken (R-näppäin ajon aikana): quit-level ennen uutta start-leveliä
  if (prev === 'running' && st === 'countdown') levelQuit(runTime, 'restart');
  if (st === 'running' && prev !== 'running') levelStart(c.track, c.car);
  if (st === 'failed') levelQuit(session.stage.time, 'failed');
  if (st === 'finished' && session.stage.result) {
    const time = session.stage.result.time, prevBest = bestBefore(session.stage);
    const stars = starsFor(track, time);
    const newTrophy = hasTrophy(track, time) && !hasTrophy(track, prevBest);
    // Sama palkkio kuin tulosikkunassa (ilman mainostuplausta)
    const coins = raceReward(t, car, stars, starsFor(track, prevBest), newTrophy).total;
    levelFinish({ time, stars, coins });
  }
}

/** CrazyGames: kokonaisedistyminen = kerätyt tähdet / kaikki tähdet (%). */
function reportProgress() {
  crazygames.reportProgress((100 * getProgress().total) / (TRACKS.length * 3));
}
crazygames.ready.then(reportProgress);   // käynnistyksessä aiempi edistyminen

// Sivu suljetaan kesken ajon: quit-level (sendBeacon ehtii lähteä vielä sivun sulkeutuessa)
addEventListener('pagehide', () => levelQuit(session?.stage.time, 'page-closed'));

let racesFinished = 0;      // tässä sessiossa maaliin ajetut kisat
let racesSinceAd = 0;       // maaliin ajetut kisat edellisen välimainospyynnön jälkeen
/** Välimainos kisojen välissä: vasta muutaman kisan jälkeen ja vain, jos kisa ajettiin välissä. */
async function betweenRaces() {
  if (racesFinished < ADS_CONFIG.midgameMinRaces || racesSinceAd === 0) return;
  racesSinceAd = 0;
  await ads.midgame();   // CrazyGames rajoittaa tiheyden itse (enintään 1 / 3 min)
}
// Tulosikkunan banneri: ei saa peittää tulosikkunaa eikä mittaristoa, karttaa tai muuta käyttöliittymää
const RESULTS_BANNER = {
  anchor: '#results .results-panel',
  blockers: ['#results .results-panel', '#gauges', '#minimap', '#timer', '#progress', '#pause-btn', '#touch button', '#touch .touch-pad', '#message'],
};

const menu = new Menu({
  onGraphics: applyGraphics,
  async onStart(trackIdx, carIdx) {
    levelQuit(session?.stage.time, 'menu');   // kesken jäänyt ajo (jos sellainen on)
    await betweenRaces();   // välimainos ennen seuraavaa kisaa (ei ensimmäisellä kerralla)
    const c = session?.choice;
    // Rakennetaan alusta, jos rata tai auto vaihtui tai kehittäjän paneelin poistamat puut palautetaan
    if (!c || c.track !== trackIdx || c.car !== carIdx || c.upgrades !== upgradeSignature(CARS[carIdx].id)
      || perf.needsRebuild(session)) {
      // Näytetään latausruutu ennen raskasta rakennusta
      const t = TRACKS[trackIdx];
      loading = true;   // pelisilmukka ei aja eikä piirrä vanhaa tilannetta latauksen aikana
      audio.setLoading(true);
      crazygames.loading(true);
      showLoader(`Loading ${t.country} · ${t.name}…`);
      await Promise.all([loaderReady(), loadTrackHeightmap(t)]);
      buildSession(trackIdx, carIdx);
      audio.resetSounds();
      menu.close();
      // Uusi näkymä piirretään (ja shaderit käännetään) vielä latausruudun alla, jotta ruutu ei
      // häivy edelliseen kuvaan, joka canvasissa vielä on
      for (let i = 0; i < 3; i++) {
        session.render(postfx, 1 / 60);
        await nextFrame();
      }
      loading = false;
      hideLoader();
      crazygames.loading(false);
    } else {
      session.restart();
      audio.resetSounds();
    }
    closeMenu();
  },
});

// Hiirellä klikattava taukonappi (tietokone; kosketuslaitteilla oma nappi touchControls.js:ssä)
const pauseBtn = document.getElementById('pause-btn');
pauseBtn.addEventListener('click', () => {
  pauseBtn.blur();   // välilyönti tai Enter ei paina nappia uudelleen
  if (!loading && !ads.active && !menu.isOpen && !pause.isOpen && !results.isOpen) input.menuRequested = true;
});

// Taukovalikko (Esc ajon aikana): jatka, aloita alusta tai päävalikkoon
const pause = new PauseMenu({
  resume() { closePause(); },
  restart() { levelQuit(session.stage.time, 'restart'); session.restart(); audio.resetSounds(); closePause(); },   // ei mainosta (navigointia)
  menu() { levelQuit(session.stage.time, 'menu'); pause.close(); openMenu(); },
});

// Tulosikkuna maaliin tulon jälkeen (näytetään pienen viiveen jälkeen, kun auto jarruttaa)
const RESULTS_DELAY = 1.3;   // s
let resultsWait = 0;
let progressBefore = getProgress();   // eteneminen ennen ajoa: uudet avaukset tulosikkunaan
addEventListener('progress-changed', () => { progressBefore = getProgress(); });
let lastReward = null;   // tulosikkunan palkkio (tuplausmainosta varten)
const results = new ResultsMenu({
  async retry() {
    closeResults();
    await betweenRaces();   // välimainos kisojen välissä
    session.restart();
    audio.resetSounds();
    input.clearEvents();
    crazygames.setGameplay(true);
  },
  menu() { closeResults(); openMenu(); },
  // Palkintomainos: ajopalkkio kaksinkertaiseksi (economy.js AD_REWARDS)
  async double() {
    const ok = await ads.rewarded();
    if (ok && lastReward) addMoney(adRaceExtra(lastReward));
    return ok;
  },
});
function closeResults() {
  results.close();
  ads.hideBanner('results');
}

function openPause() {
  if (session.mapView.active) session.mapView.toggle();   // kartta kiinni (ääni jää tauolle)
  touch.releaseAll();
  input.releaseAll();
  audio.setPaused(true);
  pause.open();
  crazygames.setGameplay(false);
}

/** Kartta (M) auki tai kiinni. Kartan ollessa auki peli seisoo kuten taukovalikossa. */
function toggleMap() {
  const map = session.mapView;
  map.toggle();
  if (map.active) {
    map.update(session.car);   // auton nuoli oikeaan kohtaan
    touch.releaseAll();
    input.releaseAll();
    audio.setPaused(true);
    crazygames.setGameplay(false);
  } else {
    audio.setPaused(false);
    input.clearEvents();
    last = performance.now();
    crazygames.setGameplay(true);
  }
}

function closePause() {
  pause.close();
  audio.setPaused(devcam.active);   // vapaa kamera päällä: peli pysyy jäädytettynä
  input.clearEvents();
  last = performance.now();
  crazygames.setGameplay(true);
}

/** Päävalikkoon ajon jälkeen: suoraan etapin valintaan (auto pysyy valittuna). */
function openMenu() {
  if (devcam.active) devcam.toggle();   // vapaa kamera pois valikkoon mennessä
  if (session.mapView.active) session.mapView.toggle();
  touch.releaseAll();
  audio.setPaused(true);
  // Taustalle sama maisema kuin pelin alussa: auto lähtöviivalle ja kamera kiertää sitä
  // (Low-grafiikalla tausta on tyhjä, katso pelisilmukka)
  session.restart();
  menuBlank = false;
  canvasCleared = false;
  menu.open({ current: session.choice, step: 'stage' });
  crazygames.setGameplay(false);
}

function closeMenu() {
  menuBlank = false;
  menu.close();
  audio.setPaused(false);
  input.clearEvents();
  last = performance.now();
  crazygames.setGameplay(true);   // CrazyGames: ajo alkaa
}

// Koeajo karttaeditorista: ?track=FIN1 aloittaa suoraan ajon sillä radalla (valittu auto)
const testIdx = TRACKS.findIndex((t) => t.id === new URLSearchParams(location.search).get('track'));
if (testIdx >= 0) menu.selectTrack(testIdx);

// FIN1:llä ei vielä aikaa millään autolla (uusi pelaaja): peli alkaa suoraan FIN1:n lähdöstä
// FWD-autolla; kun FIN1 on ajettu maaliin, peli alkaa valikosta
const FIN1 = TRACKS.findIndex((t) => t.id === 'FIN1');
const firstRun = testIdx < 0 && FIN1 >= 0 && !bestAnyCar(FIN1);
if (firstRun) {
  menu.selectTrack(FIN1);
  menu.car = 0;
}

// Ensimmäinen näkymä: viimeksi valittu rata ja auto valikon taustalla
loaderText.textContent = `Loading ${TRACKS[menu.track].country} · ${TRACKS[menu.track].name}…`;
loaderTip.textContent = TIPS[tipIndex++ % TIPS.length];
await Promise.all([loaderReady(), loadTrackHeightmap(TRACKS[menu.track])]);
buildSession(menu.track, menu.car);
if (testIdx >= 0 || firstRun) closeMenu();
else { menu.open({ step: 'stage' }); crazygames.setGameplay(false); }   // käynnistys etapin valintaan
hideLoader();
crazygames.loading(false);

// Äänet päälle/pois: valikon nappi ja V-näppäin
const soundBtn = document.getElementById('menu-sound');
function updateSoundButton(muted = audio.muted) {
  soundBtn.classList.toggle('off', muted);
  soundBtn.querySelector('span').textContent = muted ? 'Sound off' : 'Sound on';
}
soundBtn.addEventListener('click', () => updateSoundButton(audio.toggleMuted()));
updateSoundButton();
// Valikkomusiikki päälle/pois (pelin äänet pysyvät)
const musicBtn = document.getElementById('menu-music');
function updateMusicButton(on = audio.musicEnabled) {
  musicBtn.classList.toggle('off', !on);
  musicBtn.querySelector('span').textContent = on ? 'Music on' : 'Music off';
}
musicBtn.addEventListener('click', () => updateMusicButton(audio.toggleMusic()));
updateMusicButton();

// --- Pelisilmukka -------------------------------------------------------------
let video = null;   // videotila (videoMode.js), asetetaan alempana
// Kehittäjän vapaa kamera (C): peli jäätyy, HUD pois, kameraa liikutetaan WASD + hiiri + rulla
const devcam = new DevCamera({
  renderer, input,
  getSession: () => session,
  canToggle: () => !!session && !loading && !menu.isOpen && !results.isOpen && !video?.active,
  // Vapaan kameran ajaksi peli jäädytetään: äänet tauolle, takaisin tultaessa näppäimet nollataan
  onToggle(active) {
    audio.setPaused(active || pause.isOpen);
    touch.releaseAll();
    input.releaseAll();
    input.clearEvents();
    last = performance.now();
  },
});
let last = performance.now();

renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (!session || loading) return;
  // Videotila: ohjaajan uusinta piirtää itse (videoMode.js), peli ei aja
  if (video?.active) { video.frame(dt); return; }
  perf.begin();
  if (input.consumeSound()) updateSoundButton(audio.toggleMuted());

  const updateStart = performance.now();
  session.perf.physics = 0;
  session.perf.steps = 0;
  // Päävalikon taustamaisema: ei ajon jälkeen (menuBlank) eikä Low-grafiikalla
  const menuScenery = menu.isOpen && !menuBlank && graphicsPreset !== 'low';
  if (menu.isOpen && !menuScenery && !canvasCleared) { clearCanvas(); canvasCleared = true; }
  if (menu.isOpen) {
    input.clearEvents();
    if (menuScenery) session.idle(dt);
  } else if (pause.isOpen || ads.active) {
    input.clearEvents();          // peli seisoo (tauko tai mainos): vain kuva piirretään
  } else {
    if (results.isOpen) input.clearEvents();   // auto jarruttaa pysähdyksiin tulosikkunan takana
    if (input.consumeMenu()) openPause();
    else if (input.consumeMap() && !results.isOpen) toggleMap();
    if (pause.isOpen || session.mapView.active || devcam.active) {
      input.clearEvents();        // tauko, kartta tai vapaa kamera: peli seisoo, vain kuva piirretään
    } else {
      session.drive(dt, input);
      watchStage();   // analytiikka: ajon alku ja maaliintulo
      audio.update(dt, session.car, session.controls(input), session.drowned);
      // Maaliin tultua tulosikkuna aukeaa hetken päästä
      const stage = session.stage;
      if (stage.state === 'finished' && stage.result && !results.isOpen) {
        resultsWait += dt;
        if (resultsWait >= RESULTS_DELAY) {
          const c = session.choice;
          const prevBestAny = bestBefore(stage);
          // Mitä tämä ajo avasi (maat, autot, etapit; progression.js)
          const progressNow = getProgress();
          const unlocked = newUnlocks(progressBefore, progressNow);
          progressBefore = progressNow;
          // Palkkio (economy.js): ajosta ja etapin uusista tähdistä
          const track = TRACKS[c.track];
          const newTrophy = hasTrophy(track.id, stage.result.time) && !hasTrophy(track.id, prevBestAny);
          const reward = raceReward(track, CARS[c.car].id, starsFor(track.id, stage.result.time), starsFor(track.id, prevBestAny), newTrophy);
          addMoney(reward.total);
          lastReward = reward;
          results.show(stage.result, track, CARS[c.car], prevBestAny, unlocked, reward);
          // Mainokset: kisa ajettu (välimainos seuraavan kisan alussa), banneri tulosikkunaan
          // tulon animaation jälkeen, juhlaefekti pokaalista tai ensimmäisistä täysistä tähdistä
          racesFinished++;
          racesSinceAd++;
          crazygames.setGameplay(false);
          setTimeout(() => { if (results.isOpen) ads.showBanner('results', RESULTS_BANNER); }, 900);
          if (newTrophy || (reward.stars === 3 && starsFor(track.id, prevBestAny) < 3)) crazygames.happytime();
          reportProgress();
          stage.result = null;   // näytetään kerran
          touch.releaseAll();
        }
      } else resultsWait = 0;
    }
  }

  if (!menu.isOpen) {
    gauges.update(session.car, audio);
    minimap.update(session.car);
  }
  devcam.update(dt, session.camera);   // kehittäjän vapaa kamera (C), jos päällä
  perf.beforeRender(session);   // törmäysmuotojen viivat (jos näkyvissä)
  const renderStart = performance.now();
  if (!menu.isOpen || menuScenery) {
    session.render(postfx, dt);
    canvasCleared = false;
  }   // muuten tyhjä canvas pysyy tyhjänä
  const renderEnd = performance.now();
  perf.end(session, {
    update: renderStart - updateStart - session.perf.physics,
    physics: session.perf.physics,
    steps: session.perf.steps,
    render: renderEnd - renderStart,
  });
});

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  postfx.setSize(innerWidth, innerHeight);
  session?.resize();
});

// Kehitystä ja testausta varten selaimen konsolista: window.game
window.game = {
  THREE, RAPIER, renderer, postfx, perf, slideAssist: SLIDE_ASSIST, input, menu, pause, results, touch, audio,
  ads,   // mainokset (ads.js)
  crazygames,   // CrazyGames-alustan tilatiedot (crazygames.js)
  get session() { return session; },
  get car() { return session.car; },
  get road() { return session.road; },
  get stage() { return session.stage; },
};

// Videotila esittelyvideon kuvaamiseen (?video=1): ajon tallennus, uusinta ja MP4-vienti
video = new URLSearchParams(location.search).has('video') ? initVideoMode(window.game) : null;
window.game.video = video;
