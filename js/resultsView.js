// Kehityskäyttöön: kaikkien etappien parhaat ajat kaikilla autoilla taulukkona.
// Avautuu osoitteesta /results (kehityspalvelin) tai ?results (main.js ohittaa silloin pelin).

import { TRACKS } from './tracks.js';
import { CARS } from './cars.js';
import { buildRoad } from './road.js';
import { routeKey, loadBest, formatTime } from './stage.js';
import { STAR_TIMES, starsFor, MAX_STARS } from './stars.js';

export function showResultsView() {
  document.title = 'Results · No Limits Rally';
  const rows = TRACKS.map((t) => {
    const road = buildRoad(t.road, () => 0);
    const times = CARS.map((c) => loadBest(routeKey(road, c.id)));
    const valid = times.filter((x) => x);
    const best = valid.length ? Math.min(...valid) : null;
    return { t, length: Math.round(road.finishAt - road.startAt), times, best, stars: starsFor(t.id, best) };
  });
  const totalStars = rows.reduce((n, r) => n + r.stars, 0);
  const star = (n) => '★'.repeat(n) + '☆'.repeat(MAX_STARS - n);
  // cls: 'time' = auton aikasarake, 'best' = Best-sarake; tyhjä solu saa lisäksi luokan 'none'
  const cell = (x, cls) => (x ? `<td class="${cls}">${formatTime(x)}</td>` : `<td class="${cls} none">–</td>`);
  const limits = (id) => (STAR_TIMES[id] ?? []).map(formatTime).join(' / ');

  document.body.innerHTML = `
    <style>
      html, body { position: static; height: auto; overflow: auto; touch-action: auto; user-select: text; }
      body { margin: 0; padding: 24px; background: #1d1f24; color: #eee; font: 14px/1.4 system-ui, sans-serif; overflow: auto; }
      h1 { margin: 0 0 4px; font-size: 22px; }
      p { margin: 0 0 16px; opacity: 0.7; }
      table { border-collapse: collapse; }
      th, td { padding: 5px 12px; border-bottom: 1px solid #333; text-align: left; white-space: nowrap; }
      th { position: sticky; top: 0; background: #2a2d34; }
      td { font-variant-numeric: tabular-nums; }
      td.time { font-weight: 700; }
      td.best { color: #ffc21a; font-weight: 700; }
      td.none { opacity: 0.35; }
      td.stars { color: #ffc21a; letter-spacing: 2px; }
      tr.country td { padding-top: 14px; border-bottom-color: #555; font-weight: 700; opacity: 0.8; }
      tfoot td { font-weight: 700; border-top: 2px solid #555; }
      a { color: #ffc21a; }
    </style>
    <h1>Best times</h1>
    <table>
      <thead><tr><th>Stage</th><th>Name</th><th>Length</th>${CARS.map((c) => `<th>${c.name}</th>`).join('')}<th>Best</th><th>Stars</th><th>Limits 1★ / 2★ / 3★</th></tr></thead>
      <tbody>${rows.map((r, i) => `
        ${i === 0 || rows[i - 1].t.country !== r.t.country ? `<tr class="country"><td colspan="${CARS.length + 6}">${r.t.country}</td></tr>` : ''}
        <tr>
        <td>${r.t.id}</td>
        <td>${r.t.name}</td>
        <td>${r.length} m</td>
          ${r.times.map((x) => cell(x, 'time')).join('')}
          ${cell(r.best, 'best')}
          <td class="stars">${star(r.stars)}</td>
          <td>${limits(r.t.id)}</td>
          </tr>`).join('')}
      </tbody>
      <tfoot><tr><td colspan="${CARS.length + 4}">Total stars</td><td class="stars">★ ${totalStars} / ${rows.length * MAX_STARS}</td><td></td></tr></tfoot>
    </table>`;
}
