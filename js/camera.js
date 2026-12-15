// Auton perässä pehmeästi seuraava kamera. Vauhdissa näkökenttä levenee (vauhdin tuntu)
// ja soralla kamera tärisee hyvin hienovaraisesti.

// Säädöt yhdessä paikassa. Etäisyys, korkeus ja katsekorkeus ovat autokohtaisia
// (cars.js: camera: { distance, mobileDistance, height, lookHeight }, oletukset alla ChaseCamerassa).
export const CAMERA_FX = {
  follow: 7,           // kuinka nopeasti kamera hakeutuu paikalleen (isompi = jäykempi)
  speedLag: 0.35,      // 0 = kamera pysyy vauhdissa samalla etäisyydellä, 1 = jää jälkeen
                       //     (vanha käytös: noin nopeus / follow metriä, 30 m/s → +4 m)
  fovBoost: 11,        // astetta lisää huippunopeudessa
  fovFrom: 0.2,        // osuus huippunopeudesta, josta leveneminen alkaa
  shake: 0.0032,       // rad: tärinän voimakkuus täydessä vauhdissa soralla
  shakeSpeed: 22,      // m/s, jossa tärinä on täysi
  downhillLift: 0.5,   // alamäessä kamera nousee: osuus siitä korkeuserosta, jonka rinne
                       //     nousee auton takana kameran etäisyydellä (0 = ei nostoa, 1 = täysi)
  downhillMax: 3,      // m: noston yläraja
  // Pystynäyttö (puhelin pystyssä): pystysuuntaista näkökenttää kasvatetaan, ettei sivusuunnassa
  // näy vain kapea siivu tietä. Vaakanäytöllä (leveys ≥ korkeus) näkökenttä on ennallaan.
  portraitWiden: 0.6,  // 0 = ei levennystä, 1 = sivuttainen näkökenttä kuten neliönäytöllä
  portraitMaxFov: 95,  // astetta: pystysuuntaisen näkökentän yläraja
  portraitDistance: 1.3,  // kamera näin monta kertaa kauempana autosta (puhelin pystyssä)
  portraitHeight: 1.15,   // ja näin monta kertaa korkeammalla
};

/** Pystynäytön osuus 0..1: 0 = neliö tai leveämpi, 1 = puhelin pystyssä (kuvasuhde 1:2). */
function portraitAmount(aspect) {
  return THREE.MathUtils.clamp((1 - aspect) / 0.5, 0, 1);
}

/** Perusnäkökenttä (pystysuunta, astetta) näytön muodon mukaan: pystynäytöllä levennetään. */
export function fovForAspect(fov, aspect) {
  if (!(aspect < 1)) return fov;
  const t = Math.tan(THREE.MathUtils.degToRad(fov) / 2) * Math.pow(1 / aspect, CAMERA_FX.portraitWiden);
  return Math.min(CAMERA_FX.portraitMaxFov, THREE.MathUtils.radToDeg(2 * Math.atan(t)));
}

import * as THREE from 'three';

// Mobiili tunnistetaan samoin kuin kosketusohjaus (touchControls.js)
const IS_MOBILE = matchMedia('(hover: none) and (pointer: coarse)').matches;

export class ChaseCamera {
  // distance = etäisyys autosta tietokoneella, mobileDistance = sama kosketusnäytöllisillä laitteilla
  constructor(camera, terrain, { distance = 6.5, mobileDistance = 5.5, height = 3.2, lookHeight = 1.0 } = {}) {
    this.camera = camera;
    this.terrain = terrain;
    this.distance = IS_MOBILE ? mobileDistance : distance;
    this.height = height;
    this.lookHeight = lookHeight;
    this.dir = new THREE.Vector3(1, 0, 0); // tasossa oleva suunta, jota kohti kamera katsoo
    this.desired = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.flatFwd = new THREE.Vector3();
    this.offset = new THREE.Vector3();      // kamera suhteessa autoon (pehmennetty)
    this.worldPos = new THREE.Vector3();    // maailmassa pehmennetty paikka (jää vauhdissa jälkeen)
    this.tmp = new THREE.Vector3();
    this.landscapeFov = camera.fov;          // näkökenttä vaakanäytöllä
    this.baseFov = fovForAspect(camera.fov, camera.aspect);
    camera.fov = this.baseFov;
    this.distScale = 1;                      // pystynäytöllä kamera kauempana ja korkeammalla
    this.heightScale = 1;
    this.fitScales();
    this.shakeTime = 0;
    this.shakeAmt = 0;
    this.slope = 0;                         // pehmennetty alamäen jyrkkyys (nousu / matka)
  }

  /** Näytön muoto muuttui (laite käännettiin): perusnäkökenttä uudelleen, vauhtilisä säilyy. */
  fitAspect() {
    const base = fovForAspect(this.landscapeFov, this.camera.aspect);
    this.camera.fov += base - this.baseFov;
    this.baseFov = base;
    this.camera.updateProjectionMatrix();
    this.fitScales();
  }

  fitScales() {
    const k = portraitAmount(this.camera.aspect);
    this.distScale = 1 + (CAMERA_FX.portraitDistance - 1) * k;
    this.heightScale = 1 + (CAMERA_FX.portraitHeight - 1) * k;
  }

  /** Palauttaa normaalin näkökentän (valikon kiertävä kamera). */
  resetFov() {
    if (this.camera.fov !== this.baseFov) {
      this.camera.fov = this.baseFov;
      this.camera.updateProjectionMatrix();
    }
  }

  snap(carPos, carForward) {
    this.flatFwd.set(carForward.x, 0, carForward.z);
    if (this.flatFwd.lengthSq() > 1e-4) this.dir.copy(this.flatFwd.normalize());
    this.slope = 0;
    this.computeDesired(carPos);
    this.camera.position.copy(this.desired);
    this.worldPos.copy(this.desired);
    this.offset.copy(this.desired).sub(carPos);
    this.camera.lookAt(this.target);
  }

  computeDesired(carPos) {
    const dist = this.distance * this.distScale;
    this.desired.copy(carPos).addScaledVector(this.dir, -dist);
    // Alamäessä rinne nousee auton takana: nostetaan kameraa, ettei se jää liian matalalle
    const lift = Math.min(CAMERA_FX.downhillMax, CAMERA_FX.downhillLift * this.slope * dist);
    this.desired.y += this.height * this.heightScale + lift;
    this.target.copy(carPos);
    this.target.y += this.lookHeight;
  }

  update(dt, carPos, carForward, motion = null) {
    // Seurataan auton suuntaa vaakatasossa (ei kallistuksia, ettei tule merisairaaksi)
    this.flatFwd.set(carForward.x, 0, carForward.z);
    if (this.flatFwd.lengthSq() > 0.04) {
      this.flatFwd.normalize();
      this.dir.lerp(this.flatFwd, 1 - Math.exp(-dt * 3.5)).normalize();
    }
    // Alamäen jyrkkyys auton kulkusuunnasta (vain alamäki), pehmennettynä ettei töyssyt heilauta
    const flat = Math.hypot(carForward.x, carForward.z);
    const down = flat > 0.2 ? Math.max(0, -carForward.y / flat) : 0;
    this.slope += (Math.min(down, 1) - this.slope) * (1 - Math.exp(-dt * 2));

    this.computeDesired(carPos);
    if (this.offset.lengthSq() === 0) this.snap(carPos, carForward);   // ensimmäinen ruutu
    // Kaksi pehmennystä: auton suhteen (ei jää vauhdissa jälkeen) ja maailmassa (jää);
    // speedLag sekoittaa ne
    const F = CAMERA_FX, k = 1 - Math.exp(-dt * F.follow);
    this.offset.lerp(this.tmp.copy(this.desired).sub(carPos), k);
    this.worldPos.lerp(this.desired, k);
    this.camera.position.copy(carPos).add(this.offset).lerp(this.worldPos, F.speedLag);

    // Pidetään kamera maanpinnan yläpuolella
    const p = this.camera.position;
    const ground = this.terrain.heightAt(p.x, p.z) + 1.2;
    if (p.y < ground) p.y = ground;

    this.camera.lookAt(this.target);
    if (motion) this.applyMotion(dt, motion);
  }

  /** Vauhdin mukaan levenevä näkökenttä ja alustan mukainen pieni tärinä. */
  applyMotion(dt, { speed, maxSpeed, rough }) {
    const F = CAMERA_FX;
    const camera = this.camera;
    const k = THREE.MathUtils.clamp((speed / maxSpeed - F.fovFrom) / (1 - F.fovFrom), 0, 1);
    const fov = this.baseFov + F.fovBoost * k * k * (3 - 2 * k);
    camera.fov += (fov - camera.fov) * (1 - Math.exp(-dt * 3));
    camera.updateProjectionMatrix();

    // Tärinä: muutama eritaajuinen siniaalto (tasainen, ei satunnaista nykimistä)
    const target = rough * Math.min(1, speed / F.shakeSpeed);
    this.shakeAmt += (target - this.shakeAmt) * (1 - Math.exp(-dt * 8));
    if (this.shakeAmt < 0.002) return;
    this.shakeTime += dt;
    const t = this.shakeTime, a = this.shakeAmt;
    const n1 = Math.sin(t * 31.7) * 0.5 + Math.sin(t * 53.3 + 1.3) * 0.3 + Math.sin(t * 87.1 + 2.1) * 0.2;
    const n2 = Math.sin(t * 27.1 + 0.7) * 0.5 + Math.sin(t * 61.9 + 2.9) * 0.3 + Math.sin(t * 79.3) * 0.2;
    camera.rotateX(n2 * a * F.shake);
    camera.rotateZ(n1 * a * F.shake * 0.6);
  }
}
