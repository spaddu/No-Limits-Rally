// Ruudun päälle aukeavat valikot ajon aikana:
//   PauseMenu    taukovalikko (Esc tai kosketuksella Menu-nappi): Resume, Restart, Main Menu.
//                Peli on pysähdyksissä (fysiikka ja ajanotto eivät etene).
//   ResultsMenu  tulosikkuna maaliin tulon jälkeen: aika, ennätys sekä Retry ja Main Menu.
// Näppäimet: ↑/↓ (W/S) valitsee, Enter/Space vahvistaa, Esc = escAction.

import { formatTime } from './stage.js';

/** Yhteinen pohja: napit, valinta ja näppäimet. items = [[toiminto, teksti], …]. */
class OverlayMenu {
  constructor(rootId, items, actions, { escAction = null, bodyClass } = {}) {
    this.items = items;
    this.actions = actions;
    this.escAction = escAction;
    this.bodyClass = bodyClass;
    this.isOpen = false;
    this.index = 0;
    this.root = document.getElementById(rootId);
    const list = this.root.querySelector('.pause-items');
    this.buttons = items.map(([, label], i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn pause-btn';
      b.textContent = label;
      b.addEventListener('click', () => this.activate(i));
      b.addEventListener('pointerenter', () => this.select(i));
      list.appendChild(b);
      return b;
    });
    // Kaappausvaiheessa ennen Input-luokkaa: valikon aikana näppäimet eivät päädy ajoon
    // (esim. Enter ei saa käynnistää etappia uudelleen jatkettaessa)
    addEventListener('keydown', (e) => this.onKey(e), true);
  }

  open() {
    this.isOpen = true;
    this.root.hidden = false;
    document.body.classList.add(this.bodyClass);
    this.select(0);
  }

  close() {
    this.isOpen = false;
    this.root.hidden = true;
    document.body.classList.remove(this.bodyClass);
  }

  select(i) {
    this.index = (i + this.items.length) % this.items.length;
    this.buttons.forEach((b, k) => b.classList.toggle('selected', k === this.index));
  }

  activate(i = this.index) {
    if (!this.isOpen) return;
    this.actions[this.items[i][0]]();
  }

  onKey(e) {
    if (!this.isOpen) return;
    // Toistopainallukset ohitetaan: pohjassa pidetty kaasu (W/↑) ei saa selata valintaa
    const fresh = !e.repeat;
    switch (e.code) {
      case 'Escape': if (fresh && this.escAction) this.actions[this.escAction](); break;
      case 'ArrowUp': case 'KeyW': if (fresh) this.select(this.index - 1); break;
      case 'ArrowDown': case 'KeyS': if (fresh) this.select(this.index + 1); break;
      case 'Enter': case 'NumpadEnter': case 'Space': if (fresh) this.activate(); break;
      default: return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  }
}

/** Taukovalikko. actions: { resume(), restart(), menu() } */
export class PauseMenu extends OverlayMenu {
  constructor(actions) {
    super('pause', [['resume', 'Resume'], ['restart', 'Restart'], ['menu', 'Main Menu']], actions,
      { escAction: 'resume', bodyClass: 'paused' });
  }
}

/** Tulosikkuna maaliin tulon jälkeen. actions: { retry(), menu() } */
export class ResultsMenu extends OverlayMenu {
  constructor(actions) {
    super('results', [['retry', 'Retry'], ['menu', 'Main Menu']], actions,
      { escAction: 'menu', bodyClass: 'results-open' });
    this.stageEl = this.root.querySelector('.res-stage');
    this.carEl = this.root.querySelector('.res-car');
    this.timeEl = this.root.querySelector('.res-time');
    this.bestEl = this.root.querySelector('.res-best');
  }

  /** result = Stage.result, track = tracks.js, car = cars.js */
  show(result, track, car) {
    this.stageEl.textContent = `${track.country} · ${track.name}`;
    this.carEl.textContent = car.name;
    this.timeEl.textContent = formatTime(result.time);
    const el = this.bestEl;
    if (result.prevBest === null) {
      el.textContent = 'New record!';
      el.className = 'res-best record';
    } else if (result.time < result.prevBest) {
      el.textContent = `New record!  −${(result.prevBest - result.time).toFixed(2)} s`;
      el.className = 'res-best record';
    } else {
      el.textContent = `Best ${formatTime(result.prevBest)}  (+${(result.time - result.prevBest).toFixed(2)} s)`;
      el.className = 'res-best';
    }
    this.open();
  }
}
