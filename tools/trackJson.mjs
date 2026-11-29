// Ratatiedostojen (tracks/<ID>.json) tarkistus ja muotoilu. Käyttää kehityspalvelin
// (tools/devServer.mjs) tallennuksessa, jotta tiedostot pysyvät siisteinä ja
// git-muutokset luettavina (yksi reittipiste riviä kohden).

/** Kentät tallennusjärjestyksessä. Tuntemattomat kentät säilyvät ja tulevat loppuun. */
const ORDER = ['id', 'name', 'about', 'closed', 'startAt', 'finishAt', 'width', 'shoulder', 'blend',
  'smoothing', 'maxGrade', 'spacing', 'points', 'notes'];
const NUMBERS = ['startAt', 'finishAt', 'width', 'shoulder', 'blend', 'smoothing', 'maxGrade', 'spacing'];

export const TRACK_ID = /^[A-Z]{3}[0-9]{1,2}$/;

/** Palauttaa virheilmoituksen tai null, jos rata kelpaa. */
export function validateTrack(t, id) {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return 'Ratadata ei ole olio';
  if (t.id !== id) return `id "${t.id}" ei vastaa tiedostoa ${id}`;
  if (typeof t.closed !== 'boolean') return 'closed puuttuu (true/false)';
  for (const k of NUMBERS) {
    if (typeof t[k] !== 'number' || !Number.isFinite(t[k])) return `${k} ei ole luku`;
  }
  if (t.spacing <= 0 || t.width <= 0) return 'width ja spacing ovat positiivisia';
  if (!Array.isArray(t.points) || t.points.length < 3) return 'points: vähintään 3 pistettä';
  for (const [i, p] of t.points.entries()) {
    if (!Array.isArray(p) || p.length !== 2 || !p.every((v) => typeof v === 'number' && Number.isFinite(v))) {
      return `points[${i}] ei ole [x, z]`;
    }
  }
  if (t.notes !== undefined) {
    if (typeof t.notes !== 'object' || Array.isArray(t.notes)) return 'notes ei ole olio';
    for (const [k, v] of Object.entries(t.notes)) {
      if (!/^\d+$/.test(k) || typeof v !== 'string') return `notes.${k} ei kelpaa`;
    }
  }
  return null;
}

const num = (v) => String(Math.round(v * 1000) / 1000);   // turhat desimaalit pois

/** Muotoilee radan JSON-tekstiksi: yksi reittipiste riviä kohden. */
export function formatTrack(t) {
  const keys = [...ORDER.filter((k) => k in t), ...Object.keys(t).filter((k) => !ORDER.includes(k))];
  const lines = keys.map((k) => {
    const v = t[k];
    if (k === 'points') {
      return `  "points": [\n${v.map((p) => `    [${num(p[0])}, ${num(p[1])}]`).join(',\n')}\n  ]`;
    }
    if (k === 'notes') {
      const entries = Object.entries(v).sort((a, b) => a[0] - b[0]);
      if (!entries.length) return '  "notes": {}';
      return `  "notes": {\n${entries.map(([i, s]) => `    ${JSON.stringify(i)}: ${JSON.stringify(s)}`).join(',\n')}\n  }`;
    }
    const body = JSON.stringify(v, null, 2).replace(/\n/g, '\n  ');
    return `  ${JSON.stringify(k)}: ${body}`;
  });
  return `{\n${lines.join(',\n')}\n}\n`;
}
