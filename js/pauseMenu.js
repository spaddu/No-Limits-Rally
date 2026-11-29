// Taukovalikko ajon aikana: Resume, Restart, Main Menu.
// Esc tai valikon Menu-nappi (kosketus) avaa. Näppäimet: ↑/↓ (W/S) valitsee,
// Enter/Space vahvistaa, Esc jatkaa ajoa. Peli on pysähdyksissä (fysiikka ja ajanotto eivät etene).

const ITEMS = [
  ['resume', 'Resume'],
  ['restart', 'Restart'],
  ['menu', 'Main Menu'],
];

export class PauseMenu {
  /** actions: { resume(), restart(), menu() } */
  constructor(actions) {
    this.actions = actions;
    this.isOpen = false;
    this.index = 0;
    this.root = document.getElementById('pause');
    const list = this.root.querySelector('.pause-items');
    this.buttons = ITEMS.map(([act, label], i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn pause-btn';
      b.textContent = label;
      b.addEventListener('click', () => this.activate(i));
      b.addEventListener('pointerenter', () => this.select(i));
      list.appendChild(b);
      return b;
    });
    // Kaappausvaiheessa ennen Input-luokkaa: tauon aikana näppäimet eivät päädy ajoon
    // (esim. Enter ei saa käynnistää etappia uudelleen jatkettaessa)
    addEventListener('keydown', (e) => this.onKey(e), true);
  }

  open() {
    this.isOpen = true;
    this.root.hidden = false;
    document.body.classList.add('paused');
    this.select(0);
  }

  close() {
    this.isOpen = false;
    this.root.hidden = true;
    document.body.classList.remove('paused');
  }

  select(i) {
    this.index = (i + ITEMS.length) % ITEMS.length;
    this.buttons.forEach((b, k) => b.classList.toggle('selected', k === this.index));
  }

  activate(i = this.index) {
    if (!this.isOpen) return;
    this.actions[ITEMS[i][0]]();
  }

  onKey(e) {
    if (!this.isOpen) return;
    switch (e.code) {
      case 'Escape': if (!e.repeat) this.activate(0); break;
      case 'ArrowUp': case 'KeyW': this.select(this.index - 1); break;
      case 'ArrowDown': case 'KeyS': this.select(this.index + 1); break;
      case 'Enter': case 'NumpadEnter': case 'Space': if (!e.repeat) this.activate(); break;
      default: return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  }
}
