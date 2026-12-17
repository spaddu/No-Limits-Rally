// Madaltaa Neptunuksen (NEP1) alueen reunojen korkeita vuoristoja nykyisestä korkeuskartasta,
// jotta revontulet näkyvät horisontin lähellä. Muokkaa olemassa olevaa tiedostoa (editorin
// muutokset säilyvät); tien lähelle (alle ROAD_KEEP m) ei kosketa. Ajo projektin juuresta:
//   node tools/neptuneLowerRim.mjs
import fs from 'fs';
import { smoothstep } from '../js/noise.js';
import { buildRoad } from '../js/road.js';
import { decodeHeightmap, encodeHeightmap } from '../js/terrainData.js';

const ID = 'NEP1';
const EDGE = [270, 395];     // reunavyöhyke (m keskeltä): madallus kasvaa tällä välillä
const DROP = 55;             // reunan kumpareen madallus (m) aivan reunalla
const KNEE = 30;             // tätä korkeammat huiput madalletaan suhteessa
const SQUASH = 0.5;          // huippujen madallus reunalla (0 = ei, 1 = tasaiseksi KNEE-tasolle)
const ROAD_KEEP = [55, 90];  // tien lähellä ei muutoksia, täysi vaikutus tästä eteenpäin (m)

const file = `tracks/${ID}.height.bin`;
const hm = decodeHeightmap(fs.readFileSync(file).buffer.slice(0));
const road = buildRoad(JSON.parse(fs.readFileSync(`tracks/${ID}.json`, 'utf8')), () => 0);
const half = (hm.n - 1) * hm.cell / 2;
let before = 0, after = 0;
for (let i = 0; i < hm.n; i++) {
  const z = -half + i * hm.cell;
  for (let j = 0; j < hm.n; j++) {
    const x = -half + j * hm.cell;
    const r = smoothstep(EDGE[0], EDGE[1], Math.max(Math.abs(x), Math.abs(z)));
    if (r <= 0) continue;
    let d2 = Infinity;
    for (let s = 0; s < road.count; s += 3) d2 = Math.min(d2, (road.xs[s] - x) ** 2 + (road.zs[s] - z) ** 2);
    const k = r * smoothstep(ROAD_KEEP[0], ROAD_KEEP[1], Math.sqrt(d2));
    if (k <= 0) continue;
    const idx = i * hm.n + j;
    let h = hm.data[idx];
    before = Math.max(before, h);
    h -= k * k * DROP;
    if (h > KNEE) h = KNEE + (h - KNEE) * (1 - SQUASH * k);
    hm.data[idx] = h;
    after = Math.max(after, h);
  }
}
fs.writeFileSync(file, Buffer.from(encodeHeightmap(hm)));
console.log(`${file}: reunojen korkein kohta ${before.toFixed(1)} → ${after.toFixed(1)} m`);
