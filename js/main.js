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
import { raceReward, addMoney } from './economy.js';
import { SLIDE_ASSIST } from './car.js';
import { routeKey, loadBest } from './stage.js';
import { showResultsView } from './resultsView.js';
import { getProgress, newUnlocks } from './progression.js';
import { starsFor, hasTrophy } from './stars.js';

// Kehityskäyttöön: /results tai ?results näyttää kaikkien etappien ja autojen parhaat ajat
// (resultsView.js) eikä peliä käynnistetä lainkaan.
if (/\/results\/?$/.test(location.pathname) || new URLSearchParams(location.search).has('results')) {
  showResultsView();
  await new Promise(() => {});   // pysäytetään moduulin suoritus tähän
}

const gauges = new Gauges();   // nopeus- ja kierroslukumittari (gauges.js)
const minimap = new Minimap();   // reittikartta oikeassa alakulmassa (minimap.js)

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

// --- Latausruutu ---------------------------------------------------------------
const loader = document.getElementById('loader');
const loaderImg = document.getElementById('loader-image');
const loaderText = document.getElementById('loader-text');
const loaderTip = document.getElementById('loader-tip');
const LOADING_IMAGES = ['images/loading-screen.webp', 'images/loading-screen2.webp'];
const TIPS = [
  'Tip: Space pulls the handbrake. Use it to swing the car around hairpins.',
  'Tip: Lost in the woods? T puts you back on the road.',
  'Tip: Press M to see the whole stage on the map.',
  'Tip: Rear-wheel drive loves to slide. Feather the throttle out of corners.',
  'Tip: Off the road the car loses grip and speed. Stay on the gravel.',
  'Tip: In the Bahamas, keep out of the sea. It ends your run.',
  'Tip: Every car keeps its own best time on every stage.',
];
let tipIndex = Math.floor(Math.random() * TIPS.length);

/** Näyttää latausruudun. Italian etapeilla käytetään Toscana-kuvaa, muuten vuorotellen. */
function showLoader(text, track = null) {
  let img = LOADING_IMAGES[0];
  if (track) img = track.country === 'Italy' ? LOADING_IMAGES[1]
    : track.country === 'Finland' ? LOADING_IMAGES[0]
    : LOADING_IMAGES[TRACKS.indexOf(track) % 2];
  if (!loaderImg.src.endsWith(img)) loaderImg.src = img;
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

const menu = new Menu({
  onGraphics: applyGraphics,
  async onStart(trackIdx, carIdx) {
    const c = session?.choice;
    // Rakennetaan alusta, jos rata tai auto vaihtui tai kehittäjän paneelin poistamat puut palautetaan
    if (!c || c.track !== trackIdx || c.car !== carIdx || c.upgrades !== upgradeSignature(CARS[carIdx].id)
      || perf.needsRebuild(session)) {
      // Näytetään latausruutu ennen raskasta rakennusta
      const t = TRACKS[trackIdx];
      loading = true;   // pelisilmukka ei aja eikä piirrä vanhaa tilannetta latauksen aikana
      audio.setLoading(true);
      showLoader(`Loading ${t.country} · ${t.name}…`, t);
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
  if (!loading && !menu.isOpen && !pause.isOpen && !results.isOpen) input.menuRequested = true;
});

// Taukovalikko (Esc ajon aikana): jatka, aloita alusta tai päävalikkoon
const pause = new PauseMenu({
  resume() { closePause(); },
  restart() { session.restart(); audio.resetSounds(); closePause(); },
  menu() { pause.close(); openMenu(); },
});

// Tulosikkuna maaliin tulon jälkeen (näytetään pienen viiveen jälkeen, kun auto jarruttaa)
const RESULTS_DELAY = 1.3;   // s
let resultsWait = 0;
let progressBefore = getProgress();   // eteneminen ennen ajoa: uudet avaukset tulosikkunaan
addEventListener('progress-changed', () => { progressBefore = getProgress(); });
const results = new ResultsMenu({
  retry() { results.close(); session.restart(); audio.resetSounds(); input.clearEvents(); },
  menu() { results.close(); openMenu(); },
});

function openPause() {
  if (session.mapView.active) session.mapView.toggle();   // kartta kiinni (ääni jää tauolle)
  touch.releaseAll();
  input.releaseAll();
  audio.setPaused(true);
  pause.open();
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
  } else {
    audio.setPaused(false);
    input.clearEvents();
    last = performance.now();
  }
}

function closePause() {
  pause.close();
  audio.setPaused(false);
  input.clearEvents();
  last = performance.now();
}

/** Päävalikkoon ajon jälkeen: suoraan etapin valintaan (auto pysyy valittuna). */
function openMenu() {
  if (session.mapView.active) session.mapView.toggle();
  touch.releaseAll();
  audio.setPaused(true);
  // Taustalle sama maisema kuin pelin alussa: auto lähtöviivalle ja kamera kiertää sitä
  // (Low-grafiikalla tausta on tyhjä, katso pelisilmukka)
  session.restart();
  menuBlank = false;
  canvasCleared = false;
  menu.open({ current: session.choice, step: 'stage' });
}

function closeMenu() {
  menuBlank = false;
  menu.close();
  audio.setPaused(false);
  input.clearEvents();
  last = performance.now();
}

// Koeajo karttaeditorista: ?track=FIN1 aloittaa suoraan ajon sillä radalla (valittu auto)
const testIdx = TRACKS.findIndex((t) => t.id === new URLSearchParams(location.search).get('track'));
if (testIdx >= 0) menu.selectTrack(testIdx);

// Uusi pelaaja (ei koskaan käynnistänyt peliä eikä yhtään aikaa): suoraan FIN1:n lähtöön
// FWD-autolla; seuraavilla kerroilla peli alkaa valikosta
const FIRST_RUN_KEY = 'nlr-launched';
let firstRun = false;
try {
  firstRun = !localStorage.getItem(FIRST_RUN_KEY) && getProgress().total === 0 && testIdx < 0;
  localStorage.setItem(FIRST_RUN_KEY, '1');
} catch { /* ei tallennusta */ }
if (firstRun) {
  menu.selectTrack(0);
  menu.car = 0;
}

// Ensimmäinen näkymä: viimeksi valittu rata ja auto valikon taustalla
loaderText.textContent = `Loading ${TRACKS[menu.track].country} · ${TRACKS[menu.track].name}…`;
loaderTip.textContent = TIPS[tipIndex++ % TIPS.length];
await Promise.all([loaderReady(), loadTrackHeightmap(TRACKS[menu.track])]);
buildSession(menu.track, menu.car);
if (testIdx >= 0 || firstRun) closeMenu();
else menu.open();
hideLoader();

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
let last = performance.now();

renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (!session || loading) return;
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
  } else if (pause.isOpen) {
    input.clearEvents();          // peli seisoo: vain kuva piirretään
  } else {
    if (results.isOpen) input.clearEvents();   // auto jarruttaa pysähdyksiin tulosikkunan takana
    if (input.consumeMenu()) openPause();
    else if (input.consumeMap() && !results.isOpen) toggleMap();
    if (pause.isOpen || session.mapView.active) {
      input.clearEvents();        // kartta auki: peli seisoo, vain kuva piirretään
    } else {
      session.drive(dt, input);
      audio.update(dt, session.car, session.controls(input), session.drowned);
      // Maaliin tultua tulosikkuna aukeaa hetken päästä
      const stage = session.stage;
      if (stage.state === 'finished' && stage.result && !results.isOpen) {
        resultsWait += dt;
        if (resultsWait >= RESULTS_DELAY) {
          const c = session.choice;
          // Paras aika ennen tätä ajoa millä tahansa autolla (tähdet ovat autosta riippumattomia)
          let prevBestAny = null;
          CARS.forEach((car, ci) => {
            const t = ci === c.car ? stage.result.prevBest : loadBest(routeKey(session.road, car.id));
            if (t && (prevBestAny === null || t < prevBestAny)) prevBestAny = t;
          });
          // Mitä tämä ajo avasi (maat, autot, etapit; progression.js)
          const progressNow = getProgress();
          const unlocked = newUnlocks(progressBefore, progressNow);
          progressBefore = progressNow;
          // Palkkio (economy.js): ajosta ja etapin uusista tähdistä
          const track = TRACKS[c.track];
          const newTrophy = hasTrophy(track.id, stage.result.time) && !hasTrophy(track.id, prevBestAny);
          const reward = raceReward(track, CARS[c.car].id, starsFor(track.id, stage.result.time), starsFor(track.id, prevBestAny), newTrophy);
          addMoney(reward.total);
          results.show(stage.result, track, CARS[c.car], prevBestAny, unlocked, reward);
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
  get session() { return session; },
  get car() { return session.car; },
  get road() { return session.road; },
  get stage() { return session.stage; },
};
