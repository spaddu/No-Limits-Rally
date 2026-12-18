// Ruudun päälle aukeavat valikot ajon aikana:
//   PauseMenu    taukovalikko (Esc tai kosketuksella Menu-nappi): Resume, Restart, Main Menu.
//                Peli on pysähdyksissä (fysiikka ja ajanotto eivät etene).
//   ResultsMenu  tulosikkuna maaliin tulon jälkeen: aika, ennätys sekä Retry ja Main Menu.
// Näppäimet: ↑/↓ (W/S) valitsee, Enter/Space vahvistaa, Esc = escAction.

import { formatMoney, adRaceExtra, AD_REWARDS } from './economy.js';
import { ads } from './ads.js';
import { moneyAdsAllowed } from './upgrades.js';

const VIDEO_ICON = '<svg class="ad-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="14" height="14" rx="2.5"/><path d="M16.5 10.2 21.5 7v10l-5-3.2z"/></svg>';
import { formatTime } from './stage.js';
import { starsFor, nextStarTime, starsHtml, MAX_STARS, hasTrophy, trophyHtml, trophyTime } from './stars.js';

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

/** Tulosikkuna maaliin tulon jälkeen. actions: { retry(), menu(), double() → Promise<boolean> } */
export class ResultsMenu extends OverlayMenu {
  constructor(actions) {
    super('results', [['retry', 'Retry'], ['menu', 'Main Menu']], actions,
      { escAction: 'menu', bodyClass: 'results-open' });
    this.stageEl = this.root.querySelector('.res-stage');
    this.carEl = this.root.querySelector('.res-car');
    this.timeEl = this.root.querySelector('.res-time');
    this.bestEl = this.root.querySelector('.res-best');
    this.panel = this.root.querySelector('.results-panel');
    this.starsEl = this.root.querySelector('.res-stars');
    this.starsMsg = this.root.querySelector('.res-stars-msg');
    this.confetti = this.root.querySelector('.res-confetti');
    this.unlocksEl = this.root.querySelector('.res-unlocks');
    this.moneyEl = this.root.querySelector('.res-money');
    this.trophyEl = this.root.querySelector('.res-trophy');
    // Palkintomainos: ajopalkkio kaksinkertaiseksi (ads.js, economy.js AD_REWARDS)
    this.adEl = document.createElement('div');
    this.adEl.className = 'res-ad';
    this.adEl.hidden = true;
    this.root.querySelector('.res-side .pause-items').before(this.adEl);
  }

  /** Tuplausnappi rahojen alle (tai mainoseston ilmoitus). */
  showAdOffer(reward) {
    const el = this.adEl;
    this.reward = reward;
    const extra = reward && moneyAdsAllowed() ? adRaceExtra(reward) : 0;   // 0 = ei tarjousta
    el.className = 'res-ad';
    if (reward && extra > 0 && ads.rewardedAvailable) {
      el.innerHTML = `<button type="button" class="btn ad-btn">${VIDEO_ICON}<span>${AD_REWARDS.raceMultiplier}× race pay</span><b>+${formatMoney(extra)}</b></button>
        <span class="ad-note"></span>`;
      el.querySelector('button').addEventListener('click', () => this.watchAd(extra));
      el.hidden = false;
    } else if (reward && extra > 0 && ads.blockedNotice) {
      el.innerHTML = '<span class="ad-note">Video rewards are unavailable with an ad blocker.</span>';
      el.hidden = false;
    } else {
      el.innerHTML = '';
      el.hidden = true;
    }
  }

  async watchAd(extra) {
    const btn = this.adEl.querySelector('button');
    if (!btn || btn.disabled) return;
    btn.disabled = true;
    const ok = await this.actions.double();
    if (!this.isOpen) return;
    if (!ok) {
      // Ei palkintoa: pelaaja voi yrittää myöhemmin
      btn.disabled = false;
      this.adEl.querySelector('.ad-note').textContent = 'No video available right now. Try again later.';
      return;
    }
    // Palkinto näkyviin: uusi rivi ja kokonaissumma juoksee uuteen arvoon
    const total = this.moneyEl.querySelector('.rm-total');
    const row = document.createElement('div');
    row.className = 'rm-row bonus ad-row';
    row.innerHTML = `<span>${VIDEO_ICON} Video bonus</span><b>${formatMoney(extra)}</b>`;
    total.before(row);
    const from = this.reward.total;
    this.reward = { ...this.reward, total: from + extra };
    this.countUp(total.querySelector('b'), from + extra, 0, from);
    total.classList.remove('flash');
    void total.offsetWidth;
    total.classList.add('flash');
    this.adEl.innerHTML = '<span class="ad-note ok">Reward added!</span>';
  }

  /**
   * result = Stage.result, track = tracks.js, car = cars.js,
   * prevBestAny = paras aika ennen tätä ajoa millä tahansa autolla (tähdet ennen ajoa).
   */
  show(result, track, car, prevBestAny = null, unlocked = [], reward = null) {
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
    this.showStars(track.id, result.time, prevBestAny);
    // Palkkio (economy.js) tähtiviestin jälkeen, sitten uudet avaukset ja lopuksi painikkeet
    const msg = parseFloat(this.panel.style.getPropertyValue('--msg-delay'));
    let at = msg + 0.3;
    this.moneyEl.hidden = !reward;
    if (reward) {
      // Erittely riveittäin (rivit tulevat näkyviin vuorotellen), lopuksi kokonaissumma juoksee
      const rows = [['Finish', reward.finish]];
      if (reward.stars) rows.push([`<i class="rm-stars">${'★'.repeat(reward.stars)}</i> ${reward.stars > 1 ? 'Stars' : 'Star'}`, reward.starMoney]);
      if (reward.bonus) rows.push([`New ${reward.newStars > 1 ? 'stars' : 'star'} bonus`, reward.bonus, 'bonus']);
      if (reward.trophyBonus) rows.push(['Platinum trophy', reward.trophyBonus, 'bonus trophy-row']);
      this.moneyEl.innerHTML = rows.map(([label, v, cls], i) =>
        `<div class="rm-row${cls ? ` ${cls}` : ''}" style="--i:${i}"><span>${label}</span><b>${formatMoney(v)}</b></div>`).join('')
        + `<div class="rm-total" style="--i:${rows.length}"><span>Total</span><b>+${formatMoney(0)}</b></div>`;
      this.panel.style.setProperty('--money-delay', `${at}s`);
      const totalAt = at + rows.length * 0.15;
      this.countUp(this.moneyEl.querySelector('.rm-total b'), reward.total, totalAt);
      at = totalAt + 0.3;
    }
    this.showAdOffer(reward);
    if (!this.adEl.hidden) {
      this.panel.style.setProperty('--ad-delay', `${at}s`);
      at += 0.3;
    }
    // Uudet avaukset (progression.js)
    this.unlocksEl.hidden = !unlocked.length;
    this.unlocksEl.innerHTML = unlocked.length
      ? `<b>Unlocked!</b>${unlocked.map((u) => `<span>${u.label}</span>`).join('')}` : '';
    if (unlocked.length) {
      this.panel.style.setProperty('--unlock-delay', `${at}s`);
      at += 0.35;
    }
    this.panel.style.setProperty('--btn-delay', `${Math.max(msg + 0.3, at + 0.1)}s`);
    this.open();
    // Animaatio alusta: tähdet pamahtavat yksi kerrallaan, sen jälkeen viesti ja painikkeet
    this.panel.classList.remove('animate');
    void this.panel.offsetWidth;
    this.panel.classList.add('animate');
  }

  close() {
    super.close();
    for (const t of this.timers ?? []) clearTimeout(t);
    this.timers = [];
    cancelAnimationFrame(this.countRaf);
  }

  /** Palkkiosumma juoksee nollasta loppusummaan (alkaa delay sekunnin päästä). */
  countUp(el, total, delay, from = 0) {
    cancelAnimationFrame(this.countRaf);
    const DUR = 0.9;
    let t0 = null;
    const step = (t) => {
      t0 ??= t + delay * 1000;
      const k = Math.min(1, Math.max(0, (t - t0) / (DUR * 1000)));
      el.textContent = `+${formatMoney(Math.round((from + (1 - (1 - k) ** 3) * (total - from)) / 10) * 10)}`;
      if (k < 1) this.countRaf = requestAnimationFrame(step);
    };
    this.countRaf = requestAnimationFrame(step);
  }

  /** Tähtirivi, viesti ja 2–3 tähden ajosta pieni juhlinta (stars.js). */
  showStars(trackId, time, prevBestAny) {
    const stars = starsFor(trackId, time);
    const before = starsFor(trackId, prevBestAny);
    this.starsEl.innerHTML = starsHtml(stars, 'stars res-star-row');
    // Ajoitus (s): tähdet STAR_START + i · STAR_GAP, osuma STAR_HIT myöhemmin; sitten viesti ja painikkeet
    const STAR_START = 0.35, STAR_GAP = 0.42, STAR_HIT = 0.22;
    const hitAt = (i) => STAR_START + i * STAR_GAP + STAR_HIT;
    this.starsEl.querySelectorAll('.star').forEach((s, i) => s.style.setProperty('--d', `${STAR_START + i * STAR_GAP}s`));
    const msgAt = hitAt(MAX_STARS - 1) + 0.2;
    this.panel.style.setProperty('--msg-delay', `${msgAt}s`);
    this.panel.style.setProperty('--btn-delay', `${msgAt + 0.3}s`);
    this.panel.style.setProperty('--burst-at', `${hitAt(Math.max(0, stars - 1))}s`);
    // Paneeli tärähtää jokaisen tähden osuessa (ansaittu tähti kovemmin)
    for (const t of this.timers ?? []) clearTimeout(t);
    this.timers = Array.from({ length: MAX_STARS }, (_, i) => setTimeout(() => {
      const cls = i < stars ? 'thump' : 'thud';
      this.panel.classList.remove('thump', 'thud');
      void this.panel.offsetWidth;
      this.panel.classList.add(cls);
    }, hitAt(i) * 1000));
    const gained = stars - before;
    const title = ['No stars this time', 'Stage cleared', 'Great drive!', 'Perfect run!'][stars];
    const next = nextStarTime(trackId, time);
    let sub = '';
    if (next !== null) sub = `Next star under ${formatTime(next)}  (−${(time - next).toFixed(2)} s)`;
    else sub = 'All stars on this stage!';
    const tag = gained > 0 && before > 0 ? `<span class="new-star">+${gained} ★</span>`
      : gained > 0 ? '<span class="new-star">New!</span>' : '';
    this.starsMsg.innerHTML = `<b>${title}</b>${tag}<span>${sub}</span>`;
    // Salainen pokaali: juhla ensimmäisellä kerralla; 3 tähden ajon jälkeen kerrotaan, paljonko
    // nopeammin pitää ajaa (sekunnit ja sadasosat), jos pokaali puuttuu
    const trophyNow = hasTrophy(trackId, time);
    const newTrophy = trophyNow && !hasTrophy(trackId, prevBestAny);
    const tt = trophyTime(trackId);
    const hint = stars === MAX_STARS && tt !== null && !trophyNow && !hasTrophy(trackId, prevBestAny);
    const short = hint ? Math.max(0.01, Math.ceil((time - tt) * 100 - 1e-6) / 100) : 0;   // s, ylöspäin sadasosiin
    this.trophyEl.className = `res-trophy${newTrophy ? ' won' : hint ? ' hint' : ''}`;
    this.trophyEl.innerHTML = newTrophy ? `${trophyHtml('big')}<b>Platinum trophy!</b>`
      : hint ? `${trophyHtml('mini')}<span>Drive ${short.toFixed(2)} s faster to win the trophy</span>` : '';
    this.panel.classList.toggle('celebrate', stars >= 2);
    this.panel.classList.toggle('perfect', stars === MAX_STARS);
    this.confetti.textContent = '';
    if (stars >= 2) this.burst(stars === MAX_STARS ? 46 : 24);
    if (newTrophy) this.burst(40);
  }

  /** Konfettipurske tulospaneelin yläosasta (CSS-animaatio). */
  burst(n) {
    const colors = ['#ffc21a', '#ffffff', '#ff7a2f', '#ffe27a', '#5fd3ff'];
    for (let i = 0; i < n; i++) {
      const p = document.createElement('i');
      p.style.setProperty('--x', `${(Math.random() - 0.5) * 520}px`);
      p.style.setProperty('--y', `${-60 - Math.random() * 180}px`);
      p.style.setProperty('--r', `${(Math.random() - 0.5) * 900}deg`);
      p.style.setProperty('--d', `calc(var(--burst-at, 0.8s) + ${(Math.random() * 0.25).toFixed(2)}s)`);
      p.style.setProperty('--t', `${1.1 + Math.random() * 0.9}s`);
      p.style.background = colors[i % colors.length];
      this.confetti.appendChild(p);
    }
  }
}
