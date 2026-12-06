// MUSIIKIN LÄHDE: pelin kappaleet syntetisaattorina (Web Audio API). Peli ei käytä tätä
// suoraan, vaan soittaa näistä renderöidyt MP3:t (js/music.js, music/*.mp3). Kappaleita voi
// muokata tässä ja renderöidä uudelleen: tools/renderMusic.html (katso ohje sieltä).
//
// Alkuperäinen kuvaus: kolmen oman retrokappaleen (chiptune/synthwave) soittolista,
// syntetisoitu Web Audio API:lla. Kappaleet soivat satunnaisessa järjestyksessä (sama kappale ei kahdesti
// peräkkäin). Soittolista jatkuu katkeamatta valikon, ajon ja latauksen välillä: soitto ei ala
// alusta, vaan jatkaa siitä mihin jäi (myös kun musiikki kytketään pois ja takaisin päälle).
//
// Kappaleet (SONGS):
//   1. "Full Throttle"  a-molli, 150 bpm   Am F C G – alkuperäinen valikkokappale
//   2. "Gravel Run"     e-molli, 160 bpm   Em C G D – suoraviivainen ja kova, neljäsosakomppi
//   3. "Island Drift"   D-duuri, 136 bpm   D A Bm G – kevyempi, puolitettu rumpukomppi
// Jokainen kappale on neljä 8 tahdin osaa: intro, melodia, nouseva väliosa ja melodia uudelleen.
// Kappale soitetaan kahdesti (toisella kerralla ilman hiljaista intron alkua), sitten vaihdetaan.
//
// Ajastus: setInterval katsoo 0,2 s eteenpäin ja ajastaa nuotit äänikontekstin kelloon,
// joten tempo pysyy tasaisena, vaikka pääsäie olisi hetken kiireinen.

const VOLUME = 0.42;
const REPEATS = 2;            // montako kertaa kappale soitetaan ennen vaihtoa
const LOOP_BAR = 4;           // toisella kierroksella aloitetaan tästä tahdista

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Soinnut: arpeggion sävelet, matalampi taustamatto ja basson pohjasävel
const CHORDS = {
  Am: { arp: [69, 72, 76], pad: [57, 60, 64], bass: 45 },
  F: { arp: [65, 69, 72], pad: [57, 60, 65], bass: 41 },
  C: { arp: [67, 72, 76], pad: [55, 60, 64], bass: 48 },
  G: { arp: [67, 71, 74], pad: [55, 59, 62], bass: 43 },
  E: { arp: [68, 71, 76], pad: [56, 59, 64], bass: 40 },
  Dm: { arp: [69, 74, 77], pad: [57, 62, 65], bass: 38 },
  Em: { arp: [64, 67, 71], pad: [55, 59, 64], bass: 40 },
  D: { arp: [66, 69, 74], pad: [54, 57, 62], bass: 38 },
  B: { arp: [66, 71, 75], pad: [54, 59, 63], bass: 47 },
  Bm: { arp: [66, 71, 74], pad: [54, 59, 62], bass: 47 },
  A: { arp: [64, 69, 73], pad: [57, 61, 64], bass: 45 },
};

// --- Kappale 1: Full Throttle (alkuperäinen) -------------------------------------------------
// Melodiat tahdeittain: [kuudestoistaosa, MIDI-sävel, pituus kuudestoistaosina]
const FT_B = [
  [[0, 76, 3], [3, 81, 3], [6, 76, 2], [8, 74, 2], [10, 72, 2], [12, 74, 4]],
  [[0, 72, 3], [3, 77, 3], [6, 72, 2], [8, 69, 2], [10, 72, 2], [12, 77, 4]],
  [[0, 79, 3], [3, 76, 3], [6, 72, 2], [8, 76, 2], [10, 79, 2], [12, 84, 4]],
  [[0, 83, 4], [4, 81, 2], [6, 79, 2], [8, 74, 4], [12, 71, 2], [14, 74, 2]],
  [[0, 76, 3], [3, 81, 3], [6, 83, 2], [8, 84, 4], [12, 83, 2], [14, 81, 2]],
  [[0, 81, 3], [3, 79, 3], [6, 77, 2], [8, 76, 2], [10, 77, 2], [12, 81, 4]],
  [[0, 79, 3], [3, 77, 3], [6, 74, 2], [8, 71, 2], [10, 74, 2], [12, 79, 4]],
  [[0, 80, 4], [4, 83, 4], [8, 88, 6]],
];
const FT_C = [
  [[0, 86, 2], [2, 81, 2], [4, 77, 2], [6, 86, 2], [8, 84, 2], [10, 81, 2], [12, 77, 2], [14, 81, 2]],
  [[0, 84, 2], [2, 81, 2], [4, 76, 2], [6, 84, 2], [8, 83, 2], [10, 81, 2], [12, 76, 2], [14, 81, 2]],
  [[0, 81, 2], [2, 77, 2], [4, 72, 2], [6, 81, 2], [8, 79, 2], [10, 77, 2], [12, 72, 2], [14, 77, 2]],
  [[0, 80, 2], [2, 76, 2], [4, 71, 2], [6, 80, 2], [8, 83, 4], [12, 88, 4]],
];

// --- Kappale 2: Gravel Run -------------------------------------------------------------------
const GR_B = [
  [[0, 83, 2], [2, 79, 2], [4, 76, 2], [6, 79, 2], [8, 83, 3], [11, 86, 3], [14, 83, 2]],
  [[0, 84, 4], [4, 83, 2], [6, 79, 2], [8, 76, 4], [12, 79, 4]],
  [[0, 79, 2], [2, 83, 2], [4, 86, 2], [6, 83, 2], [8, 79, 3], [11, 78, 3], [14, 79, 2]],
  [[0, 78, 4], [4, 74, 2], [6, 78, 2], [8, 81, 6], [14, 78, 2]],
  [[0, 83, 2], [2, 79, 2], [4, 76, 2], [6, 79, 2], [8, 88, 4], [12, 86, 4]],
  [[0, 84, 3], [3, 83, 3], [6, 79, 2], [8, 84, 2], [10, 88, 2], [12, 84, 4]],
  [[0, 86, 3], [3, 84, 3], [6, 81, 2], [8, 78, 4], [12, 81, 4]],
  [[0, 83, 4], [4, 87, 4], [8, 90, 6]],
];
const GR_C = [
  [[0, 81, 2], [2, 84, 2], [4, 88, 2], [6, 84, 2], [8, 81, 2], [10, 84, 2], [12, 88, 4]],
  [[0, 84, 2], [2, 88, 2], [4, 91, 2], [6, 88, 2], [8, 84, 2], [10, 88, 2], [12, 91, 4]],
  [[0, 86, 2], [2, 90, 2], [4, 93, 2], [6, 90, 2], [8, 86, 4], [12, 90, 4]],
  [[0, 83, 2], [2, 87, 2], [4, 90, 2], [6, 87, 2], [8, 83, 4], [12, 87, 4]],
];

// --- Kappale 3: Island Drift -----------------------------------------------------------------
const ID_B = [
  [[0, 78, 2], [2, 81, 2], [4, 86, 4], [8, 85, 2], [10, 83, 2], [12, 81, 4]],
  [[0, 76, 2], [2, 81, 2], [4, 85, 4], [8, 83, 2], [10, 81, 2], [12, 76, 4]],
  [[0, 78, 3], [3, 83, 3], [6, 86, 2], [8, 85, 2], [10, 83, 2], [12, 78, 4]],
  [[0, 79, 4], [4, 83, 4], [8, 81, 2], [10, 79, 2], [12, 78, 4]],
  [[0, 78, 2], [2, 81, 2], [4, 86, 4], [8, 88, 4], [12, 86, 4]],
  [[0, 85, 2], [2, 83, 2], [4, 81, 4], [8, 76, 2], [10, 78, 2], [12, 81, 4]],
  [[0, 83, 3], [3, 81, 3], [6, 79, 2], [8, 78, 2], [10, 79, 2], [12, 83, 4]],
  [[0, 81, 4], [4, 85, 4], [8, 88, 6]],
];
const ID_C = [
  [[0, 83, 2], [2, 86, 2], [4, 90, 2], [6, 86, 2], [8, 83, 2], [10, 86, 2], [12, 90, 4]],
  [[0, 83, 2], [2, 86, 2], [4, 91, 2], [6, 86, 2], [8, 83, 2], [10, 86, 2], [12, 91, 4]],
  [[0, 86, 2], [2, 90, 2], [4, 93, 2], [6, 90, 2], [8, 86, 2], [10, 90, 2], [12, 93, 4]],
  [[0, 85, 2], [2, 88, 2], [4, 93, 4], [8, 88, 4], [12, 85, 4]],
];

/**
 * Kappaleet. Osat (8 tahtia kukin): chords = soinnut tahdeittain, mel = melodia tahdeittain
 * (lyhyempi lista kiertää), lift = arpeggion nosto (puolisävelaskelina), intro = hiljainen alku.
 * drums: 'four' = bassorumpu joka iskulla, 'half' = puolitettu (bassorumpu 1 ja 3+, virvel 3).
 */
const SONGS = [
  {
    name: 'Full Throttle', bpm: 150, drums: 'four', arpSeq: [0, 1, 2, 1], leadDetune: 9,
    sections: [
      { chords: ['Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'G'], intro: true },
      { chords: ['Am', 'F', 'C', 'G', 'Am', 'F', 'G', 'E'], mel: FT_B, pad: true },
      { chords: ['Dm', 'Am', 'F', 'E', 'Dm', 'Am', 'F', 'E'], mel: FT_C, pad: true, lift: 12, push: true },
      { chords: ['Am', 'F', 'C', 'G', 'Am', 'F', 'G', 'E'], mel: FT_B, pad: true },
    ],
  },
  {
    name: 'Gravel Run', bpm: 160, drums: 'four', arpSeq: [0, 2, 1, 2], leadDetune: 14,
    sections: [
      { chords: ['Em', 'C', 'G', 'D', 'Em', 'C', 'G', 'D'], intro: true },
      { chords: ['Em', 'C', 'G', 'D', 'Em', 'C', 'D', 'B'], mel: GR_B, pad: true },
      { chords: ['Am', 'C', 'D', 'B', 'Am', 'C', 'D', 'B'], mel: GR_C, pad: true, lift: 12, push: true },
      { chords: ['Em', 'C', 'G', 'D', 'Em', 'C', 'D', 'B'], mel: GR_B, pad: true },
    ],
  },
  {
    name: 'Island Drift', bpm: 136, drums: 'half', arpSeq: [0, 1, 2, 0, 2, 1], leadDetune: 6,
    sections: [
      { chords: ['D', 'A', 'Bm', 'G', 'D', 'A', 'Bm', 'G'], intro: true },
      { chords: ['D', 'A', 'Bm', 'G', 'D', 'A', 'G', 'A'], mel: ID_B, pad: true },
      { chords: ['Bm', 'G', 'D', 'A', 'Bm', 'G', 'D', 'A'], mel: ID_C, pad: true, lift: 12 },
      { chords: ['D', 'A', 'Bm', 'G', 'D', 'A', 'G', 'A'], mel: ID_B, pad: true },
    ],
  },
];
export { SONGS };
const songBars = (song) => song.sections.length * 8;

export class MenuMusic {
  constructor(ctx, dest) {
    this.ctx = ctx;
    this.playing = false;
    this.timer = null;
    // Soittolistan kohta säilyy, vaikka soitto pysähtyy välillä (start jatkaa tästä)
    this.song = null;
    this.nextSong();

    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(dest);
    // Sidechain-pumppaus: basso, matto ja arpeggio painuvat hetkeksi jokaisella bassorummulla
    this.duck = ctx.createGain();
    this.duck.connect(this.out);
    // Kaiku melodialle (pisteellinen kahdeksasosa)
    this.delay = ctx.createDelay(1);
    this.delay.delayTime.value = this.stepLen * 3;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const dl = ctx.createBiquadFilter();
    dl.type = 'lowpass';
    dl.frequency.value = 2600;
    this.delay.connect(dl);
    dl.connect(fb);
    fb.connect(this.delay);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.24;
    dl.connect(this.wet);
    this.wet.connect(this.out);

    // Kohina rummuille ja 25 %:n pulssiaalto arpeggiolle (klassinen chiptune-sointi)
    const sr = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, sr, sr);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const N = 32;
    const real = new Float32Array(N), imag = new Float32Array(N);
    for (let k = 1; k < N; k++) imag[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * 0.25);
    this.pulse = ctx.createPeriodicWave(real, imag);
  }

  /** Seuraava kappale satunnaisesti (ei sama kuin edellinen), alusta. */
  nextSong() {
    const prev = this.song;
    const options = SONGS.filter((s) => s !== prev);
    this.song = options[(Math.random() * options.length) | 0];
    this.stepLen = 60 / this.song.bpm / 4;   // kuudestoistaosa (s)
    this.step = 0;
    this.round = 0;
    if (this.delay) this.delay.delayTime.setValueAtTime(this.stepLen * 3, this.ctx.currentTime);
  }

  /**
   * Käynnistää tai jatkaa soittoa siitä, mihin jäätiin. level = voimakkuuskerroin
   * (1 = VOLUME, 0 = hiljaa mutta soittolista etenee); soidessa vain säätää sitä.
   */
  start(level = 1) {
    this.level = level;
    const t = this.ctx.currentTime;
    if (this.playing) {
      this.out.gain.cancelScheduledValues(t);
      this.out.gain.setTargetAtTime(VOLUME * level, t, 0.4);
      return;
    }
    this.playing = true;
    this.nextTime = t + 0.08;   // jatketaan samasta kohdasta (this.step)
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(VOLUME * level, t, 0.25);
    clearInterval(this.timer);
    this.timer = setInterval(() => this.schedule(), 25);
    this.schedule();
  }

  stop() {
    if (!this.playing) return;
    this.playing = false;
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(0, t, 0.12);
    clearInterval(this.timer);
    this.timer = null;
  }

  /** Ajastaa nuotit seuraavan 0,2 sekunnin ajalta. */
  schedule() {
    const now = this.ctx.currentTime;
    // Jos pääsäie on ollut jumissa (radan rakennus, taustavälilehti), hypätään ajassa eteenpäin
    // eikä soiteta väliin jääneitä nuotteja kerralla.
    if (this.nextTime < now - 0.05) {
      const missed = Math.ceil((now - this.nextTime) / this.stepLen);
      for (let i = 0; i < missed; i++) this.advance();
      this.nextTime += missed * this.stepLen;
    }
    while (this.nextTime < now + 0.2) {
      this.playStep(this.step, this.nextTime);
      this.nextTime += this.stepLen;   // ennen advancea: kappaleen vaihto muuttaa askeleen pituutta
      this.advance();
    }
  }

  /** Seuraava kuudestoistaosa; kappaleen lopussa toisto tai seuraava kappale. */
  advance() {
    this.step++;
    if (this.step < songBars(this.song) * 16) return;
    this.round++;
    if (this.round < REPEATS) this.step = LOOP_BAR * 16;
    else this.nextSong();
  }

  playStep(step, t) {
    const song = this.song;
    const STEP = this.stepLen;
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const sec = song.sections[Math.floor(bar / 8)];
    const inSec = bar % 8;
    const chord = CHORDS[sec.chords[inSec]];
    const sectionStart = inSec === 0;
    const fillBar = inSec === 7;
    const full = !(sec.intro && inSec < 4);
    const half = song.drums === 'half';

    // --- Rummut ---
    if (s === 0 && sectionStart && bar >= 4) this.crash(t);
    const beat = half ? s === 0 || s === 10 : s % 4 === 0;
    const kickOn = !(sec.intro && inSec < 2) && (beat || (sec.push && s === 14) || (fillBar && s === 10));
    if (kickOn) this.kick(t);
    if (full) {
      if (half ? s === 8 : s === 4 || s === 12) this.snare(t, 1);
      if (fillBar && s >= 13) this.snare(t, 0.55 + (s - 13) * 0.2);
      if (s % 4 === 2) this.hat(t, true);
    }
    if (s % 2 === 1 || (!full && s % 4 === 2)) this.hat(t, false);

    // --- Basso: oktaavia pumppaava kahdeksasosakomppi ---
    if (s % 2 === 0) {
      const up = s % 4 === 2;
      this.bass(t, chord.bass + (up ? 12 : 0), STEP * 1.7);
    }

    // --- Taustamatto tahdin alussa (melodiaosissa) ---
    if (s === 0 && sec.pad) this.pad(t, chord.pad, STEP * 16);

    // --- Arpeggio: soinnun sävelet kuudestoistaosina (kuvio kappaleen mukaan) ---
    if (full) {
      const seq = song.arpSeq;
      const note = chord.arp[seq[s % seq.length]] + (s % 8 >= 4 ? 12 : 0) + (sec.lift ?? 0) - 12;
      this.arp(t, note, sec.mel ? 0.035 : 0.055);
    }

    // --- Melodia ---
    const mel = sec.mel?.[inSec % sec.mel.length];
    if (mel) for (const [ms, note, len] of mel) if (ms === s) this.lead(t, note, len * STEP, song.leadDetune);
  }

  // ------------------------------------------------------------- Soittimet

  env(t, peak, attack, decay, dest) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(dest);
    return g;
  }

  noiseHit(t, type, freq, q, peak, decay, dest = this.out) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    src.connect(f);
    f.connect(this.env(t, peak, 0.002, decay, dest));
    src.start(t, Math.random() * 0.5);
    src.stop(t + decay + 0.05);
  }

  kick(t) {
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    o.connect(this.env(t, 0.9, 0.003, 0.26, this.out));
    o.start(t);
    o.stop(t + 0.3);
    this.noiseHit(t, 'highpass', 3000, 0.7, 0.12, 0.015);
    // Pumppaus
    const g = this.duck.gain;
    g.setValueAtTime(0.4, t);
    g.linearRampToValueAtTime(1, t + 0.2);
  }

  snare(t, v) {
    this.noiseHit(t, 'bandpass', 1900, 0.8, 0.32 * v, 0.15);
    this.noiseHit(t, 'highpass', 5000, 0.7, 0.12 * v, 0.08);
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(200, t);
    o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
    o.connect(this.env(t, 0.22 * v, 0.002, 0.09, this.out));
    o.start(t);
    o.stop(t + 0.12);
  }

  hat(t, open) {
    this.noiseHit(t, 'highpass', 7500, 0.8, open ? 0.08 : 0.06, open ? 0.13 : 0.03);
  }

  crash(t) {
    this.noiseHit(t, 'highpass', 4200, 0.6, 0.16, 1.5);
  }

  bass(t, midi, dur) {
    const ctx = this.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 7;
    f.frequency.setValueAtTime(1500, t);
    f.frequency.exponentialRampToValueAtTime(260, t + dur);
    f.connect(this.env(t, 0.32, 0.004, dur, this.duck));
    for (const [type, mult] of [['sawtooth', 1], ['square', 0.5]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = mtof(midi) * mult;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  arp(t, midi, peak) {
    const o = this.ctx.createOscillator();
    o.setPeriodicWave(this.pulse);
    o.frequency.value = mtof(midi);
    o.connect(this.env(t, peak, 0.003, 0.09, this.duck));
    o.start(t);
    o.stop(t + 0.12);
  }

  pad(t, notes, dur) {
    const ctx = this.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1100;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.15);
    g.gain.setValueAtTime(0.05, t + dur - 0.2);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    f.connect(g);
    g.connect(this.duck);
    for (const n of notes) {
      for (const det of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(n);
        o.detune.value = det;
        o.connect(f);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
    }
  }

  lead(t, midi, dur, detune = 9) {
    const ctx = this.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 2.5;
    f.frequency.setValueAtTime(4200, t);
    f.frequency.exponentialRampToValueAtTime(2000, t + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.11, t + 0.12);
    g.gain.setValueAtTime(0.11, t + Math.max(0.12, dur - 0.03));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.09);
    f.connect(g);
    g.connect(this.out);
    g.connect(this.delay);
    // Vibrato pitkiin säveliin
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.8;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(dur > 0.3 ? 14 : 0, t + Math.min(0.3, dur));
    lfo.connect(depth);
    lfo.start(t);
    lfo.stop(t + dur + 0.12);
    for (const [type, det] of [['square', 0], ['sawtooth', detune]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = mtof(midi);
      o.detune.value = det;
      depth.connect(o.detune);
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.12);
    }
  }
}
