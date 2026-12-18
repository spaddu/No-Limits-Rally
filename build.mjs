// Rakentaa pelin dist-kansioon palvelinta varten.
//
//   npm run build   kertarakennus (minifioitu)
//   npm run watch   rakentaa uudelleen aina kun js/, tracks/, index.html tai style.css muuttuu,
//                   käynnistää kehityspalvelimen (http://localhost:3000, tools/devServer.mjs:
//                   myös ratojen tallennus) ja päivittää sivun itsestään js-muutosten jälkeen.
//                   Lisäksi karttaeditori: http://localhost:3000/editor (js/editor/, vain
//                   seurantatilassa; npm run build ei tee editoria distiin)
//
// esbuild lähtee js/main.js:stä ja seuraa import-lauseita, joten kaikki pelin
// tiedostot sekä Three.js ja Rapier (node_modules) päätyvät yhteen tiedostoon
// dist/main.min.js. index.html kopioidaan ilman importmapia; style.css, manifest.webmanifest
// ja images/ sellaisenaan.

import * as esbuild from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import { startDevServer } from './tools/devServer.mjs';

const OUT = 'dist';
const watch = process.argv.includes('--watch');

/** Kopioi index.html (importmap pois, skripti osoittaa bundleen), style.css ja images-kansion. */
function copyStatic() {
  let html = fs.readFileSync('index.html', 'utf8')
    .replace(/\s*<script type="importmap">[\s\S]*?<\/script>/, '')
    // Skriptin versio (?v=…, välimuistin ohitus) säilyy bundlen osoitteessa
    .replace(/src="js\/main\.js(\?[^"]*)?"/, (_, v = '') => `src="main.min.js${v}"`);
  // Seurantatilassa sivu päivittyy itsestään, kun js-koodi muuttuu (vain localhostissa)
  if (watch) html = html.replace('</body>', `  <script>if (location.hostname === 'localhost') new EventSource('/esbuild').addEventListener('change', () => location.reload());</script>\n</body>`);
  if (html.includes('js/main.js')) throw new Error('index.html: skriptin polkua ei löytynyt');
  fs.writeFileSync(`${OUT}/index.html`, html);
  fs.copyFileSync('style.css', `${OUT}/style.css`);
  fs.copyFileSync('manifest.webmanifest', `${OUT}/manifest.webmanifest`);
  fs.copyFileSync('robots.txt', `${OUT}/robots.txt`);   // hakukoneet pois (myös index.html: noindex)
  copyDir('images');
  copyDir('music');
  copyDir('fonts', /\.(woff2|css|txt)$/); // ttf-lähdetiedostoja ei tarvita
  copyHeightmaps();
}

/** Karttaeditorin sivu (vain seurantatilassa): editor.html bundlen kanssa ja editor.css. */
function copyEditor() {
  const html = fs.readFileSync('editor.html', 'utf8')
    .replace(/\s*<script type="importmap">[\s\S]*?<\/script>/, '')
    .replace('src="js/editor/editor.js"', 'src="editor.min.js"');
  if (html.includes('src="js/editor/')) throw new Error('editor.html: skriptin polkua ei löytynyt');
  fs.writeFileSync(`${OUT}/editor.html`, html);
  fs.copyFileSync('editor.css', `${OUT}/editor.css`);
}

/** Kopioi ratojen korkeuskartat (tracks/*.height.bin) distiin; peli lataa ne radan latauksessa. */
function copyHeightmaps() {
  if (!fs.existsSync('tracks')) return;
  fs.mkdirSync(`${OUT}/tracks`, { recursive: true });
  for (const f of fs.readdirSync('tracks').filter((f) => f.endsWith('.height.bin'))) {
    const src = `tracks/${f}`, dst = `${OUT}/tracks/${f}`;
    if (!fs.existsSync(dst) || fs.statSync(src).mtimeMs > fs.statSync(dst).mtimeMs) fs.copyFileSync(src, dst);
  }
}

/** Kopioi kansion (images, music, fonts) distiin (vain uudet tai muuttuneet tiedostot).
 *  only: valinnainen regex, jolloin kopioidaan vain sitä vastaavat tiedostot. */
function copyDir(dir, only) {
  if (!fs.existsSync(dir)) return;
  fs.cpSync(dir, `${OUT}/${dir}`, {
    recursive: true,
    filter: (src) => {
      const dst = `${OUT}/${src.replace(/\\/g, '/')}`;
      if (fs.statSync(src).isDirectory()) return true;
      if (only && !only.test(src)) return false;
      if (!fs.existsSync(dst)) return true;
      return fs.statSync(src).mtimeMs > fs.statSync(dst).mtimeMs;
    },
  });
}

const time = () => new Date().toLocaleTimeString('fi-FI');

// Kertoo jokaisen rakennuksen tuloksen ja kopioi samalla html:n ja css:n
const report = {
  name: 'report',
  setup(build) {
    build.onEnd((result) => {
      if (result.errors.length) return console.log(`[${time()}] Virheitä, dist ei päivittynyt.`);
      copyStatic();
      const kb = (fs.statSync(`${OUT}/main.min.js`).size / 1024).toFixed(0);
      console.log(`[${time()}] Valmis: ${OUT}/main.min.js (${kb} kt)`);
    });
  },
};

const options = {
  entryPoints: ['js/main.js'],
  outfile: `${OUT}/main.min.js`,
  bundle: true,
  format: 'esm',          // main.js käyttää top-level awaitia
  target: 'es2022',
  minify: true,
  sourcemap: true,
  legalComments: 'none',
  logLevel: 'warning',
  plugins: [report],
};

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT);

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  // Karttaeditori omana bundlenaan (ei sivun automaattista päivitystä: muokkaukset säilyvät)
  const editorCtx = await esbuild.context({
    ...options,
    entryPoints: ['js/editor/editor.js'],
    outfile: `${OUT}/editor.min.js`,
    minify: false,
    plugins: [{
      name: 'editor',
      setup(build) {
        build.onEnd((result) => {
          if (result.errors.length) return console.log(`[${time()}] Editorissa virheitä.`);
          copyEditor();
        });
      },
    }],
  });
  await editorCtx.watch();
  // Kehityspalvelin dist-kansiolle ja ratojen tallennukselle (tools/devServer.mjs);
  // jos portti on varattu (esim. npx serve), kokeillaan seuraavaa
  let server = null;
  try { server = await startDevServer(ctx, { servedir: OUT }); } catch (err) { console.log(err.message); }
  if (server) {
    console.log(`Peli: http://localhost:${server.port}`);
    console.log(`Karttaeditori: http://localhost:${server.port}/editor`);
    // Puhelimella testaamista varten: koneen osoitteet lähiverkossa
    const lan = Object.values(os.networkInterfaces()).flat()
      .filter((a) => a && a.family === 'IPv4' && !a.internal)
      .map((a) => `http://${a.address}:${server.port}`);
    if (lan.length) console.log(`Puhelimella (sama wifi): ${lan.join('  ')}`);
  }
  else console.log('Palvelinta ei voitu käynnistää (portit 3000–3009 varattuja).');
  // index.html, style.css ja kuvat eivät ole esbuildin seurannassa: kopioidaan ne itse muuttuessaan
  for (const f of ['index.html', 'style.css', 'manifest.webmanifest', 'robots.txt']) {
    let timer;
    fs.watch(f, () => {
      clearTimeout(timer);
      timer = setTimeout(() => { copyStatic(); console.log(`[${time()}] ${f} kopioitu`); }, 100);
    });
  }
  for (const f of ['editor.html', 'editor.css']) {
    let timer;
    fs.watch(f, () => {
      clearTimeout(timer);
      timer = setTimeout(() => { copyEditor(); console.log(`[${time()}] ${f} kopioitu`); }, 100);
    });
  }
  if (fs.existsSync('tracks')) {
    let timer;
    fs.watch('tracks', (_, name) => {
      if (!name?.endsWith('.height.bin')) return;
      clearTimeout(timer);
      timer = setTimeout(() => { copyHeightmaps(); console.log(`[${time()}] tracks/*.height.bin kopioitu`); }, 200);
    });
  }
  for (const dir of ['images', 'music', 'fonts']) {
    if (!fs.existsSync(dir)) continue;
    let timer;
    fs.watch(dir, () => {
      clearTimeout(timer);
      timer = setTimeout(() => { copyDir(dir, dir === 'fonts' ? /\.(woff2|css|txt)$/ : undefined); console.log(`[${time()}] ${dir}/ kopioitu`); }, 200);
    });
  }
  console.log('Seurataan muutoksia… (Ctrl+C lopettaa)');
} else {
  await esbuild.build(options);
}
