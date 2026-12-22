http://localhost:3000/
http://localhost:3000/editor
Puhelimella (sama wifi): http://192.168.10.37:3000


## Analytiikka testausta varten

Wheelie Bikessä tämä on tiedostossa `src/analytics.js`. Localhostissa tapahtumat menevät
paikalliselle palvelimelle, muualla tuotantoon. Maalissa `result` on keulitut metrit ja
keskeytyksessä (`quit-level`) ajettu matka.

Peleihin lisättävä koodi:

```js
const GAME = 'wheelie-bike'; // rallyssa 'no-limits-rally'
const API_URL = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? 'http://localhost/no-limits-games/api/save-event.php'
  : 'https://games.artedos.fi/api/save-event.php';
const session = Array.from(crypto.getRandomValues(new Uint8Array(8)),
  (b) => b.toString(16).padStart(2, '0')).join('');

export function saveEvent(type, data = {}) {
  const params = new URLSearchParams({ game: GAME, session, type });
  for (const [key, value] of Object.entries(data)) {
    if (value != null) params.set(key, value);
  }
  navigator.sendBeacon(API_URL, params);
}
```

Kutsuesimerkit pelin tapahtumissa, Wheelie Bike:

```js
saveEvent('start-game'); // heti sivun avautuessa, ennen latausta
saveEvent('start-level',  { level: 'Jero', vehicle: 'Jobo' });
saveEvent('finish-level', { level: 'Jero', vehicle: 'Jobo', stars: 3, coins: 1500, result: 240.5, result_type: 'meters' });
saveEvent('quit-level',   { level: 'Jero', vehicle: 'Jobo', result: 87, result_type: 'meters' });
saveEvent('open-level',   { level: 'Ukko' });
saveEvent('open-vehicle', { vehicle: 'BMX' });
```

Kutsuesimerkit pelin tapahtumissa, No Limits Rally:

```js
saveEvent('start-level',  { level: 'FIN1', vehicle: 'wrc' });
saveEvent('finish-level', { level: 'FIN1', vehicle: 'wrc', stars: 3, coins: 1500, result: 55.6, result_type: 'seconds' });
saveEvent('quit-level',   { level: 'FIN1', vehicle: 'wrc', result: 32.5, result_type: 'seconds' });
saveEvent('open-level',   { level: 'FIN2' });
saveEvent('open-vehicle', { vehicle: 'superwrc' });
```