// Low-grafiikkataso: raskaat MeshStandardMaterialit (fysikaalinen valaistus) vaihdetaan
// kevyempiin MeshLambertMaterialeihin. Low-poly-tyylissä ero näkyy lähinnä auton
// kiillossa, mutta jokaisen pikselin värin laskenta kevenee selvästi (esim. Raspberry Pi).
// Kutsutaan kerran, kun rata on rakennettu (session.js), ennen palasten yhdistämistä.
import * as THREE from 'three';

// Ominaisuudet, jotka kopioidaan sellaisinaan (värit ja tekstuurit jaetaan viittauksina)
const PROPS = [
  'name', 'color', 'map', 'alphaMap', 'aoMap', 'aoMapIntensity', 'lightMap', 'lightMapIntensity',
  'emissive', 'emissiveIntensity', 'emissiveMap', 'vertexColors', 'flatShading', 'transparent',
  'opacity', 'side', 'shadowSide', 'alphaTest', 'depthWrite', 'depthTest', 'fog', 'toneMapped',
  'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'visible', 'blending', 'dithering',
  'wireframe', 'premultipliedAlpha', 'colorWrite', 'alphaToCoverage',
];

const cache = new WeakMap();   // sama alkuperäinen materiaali -> sama Lambert-materiaali

function toLambert(m) {
  if (!m || !m.isMeshStandardMaterial) return m;
  let l = cache.get(m);
  if (l) return l;
  l = new THREE.MeshLambertMaterial();
  for (const k of PROPS) if (m[k] !== undefined) l[k] = m[k];
  l.userData = { ...m.userData };
  // Omat shader-muutokset (esim. pölyn läpinäkyvyys) säilyvät
  if (m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) {
    l.onBeforeCompile = m.onBeforeCompile;
    l.customProgramCacheKey = m.customProgramCacheKey;
  }
  cache.set(m, l);
  return l;
}

/** Vaihtaa näkymän kaikki MeshStandardMaterialit MeshLambertMaterialeiksi. */
export function useLambertMaterials(scene) {
  scene.traverse((o) => {
    if (!o.material) return;
    o.material = Array.isArray(o.material) ? o.material.map(toLambert) : toLambert(o.material);
  });
}
