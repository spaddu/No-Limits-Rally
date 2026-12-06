// Pelin musiikki: MP3-soittolista (music/*.mp3) satunnaisessa järjestyksessä. Sama kappale ei
// soi kahdesti peräkkäin. Soitto jatkuu katkeamatta valikon, ajon ja radan latauksen välillä:
// selain dekoodaa ja soittaa tiedoston omassa säikeessään, joten raskas lataus ei katkaise sitä.
// Kun musiikki kytketään pois ja takaisin, kappale jatkuu samasta kohdasta.
//
// Kappaleen lisääminen: kopioi MP3 music-kansioon ja lisää sen nimi TRACKS-listaan.
// Omat kappaleet on renderöity tools/musicSynth.js:n syntetisaattorista (tools/renderMusic.html).

const TRACKS = [
  'music/Full_Throttle.mp3',
  'music/Gravel_Run.mp3',
  'music/Island_Drift.mp3',
];

const VOLUME = 0.7;    // perustaso (MP3:t on normalisoitu); audio.js kertoo tämän MENU_VOLUME- tai DRIVE_MUSIC-arvolla

export class MenuMusic {
  constructor(ctx, dest) {
    this.ctx = ctx;
    this.playing = false;
    this.current = -1;

    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(dest);

    this.el = new Audio();
    this.el.preload = 'auto';
    this.el.addEventListener('ended', () => this.next());
    this.el.addEventListener('error', () => { if (this.playing) setTimeout(() => this.next(), 1000); });
    ctx.createMediaElementSource(this.el).connect(this.out);
    this.next(false);
  }

  /** Seuraava kappale satunnaisesti (ei sama kuin edellinen); play = aloitetaanko soitto heti. */
  next(play = this.playing) {
    const options = TRACKS.map((_, i) => i).filter((i) => i !== this.current || TRACKS.length === 1);
    this.current = options[(Math.random() * options.length) | 0];
    this.el.src = TRACKS[this.current];
    if (play) this.el.play().catch(() => {});
  }

  /**
   * Käynnistää tai jatkaa soittoa siitä, mihin jäätiin. level = voimakkuuskerroin
   * (1 = VOLUME, 0 = hiljaa); soidessa vain säätää sitä.
   */
  start(level = 1) {
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(VOLUME * level, t, this.playing ? 0.4 : 0.25);
    if (this.playing) return;
    this.playing = true;
    clearTimeout(this.pauseTimer);
    this.el.play().catch(() => {});
  }

  /** Pysäyttää soiton (häivytys); kappale jatkuu myöhemmin samasta kohdasta. */
  stop() {
    if (!this.playing) return;
    this.playing = false;
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(0, t, 0.12);
    clearTimeout(this.pauseTimer);
    this.pauseTimer = setTimeout(() => { if (!this.playing) this.el.pause(); }, 500);
  }
}
