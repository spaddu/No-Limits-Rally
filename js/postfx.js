// Jälkikäsittely: kevyt bloom (vain kirkkaimmat kohdat: aurinko ja taivaan hehku), värisävy ja
// vinjetti. Kuva piirretään ensin reunanpehmennettyyn (MSAA) puskuriin samoilla väreillä kuin ilman
// jälkikäsittelyä.
//
// Pois päältä osoitteella ?fx=0 (vertailuun tai heikoille laitteille) tai lennossa
// suorituskykymittareista (E, sitten 1): silloin piirretään suoraan ruudulle ja sävytys
// tehdään piirron yhteydessä.

import * as THREE from 'three';
import { GRAPHICS } from './settings.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Reunojen tummennuksen (vinjetti) voimakkuus kaikilla radoilla: 1 = tunnelman oma arvo
// (atmosphere.js vignette.darkness), pienempi = miedompi, 0 = pois.
const VIGNETTE_STRENGTH = 0.45;

// Jälkikäsittely EI muuta värejä: näkymä piirretään välipuskuriin täsmälleen kuten ilman
// jälkikäsittelyä (materiaalit tekevät itse ACES-sävytyksen ja sRGB-muunnoksen, taivas piirtyy
// sellaisenaan). Päälle tulevat vain bloom, radan värisävy (grade) ja vinjetti.
// Siksi taivas, utu ja kaukaiset kohteet näyttävät samalta kaikilla grafiikkatasoilla.
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    vignetteOffset: { value: 1 },
    vignetteDarkness: { value: 0.4 },
    saturation: { value: 1 },
    tint: { value: new THREE.Color(1, 1, 1) },   // näytön (sRGB) arvoina
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float vignetteOffset, vignetteDarkness, saturation;
    uniform vec3 tint;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(mix(vec3(lum), c, saturation), 0.0) * tint;
      vec2 vp = (vUv - 0.5) * vec2(vignetteOffset * 1.15, vignetteOffset);
      c *= 1.0 - vignetteDarkness * smoothstep(0.25, 0.85, dot(vp, vp) * 2.0);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }
  `,
};

/**
 * Välipuskuri, johon materiaalit sävyttävät ja muuntavat värit kuten ruudulle piirrettäessä.
 * Three.js tekee sävytyksen ja sRGB-muunnoksen vain ruudulle (tai XR-puskuriin), joten puskuri
 * merkitään sellaiseksi; HalfFloat-muoto säilyttää taivaan ja auringon kirkkaat arvot bloomille.
 */
function displayTarget(target) {
  target.isXRRenderTarget = true;
  target.texture.colorSpace = THREE.SRGBColorSpace;
  return target;
}

export class PostFX {
  constructor(renderer) {
    this.renderer = renderer;
    const fx = new URLSearchParams(location.search).get('fx');
    this.enabled = fx === '1' ? true : fx === '0' ? false : GRAPHICS.postFx;   // settings.js
    this.onSceneRendered = null;   // suorituskykymittarit (perfHud.js) lukevat näkymän piirtokutsut tästä
    const mobile = matchMedia('(pointer: coarse)').matches;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: GRAPHICS.antialias ? (mobile ? 2 : 4) : 0,   // settings.js (reunanpehmennys)
    });
    this.composer = new EffectComposer(renderer, displayTarget(target));
    displayTarget(this.composer.renderTarget2);
    this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    const pass = this.renderPass;
    pass.render = (...args) => {
      RenderPass.prototype.render.apply(pass, args);
      this.onSceneRendered?.();
    };
    // Bloom pienemmällä resoluutiolla: halpa ja pehmeä
    const scale = mobile ? 0.35 : 0.5;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth * scale, innerHeight * scale), 0.25, 0.4, 1.0);
    this.bloomScale = scale;
    // Turvaverkko: virheellinen pikseli (NaN tai ääretön) ei saa levitä bloomin sumennuksessa
    // koko ruudulle (musta näkymä). Hehkuun otetaan vain järkevät arvot.
    const hp = this.bloom.materialHighPassFilter;
    hp.fragmentShader = hp.fragmentShader.replace(
      'vec4 texel = texture2D( tDiffuse, vUv );',
      `vec4 texel = texture2D( tDiffuse, vUv );
      if ( !( texel.r >= 0.0 && texel.r < 1000.0 ) ) texel.r = 0.0;
      if ( !( texel.g >= 0.0 && texel.g < 1000.0 ) ) texel.g = 0.0;
      if ( !( texel.b >= 0.0 && texel.b < 1000.0 ) ) texel.b = 0.0;`,
    );
    hp.needsUpdate = true;
    this.output = new ShaderPass(GradeShader);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.output);
    this.setSize(innerWidth, innerHeight);
  }

  /** Radan tunnelma-asetukset (atmosphere.js): valotus, bloom ja vinjetti. */
  configure(atmo) {
    this.renderer.toneMappingExposure = atmo.exposure ?? 1;
    const b = atmo.bloom ?? {};
    this.bloom.strength = b.strength ?? 0.25;
    this.bloom.radius = b.radius ?? 0.4;
    this.bloom.threshold = b.threshold ?? 1.0;
    this.bloom.enabled = GRAPHICS.bloom && this.bloom.strength > 0;
    const v = atmo.vignette ?? {}, g = atmo.grade ?? {}, u = this.output.uniforms;
    u.vignetteOffset.value = v.offset ?? 1;
    u.vignetteDarkness.value = (v.darkness ?? 0.4) * VIGNETTE_STRENGTH;
    u.saturation.value = g.saturation ?? 1;
    u.tint.value.set(g.tint ?? '#ffffff').convertLinearToSRGB();   // näytön arvoina
  }

  render(scene, camera, dt) {
    if (!this.enabled) {
      this.renderer.render(scene, camera);
      this.onSceneRendered?.();
      return;
    }
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    this.composer.render(dt);
  }

  setSize(w, h) {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.bloom.setSize(w * this.bloomScale, h * this.bloomScale);
  }
}
