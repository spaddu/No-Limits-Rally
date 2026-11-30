// Karttaeditorin 3D-näkymä: maasto, tie, vesi ja kamerat (ylhäältä ja vapaa 3D).
// Ei sisällä editorin logiikkaa (editor.js), vain piirron, kameran ohjauksen ja
// hiiren osoittaman maastokohdan laskennan.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createRoadMesh } from '../roadMesh.js';

export class EditorView {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.canvas = this.renderer.domElement;
    container.appendChild(this.canvas);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1c1f24');
    this.scene.add(new THREE.HemisphereLight('#dfe8f2', '#5b5346', 1.4));
    const sun = new THREE.DirectionalLight('#fff4e2', 2.2);
    sun.position.set(-0.45, 1, -0.3).multiplyScalar(500);
    this.scene.add(sun);

    // Ylhäältä: ortografinen kamera, +x oikealle ja +z alas (kuten pelin kartassa, M)
    this.top = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
    this.top.up.set(0, 0, -1);
    this.topCenter = new THREE.Vector2(0, 0);
    this.topZoom = 1;          // metriä / pikseli
    // Vapaa 3D: perspektiivikamera ja OrbitControls (keskinappi = kierto, oikea = siirto,
    // rulla = zoom); vasen nappi jää editorille (pisteet ja sivellin)
    this.persp = new THREE.PerspectiveCamera(50, 1, 0.5, 5000);
    this.orbit = new OrbitControls(this.persp, this.canvas);
    this.orbit.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
    this.orbit.maxPolarAngle = Math.PI * 0.49;
    this.orbit.screenSpacePanning = false;
    this.orbit.enableDamping = true;
    this.mode = 'top';
    this.orbit.enabled = false;
    this.setupTopControls();

    this.terrain = null;
    this.road = null;
    this.line = null;
    this.water = null;
    this.bounds = null;
    this.onFrame = null;

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    const loop = () => {
      requestAnimationFrame(loop);
      if (this.mode === '3d') this.orbit.update();
      this.renderer.render(this.scene, this.camera);
      this.onFrame?.();
    };
    loop();
  }

  get camera() { return this.mode === 'top' ? this.top : this.persp; }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.persp.aspect = w / h;
    this.persp.updateProjectionMatrix();
    this.updateTop();
  }

  updateTop() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const hw = (w / 2) * this.topZoom, hh = (h / 2) * this.topZoom;
    const c = this.topCenter;
    this.top.left = -hw; this.top.right = hw; this.top.top = hh; this.top.bottom = -hh;
    this.top.position.set(c.x, 2000, c.y);
    this.top.lookAt(c.x, 0, c.y);
    this.top.updateProjectionMatrix();
  }

  /** Ylänäkymän siirto (oikea tai keskinappi) ja zoom (rulla, kursorin kohdalle). */
  setupTopControls() {
    let pan = null;
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'top' || (e.button !== 1 && e.button !== 2)) return;
      pan = { x: e.clientX, y: e.clientY, cx: this.topCenter.x, cz: this.topCenter.y };
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!pan) return;
      this.topCenter.set(pan.cx - (e.clientX - pan.x) * this.topZoom, pan.cz - (e.clientY - pan.y) * this.topZoom);
      this.updateTop();
    });
    const end = () => { pan = null; };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
    this.canvas.addEventListener('wheel', (e) => {
      if (this.mode !== 'top') return;
      e.preventDefault();
      const before = this.screenToTop(e.clientX, e.clientY);
      this.topZoom = Math.min(4, Math.max(0.03, this.topZoom * Math.exp(e.deltaY * 0.0015)));
      this.updateTop();
      const after = this.screenToTop(e.clientX, e.clientY);
      this.topCenter.x += before.x - after.x;
      this.topCenter.y += before.z - after.z;
      this.updateTop();
    }, { passive: false });
  }

  setMode(mode) {
    if (mode === this.mode) return;
    if (mode === '3d') {
      // 3D-kamera katsoo ylänäkymän keskikohtaa vinosti etelästä
      const c = this.topCenter;
      const dist = Math.max(120, this.container.clientHeight * this.topZoom * 0.9);
      this.orbit.target.set(c.x, this.groundAt?.(c.x, c.y) ?? 0, c.y);
      this.persp.position.set(c.x, this.orbit.target.y + dist * 0.6, c.y + dist * 0.8);
      this.orbit.update();
    } else {
      this.topCenter.set(this.orbit.target.x, this.orbit.target.z);
      this.updateTop();
    }
    this.mode = mode;
    this.orbit.enabled = mode === '3d';
    if (this.bounds) this.bounds.visible = mode === 'top';   // reunaviiva vain ylhäältä katsottaessa
  }

  /** Koko alue näkyviin. */
  frameAll(size) {
    const w = this.container.clientWidth || 800, h = this.container.clientHeight || 600;
    this.topCenter.set(0, 0);
    this.topZoom = (size * 1.05) / Math.min(w, h);
    this.updateTop();
    this.orbit.target.set(0, 0, 0);
    this.persp.position.set(0, size * 0.55, size * 0.75);
    this.orbit.update();
  }

  /** Ylänäkymän maailmakoordinaatit (x, z) näyttöpisteestä. */
  screenToTop(cx, cy) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: this.topCenter.x + (cx - r.left - r.width / 2) * this.topZoom,
      z: this.topCenter.y + (cy - r.top - r.height / 2) * this.topZoom,
    };
  }

  /**
   * Maaston kohta hiiren alla: { x, z } tai null. 3D-näkymässä säde kulkee maaston
   * pintaan asti (heightAt), ylhäältä katsottaessa riittää x ja z.
   */
  pick(cx, cy, heightAt) {
    if (this.mode === 'top') return this.screenToTop(cx, cy);
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.persp);
    const o = ray.ray.origin, d = ray.ray.direction;
    const above = (t) => o.y + d.y * t - heightAt(o.x + d.x * t, o.z + d.z * t);
    let prev = 0;
    for (let t = 1; t < 4000; t += Math.max(1, t * 0.01)) {
      if (above(t) < 0) {
        let a = prev, b = t;   // puolitushaku pinnan kohdalle
        for (let k = 0; k < 18; k++) { const m = (a + b) / 2; if (above(m) < 0) b = m; else a = m; }
        return { x: o.x + d.x * b, z: o.z + d.z * b };
      }
      prev = t;
    }
    return null;
  }

  /** Maailman piste näytölle: { x, y } pikseleinä containerin sisällä tai null (kameran takana). */
  project(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    return {
      x: (v.x * 0.5 + 0.5) * this.container.clientWidth,
      y: (-v.y * 0.5 + 0.5) * this.container.clientHeight,
    };
  }

  /** Maastoverkko ruudukolle (n × n pistettä). Korkeudet ja värit: updateTerrain. */
  setTerrainGrid(grid) {
    if (this.terrain) { this.scene.remove(this.terrain); this.terrain.geometry.dispose(); }
    const { n, cell, half } = grid;
    const pos = new Float32Array(n * n * 3);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const k = (i * n + j) * 3;
        pos[k] = -half + j * cell;
        pos[k + 2] = -half + i * cell;
      }
    }
    const idx = new Uint32Array((n - 1) * (n - 1) * 6);
    let t = 0;
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < n - 1; j++) {
        const a = i * n + j, b = a + 1, c = a + n, d = c + 1;
        idx[t++] = a; idx[t++] = c; idx[t++] = b;
        idx[t++] = b; idx[t++] = c; idx[t++] = d;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * n * 3), 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 0 });
    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.frustumCulled = false;
    this.scene.add(this.terrain);

    // Alueen reuna
    if (this.bounds) { this.scene.remove(this.bounds); this.bounds.geometry.dispose(); }
    const s = half;
    const pts = [[-s, -s], [s, -s], [s, s], [-s, s], [-s, -s]].map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.bounds = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#ffc21a', depthTest: false, transparent: true, opacity: 0.5 }));
    this.bounds.renderOrder = 10;
    this.bounds.visible = this.mode === 'top';   // reunaviiva vain ylhäältä katsottaessa
    this.scene.add(this.bounds);
  }

  /** heights = Float32Array (n × n), colors = Float32Array (n × n × 3, lineaarinen RGB). */
  updateTerrain(heights, colors) {
    const geo = this.terrain.geometry;
    const pos = geo.attributes.position.array;
    for (let k = 0; k < heights.length; k++) pos[k * 3 + 1] = heights[k];
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.array.set(colors);
    geo.attributes.color.needsUpdate = true;
    geo.computeBoundingSphere();
  }

  /** Tien pinta (roadMesh.js) ja keskilinja. */
  setRoad(road, palette, alt) {
    if (this.road) { this.scene.remove(this.road); this.road.geometry.dispose(); this.road.material.dispose(); }
    this.road = createRoadMesh(this.scene, road, palette, alt);
    if (this.line) { this.scene.remove(this.line); this.line.geometry.dispose(); }
    const pos = new Float32Array(road.count * 3 + (road.closed ? 3 : 0));
    for (let s = 0; s < road.count; s++) {
      pos[s * 3] = road.xs[s]; pos[s * 3 + 1] = road.hs[s] + 0.4; pos[s * 3 + 2] = road.zs[s];
    }
    if (road.closed) pos.set(pos.subarray(0, 3), road.count * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#ffd84a', depthTest: false, transparent: true, opacity: 0.85 }));
    this.line.renderOrder = 11;
    this.scene.add(this.line);
  }

  /** Maastoverkon korkeudet suoraan (siveltimen esikatselu): fn(positions) ja päivitys. */
  editTerrainHeights(fn) {
    const attr = this.terrain.geometry.attributes.position;
    fn(attr.array);
    attr.needsUpdate = true;
  }

  /** Siveltimen rengas maaston pinnalla (x, z, säde) tai piiloon (null). */
  setBrush(x, z, r, heightAt) {
    if (x === null) { if (this.brush) this.brush.visible = false; return; }
    const N = 64;
    if (!this.brush) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 3), 3));
      this.brush = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: 0.9 }));
      this.brush.renderOrder = 12;
      this.brush.frustumCulled = false;
      this.scene.add(this.brush);
    }
    const pos = this.brush.geometry.attributes.position.array;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      pos[i * 3] = px; pos[i * 3 + 1] = heightAt(px, pz) + 0.6; pos[i * 3 + 2] = pz;
    }
    this.brush.geometry.attributes.position.needsUpdate = true;
    this.brush.visible = true;
  }

  /** Vedenpinta (meri tai järvi) tai null. */
  setWater(sea, size) {
    if (this.water) { this.scene.remove(this.water); this.water.geometry.dispose(); this.water = null; }
    if (!sea) return;
    const geo = new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: sea.color ?? '#3cc4cc', transparent: true, opacity: 0.6, roughness: 0.3 });
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.y = sea.level ?? 0;
    this.scene.add(this.water);
  }
}
