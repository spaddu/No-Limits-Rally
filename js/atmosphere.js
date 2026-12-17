// =============================================================================
//  TUNNELMA – taivas, pilvet, valaistus, utu ja jälkikäsittely teemoittain
// =============================================================================
//  Kaikki ratojen "sää" on koottu ATMOSPHERES-asetuksiin. Teema valitsee
//  asetuksensa themes.js:ssä (atmosphere: 'finnishEvening'), ja rata voi muuttaa
//  yksittäisiä arvoja tracks.js:ssä (env.atmosphere = { … }, env.sky, env.fog).
//
//  Kaikki on proseduraalista: taivas ja pilvet lasketaan shaderissa, ei kuvia.
//
//  Asetukset:
//    sun:      { color, intensity, elevation (°), azimuth (°) }   aurinko ja varjojen suunta
//    hemi:     { sky, ground, intensity }                       täyttövalo varjopuolille
//    sky:      { zenith, horizon, gradient, glow, glowWide, glowTight, sunSize, sunBright }
//    aurora:   revontulet (valinnainen): { color (alareuna), colorTop (yläosa), strength,
//              height (verhon alareunan korkeus, astetta), tall (hiipumisen korkeus, astetta),
//              cover (kuinka suuressa osassa taivaanrantaa verhoja on, 0…1),
//              glow, glowColor (punahohde koko taivaalla verhojen alla ja välissä),
//              verhoja on kolmessa kerroksessa: height, height × 3,6 ja height × 6,2,
//              speed (aaltoilun nopeus, 0 = paikallaan) }
//              zenith = taivaan lakipiste, horizon = horisontti ja utu (sama väri!),
//              gradient = liukuvärin pehmeys (oletus 0.42): pienempi = horisontin väri
//              vaihtuu jyrkästi lakipisteen väriin, suurempi (0.7–1.2) = pehmeä, leveä raja
//              glow = auringon hehku (laaja + kapea) taivaalla ja udussa
//    clouds:   { cover, softness, opacity, scale, lit, shade, wind: [x, z] }
//              cover 0 = selkeää … 1 = umpipilvistä
//    fog:      { visibility }   m: tätä kauempana kaikki on utua (FogExp2)
//              cloudsThrough: true = pilvet ja aurinko kuultavat kaukaisten vuorten läpi
//              (vanha tyyli), false/puuttuu = pilvet rajautuvat vuoren reunaan
//    exposure: ACES-sävytyksen valotus
//    bloom:    { strength, radius, threshold }   vain kirkkaimmat kohdat hehkuvat
//    vignette: { offset, darkness }
//    grade:    { saturation, tint }   värisävy: kylläisyys ja lämpö (tint kerrotaan kuvaan)
// =============================================================================

import * as THREE from 'three';
import { GRAPHICS } from './settings.js';

export const ATMOSPHERES = {
  // --- Suomi: kesäilta, matala lämmin aurinko ja vaaleanpunertava horisontti ---------
  finnishEvening: {
    sun: { color: '#ffc58e', intensity: 3.0, elevation: 14, azimuth: 205 },
    hemi: { sky: '#c4d2ee', ground: '#5f6640', intensity: 1.15 },
    sky: { zenith: '#6f9bd3', horizon: '#f0c9b6', gradient: 0.8, glow: '#ffbf7a', glowWide: 0.55, glowTight: 0.9, sunSize: 1.4, sunBright: 9 },
    clouds: { cover: 0.42, softness: 0.28, opacity: 0.85, scale: 1.1, lit: '#fff0e2', shade: '#b79aa6', wind: [0.006, 0.002] },
    fog: { visibility: 430 },
    exposure: 1.05,
    bloom: { strength: 0.28, radius: 0.45, threshold: 0.95 },
    vignette: { offset: 1.0, darkness: 0.42 },
    grade: { saturation: 1.14, tint: '#fff3e8' },
  },

  // --- Italia: golden hour, kultainen valo ja lämmin utu --------------------------------
  tuscanGoldenHour: {
    sun: { color: '#ffcf8f', intensity: 3.3, elevation: 19, azimuth: 150 },
    hemi: { sky: '#cfdcf0', ground: '#7d7448', intensity: 1.15 },
    sky: { zenith: '#5590d6', horizon: '#f3dcb8', gradient: 0.8, glow: '#ffb85a', glowWide: 0.24, glowTight: 0.6, sunSize: 1.4, sunBright: 9 },
    clouds: { cover: 0.28, softness: 0.3, opacity: 0.8, scale: 0.9, lit: '#fff4e2', shade: '#c9a98e', wind: [0.005, -0.002] },
    fog: { visibility: 540 },
    exposure: 1.05,
    bloom: { strength: 0.28, radius: 0.45, threshold: 0.95 },
    vignette: { offset: 1.0, darkness: 0.4 },
    grade: { saturation: 1.12, tint: '#fff1df' },
  },

  // --- Egypti: kuuma iltapäivä, vaalea pölyinen utu ---------------------------------------
  desertHaze: {
    sun: { color: '#fff0d4', intensity: 3.6, elevation: 48, azimuth: 120 },
    hemi: { sky: '#e6eef6', ground: '#b8925a', intensity: 1.2 },
    sky: { zenith: '#5a9ddb', horizon: '#ecdcc0', gradient: 0.8, glow: '#fff0d0', glowWide: 0.35, glowTight: 0.6, sunSize: 1.3, sunBright: 10 },
    clouds: { cover: 0.00, softness: 0.2, opacity: 0.92, scale: 0.8, lit: '#ffffff', shade: '#a9b4c6', wind: [0.007, 0.003] },
    fog: { visibility: 500 },
    exposure: 1.0,
    bloom: { strength: 0.22, radius: 0.4, threshold: 1.0 },
    vignette: { offset: 1.0, darkness: 0.35 },
    grade: { saturation: 1.08, tint: '#fff6ea' },
  },

  // --- Arizona: myöhäinen iltapäivä, syvänsininen taivas ja kumpupilvet -------------------
  arizonaAfternoon: {
    sun: { color: '#ffdcae', intensity: 3.4, elevation: 30, azimuth: 235 },
    hemi: { sky: '#cfe0f4', ground: '#9a5a3a', intensity: 1.15 },
    sky: { zenith: '#389bec', horizon: '#f1d3bf', gradient: 0.8, glow: '#ffcf96', glowWide: 0.4, glowTight: 0.7, sunSize: 1.3, sunBright: 9 },
    clouds: { cover: 0.1, softness: 0.35, opacity: 0.6, scale: 0.7, lit: '#ffffff', shade: '#e2d6c0', wind: [0.008, 0.0] },
    fog: { visibility: 500 },
    exposure: 1.0,
    bloom: { strength: 0.24, radius: 0.4, threshold: 1.0 },
    vignette: { offset: 1.0, darkness: 0.38 },
    grade: { saturation: 1.12, tint: '#fff4ea' },
  },

  // --- Bahama: kirkas keskipäivä, korkea aurinko ja lähes pilvetön taivas -----------------
  bahamasNoon: {
    sun: { color: '#fffaf0', intensity: 3.7, elevation: 66, azimuth: 160 },
    hemi: { sky: '#d8eeff', ground: '#6a8f4a', intensity: 1.25 },
    sky: { zenith: '#2f8be0', horizon: '#bfe5f4', glow: '#fff6e0', glowWide: 0.25, glowTight: 0.5, sunSize: 1.3, sunBright: 10 },
    clouds: { cover: 0.16, softness: 0.18, opacity: 0.95, scale: 0.75, lit: '#ffffff', shade: '#c4d6e6', wind: [0.01, 0.004] },
    fog: { visibility: 560 },
    exposure: 0.92,
    bloom: { strength: 0.22, radius: 0.4, threshold: 1.05 },
    vignette: { offset: 1.05, darkness: 0.32 },
    grade: { saturation: 1.15, tint: '#f8fcff' },
  },

  // --- Skotlanti: harvinainen kirkas kesäpäivä, sininen pilvetön taivas ja raikas valo ----
  highlandSunny: {
    sun: { color: '#fff4e0', intensity: 3.3, elevation: 38, azimuth: 200 },
    hemi: { sky: '#d2e3f6', ground: '#5f6a48', intensity: 1.2 },
    sky: { zenith: '#3a84d6', horizon: '#bcd8ee', gradient: 0.8, glow: '#fff3d8', glowWide: 0.3, glowTight: 0.55, sunSize: 1.3, sunBright: 10 },
    clouds: { cover: 0, softness: 0.2, opacity: 0.9, scale: 0.8, lit: '#ffffff', shade: '#c4d2e2', wind: [0.01, 0.004] },
    fog: { visibility: 560 },
    exposure: 1.0,
    bloom: { strength: 0.22, radius: 0.4, threshold: 1.0 },
    vignette: { offset: 1.0, darkness: 0.36 },
    grade: { saturation: 1.12, tint: '#fafcff' },
  },
  // Neptunus: tumma avaruustaivas, kylmä sininen valo kuin kuunvalo (ei tähtiä)
  neptuneNight: {
    sun: { color: '#c4d6ff', intensity: 3.0, elevation: 30, azimuth: 215 },
    hemi: { sky: '#86a8de', ground: '#1d3a5c', intensity: 1.25 },
    sky: { zenith: '#040a1e', horizon: '#24497a', gradient: 0.65, glow: '#3f6fc0', glowWide: 0.22, glowTight: 0.35, sunSize: 3.0, sunBright: 2.4 },
    clouds: { cover: 0, softness: 0.2, opacity: 0.9, scale: 0.8, lit: '#ffffff', shade: '#c4d2e2', wind: [0.01, 0.004] },
    fog: { visibility: 520 },
    exposure: 1.0,
    bloom: { strength: 0.3, radius: 0.45, threshold: 1.0 },
    vignette: { offset: 1.0, darkness: 0.4 },
    grade: { saturation: 1.1, tint: '#eef4ff' },
    aurora: { color: '#ff2a3c', colorTop: '#b0288c', strength: 0.85, height: 4.5, tall: 10, cover: 0.95, glow: 0.22, glowColor: '#c8183c', speed: 0.02 },
  },
};

/** Yhdistää teeman asetukset ja radan muutokset (track.env). Palauttaa uuden olion. */
export function resolveAtmosphere(name, track) {
  const base = ATMOSPHERES[name] ?? ATMOSPHERES.finnishEvening;
  const env = track?.env ?? {};
  const a = structuredClone(base);
  // Vanhat rata-asetukset: env.sky = horisontin väri, env.fog = [lähellä, kaukana] näkyvyys
  if (env.sky) a.sky.horizon = env.sky;
  if (env.fog) a.fog.visibility = env.fog[1];
  for (const [k, v] of Object.entries(env.atmosphere ?? {})) {
    a[k] = typeof v === 'object' && !Array.isArray(v) ? { ...a[k], ...v } : v;
  }
  return a;
}

/** Auringon suunta (yksikkövektori kohti aurinkoa) korkeudesta ja atsimuutista. */
export function sunDirection(sun) {
  const el = THREE.MathUtils.degToRad(sun.elevation);
  const az = THREE.MathUtils.degToRad(sun.azimuth);
  return new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).normalize();
}

/** FogExp2:n tiheys näkyvyydestä: näkyvyyden kohdalla utua ~96 %. */
export const fogDensity = (visibility) => 1.8 / visibility;

// --- Utu, joka hehkuu auringon suunnassa ----------------------------------------------
// Three.js:n sumupalaa laajennetaan: utu saa auringon puolella saman hehkun kuin taivas
// horisontissa, joten kaukaiset vuoret sulautuvat taivaaseen saumatta. Arvot tulevat
// jaetuista uniformeista, jotka liitetään materiaaleihin (applyFogGlow).
const FOG_GLOW = {
  fogSunView: { value: new THREE.Vector3(0, 1, 0) },   // aurinko kameran koordinaatistossa
  fogUpView: { value: new THREE.Vector3(0, 1, 0) },    // ylöspäin kameran koordinaatistossa
  fogZenith: { value: new THREE.Color(0, 0, 0) },      // taivaan lakipisteen väri
  fogGradient: { value: 0.42 },                          // liukuvärin pehmeys (sky.gradient)
  fogSkyTex: { value: null },                            // taivas piirrettynä tekstuuriin (Sky.renderTexture)
  fogScreen: { value: new THREE.Vector2(1, 1) },         // piirtopuskurin koko (gl_FragCoord → uv)
  fogFar: { value: 1000 },                               // kameran piirtoetäisyys
  fogGlowColor: { value: new THREE.Color(0, 0, 0) },
  fogGlow: { value: new THREE.Vector2(0, 0) },           // (laaja, kapea) hehku
};

// Sama hehkufunktio taivaalle ja udulle (GLSL)
const GLOW_GLSL = /* glsl */ `
  vec3 atmoGlow(float mu, vec3 color, vec2 k) {
    float m = max(mu, 0.0);
    return color * (k.x * pow(m, 3.0) + k.y * pow(m, 14.0));
  }
`;

let chunksPatched = false;
function patchFogChunks() {
  if (chunksPatched) return;
  chunksPatched = true;
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = C.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying vec3 vFogView;');
  C.fog_vertex = C.fog_vertex.replace('vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z;\n\tvFogView = mvPosition.xyz;');
  C.fog_pars_fragment = C.fog_pars_fragment.replace('varying float vFogDepth;',
    'varying float vFogDepth;\n\tvarying vec3 vFogView;\n\tuniform vec3 fogSunView;\n\tuniform vec3 fogGlowColor;\n\tuniform vec2 fogGlow;\n\tuniform vec3 fogUpView;\n\tuniform vec3 fogZenith;\n\tuniform float fogGradient;' +
    '\n\t#ifdef FOG_SKY\n\tuniform sampler2D fogSkyTex;\n\tuniform vec2 fogScreen;\n\tuniform float fogFar;\n\t#endif' + GLOW_GLSL);
  C.fog_fragment = C.fog_fragment.replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );',
    // Udun väri = taivaan väri samassa katsesuunnassa (sama kaava kuin taivaskuvussa), jotta
    // horisontin yläpuolelle näkyvät kukkulat sulautuvat taivaaseen eivätkä vaalene
    'vec3 fogDir = normalize( vFogView );\n' +
    '\tfloat fogH = dot( fogDir, fogUpView );\n' +
    '\tvec3 fogTint = mix( fogColor, fogZenith, pow( clamp( fogH, 0.0, 1.0 ), fogGradient ) )\n' +
    '\t\t+ atmoGlow( dot( fogDir, fogSunView ), fogGlowColor, fogGlow ) * ( 1.0 - 0.55 * smoothstep( 0.0, 0.6, fogH ) );\n' +
    // Taivas-utu (FOG_SKY): utu on täsmälleen sama kuva kuin taivas kohteen takana, mutta
    // ilman pilviä (pilvet eivät kuulsaa vuorten läpi, ne vain rajautuvat vuoren reunaan).
    // Utu on täysi piirtoetäisyyden reunalla, joten piirron leikkausreunaa ei näe.
    '\t#ifdef FOG_SKY\n' +
    '\tfogTint = texture2D( fogSkyTex, gl_FragCoord.xy / fogScreen ).rgb;\n' +
    '\tfogFactor = max( fogFactor, smoothstep( fogFar * 0.62, fogFar * 0.97, vFogDepth ) );\n' +
    '\t#endif\n' +
    '\tgl_FragColor.rgb = mix( gl_FragColor.rgb, fogTint, fogFactor );');
}
patchFogChunks();

/** Liittää hehkuvan udun uniformit kaikkiin näkymän materiaaleihin (kerran ennen ensimmäistä piirtoa). */
export function applyFogGlow(scene) {
  const seen = new Set();
  scene.traverse((obj) => {
    const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (const m of mats) {
      if (seen.has(m) || m.isShaderMaterial || m.userData.fogGlow) continue;
      seen.add(m);
      m.userData.fogGlow = true;
      const prev = m.onBeforeCompile;
      const prevKey = m.customProgramCacheKey.call(m);
      m.onBeforeCompile = function (shader, renderer) {
        prev.call(this, shader, renderer);
        Object.assign(shader.uniforms, FOG_GLOW);
        shader.defines = { ...shader.defines, FOG_SKY: '' };
      };
      // Ohjelmien välimuistiavain säilyy erillisenä materiaaleille, joilla on oma shader-muutos
      m.customProgramCacheKey = () => prevKey + '|fogglow';
    }
  });
}

// --- Taivaskupu -----------------------------------------------------------------------
const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;            // aina taustalla
    gl_Position.z *= 0.99999;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uZenith, uHorizon, uGlowColor, uSunDir, uSunColor, uCloudLit, uCloudShade;
  uniform float uGradient;
  uniform vec2 uGlow, uWind;
  uniform float uSunCos, uSunBright, uCover, uSoft, uCloudOpacity, uCloudScale, uTime;
  uniform vec3 uAuroraColor, uAuroraTop;
  uniform float uAuroraStrength, uAuroraHeight, uAuroraTall, uAuroraSpeed, uAuroraCover, uAuroraGlow;
  uniform vec3 uAuroraGlowColor;
  uniform sampler2D uAuroraTex;
  varying vec3 vDir;
  ${GLOW_GLSL}

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    mat2 r = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = r * p; a *= 0.5; }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    float mu = dot(d, uSunDir);
    // Pystysuuntainen liukuväri ja auringon hehku (horisontissa sama kuin udussa)
    vec3 sky = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), uGradient));
    sky += atmoGlow(mu, uGlowColor, uGlow) * (1.0 - 0.55 * smoothstep(0.0, 0.6, h));
    if (h < 0.0) sky = uHorizon + atmoGlow(mu, uGlowColor, uGlow);
    // Aurinko
    float sunDisc = smoothstep(uSunCos - 0.00012, uSunCos + 0.00004, mu);
    // Pilvet: tasoon projisoitu fBm-kohina, joka liikkuu tuulen mukana
    #ifdef CLOUDS
    if (h > 0.0) {
      vec2 uv = d.xz / (h + 0.18) * uCloudScale * 2.4 + uWind * uTime;
      float n = fbm(uv);
      float detail = fbm(uv * 2.7 + vec2(5.2, 1.3) + uWind * uTime * 1.5);
      float shape = clamp((n * 0.75 + detail * 0.25 - 0.5) * 2.2 + 0.5, 0.0, 1.0);   // kontrasti: peittävyys 0–1 toimii koko alueella
      float cov = smoothstep(1.0 - uCover, 1.0 - uCover + uSoft, shape);
      cov *= smoothstep(0.0, 0.07, h);   // ohenee aivan horisontissa
      // Pilven paksuus tummentaa alapintaa; auringon puoli reunoilla kirkastuu
      float thick = smoothstep(1.0 - uCover, 1.0 - uCover + uSoft * 2.5, shape);
      vec3 cloud = mix(uCloudLit, uCloudShade, thick * 0.85);
      cloud += atmoGlow(mu, uGlowColor, uGlow) * (1.2 - thick);
      sky = mix(sky, cloud, cov * uCloudOpacity);
      sunDisc *= 1.0 - cov;
    }
    #endif
    // Revontulet: punahohde lasketaan tässä, verhot luetaan valmiiksi lasketusta tekstuurista
    // (AURORA_FRAG, Sky.bakeAurora): taivaan pikseleille vain yksi tekstuurihaku.
    #ifdef AURORA
    if (h > 0.0) {
      sky += uAuroraGlowColor * uAuroraGlow * smoothstep(0.0, 0.08, h) * (0.55 + 0.45 * (1.0 - smoothstep(0.1, 0.9, h)));
      float az = atan(d.z, d.x);
      float el = asin(clamp(h, 0.0, 1.0));
      sky += texture2D(uAuroraTex, vec2(az / 6.2831853 + 0.5, el / 1.5707963)).rgb * smoothstep(0.0, 0.05, h);
    }
    #endif
    gl_FragColor = vec4(sky + uSunColor * sunDisc * uSunBright, 1.0);
  }
`;


/**
 * Revontulten verhot tekstuuriin (Sky.bakeAurora): x = suunta (atsimuutti, 0…1 = -π…π),
 * y = korkeus horisontista (0…90°). Raskas kohina lasketaan vain tekstuurin pikseleille.
 */
const AURORA_FRAG = /* glsl */ `
  uniform vec3 uAuroraColor, uAuroraTop;
  uniform float uAuroraStrength, uAuroraHeight, uAuroraTall, uAuroraSpeed, uAuroraCover, uTime;
  varying vec2 vUv;
  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    mat2 r = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = r * p; a *= 0.5; }
    return v;
  }
  void main() {
    float azi = (vUv.x - 0.5) * 6.2831853;
    vec2 q = vec2(cos(azi), sin(azi));
    float el = vUv.y * 1.5707963;
    float t = uTime * uAuroraSpeed;
    vec3 col = vec3(0.0);
      // Verhoja useassa kerroksessa eri korkeuksilla: täyttävät taivaan
      for (int L = 0; L < 3; L++) {
        float fl = float(L);
        float H = uAuroraHeight * (1.0 + fl * 2.6);
        float tall = uAuroraTall * (1.0 + fl * 0.6);
        vec2 sq = q + vec2(fl * 3.17, fl * 1.91);
        float base = H * (1.0 + (fbm(sq * 3.2 + vec2(t * 0.6, 3.7)) - 0.5) * 1.6);
        vec2 warp = vec2(fbm(sq * 3.0 + vec2(t, 1.3)), fbm(sq * 3.0 + vec2(4.1, t)));
        vec2 qr = sq + (warp - 0.5) * 0.22;
        float rays = (vnoise(qr * 38.0 + vec2(0.0, el * 3.0)) * 0.55 + vnoise(qr * 95.0) * 0.45)
                   * (0.45 + 0.75 * vnoise(qr * 7.0 + vec2(2.0, t)));
        float band = smoothstep(0.62 - uAuroraCover * 0.4, 0.88 - uAuroraCover * 0.4, fbm(sq * 2.4 + vec2(9.0, t * 0.3)));
        float above = el - base;
        float vert = smoothstep(-0.012, 0.006, above) * exp(-max(above, 0.0) / tall);
        float edge = exp(-abs(above) / 0.008) * 0.5;   // kirkas alareuna
        float a = band * (vert * (0.3 + 0.9 * rays * rays) + edge * rays) * uAuroraStrength * (1.0 - fl * 0.22);
        vec3 ac = mix(uAuroraColor, uAuroraTop, clamp(above / (tall * 2.2), 0.0, 1.0));
        col += ac * a;
      }
    gl_FragColor = vec4(col, 1.0);
  }
`;
const AURORA_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/**
 * Luo taivaskuvun (BackSide-pallo), joka seuraa kameraa. update(dt, camera) liikuttaa
 * pilviä ja päivittää udun hehkun suunnan kameran mukaan.
 */
export class Sky {
  constructor(scene, atmo, radius) {
    const S = atmo.sky, Cl = atmo.clouds;
    this.sunDir = sunDirection(atmo.sun);
    this.fogCloudsThrough = !!atmo.fog.cloudsThrough;
    const col = (c) => new THREE.Color(c);
    this.uniforms = {
      uZenith: { value: col(S.zenith) },
      uGradient: { value: S.gradient ?? 0.42 },
      uHorizon: { value: col(S.horizon) },
      uGlowColor: { value: col(S.glow) },
      uGlow: { value: new THREE.Vector2(S.glowWide, S.glowTight) },
      uSunDir: { value: this.sunDir.clone() },
      uSunColor: { value: col(atmo.sun.color) },
      uSunCos: { value: Math.cos(THREE.MathUtils.degToRad(S.sunSize ?? 1.4)) },
      uSunBright: { value: S.sunBright ?? 8 },
      uCover: { value: Cl.cover },
      uSoft: { value: Cl.softness },
      uCloudOpacity: { value: Cl.opacity },
      uCloudScale: { value: Cl.scale },
      uCloudLit: { value: col(Cl.lit) },
      uCloudShade: { value: col(Cl.shade) },
      uWind: { value: new THREE.Vector2(...Cl.wind) },
      uTime: { value: Math.random() * 200 },
      // Revontulet (atmo.aurora): taivaan pääkupuun, ei udun taivaskuvaan (eivät kuulsaa vuorten läpi)
      uAuroraColor: { value: col(atmo.aurora?.color ?? '#ff3040') },
      uAuroraTop: { value: col(atmo.aurora?.colorTop ?? '#a02a90') },
      uAuroraStrength: { value: atmo.aurora?.strength ?? 0 },
      uAuroraHeight: { value: THREE.MathUtils.degToRad(atmo.aurora?.height ?? 12) },
      uAuroraTall: { value: THREE.MathUtils.degToRad(atmo.aurora?.tall ?? 10) },
      uAuroraSpeed: { value: atmo.aurora?.speed ?? 0 },
      uAuroraCover: { value: atmo.aurora?.cover ?? 0.5 },
      uAuroraGlow: { value: atmo.aurora?.glow ?? 0 },
      uAuroraGlowColor: { value: col(atmo.aurora?.glowColor ?? '#ff2040') },
      uAuroraTex: { value: null },
    };
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 48, 24),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
        side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      }),
    );
    this.clouds = GRAPHICS.clouds && Cl.cover > 0;   // settings.js; ilman pilviä kohinaa ei lasketa lainkaan
    if (this.clouds) this.mesh.material.defines.CLOUDS = '';
    if (atmo.aurora) this.mesh.material.defines.AURORA = '';
    this.aurora = !!atmo.aurora;
    this.mesh.renderOrder = -1000;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);

    // Utu: horisontin ja lakipisteen värit + sama hehku kuin taivaalla (katsesuunnan mukaan)
    FOG_GLOW.fogGlowColor.value.copy(this.uniforms.uGlowColor.value);
    FOG_GLOW.fogGlow.value.copy(this.uniforms.uGlow.value);
    FOG_GLOW.fogZenith.value.copy(this.uniforms.uZenith.value);
    FOG_GLOW.fogGradient.value = this.uniforms.uGradient.value;
    this.fogColor = this.uniforms.uHorizon.value.clone();
  }

  /**
   * Piirtää taivaan (myös pilvet) puolella tarkkuudella tekstuuriin, josta utu ottaa värinsä.
   * Kevyt: vain taivaskupu, ei syvyyspuskuria.
   */
  renderTexture(renderer, camera) {
    const size = renderer.getDrawingBufferSize(FOG_GLOW.fogScreen.value);
    const w = Math.max(1, Math.round(size.x / 2)), h = Math.max(1, Math.round(size.y / 2));
    if (!this.rt) {
      this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
      this.skyScene = new THREE.Scene();
      // Sama taivasmateriaali ilman pilviä ja aurinkoa (eivät kuulsaa vuorten läpi); muut uniformit
      // jaetaan. fog.cloudsThrough: true → utu käyttää taivasta pilvineen.
      const m = this.mesh.material;
      this.fogMaterial = new THREE.ShaderMaterial({
        uniforms: this.fogCloudsThrough ? m.uniforms
          : { ...m.uniforms, uCloudOpacity: { value: 0 }, uSunBright: { value: 0 } },
        vertexShader: m.vertexShader, fragmentShader: m.fragmentShader,
        side: m.side, depthTest: false, depthWrite: false,
      });
      // Utuun pilvet vain, jos ne kuultavat vuorten läpi (muuten kohinaa ei lasketa turhaan)
      if (this.clouds && this.fogCloudsThrough) this.fogMaterial.defines.CLOUDS = '';
      this.skyMesh = new THREE.Mesh(this.mesh.geometry, this.fogMaterial);
      this.skyMesh.frustumCulled = false;
      this.skyScene.add(this.skyMesh);
    } else if (this.rt.width !== w || this.rt.height !== h) {
      this.rt.setSize(w, h);
    }
    this.skyMesh.position.copy(camera.position);
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rt);
    renderer.render(this.skyScene, camera);
    renderer.setRenderTarget(prev);
    FOG_GLOW.fogSkyTex.value = this.rt.texture;
    FOG_GLOW.fogFar.value = camera.far;
    if (this.aurora) this.bakeAurora(renderer);
  }

  /**
   * Revontulet tekstuuriin. Ensimmäisellä kerralla koko tekstuuri; sen jälkeen (High,
   * kun aaltoilu on päällä) yksi kapea kaistale ruutua kohti, joten verhot liikkuvat hitaasti
   * ilman että raskasta kohinaa lasketaan joka ruudussa. Vain High (settings.js auroraMotion);
   * Low ja Medium: lasketaan kerran.
   */
  bakeAurora(renderer) {
    const W = 2048, H = 512, STRIPS = 32;
    if (!this.auroraRT) {
      this.auroraRT = new THREE.WebGLRenderTarget(W, H, {
        type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false,
        minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping,
      });
      const u = this.uniforms;
      this.auroraMat = new THREE.ShaderMaterial({
        uniforms: {
          uAuroraColor: u.uAuroraColor, uAuroraTop: u.uAuroraTop, uAuroraStrength: u.uAuroraStrength,
          uAuroraHeight: u.uAuroraHeight, uAuroraTall: u.uAuroraTall, uAuroraSpeed: u.uAuroraSpeed,
          uAuroraCover: u.uAuroraCover, uTime: u.uTime,
        },
        vertexShader: AURORA_VERT, fragmentShader: AURORA_FRAG, depthTest: false, depthWrite: false,
      });
      this.auroraScene = new THREE.Scene();
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.auroraMat);
      quad.frustumCulled = false;
      this.auroraScene.add(quad);
      this.auroraCam = new THREE.Camera();
      this.auroraStrip = -1;   // -1 = koko tekstuuri
      this.uniforms.uAuroraTex.value = this.auroraRT.texture;
    } else if (!GRAPHICS.auroraMotion || !(this.uniforms.uAuroraSpeed.value > 0)) {
      return;   // Low ja Medium (settings.js auroraMotion) tai speed 0: paikallaan
    }
    const prev = renderer.getRenderTarget();
    const prevScissor = renderer.getScissorTest();
    renderer.setRenderTarget(this.auroraRT);
    if (this.auroraStrip >= 0) {
      const w = W / STRIPS;
      this.auroraRT.scissor.set(this.auroraStrip * w, 0, w, H);
      this.auroraRT.scissorTest = true;
      renderer.setRenderTarget(this.auroraRT);
    }
    renderer.render(this.auroraScene, this.auroraCam);
    this.auroraRT.scissorTest = false;
    renderer.setRenderTarget(prev);
    renderer.setScissorTest(prevScissor);
    this.auroraStrip = (this.auroraStrip + 1) % STRIPS;
  }

  /** Pilvet päälle tai pois (grafiikkataso, settings.js). */
  setClouds(on) {
    on = on && this.uniforms.uCover.value > 0;
    if (on === this.clouds) return;
    this.clouds = on;
    for (const [m, want] of [[this.mesh.material, on], [this.fogMaterial, on && this.fogCloudsThrough]]) {
      if (!m) continue;
      if (want) m.defines.CLOUDS = ''; else delete m.defines.CLOUDS;
      m.needsUpdate = true;
    }
  }

  dispose() {
    this.rt?.dispose();
    this.fogMaterial?.dispose();
    this.auroraRT?.dispose();
    this.auroraMat?.dispose();
  }

  update(dt, camera) {
    this.uniforms.uTime.value += dt;
    this.mesh.position.copy(camera.position);
    camera.updateMatrixWorld();
    FOG_GLOW.fogSunView.value.copy(this.sunDir).transformDirection(camera.matrixWorldInverse);
    FOG_GLOW.fogUpView.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
  }
}
