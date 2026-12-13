// =============================================================================
//  KEHITTÄJÄN VAPAA KAMERA (C)
// =============================================================================
//  C päälle / pois. Peli jäädytetään siihen kohtaan (fysiikka, ajanotto ja äänet seisovat)
//  ja pelin HUD piilotetaan; vain kamera liikkuu.
//    WASD          liikkuu katsesuunnassa (W/S eteen/taakse, A/D sivuttain)
//    R / F         ylös / alas
//    Shift         nopeammin
//    hiiri         vetämällä katsesuunta
//    rulla         zoom (näkökentän leveys)
//
//  Käytössä kehitysympäristössä (localhost, kuten M-kartta) tai osoitteella ?devcam=1.
// =============================================================================
import * as THREE from 'three';

const ENABLED = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname)
  || new URLSearchParams(location.search).has('devcam');
const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'KeyF', 'ShiftLeft', 'ShiftRight'];
const SPEED = 12;        // m/s
const FAST = 5;          // Shift-kerroin
const LOOK = 0.0035;     // rad / pikseli

export class DevCamera {
  /** game: { renderer, input, getSession, canToggle(), onToggle(active) } */
  constructor(game) {
    this.game = game;
    this.active = false;
    this.keys = new Set();
    this.pos = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.fov = 60;
    if (!ENABLED) return;
    addEventListener('keydown', (e) => this.onKey(e, true));
    addEventListener('keyup', (e) => this.onKey(e, false));
    addEventListener('blur', () => this.keys.clear());
    this.mouse();
  }

  onKey(e, down) {
    if (e.target.matches?.('input, select, textarea')) return;
    if (down && e.code === 'KeyC' && !e.repeat) {
      if (this.active || this.game.canToggle()) this.toggle();
      return;
    }
    if (!this.active || !MOVE_KEYS.includes(e.code)) return;
    if (down) this.keys.add(e.code); else this.keys.delete(e.code);
  }

  toggle() {
    const session = this.game.getSession();
    if (!session) return;
    this.active = !this.active;
    this.keys.clear();
    document.body.classList.toggle('devcam', this.active);
    // WASD ohjaa kameraa, ei autoa (nuolinäppäimet toimivat edelleen)
    this.game.input.setWasdBlocked(this.active);
    const cam = session.camera;
    if (this.active) {
      // Alkaa nykyisestä kuvakulmasta
      const dir = cam.getWorldDirection(new THREE.Vector3());
      this.pos.copy(cam.position);
      this.yaw = Math.atan2(-dir.z, dir.x);
      this.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
      this.fov = cam.fov;
    } else {
      session.chase.resetFov();
      session.chase.snap(session.car.position, session.car.forward);
    }
    this.game.onToggle?.(this.active);
  }

  /** Hiirellä vetäen katsesuunta, rulla zoom. */
  mouse() {
    const el = this.game.renderer.domElement;
    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      drag = { x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      this.yaw -= (e.clientX - drag.x) * LOOK;
      this.pitch = THREE.MathUtils.clamp(this.pitch - (e.clientY - drag.y) * LOOK, -1.55, 1.55);
      drag = { x: e.clientX, y: e.clientY };
    });
    const end = () => { drag = null; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => {
      if (!this.active) return;
      e.preventDefault();
      this.fov = THREE.MathUtils.clamp(this.fov * Math.exp(e.deltaY * 0.001), 8, 110);
    }, { passive: false });
  }

  /** Kutsutaan joka ruudulla ennen piirtoa (todellinen aika, toimii myös tauolla). */
  update(dt, camera) {
    if (!this.active) return;
    const k = this.keys;
    const speed = SPEED * (k.has('ShiftLeft') || k.has('ShiftRight') ? FAST : 1) * dt;
    const cp = Math.cos(this.pitch);
    const fwd = new THREE.Vector3(cp * Math.cos(this.yaw), Math.sin(this.pitch), -cp * Math.sin(this.yaw));
    const right = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const mv = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    const st = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const up = (k.has('KeyR') ? 1 : 0) - (k.has('KeyF') ? 1 : 0);
    this.pos.addScaledVector(fwd, mv * speed).addScaledVector(right, st * speed);
    this.pos.y += up * speed;
    camera.position.copy(this.pos);
    camera.up.set(0, 1, 0);
    camera.lookAt(this.pos.x + fwd.x, this.pos.y + fwd.y, this.pos.z + fwd.z);
    if (camera.fov !== this.fov) { camera.fov = this.fov; camera.updateProjectionMatrix(); }
  }
}
