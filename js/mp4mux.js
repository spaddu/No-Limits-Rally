// Pieni MP4-kirjoitin H.264-videolle (WebCodecs VideoEncoder, avc-muoto). Ei ääntä.
// Rakenne: ftyp + moov (ennen dataa, jolloin video alkaa heti selaimessa) + mdat.
// Käyttö: const w = new Mp4Writer(width, height, fps); encoderin output → w.add(chunk, meta);
// lopuksi w.finish() → Blob (video/mp4).

const enc = new TextEncoder();

class Bytes {
  constructor() { this.parts = []; this.size = 0; }
  u8(v) { this.push(new Uint8Array([v & 255])); }
  u16(v) { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v); this.push(b); }
  u32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0); this.push(b); }
  str(s) { this.push(enc.encode(s)); }
  zeros(n) { this.push(new Uint8Array(n)); }
  push(b) { this.parts.push(b); this.size += b.length; }
  bytes() {
    const out = new Uint8Array(this.size);
    let o = 0;
    for (const p of this.parts) { out.set(p, o); o += p.length; }
    return out;
  }
}

/** Laatikko: koko + tyyppi + sisältö (fill kirjoittaa sisällön). full = [versio, liput]. */
function box(type, fill, full = null) {
  const b = new Bytes();
  if (full) { b.u8(full[0]); b.u8(full[1] >> 16); b.u8(full[1] >> 8); b.u8(full[1]); }
  fill?.(b);
  const out = new Bytes();
  out.u32(8 + b.size);
  out.str(type);
  out.push(b.bytes());
  return out.bytes();
}
const join = (...arrs) => { const b = new Bytes(); for (const a of arrs) b.push(a); return b.bytes(); };
const MATRIX = [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000];

export class Mp4Writer {
  constructor(width, height, fps) {
    this.width = width;
    this.height = height;
    this.fps = fps;
    this.timescale = 90000;
    this.samples = [];       // { data, key }
    this.avcC = null;        // decoderConfig.description
  }

  /** EncodedVideoChunk + metadata VideoEncoderin output-kutsusta. */
  add(chunk, meta) {
    if (meta?.decoderConfig?.description && !this.avcC) {
      const d = meta.decoderConfig.description;
      this.avcC = new Uint8Array(d instanceof ArrayBuffer ? d : d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
    }
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    this.samples.push({ data, key: chunk.type === 'key' });
  }

  finish() {
    if (!this.avcC) throw new Error('No avcC (decoder config) from the encoder');
    const n = this.samples.length;
    const delta = Math.round(this.timescale / this.fps);
    const mediaDur = n * delta;
    const movieDur = Math.round((n / this.fps) * 1000);
    const { width: W, height: H } = this;

    const build = (offsets) => {
      const mvhd = box('mvhd', (b) => {
        b.u32(0); b.u32(0); b.u32(1000); b.u32(movieDur);
        b.u32(0x00010000); b.u16(0x0100); b.zeros(10);
        MATRIX.forEach((m) => b.u32(m));
        b.zeros(24); b.u32(2);
      }, [0, 0]);
      const tkhd = box('tkhd', (b) => {
        b.u32(0); b.u32(0); b.u32(1); b.u32(0); b.u32(movieDur);
        b.zeros(8); b.u16(0); b.u16(0); b.u16(0); b.u16(0);
        MATRIX.forEach((m) => b.u32(m));
        b.u32(W << 16); b.u32(H << 16);
      }, [0, 3]);
      const mdhd = box('mdhd', (b) => {
        b.u32(0); b.u32(0); b.u32(this.timescale); b.u32(mediaDur);
        b.u16(0x55c4); b.u16(0);
      }, [0, 0]);
      const hdlr = box('hdlr', (b) => {
        b.u32(0); b.str('vide'); b.zeros(12); b.str('VideoHandler'); b.u8(0);
      }, [0, 0]);
      const vmhd = box('vmhd', (b) => { b.u16(0); b.zeros(6); }, [0, 1]);
      const dinf = box('dinf', (b) => b.push(box('dref', (d) => { d.u32(1); d.push(box('url ', null, [0, 1])); }, [0, 0])));
      const avc1 = box('avc1', (b) => {
        b.zeros(6); b.u16(1);
        b.u16(0); b.u16(0); b.zeros(12);
        b.u16(W); b.u16(H);
        b.u32(0x00480000); b.u32(0x00480000); b.u32(0); b.u16(1);
        b.zeros(32); b.u16(0x0018); b.u16(0xffff);
        b.push(box('avcC', (c) => c.push(this.avcC)));
      });
      const stsd = box('stsd', (b) => { b.u32(1); b.push(avc1); }, [0, 0]);
      const stts = box('stts', (b) => { b.u32(1); b.u32(n); b.u32(delta); }, [0, 0]);
      const keys = this.samples.map((s, i) => (s.key ? i + 1 : 0)).filter(Boolean);
      const stss = box('stss', (b) => { b.u32(keys.length); keys.forEach((k) => b.u32(k)); }, [0, 0]);
      const stsc = box('stsc', (b) => { b.u32(1); b.u32(1); b.u32(1); b.u32(1); }, [0, 0]);
      const stsz = box('stsz', (b) => { b.u32(0); b.u32(n); this.samples.forEach((s) => b.u32(s.data.length)); }, [0, 0]);
      const stco = box('stco', (b) => { b.u32(n); offsets.forEach((o) => b.u32(o)); }, [0, 0]);
      const stbl = box('stbl', (b) => b.push(join(stsd, stts, stss, stsc, stsz, stco)));
      const minf = box('minf', (b) => b.push(join(vmhd, dinf, stbl)));
      const mdia = box('mdia', (b) => b.push(join(mdhd, hdlr, minf)));
      const trak = box('trak', (b) => b.push(join(tkhd, mdia)));
      return box('moov', (b) => b.push(join(mvhd, trak)));
    };

    const ftyp = box('ftyp', (b) => { b.str('isom'); b.u32(0x200); b.str('isomiso2avc1mp41'); });
    // moov:n koko ei riipu siirtymien arvoista: lasketaan ensin nollilla, sitten oikeilla
    const moovSize = build(new Array(n).fill(0)).length;
    let off = ftyp.length + moovSize + 8;
    const offsets = this.samples.map((s) => { const o = off; off += s.data.length; return o; });
    const moov = build(offsets);
    const mdatSize = 8 + this.samples.reduce((a, s) => a + s.data.length, 0);
    const mdatHead = new Bytes();
    mdatHead.u32(mdatSize);
    mdatHead.str('mdat');
    return new Blob([ftyp, moov, mdatHead.bytes(), ...this.samples.map((s) => s.data)], { type: 'video/mp4' });
  }
}
