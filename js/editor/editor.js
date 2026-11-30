// =============================================================================
//  KARTTAEDITORI – http://localhost:3000/editor (npm run watch)
// =============================================================================
//  Tien reitin muokkaus (reittipisteet, lähtö ja maali, tien asetukset) ja maaston
//  siveltimet (nosta, laske, tasoita, tasaa). Tallennus kehityspalvelimen kautta
//  (tools/devServer.mjs): reitti tracks/<ID>.json, maasto tracks/<ID>.height.bin.
//  Tie muotoillaan maastoon samalla koodilla kuin pelissä, joten näkymä vastaa peliä.
//
//  Työkalut: 1 = tie, 2 = nosta, 3 = laske, 4 = tasoita, 5 = tasaa (Q / W = siveltimen koko)
//  Siveltimellä: vasen = maalaa.
//  Tie: vasen = valitse / raahaa pistettä, lähtö- (S) tai maalimerkkiä (F)
//          tuplaklikkaus tiellä = uusi piste siihen kohtaan
//          Shift + klikkaus maastossa = uusi piste tien loppuun (alkuun, jos piste 0 on valittu)
//          ylhäältä: oikea/keski = siirrä näkymää, rulla = zoom
//          3D (oletus): keskinappi = kierrä, oikea = siirrä, rulla = zoom
//  Näppäimet: Delete = poista piste, Esc = poista valinta, V = näkymä, F = koko alue,
//          Ctrl+Z / Ctrl+Y = kumoa / tee uudelleen, Ctrl+S = tallenna
// =============================================================================

import * as THREE from 'three';
import { TRACKS } from '../tracks.js';
import { THEMES } from '../themes.js';
import { buildRoad } from '../road.js';
import { nearestRoadSample } from '../roadMesh.js';
import { buildHeightfield, gridFromHeightmap } from '../heightmap.js';
import { decodeHeightmap, encodeHeightmap, heightmapSampler } from '../terrainData.js';
import { mulberry32, smoothstep } from '../noise.js';
import { EditorView } from './editorView.js';

const $ = (id) => document.getElementById(id);
const LAST_KEY = 'nlr-editor-track';
const MIN_POINTS = 3;
const SETTINGS = [   // tien asetukset paneelissa: [kenttä, askel]
  ['width', 0.5], ['shoulder', 0.25], ['blend', 0.5], ['smoothing', 0.5], ['maxGrade', 0.01],
  ['startAt', 1], ['finishAt', 1], ['spacing', 0.25],
];

// Maaston siveltimet: nopeus = metriä sekunnissa voimakkuudella 1 (nosta/laske) tai
// kuinka nopeasti maasto lähestyy tavoitetta (tasoita/tasaa)
const TOOLS = {
  road: { key: 'Digit1', label: 'Road' },
  raise: { key: 'Digit2', label: 'Raise' },
  lower: { key: 'Digit3', label: 'Lower' },
  smooth: { key: 'Digit4', label: 'Smooth' },
  flatten: { key: 'Digit5', label: 'Flatten' },
};
const brush = { radius: 18, strength: 0.5 };

const view = new EditorView($('viewport'));
const handles = $('handles');

const state = {
  idx: 0,
  track: null,
  theme: null,
  def: null,            // muokattava ratadata (tracks/<ID>.json)
  saved: '',            // viimeksi tallennettu JSON (muutosten tunnistus)
  canSave: false,       // kehityspalvelin käytössä
  hm: null, grid: null, nat: null,
  road: null, field: null,
  selected: null,       // valitun pisteen indeksi
  drag: null,           // { kind: 'point' | 'start' | 'finish', index }
  undo: [], redo: [],   // { kind: 'road', json } tai { kind: 'terrain', patch }
  pointEls: [],
  tool: 'road',
  stroke: null,         // siveltimen veto käynnissä
  cursor: null,         // hiiren kohta maastossa { x, z }
  terrainRev: 0,        // maaston versio (muutosten tunnistus)
  savedTerrainRev: 0,
  revCounter: 0,
};

// --- Ratadata ---------------------------------------------------------------

async function loadTrack(idx) {
  const track = TRACKS[idx];
  setStatus(`Ladataan ${track.id}…`);
  let def, canSave = true;
  try {
    const res = await fetch(`/api/tracks/${track.id}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    def = await res.json();
  } catch {
    // Ilman kehityspalvelinta (esim. npm run dev): pelin mukana tullut data, ei tallennusta
    def = structuredClone(track.road);
    canSave = false;
  }
  let buf;
  for (const url of [`/api/tracks/${track.id}/height`, `tracks/${track.id}.height.bin`]) {
    const res = await fetch(url, { cache: 'no-store' }).catch(() => null);
    if (res?.ok) { buf = await res.arrayBuffer(); break; }
  }
  if (!buf) return setStatus(`Radan ${track.id} maastoa ei löytynyt`, 'error');

  Object.assign(state, {
    idx, track, theme: THEMES[track.theme], def, canSave,
    saved: JSON.stringify(def), undo: [], redo: [], selected: null, drag: null, stroke: null,
    terrainRev: 0, savedTerrainRev: 0,
  });
  state.hm = decodeHeightmap(buf);
  state.grid = gridFromHeightmap(state.hm);
  state.nat = heightmapSampler(state.hm);
  view.groundAt = (x, z) => state.field?.heightAt(x, z) ?? state.nat(x, z);

  view.setTerrainGrid(state.grid);
  view.setWater(track.env?.sea ?? state.theme.sea ?? null, state.grid.size);
  rebuild(true);
  view.frameAll(state.grid.size);
  try { localStorage.setItem(LAST_KEY, track.id); } catch { /* ei tallennusta */ }
  history.replaceState(null, '', `?track=${track.id}`);
  $('track').value = String(idx);
  updatePanel();
  setStatus(canSave ? `${track.id} ladattu` : `${track.id} ladattu (vain luku: käynnistä npm run watch tallentaaksesi)`, canSave ? '' : 'warn');
}

/** Rakentaa tien ja (full) maaston uudelleen samalla koodilla kuin peli. */
function rebuild(full) {
  const { def, nat, theme, track } = state;
  const road = buildRoad(def, nat);
  state.road = road;
  if (full) {
    const options = track.scenery ?? {};
    let pads = [];
    try { pads = theme.pads?.(road, options, nat, track) ?? []; } catch (err) { console.warn(err); }
    const field = buildHeightfield(road, nat, pads, state.grid);
    state.field = field;
    let layout = null;
    try {
      const info = { heightAt: field.heightAt, roadDistanceAt: field.roadDistanceAt, half: state.grid.half, size: state.grid.size };
      layout = theme.plan(info, road, options, mulberry32(options.seed ?? 99), track);
    } catch (err) { console.warn('Maiseman suunnitelma epäonnistui', err); }
    state.layout = layout;
    view.updateTerrain(field.heights, terrainColors(field, road, layout));
  }
  view.setRoad(road, theme.road, state.layout?.roadAlt ?? null);
  updateStats();
}

/** Maaston värit pisteittäin teeman väritysfunktiolla (sama kuin pelissä, terrain.js). */
function terrainColors(field, road, layout) {
  const { n, cell, half } = state.grid;
  const h = field.heights, rd = field.roadDist;
  const out = new Float32Array(n * n * 3);
  const col = new THREE.Color();
  const info = { x: 0, z: 0, h: 0, slope: 1, rd: 0, flat: road.halfWidth + road.shoulder, rand: mulberry32(55) };
  let colorFn;
  try { colorFn = state.theme.terrainColor(layout); } catch { colorFn = null; }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const k = i * n + j;
      const gx = (h[i * n + Math.min(j + 1, n - 1)] - h[i * n + Math.max(j - 1, 0)]) / (2 * cell);
      const gz = (h[Math.min(i + 1, n - 1) * n + j] - h[Math.max(i - 1, 0) * n + j]) / (2 * cell);
      info.x = -half + j * cell;
      info.z = -half + i * cell;
      info.h = h[k];
      info.slope = 1 / Math.hypot(gx, 1, gz);
      info.rd = field.bridgeGap && field.bridgeGap(k) > 1.5 ? 1e3 : rd[k];
      if (colorFn) {
        try { colorFn(col, info); } catch { colorFn = null; }
      }
      if (!colorFn) col.setRGB(0.3 + info.h * 0.004, 0.45, 0.25).multiplyScalar(0.6 + info.slope * 0.4);
      out[k * 3] = col.r; out[k * 3 + 1] = col.g; out[k * 3 + 2] = col.b;
    }
  }
  return out;
}

// --- Muutokset ja historia ------------------------------------------------

const snapshot = () => JSON.stringify(state.def);
const roadDirty = () => snapshot() !== state.saved;
const terrainDirty = () => state.terrainRev !== state.savedTerrainRev;
const dirty = () => roadDirty() || terrainDirty();

/** Tallentaa nykyisen tilan kumoamista varten ennen muutosta (tie: JSON, maasto: muutettu alue). */
function pushUndo(before = snapshot(), kind = 'road') {
  state.undo.push(kind === 'road' ? { kind, json: before } : { kind, patch: before });
  if (state.undo.length > 200) state.undo.shift();
  state.redo.length = 0;
}

function restore(json) {
  state.def = JSON.parse(json);
  if (state.selected !== null && state.selected >= state.def.points.length) state.selected = null;
  rebuild(true);
  updatePanel();
}

function undo() {
  const e = state.undo.pop();
  if (!e) return;
  if (e.kind === 'terrain') { applyPatch(e.patch, 'before'); state.redo.push(e); return; }
  state.redo.push({ kind: 'road', json: snapshot() });
  restore(e.json);
}

function redo() {
  const e = state.redo.pop();
  if (!e) return;
  if (e.kind === 'terrain') { applyPatch(e.patch, 'after'); state.undo.push(e); return; }
  state.undo.push({ kind: 'road', json: snapshot() });
  restore(e.json);
}

/** Yksittäinen muutos: kumottavissa, rakentaa tien ja maaston uudelleen. */
function change(fn) {
  const before = snapshot();
  fn(state.def);
  if (snapshot() === before) return;
  pushUndo(before);
  rebuild(true);
  updatePanel();
}

const round1 = (v) => Math.round(v * 10) / 10;

/** Näytepisteen s kohdalla oleva reittipisteiden väli: uusi piste lisätään indeksiin. */
function insertIndexAt(s) {
  const { road, def } = state;
  const P = def.points;
  // Reittipisteet ovat käyrällä: haetaan kunkin lähin näyte järjestyksessä
  const ctrl = [];
  let from = 0;
  for (const [x, z] of P) {
    let best = from, bestD = Infinity;
    for (let k = from; k < road.count; k++) {
      const d = (road.xs[k] - x) ** 2 + (road.zs[k] - z) ** 2;
      if (d < bestD) { bestD = d; best = k; }
      if (d > bestD + 4e4) break;   // käyrä on jo kaukana: lähin löytyi
    }
    ctrl.push(best);
    from = best;
  }
  for (let i = 1; i < ctrl.length; i++) if (s < ctrl[i]) return i;
  return def.closed ? P.length : P.length - 1;
}

function addPointOnRoad(x, z) {
  const s = nearestRoadSample(state.road, x, z);
  const i = insertIndexAt(s);
  change((d) => {
    d.points.splice(i, 0, [round1(state.road.xs[s]), round1(state.road.zs[s])]);
    shiftNotes(d, i, +1);
  });
  select(i);
}

function appendPoint(x, z) {
  if (state.def.closed) return setStatus('Lenkillä uusi piste lisätään tuplaklikkaamalla tietä', 'warn');
  const atStart = state.selected === 0;
  change((d) => {
    if (atStart) { d.points.unshift([round1(x), round1(z)]); shiftNotes(d, 0, +1); }
    else d.points.push([round1(x), round1(z)]);
  });
  select(atStart ? 0 : state.def.points.length - 1);
}

function deletePoint(i) {
  if (i === null) return;
  if (state.def.points.length <= MIN_POINTS) return setStatus(`Tiellä on oltava vähintään ${MIN_POINTS} pistettä`, 'warn');
  change((d) => {
    d.points.splice(i, 1);
    if (d.notes) delete d.notes[i];
    shiftNotes(d, i + 1, -1);
  });
  select(null);
}

/** Muistiinpanot (notes) seuraavat pisteitä, kun pisteitä lisätään tai poistetaan. */
function shiftNotes(d, from, by) {
  if (!d.notes) return;
  const out = {};
  for (const [k, v] of Object.entries(d.notes)) {
    const i = Number(k);
    out[i >= from ? i + by : i] = v;
  }
  d.notes = out;
}

async function save() {
  if (!state.canSave) return setStatus('Tallennus vaatii kehityspalvelimen (npm run watch)', 'error');
  if (!dirty()) return;
  const id = state.track.id;
  const put = async (url, type, body) => {
    const res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': type }, body });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? res.status);
  };
  setStatus('Tallennetaan…');
  const done = [];
  try {
    if (roadDirty()) {
      const body = snapshot();
      await put(`/api/tracks/${id}`, 'application/json', body);
      state.saved = body;
      done.push(`${id}.json`);
    }
    if (terrainDirty()) {
      const rev = state.terrainRev;
      await put(`/api/tracks/${id}/height`, 'application/octet-stream', encodeHeightmap(state.hm));
      state.savedTerrainRev = rev;
      done.push(`${id}.height.bin`);
    }
    setStatus(`Tallennettu: ${done.join(', ')}`, 'ok');
  } catch (err) {
    setStatus(`Tallennus epäonnistui: ${err.message}`, 'error');
  }
  updatePanel();
}

// --- Maaston siveltimet ----------------------------------------------------

/** Siveltimen paino etäisyydellä d (0 = keskellä, 1 = reunalla): pehmeä reuna. */
const falloff = (d) => (d >= 1 ? 0 : (1 - d * d) ** 2);

function setTool(tool) {
  state.tool = tool;
  for (const b of document.querySelectorAll('#tools button')) b.classList.toggle('on', b.dataset.tool === tool);
  handles.classList.toggle('passive', tool !== 'road');   // kahvat eivät estä maalausta
  if (tool === 'road') view.setBrush(null);
  else if (state.cursor) view.setBrush(state.cursor.x, state.cursor.z, brush.radius, view.groundAt);
  $('brush').classList.toggle('off', tool === 'road');
  $('tool-label').textContent = tool === 'road' ? 'Road' : `Brush: ${TOOLS[tool].label}`;
}

function startStroke(p) {
  const { hm } = state;
  state.stroke = {
    before: hm.data.slice(),                 // koko maasto vedon alussa (kumoamista varten)
    target: state.nat(p.x, p.z),             // tasaa: tavoitekorkeus = aloituskohdan korkeus
    i0: Infinity, i1: -1, j0: Infinity, j1: -1,
    last: performance.now(),
  };
  select(null);
}

/** Yksi siveltimen askel kohdassa p (dt sekuntia). Muuttaa korkeuskarttaa ja esikatselua. */
function applyBrush(p, dt) {
  const { hm, stroke, tool } = state;
  const { n, cell, data } = hm;
  const half = ((n - 1) * cell) / 2;
  const r = brush.radius;
  const cj = (p.x + half) / cell, ci = (p.z + half) / cell, rc = r / cell;
  // Koko ruudukko reunariveineen (muuten reunaan jää vanhan korkuinen pystyseinä)
  const i0 = Math.max(0, Math.floor(ci - rc)), i1 = Math.min(n - 1, Math.ceil(ci + rc));
  const j0 = Math.max(0, Math.floor(cj - rc)), j1 = Math.min(n - 1, Math.ceil(cj + rc));
  if (i0 > i1 || j0 > j1) return;
  const amount = brush.strength * dt;
  // Tasoitus lukee naapureita: kopio alueesta ennen muutosta
  const src = tool === 'smooth' ? data.slice() : null;
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const w = falloff(Math.hypot(i - ci, j - cj) / rc);
      if (w <= 0) continue;
      const k = i * n + j;
      if (tool === 'raise') data[k] += 12 * amount * w;
      else if (tool === 'lower') data[k] -= 12 * amount * w;
      else if (tool === 'flatten') data[k] += (stroke.target - data[k]) * Math.min(1, 6 * amount * w);
      else if (tool === 'smooth') {
        let sum = 0, cnt = 0;
        for (let a = -2; a <= 2; a++) {
          for (let b = -2; b <= 2; b++) {
            const ii = i + a, jj = j + b;
            if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
            sum += src[ii * n + jj]; cnt++;
          }
        }
        data[k] += (sum / cnt - data[k]) * Math.min(1, 8 * amount * w);
      }
    }
  }
  stroke.i0 = Math.min(stroke.i0, i0); stroke.i1 = Math.max(stroke.i1, i1);
  stroke.j0 = Math.min(stroke.j0, j0); stroke.j1 = Math.max(stroke.j1, j1);

  // Esikatselu: muutos lisätään tieksi muotoiltuun maastoon; tien kohdalla tie pitää
  // muotonsa (täysi muotoilu tehdään, kun veto päättyy)
  const field = state.field, road = state.road;
  const flat = road.halfWidth + road.shoulder;
  view.editTerrainHeights((pos) => {
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const k = i * n + j;
        const wr = smoothstep(flat, flat + road.blend, field.roadDist[k]);
        pos[k * 3 + 1] = field.heights[k] + (data[k] - stroke.before[k]) * wr;
      }
    }
  });
}

function endStroke() {
  const { stroke, hm } = state;
  state.stroke = null;
  if (!stroke || stroke.i1 < 0) return;
  const { n, data } = hm;
  const { i0, i1, j0, j1 } = stroke;
  const w = j1 - j0 + 1, h = i1 - i0 + 1;
  const before = new Float32Array(w * h), after = new Float32Array(w * h);
  let changed = false;
  for (let i = 0; i < h; i++) {
    for (let j = 0; j < w; j++) {
      const k = (i0 + i) * n + j0 + j;
      before[i * w + j] = stroke.before[k];
      after[i * w + j] = data[k];
      if (stroke.before[k] !== data[k]) changed = true;
    }
  }
  if (!changed) return;
  const revBefore = state.terrainRev;
  state.terrainRev = ++state.revCounter;
  pushUndo({ i0, j0, w, h, before, after, revBefore, revAfter: state.terrainRev }, 'terrain');
  rebuild(true);   // tie ja maasto muotoillaan muuttuneeseen maastoon
  updatePanel();
}

/** Kumoa / tee uudelleen maaston muutokselle. */
function applyPatch(patch, which) {
  const { n, data } = state.hm;
  const src = patch[which];
  for (let i = 0; i < patch.h; i++) data.set(src.subarray(i * patch.w, (i + 1) * patch.w), (patch.i0 + i) * n + patch.j0);
  state.terrainRev = which === 'before' ? patch.revBefore : patch.revAfter;
  rebuild(true);
  updatePanel();
}

// Maalaus: veto etenee joka kuvassa hiiren kohdalla (myös hiiren seistessä paikallaan)
function strokeTick() {
  requestAnimationFrame(strokeTick);
  const stroke = state.stroke;
  if (!stroke || !state.cursor) return;
  const now = performance.now();
  const dt = Math.min(0.1, (now - stroke.last) / 1000);
  stroke.last = now;
  applyBrush(state.cursor, dt);
}
strokeTick();

// --- Kahvat: reittipisteet ja lähtö/maali --------------------------------

function select(i) {
  state.selected = i;
  updatePanel();
}

/** Luo pistekahvat pisteiden määrän mukaan. */
function syncHandles() {
  const P = state.def.points;
  while (state.pointEls.length < P.length) {
    const el = document.createElement('div');
    el.className = 'pt';
    el.addEventListener('pointerdown', (e) => startDrag(e, 'point', Number(el.dataset.i)));
    handles.appendChild(el);
    state.pointEls.push(el);
  }
  while (state.pointEls.length > P.length) state.pointEls.pop().remove();
  state.pointEls.forEach((el, i) => {
    el.dataset.i = i;
    el.textContent = i;
    el.title = state.def.notes?.[i] ?? '';
  });
}

const startEl = $('mk-start'), finishEl = $('mk-finish');
startEl.addEventListener('pointerdown', (e) => startDrag(e, 'start'));
finishEl.addEventListener('pointerdown', (e) => startDrag(e, 'finish'));

function startDrag(e, kind, index = null) {
  if (e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  if (kind === 'point') select(index);
  state.drag = { kind, index, before: snapshot(), moved: false };
  e.target.setPointerCapture(e.pointerId);
  view.orbit.enabled = false;
}

addEventListener('pointermove', (e) => {
  const overView = e.target === view.canvas || handles.contains(e.target);
  const p = overView || state.drag || state.stroke ? view.pick(e.clientX, e.clientY, view.groundAt) : null;
  state.cursor = p;
  if (state.tool !== 'road') view.setBrush(p ? p.x : null, p?.z, brush.radius, view.groundAt);
  if (p && state.grid) {
    $('cursor').hidden = false;
    $('cursor').textContent = `x ${p.x.toFixed(1)}  z ${p.z.toFixed(1)}  h ${view.groundAt(p.x, p.z).toFixed(1)} m`;
  }
  const drag = state.drag;
  if (!drag || !p) return;
  const half = state.grid.half - 2;
  const x = Math.max(-half, Math.min(half, p.x)), z = Math.max(-half, Math.min(half, p.z));
  if (drag.kind === 'point') {
    state.def.points[drag.index] = [round1(x), round1(z)];
  } else {
    const road = state.road;
    const at = Math.round(nearestRoadSample(road, x, z) * road.spacing);
    if (drag.kind === 'start') state.def.startAt = Math.max(0, Math.min(at, road.finishAt - 50));
    else {
      const f = Math.max(at, road.startAt + 50);
      state.def.finishAt = state.def.finishAt < 0 ? -Math.max(0, Math.round(road.length - f)) : f;
    }
  }
  drag.moved = true;
  drag.pending = true;
});

addEventListener('pointerup', () => {
  if (state.stroke) endStroke();
  const drag = state.drag;
  if (!drag) return;
  state.drag = null;
  view.orbit.enabled = view.mode === '3d';
  if (drag.moved && snapshot() !== drag.before) {
    pushUndo(drag.before);
    rebuild(true);   // maasto muotoillaan uuteen tiehen vasta, kun raahaus päättyy
  }
  updatePanel();
});

// Raahauksen aikana vain tie (nopea), maasto pointerupissa
function dragTick() {
  requestAnimationFrame(dragTick);
  if (state.drag?.pending) {
    state.drag.pending = false;
    if (state.drag.kind === 'point') rebuild(false);
    else { state.road = buildRoad(state.def, state.nat); updatePanel(); }
  }
}
dragTick();

// Klikkaukset maastossa
// (kaappausvaiheessa ennen OrbitControlsia, jotta Shift-klikkaus ei kierrä kameraa)
view.canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !state.road) return;
  if (state.tool !== 'road') {
    // Siveltimen veto (ei kameran kiertoa eikä pisteiden valintaa)
    const p = view.pick(e.clientX, e.clientY, view.groundAt);
    if (p) { state.cursor = p; startStroke(p); view.canvas.setPointerCapture(e.pointerId); }
    e.stopImmediatePropagation();
    return;
  }
  if (!e.shiftKey) return;
  const p = view.pick(e.clientX, e.clientY, view.groundAt);
  if (p) appendPoint(p.x, p.z);
  e.stopImmediatePropagation();
}, true);
view.canvas.addEventListener('dblclick', (e) => {
  if (state.tool !== 'road') return;
  const p = view.pick(e.clientX, e.clientY, view.groundAt);
  if (!p || !state.road) return;
  const road = state.road;
  const s = nearestRoadSample(road, p.x, p.z);
  const d = Math.hypot(road.xs[s] - p.x, road.zs[s] - p.z);
  if (d < road.halfWidth + 6) addPointOnRoad(p.x, p.z);
  else setStatus('Tuplaklikkaa tietä lisätäksesi pisteen (Shift + klikkaus lisää tien jatkoksi)', 'warn');
});
view.canvas.addEventListener('click', (e) => {
  if (e.button === 0 && !e.shiftKey && state.tool === 'road') select(null);
});
view.canvas.addEventListener('pointerleave', () => { if (!state.stroke) view.setBrush(null); });

/** Kahvojen paikat näytöllä joka kuvassa. */
view.onFrame = () => {
  if (!state.road) return;
  const P = state.def.points;
  const ground = (x, z) => (state.field ? state.field.heightAt(x, z) : state.nat(x, z)) + 0.5;
  const half = state.grid.half - 30;
  state.pointEls.forEach((el, i) => {
    const [x, z] = P[i] ?? [0, 0];
    const s = view.project(x, ground(x, z), z);
    el.style.display = s ? '' : 'none';
    if (s) el.style.transform = `translate(${s.x}px, ${s.y}px)`;
    el.classList.toggle('sel', i === state.selected);
    el.classList.toggle('end', !state.def.closed && (i === 0 || i === P.length - 1));
    el.classList.toggle('warn', Math.abs(x) > half || Math.abs(z) > half);
  });
  const road = state.road;
  for (const [el, at] of [[startEl, road.startAt], [finishEl, road.finishAt]]) {
    const k = Math.max(0, Math.min(road.count - 1, Math.round(at / road.spacing)));
    const s = view.project(road.xs[k], road.hs[k] + 0.5, road.zs[k]);
    el.style.display = s ? '' : 'none';
    if (s) el.style.transform = `translate(${s.x}px, ${s.y}px)`;
  }
};

// --- Paneeli -----------------------------------------------------------------

function setStatus(text, kind = '') {
  const el = $('status');
  el.textContent = text;
  el.className = kind;
}

function buildPanel() {
  const sel = $('track');
  TRACKS.forEach((t, i) => sel.add(new Option(`${t.id} – ${t.name} (${t.country})`, String(i))));
  sel.addEventListener('change', () => {
    const i = Number(sel.value);
    if (dirty() && !confirm('Tallentamattomat muutokset häviävät. Vaihdetaanko rata?')) {
      sel.value = String(state.idx);
      return;
    }
    loadTrack(i);
  });

  const box = $('settings');
  for (const [key, step] of SETTINGS) {
    const label = document.createElement('label');
    label.innerHTML = `<span>${key}</span><input type="number" step="${step}" data-key="${key}">`;
    box.appendChild(label);
    label.querySelector('input').addEventListener('change', (e) => {
      const v = Number(e.target.value);
      if (!Number.isFinite(v)) return updatePanel();
      change((d) => { d[key] = v; });
    });
  }
  const closed = document.createElement('label');
  closed.innerHTML = '<span>closed</span><input type="checkbox" data-key="closed">';
  box.appendChild(closed);
  closed.querySelector('input').addEventListener('change', (e) => change((d) => { d.closed = e.target.checked; }));

  for (const axis of [0, 1]) {
    $(axis ? 'pt-z' : 'pt-x').addEventListener('change', (e) => {
      const v = Number(e.target.value);
      if (state.selected === null || !Number.isFinite(v)) return updatePanel();
      change((d) => { d.points[state.selected][axis] = round1(v); });
    });
  }
  $('pt-note').addEventListener('change', (e) => {
    if (state.selected === null) return;
    const text = e.target.value.trim();
    change((d) => {
      d.notes ??= {};
      if (text) d.notes[state.selected] = text; else delete d.notes[state.selected];
    });
  });
  $('pt-delete').addEventListener('click', () => deletePoint(state.selected));

  $('save').addEventListener('click', save);
  $('undo').addEventListener('click', undo);
  $('redo').addEventListener('click', redo);
  $('revert').addEventListener('click', () => {
    if (dirty() && !confirm('Hylätäänkö tallentamattomat muutokset?')) return;
    loadTrack(state.idx);
  });
  $('view').addEventListener('click', toggleView);

  // Työkalut ja siveltimen asetukset
  const tools = $('tools');
  for (const [tool, t] of Object.entries(TOOLS)) {
    const b = document.createElement('button');
    b.dataset.tool = tool;
    b.textContent = t.label;
    b.title = `${t.label} (${t.key.slice(-1)})`;
    b.addEventListener('click', () => setTool(tool));
    tools.appendChild(b);
  }
  for (const key of ['radius', 'strength']) {
    const input = $(`brush-${key}`);
    input.value = brush[key];
    input.addEventListener('input', () => { brush[key] = Number(input.value); updateBrushLabels(); });
  }
  updateBrushLabels();
  setTool('road');
  $('frame').addEventListener('click', () => view.frameAll(state.grid.size));
  $('test').addEventListener('click', () => {
    if (dirty()) setStatus('Huom. koeajossa on tallennettu versio: tallenna ensin muutokset', 'warn');
    window.open(`/?track=${state.track.id}`, 'nlr-testdrive');
  });
}

function updateBrushLabels() {
  $('brush-radius-v').textContent = `${brush.radius} m`;
  $('brush-strength-v').textContent = `${Math.round(brush.strength * 100)} %`;
  $('brush-radius').value = brush.radius;
}

function toggleView() {
  view.setMode(view.mode === 'top' ? '3d' : 'top');
  $('view').textContent = view.mode === 'top' ? '3D (V)' : 'Top (V)';
}

function updatePanel() {
  const { def } = state;
  if (!def) return;
  syncHandles();
  for (const input of document.querySelectorAll('#settings input')) {
    const key = input.dataset.key;
    if (input.type === 'checkbox') input.checked = !!def[key];
    else if (document.activeElement !== input) input.value = def[key];
  }
  const i = state.selected;
  $('point').classList.toggle('empty', i === null);
  $('pt-title').textContent = i === null ? 'No point selected' : `Point ${i}`;
  for (const id of ['pt-x', 'pt-z', 'pt-note', 'pt-delete']) $(id).disabled = i === null;
  if (i !== null) {
    if (document.activeElement !== $('pt-x')) $('pt-x').value = def.points[i][0];
    if (document.activeElement !== $('pt-z')) $('pt-z').value = def.points[i][1];
    if (document.activeElement !== $('pt-note')) $('pt-note').value = def.notes?.[i] ?? '';
  }
  const isDirty = dirty();
  $('save').disabled = !state.canSave || !isDirty;
  $('dirty').textContent = [roadDirty() && 'road', terrainDirty() && 'terrain'].filter(Boolean).join(' + ');
  $('save').textContent = isDirty ? 'Save *' : 'Saved';
  $('undo').disabled = !state.undo.length;
  $('redo').disabled = !state.redo.length;
  document.title = `${isDirty ? '* ' : ''}${state.track.id} – NLR Editor`;
  updateStats();
}

function updateStats() {
  const road = state.road;
  if (!road) return;
  let grade = 0;
  for (let s = 0; s < road.segCount; s++) {
    grade = Math.max(grade, Math.abs(road.hs[(s + 1) % road.count] - road.hs[s]) / road.spacing);
  }
  // Tiukin mutka: suunnan muutos ~8 m matkalla
  const w = Math.max(1, Math.round(4 / road.spacing));
  let radius = Infinity;
  for (let s = w; s < road.count - w; s++) {
    const a = Math.atan2(road.tz[s - w], road.tx[s - w]), b = Math.atan2(road.tz[s + w], road.tx[s + w]);
    let d = Math.abs(b - a);
    if (d > Math.PI) d = 2 * Math.PI - d;
    if (d > 1e-3) radius = Math.min(radius, (2 * w * road.spacing) / d);
  }
  $('stats').innerHTML = [
    ['Road', `${road.length.toFixed(0)} m`],
    ['Stage', `${(road.finishAt - road.startAt).toFixed(0)} m`],
    ['Points', state.def.points.length],
    ['Steepest', `${(grade * 100).toFixed(0)} %`],
    ['Tightest bend', radius === Infinity ? '–' : `r ${radius.toFixed(0)} m`],
  ].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
}

// --- Näppäimet -------------------------------------------------------------

addEventListener('keydown', (e) => {
  const typing = e.target.matches?.('input, textarea, select');
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.code === 'KeyS') { e.preventDefault(); save(); return; }
  if (typing) return;
  if (mod && e.code === 'KeyZ' && !e.shiftKey) { e.preventDefault(); undo(); }
  else if (mod && (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey))) { e.preventDefault(); redo(); }
  else if (e.code === 'Delete' || e.code === 'Backspace') { e.preventDefault(); deletePoint(state.selected); }
  else if (e.code === 'Escape') select(null);
  else if (e.code === 'KeyV') toggleView();
  else if (e.code === 'KeyF') view.frameAll(state.grid.size);
  else if (e.code === 'KeyQ' || e.code === 'KeyW') {
    // Siveltimen koko: Q pienentää, W kasvattaa
    const f = e.code === 'KeyQ' ? 1 / 1.2 : 1.2;
    brush.radius = Math.round(Math.min(100, Math.max(3, brush.radius * f)));
    updateBrushLabels();
    if (state.cursor && state.tool !== 'road') view.setBrush(state.cursor.x, state.cursor.z, brush.radius, view.groundAt);
  } else {
    const tool = Object.keys(TOOLS).find((t) => TOOLS[t].key === e.code);
    if (tool) setTool(tool);
  }
});

addEventListener('beforeunload', (e) => {
  if (state.def && dirty()) { e.preventDefault(); e.returnValue = ''; }
});

// --- Käynnistys --------------------------------------------------------------

buildPanel();
toggleView();   // 3D-näkymä oletuksena (V vaihtaa ylänäkymään)
const wanted = new URLSearchParams(location.search).get('track') ?? (() => {
  try { return localStorage.getItem(LAST_KEY); } catch { return null; }
})();
await loadTrack(Math.max(0, TRACKS.findIndex((t) => t.id === wanted)));
