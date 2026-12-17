// Yksi ajokerta valitulla radalla ja autolla: oma 3D-näkymä, fysiikkamaailma,
// maasto, tie, auto, ajanotto ja efektit. Radan tai auton vaihtuessa vanha
// sessio puretaan (dispose) ja tilalle rakennetaan uusi.

import * as THREE from 'three';
import { buildHeightfield, gridFromHeightmap } from './heightmap.js';
import { heightmapSampler } from './terrainData.js';
import { mulberry32 } from './noise.js';
import { THEMES } from './themes.js';
import { buildRoad } from './road.js';
import { createRoadMesh, nearestRoadSample } from './roadMesh.js';
import { createTerrain } from './terrain.js';
import { Car, IMPACT_THRESHOLD } from './car.js';
import { ChaseCamera } from './camera.js';
import { MapView } from './mapView.js';
import { DustSystem } from './dust.js';
import { Stage } from './stage.js';
import { resolveAtmosphere, fogDensity, Sky, applyFogGlow } from './atmosphere.js';
import { buildRoadside } from './roadside.js';
import { mergeStatic } from './staticBatch.js';
import { GRAPHICS } from './settings.js';
import { useLambertMaterials } from './lowMaterials.js';

export const STEP = 1 / 60;
/**
 * Pelin ajan kerroin: 1 = normaali, 0.9 = kaikki fysiikka 90 % nopeudella, 1.1 = 10 % nopeammin.
 * Fysiikka-askel pysyy samana (STEP), vain askelia otetaan sekunnissa vähemmän tai enemmän,
 * joten auto käyttäytyy täsmälleen samoin. Etapin aika kulkee pelin ajassa. Pöly ja hiukkaset
 * seuraavat kerrointa, kamera ja äänet eivät. Kehittäjän paneelista (E) arvoa voi säätää lennossa.
 */
export const TIME_SCALE = 0.86;
export const timeControl = { scale: TIME_SCALE };   // nykyinen kerroin (paneeli muuttaa tätä)
const DROWN_DEPTH = 0.55;   // m: tätä syvemmässä vedessä auto hyytyy
const STALLED = { forward: false, back: false, left: false, right: false, handbrake: true };
// Maaliin tulon jälkeen: ohjaimet pois käytöstä ja jarru päällä
const FINISHED = { forward: false, back: false, left: false, right: false, handbrake: false, brake: true, steer: null };
const SPLASH = new THREE.Color('#e9f7f8');

/** Meri: läpikuultava vesitaso ja sen alle tumma syvyys (teema: sea = { level, color, deep, opacity }). */
function createWater(scene, size, sea) {
  const make = (y, color, opacity) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(size * 3, size * 3).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color, roughness: 0.3, metalness: 0.05, flatShading: true,
        transparent: opacity < 1, opacity, depthWrite: opacity >= 1,
      }),
    );
    mesh.position.y = y;
    scene.add(mesh);
    return mesh;
  };
  const opacity = sea.opacity ?? 0.72;
  if (GRAPHICS.opaqueWater) {
    // Low-taso: yksi läpinäkymätön pinta, jonka väri on valmiiksi sekoitettu syvyyden kanssa
    // (läpikuultava pinta piirtäisi samat pikselit kahteen kertaan)
    return make(sea.level, new THREE.Color(sea.deep).lerp(new THREE.Color(sea.color), opacity), 1);
  }
  make(sea.level - 30, sea.deep, 1);
  return make(sea.level, sea.color, opacity);
}
const SUN_DISTANCE = 160;   // m: varjokameran etäisyys autosta auringon suuntaan

// --- Varjot (High-taso, settings.js shadows) ------------------------------------------------
// Varjot piirretään auringon suuntaiseen SHADOW_SIZE × SHADOW_SIZE -alueeseen. Alue siirretään
// kameran katsomaan suuntaan auton eteen (auton taakse ei juuri näe), ja sen reunoilla varjo
// häipyy pois, ettei varjojen rajaa näe terävänä viivana.
const SHADOW_SIZE = 90;      // m: varjoalueen leveys (pienempi = tarkemmat varjot, lyhyempi matka)
const SHADOW_MAP = 2048;     // px: varjokartan koko
const SHADOW_AHEAD = 30;     // m: alueen keskipiste näin paljon auton edessä kameran suunnassa
const SHADOW_SOFT = 3;       // varjon reunan pehmennys (näytteiden säde varjokartan pikseleinä)
const SHADOW_FADE = 0.15;    // osuus alueen leveydestä, jolla varjo häipyy reunaa kohti

// Häivytys lisätään Three.js:n varjoshaderiin (PCF-varjot) ennen kuin materiaalit käännetään.
// Jos Three.js:n versio muuttaa shaderia eikä kohtaa löydy, varjot toimivat ilman häivytystä.
{
  const anchor = ') * 0.2;\n\t\t\t}\n\t\t\treturn mix( 1.0, shadow, shadowIntensity );';
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  if (chunk.includes(anchor)) {
    THREE.ShaderChunk.shadowmap_pars_fragment = chunk.replace(anchor, `) * 0.2;
				vec2 edge = min( shadowCoord.xy, 1.0 - shadowCoord.xy );
				shadow = mix( 1.0, shadow, smoothstep( 0.0, ${SHADOW_FADE.toFixed(3)}, min( edge.x, edge.y ) ) );
			}
			return mix( 1.0, shadow, shadowIntensity );`);
  }
}
const _shadowDir = new THREE.Vector3();
const _shadowX = new THREE.Vector3();
const _shadowY = new THREE.Vector3();
const _shadowC = new THREE.Vector3();

export class RaceSession {
  constructor(RAPIER, track, carDef) {
    const buildStart = performance.now();
    this.track = track;
    this.carDef = carDef;

    // --- Näkymä ja valot (teeman mukaan) ---------------------------------------------
    const theme = THEMES[track.theme ?? 'forest'];
    this.theme = theme;
    const scene = new THREE.Scene();
    // Tunnelma (atmosphere.js): taivas, aurinko, täyttövalo ja utu. Rata voi muuttaa
    // arvoja (track.env), esim. pyramidit näkyviin kauas.
    const atmo = resolveAtmosphere(theme.atmosphere, track);
    this.atmo = atmo;
    // Udun näkyvyys ja piirtoetäisyys: oletukset settings.js:stä, muuten tunnelman omat
    // Muu kuin luku (esim. null tai teksti) = tunnelman oma arvo
    const visibility = Number.isFinite(GRAPHICS.fogVisibility) ? GRAPHICS.fogVisibility : atmo.fog.visibility;
    const drawDistance = Number.isFinite(GRAPHICS.drawDistance) ? GRAPHICS.drawDistance : visibility * 1.25;
    const horizon = new THREE.Color(atmo.sky.horizon);
    scene.background = horizon;
    scene.fog = new THREE.FogExp2(horizon, fogDensity(visibility));   // sama väri kuin taivaan horisontti
    scene.add(new THREE.HemisphereLight(atmo.hemi.sky, atmo.hemi.ground, atmo.hemi.intensity));
    const sun = new THREE.DirectionalLight(atmo.sun.color, atmo.sun.intensity);
    sun.castShadow = GRAPHICS.shadows;   // settings.js
    sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
    sun.shadow.radius = SHADOW_SOFT;
    const sc = sun.shadow.camera;
    sc.left = -SHADOW_SIZE / 2; sc.right = SHADOW_SIZE / 2; sc.top = SHADOW_SIZE / 2; sc.bottom = -SHADOW_SIZE / 2;
    sc.near = 10; sc.far = SUN_DISTANCE + 160;   // matala aurinko: pitkät varjot
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.04;
    scene.add(sun, sun.target);
    this.scene = scene;
    this.sun = sun;
    // Udun takana ei näy mitään, joten näkymä rajataan sinne (utu ~99 %)
    this.camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, drawDistance);
    this.skyRadius = drawDistance * 0.92;   // taivaskupu piirtoetäisyyden sisäpuolella
    this.sky = new Sky(scene, atmo, this.skyRadius);
    this.view = { far: this.camera.far, fog: visibility };   // kehittäjän paneeli voi säätää
    this.sunDir = this.sky.sunDir;

    // --- Fysiikka ja maailma -----------------------------------------------------
    const world = new RAPIER.World({ x: 0, y: -14, z: 0 }); // hieman maata vahvempi painovoima = napakampi arcade-tuntuma
    world.timestep = STEP;
    this.world = world;
    // Törmäysäänet: auton iskut kerätään jokaisesta fysiikka-askeleesta (onImpact asetetaan main.js:ssä)
    this.RAPIER = RAPIER;
    this.events = new RAPIER.EventQueue(true);
    this.onImpact = null;

    // Luonnollinen maasto: radan korkeuskartta tracks/<id>.height.bin (ladattu main.js:ssä)
    if (!track.heightmap) throw new Error(`Radan ${track.id} maasto (tracks/${track.id}.height.bin) puuttuu`);
    const naturalHeight = heightmapSampler(track.heightmap);
    const road = buildRoad(track.road, naturalHeight);   // tien keskilinja ja korkeusprofiili
    const options = track.scenery ?? {};
    const pads = theme.pads?.(road, options, naturalHeight, track) ?? [];   // tasanteet pihoille
    const grid = gridFromHeightmap(track.heightmap);   // alueen koko ja pistejako kartasta
    const field = buildHeightfield(road, naturalHeight, pads, grid); // maasto, johon tie on muotoiltu
    this.road = road;
    // Maisemasuunnitelma (pellot, keitaat…) ennen maaston värjäystä
    const info = { heightAt: field.heightAt, roadDistanceAt: field.roadDistanceAt, half: grid.half, size: grid.size };
    const rand = mulberry32(options.seed ?? 99);
    const layout = theme.plan(info, road, options, rand, track);
    this.layout = layout;
    this.terrain = createTerrain(scene, world, RAPIER, field, road, theme.terrainColor(layout), theme.terrainLook ?? null);
    createRoadMesh(scene, road, theme.road, layout?.roadAlt ?? null);
    theme.build({ scene, world, RAPIER, terrain: this.terrain, road, layout, rand, options, track });
    // Tien reunan ruohotupsut ja pikkukivet (roadside.js); oma siemen, ettei muu maisema muutu
    this.sea = track.env?.sea ?? theme.sea ?? null;   // rata voi tuoda oman vetensä (esim. järvi)
    buildRoadside(scene, this.terrain, road, theme.roadside, (options.seed ?? 99) + 1000, this.sea);
    this.setRoadside(GRAPHICS.roadside);   // Low-tasolla piilossa (settings.js)
    this.stage = new Stage(scene, world, RAPIER, road, carDef.id, track.id);
    document.querySelector('#timer .tm-main .tm-label').textContent = track.name;   // radan nimi ajan yläpuolelle

    // --- Auto ------------------------------------------------------------------------
    const roadEdge = road.halfWidth + road.shoulder;
    this.car = new Car(scene, world, RAPIER, { x: 0, y: 50, z: 0 }, carDef);
    this.car.isOnRoad = (x, z) => this.terrain.roadDistanceAt(x, z) < roadEdge;
    this.placeOnRoad(this.stage.spawnS);

    this.chase = new ChaseCamera(this.camera, this.terrain, carDef.camera);
    this.car.syncVisual(1);
    this.chase.snap(this.car.position, this.car.forward);
    this.mapView = new MapView(scene, this.terrain, road, this.stage);
    // Meri ja auton hyytyminen veteen
    if (this.sea) this.water = createWater(scene, grid.size, this.sea);
    this.drowned = false;
    this.baseDamping = [this.car.body.linearDamping(), this.car.body.angularDamping()];
    this.dust = new DustSystem(scene, theme.dust);
    // Low-taso: kevyemmät materiaalit (ennen yhdistämistä, jotta samat materiaalit yhdistyvät)
    if (GRAPHICS.lambert) useLambertMaterials(scene);
    // Rakennusten, aitojen ym. palaset yhdistetään: murto-osa piirtokutsuista (staticBatch.js)
    const merged = mergeStatic(scene, { exclude: [this.car.group, this.mapView.group, this.sky.mesh] });
    applyFogGlow(scene);   // utu hehkuu auringon suunnassa kuten taivas

    this.accumulator = 0;
    this.perf = { physics: 0, steps: 0 };
    this.orbitAngle = 0;
    this.driven = false;   // onko tällä sessiolla jo ajettu (valikon "Jatka"-nappia varten)
    console.info(`${track.name} + ${carDef.name}: rakennettu ${Math.round(performance.now() - buildStart)} ms, tie ${Math.round(road.length)} m, meshit ${merged.before} → ${merged.after}`);
  }

  /** Siirtää auton tien näytepisteeseen s, ajosuuntaan (tai vastakkaiseen, jos reverse). */
  placeOnRoad(s, reverse = false) {
    const r = this.road;
    let yaw = Math.atan2(-r.tz[s], r.tx[s]);
    if (reverse) yaw += Math.PI;
    this.car.placeAt(r.xs[s], r.hs[s] + (this.car.config.spawnLift ?? 1.2), r.zs[s], yaw);
  }

  /** Palauttaa auton lähimpään kohtaan tiellä, nokka sinne päin kuin auto osoitti. */
  returnToRoad() {
    const r = this.road;
    const car = this.car;
    const s = nearestRoadSample(r, car.currPos.x, car.currPos.z);
    const along = car.forward.x * r.tx[s] + car.forward.z * r.tz[s];
    this.placeOnRoad(s, along < 0);
  }

  /**
   * Takaisin reitille oikaisun jälkeen: auto kohtaan, johon asti reitti on ajettu hyväksytysti
   * (stage.furthest), menosuuntaan. Varoitus poistuu itsestään. Ajanotto jatkuu.
   */
  returnToRoute() {
    this.placeOnRoad(this.stage.furthest);
    this.stage.hint = this.stage.furthest;
    this.car.syncVisual(1);
    this.chase.snap(this.car.position, this.car.forward);
  }

  /** Uusi yritys: auto lähtöviivalle ja ajanotto nollaan. */
  restart() {
    if (this.drowned) {
      this.drowned = false;
      this.car.body.setLinearDamping(this.baseDamping[0]);
      this.car.body.setAngularDamping(this.baseDamping[1]);
    }
    this.placeOnRoad(this.stage.spawnS);
    this.stage.reset();
    this.car.syncVisual(1);
    this.chase.snap(this.car.position, this.car.forward);
  }

  /** Vesisyvyys auton kohdalla (0 kuivalla maalla). */
  waterDepthAt(x, z) {
    return this.sea ? Math.max(0, this.sea.level - this.terrain.heightAt(x, z)) : 0;
  }

  /** Auto ajoi syvään veteen: moottori sammuu, ajanotto pysähtyy, vain uusi yritys auttaa. */
  drown() {
    this.drowned = true;
    const car = this.car;
    car.body.setLinearDamping(6);   // vesi pysäyttää auton nopeasti
    car.body.setAngularDamping(3);
    this.stage.fail(`Splash! Your car stalled in the ${this.sea.name ?? 'sea'}.`);
    this.onImpact?.(0.9, 'water');
    const p = car.currPos;
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * 6.28, v = 1 + Math.random() * 3.5;
      this.dust.dust.spawn(p.x, this.sea.level + 0.2, p.z, Math.cos(a) * v, 2 + Math.random() * 5, Math.sin(a) * v, 0.8 + Math.random() * 0.8, 0.5 + Math.random() * 0.8, SPLASH);
    }
  }

  stepPhysics(inputState) {
    const car = this.car;
    car.savePrev();
    car.update(this.drowned ? STALLED : inputState, STEP);
    this.world.step(this.events);
    this.collectImpacts();
    car.afterStep();
    this.stage.update(STEP, car.currPos);
    // Kuorma-auto kahlaa syvemmässä (config.wadeDepth)
    const wade = car.config.wadeDepth ?? DROWN_DEPTH;
    if (this.sea && !this.drowned && car.currPos.y < this.sea.level + 1.2 + (wade - DROWN_DEPTH)
      && this.waterDepthAt(car.currPos.x, car.currPos.z) > wade) this.drown();
    if (car.currPos.y < -60) this.returnToRoad();
  }

  /** Lukee fysiikka-askeleen törmäykset ja välittää kovimman iskun materiaaleittain (0–1). */
  collectImpacts() {
    let hits = null;
    const carHandles = this.car.colliderHandles;
    this.events.drainContactForceEvents((e) => {
      const h1 = e.collider1(), h2 = e.collider2();
      const other = carHandles.has(h1) ? h2 : h1;
      if (carHandles.has(other)) return;
      const material = this.materialOf(other);
      const force = e.totalForceMagnitude();
      hits ??= {};
      hits[material] = Math.max(hits[material] ?? 0, force);
    });
    if (!hits || !this.onImpact) return;
    for (const [material, force] of Object.entries(hits)) {
      // Kynnys = hiljainen hipaisu, ~200 × kynnys = täysi rysähdys
      const strength = Math.min(1, Math.max(0.05, Math.log10(force / IMPACT_THRESHOLD) / 2.3));
      this.onImpact(strength, material);
    }
  }

  /** Törmäysäänen materiaali törmäysmuodosta: puut ja tolpat sylintereitä, kivet kuperia, rakennukset laatikoita. */
  materialOf(handle) {
    if (this.stage.metalColliders.has(handle)) return 'metal';
    const c = this.world.getCollider(handle);
    const T = this.RAPIER.ShapeType;
    switch (c?.shapeType()) {
      case T.Cylinder: case T.RoundCylinder: case T.Cone: return 'wood';
      case T.ConvexPolyhedron: case T.RoundConvexPolyhedron: case T.Ball: return 'rock';
      case T.Cuboid: case T.RoundCuboid: return 'building';
      default: return 'ground';
    }
  }

  /** Ajotila: fysiikka, efektit ja perässä seuraava kamera. */
  /** Ohjainten tila: maaliin tulon jälkeen ohjaimet ovat pois käytöstä ja jarru päällä. */
  controls(input) {
    // Lähtölaskennan aikana ja maaliin tultua ohjaus ei toimi (jarru päällä)
    const s = this.stage.state;
    return s === 'finished' || s === 'countdown' ? FINISHED : input.state;
  }

  drive(dt, input) {
    this.driven = true;
    const finished = this.stage.state === 'finished' || this.stage.state === 'countdown';
    // Vedessä hyytynyttä autoa ei voi nostaa tai siirtää tielle: vain uusi yritys (taukovalikon Restart)
    if (input.consumeReset() && !this.drowned && !finished) this.car.reset(this.terrain);
    if (input.consumeRoad() && !this.drowned && !finished) this.returnToRoad();
    // B / lapun nappi: vain kun "Missed the route" -varoitus on näkyvissä
    const back = input.consumeRoute() || this.stage.backRequested;
    this.stage.backRequested = false;
    if (back && !this.drowned && !finished && this.stage.warnOn) this.returnToRoute();
    if (input.consumeMap()) this.mapView.toggle();
    if (input.consumeRestart()) this.restart();

    const gdt = dt * timeControl.scale;   // pelin aika (fysiikka, ajanotto, pöly)
    this.accumulator += gdt;
    const physicsStart = performance.now();
    let steps = 0;
    while (this.accumulator >= STEP) {
      this.stepPhysics(this.controls(input));
      this.accumulator -= STEP;
      steps++;
    }
    this.perf.physics = performance.now() - physicsStart;   // suorituskykymittareille
    this.perf.steps = steps;
    const car = this.car;
    car.syncVisual(this.accumulator / STEP);
    this.dust.emit(car, gdt);
    this.dust.emitExhaust(car, gdt);   // pakokaasu (Medium ja High)
    // Roiskeet matalassa vedessä
    if (this.sea && !this.drowned && Math.abs(car.speed) > 3 && this.waterDepthAt(car.position.x, car.position.z) > 0.05) {
      for (let i = 0; i < 3; i++) {
        this.dust.dust.spawn(car.position.x + (Math.random() - 0.5) * 2, this.sea.level + 0.1, car.position.z + (Math.random() - 0.5) * 2,
          (Math.random() - 0.5) * 2, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 2, 0.6, 0.35 + Math.random() * 0.4, SPLASH);
      }
    }
    this.dust.update(gdt, this.camera.position);
    this.chase.update(dt, car.position, car.forward, this.cameraMotion(car));
    this.mapView.update(car);
    this.stage.updateHud();
    this.followSun();
  }

  /**
   * Piirtoetäisyys (kameran kaukotaso, m): taivaskupu pidetään sen sisäpuolella.
   * Lyhyempi etäisyys = vähemmän piirrettävää, kun utu peittää reunan.
   */
  setDrawDistance(far) {
    this.view.far = far;
    this.camera.far = far;
    this.camera.updateProjectionMatrix();
    this.sky.mesh.scale.setScalar((far * 0.92) / this.skyRadius);
  }

  /** Tienvarren ruohot ja pikkukivet näkyviin tai piiloon (grafiikkataso). */
  setRoadside(on) {
    this.scene.traverse((o) => { if (o.userData.tag === 'roadside') o.visible = on; });
  }

  /** Udun näkyvyys (m): tätä kauempana kaikki on utua (~96 %). */
  setFogVisibility(visibility) {
    this.view.fog = visibility;
    this.scene.fog.density = fogDensity(visibility);
  }

  /** Kameran elävöitys: vauhti (näkökenttä) ja alustan karheus (tärinä soralla ja maastossa). */
  cameraMotion(car) {
    let contact = 0, offroad = 0;
    for (let i = 0; i < 4; i++) {
      if (!car.vehicle.wheelIsInContact(i)) continue;
      contact++;
      if (!car.wheelOnRoad[i]) offroad++;
    }
    return {
      speed: Math.abs(car.speed),
      maxSpeed: car.config.maxSpeed,
      rough: contact ? (contact / 4) * (1 + 0.8 * (offroad / contact)) : 0,
    };
  }

  /** Valikkotila: fysiikka tauolla, kamera kiertää hitaasti auton ympäri. */
  idle(dt) {
    const p = this.car.position;
    this.orbitAngle += dt * 0.18;
    const a = this.orbitAngle;
    this.camera.position.set(p.x + Math.cos(a) * 10, p.y + 3.8, p.z + Math.sin(a) * 10);
    const ground = this.terrain.heightAt(this.camera.position.x, this.camera.position.z) + 1.5;
    if (this.camera.position.y < ground) this.camera.position.y = ground;
    this.camera.lookAt(p.x, p.y + 0.6, p.z);
    this.chase.resetFov();
    this.dust.update(dt, this.camera.position);
    this.followSun();
  }

  followSun() {
    // Varjoalueen keskipiste auton eteen kameran katsomaan suuntaan (vaakatasossa)
    const c = _shadowC.copy(this.car.position);
    this.camera.getWorldDirection(_shadowDir).setY(0);
    if (_shadowDir.lengthSq() > 1e-4) c.addScaledVector(_shadowDir.normalize(), SHADOW_AHEAD);
    // Keskipiste lukitaan varjokartan pikseliruudukkoon (auringon suuntaa vastaan kohtisuorassa
    // tasossa), jotta varjojen reunat eivät väreile auton liikkuessa
    const z = this.sunDir;
    _shadowX.crossVectors(this.sun.shadow.camera.up, z).normalize();
    _shadowY.crossVectors(z, _shadowX);
    const texel = SHADOW_SIZE / SHADOW_MAP;
    const a = c.dot(_shadowX), b = c.dot(_shadowY);
    c.addScaledVector(_shadowX, Math.round(a / texel) * texel - a);
    c.addScaledVector(_shadowY, Math.round(b / texel) * texel - b);
    this.sun.position.copy(c).addScaledVector(z, SUN_DISTANCE);
    this.sun.target.position.copy(c);
  }

  /** Piirtää näkymän jälkikäsittelyn kautta (postfx.js). */
  render(postfx, dt) {
    const map = this.mapView.active;
    this.sky.mesh.visible = !map && !this.sky.mesh.userData.forceHidden;   // forceHidden: vain törmäysmuodot -tila
    if (!map) {
      this.sky.update(dt, this.camera);
      this.sky.renderTexture(postfx.renderer, this.camera);
    }
    postfx.render(this.scene, map ? this.mapView.camera : this.camera, dt);
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.chase.fitAspect();   // pystynäytöllä leveämpi näkökenttä (camera.js), päivittää projektion
    this.mapView.resize();
  }

  /** Vapauttaa näytönohjaimen ja fysiikan resurssit. */
  dispose() {
    this.stage.dispose();
    this.sky.dispose();
    this.scene.traverse((obj) => {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      for (const m of mats) {
        m.map?.dispose();
        m.dispose();
      }
      if (obj.isInstancedMesh) obj.dispose();
    });
    this.sun.shadow.map?.dispose();
    this.events.free();
    this.world.free();
  }
}
