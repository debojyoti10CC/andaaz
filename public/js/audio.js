/** Playing her voice from one exact second to another, and recording speech in a noisy kitchen. */
let ctx = null, now = null; const kept = new Map();
export function audio() { ctx ??= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state !== 'running') ctx.resume().catch(() => {}); return ctx; }
export function load(url) {
  if (!kept.has(url)) { const p = fetch(url).then((r) => { if (!r.ok) throw new Error('No sound'); return r.arrayBuffer(); }).then((b) => audio().decodeAudioData(b)); p.catch(() => kept.delete(url)); kept.set(url, p); }
  return kept.get(url);
}
export function hush() { const n = now; now = null; if (n) { try { n.node.stop(); } catch { /* already over */ } n.end(false); } }
/** Resolves true when it played to the end, false when something else took over. */
export async function play(url, { from = 0, to } = {}) {
  hush(); const mine = now = { end() {} }, buffer = await load(url);
  if (now !== mine) return false;
  const c = audio(), node = c.createBufferSource(), gain = c.createGain(), length = Math.max(0.1, Math.min(to ?? buffer.duration, buffer.duration) - from), t = c.currentTime;
  node.buffer = buffer; node.connect(gain).connect(c.destination);
  gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(1, t + 0.03); gain.gain.setValueAtTime(1, t + Math.max(0.03, length - 0.08)); gain.gain.linearRampToValueAtTime(0, t + length);
  return new Promise((done) => { mine.node = node; mine.end = done; node.onended = () => { if (now === mine) { now = null; done(true); } }; node.start(t, from, length); });
}
export const playing = () => !!now;

export function toWav(samples, rate) {
  const step = rate / 16000, n = Math.floor(samples.length / step), buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    let sum = 0, k = 0;
    for (let j = Math.floor(i * step); j < Math.min(samples.length, Math.floor((i + 1) * step)); j++) { sum += samples[j]; k++; }
    v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, k ? sum / k : 0)) * 32767, true);
  }
  return buf;
}

/**
 * Decides what is speech. A cooker or a frying pan is loud but steady, and speech has gaps, so the quietest fifth of
 * the last few seconds is taken as the noise of the room, and only sound well above it counts as talking.
 */
export class Gate {
  constructor(keep = 90) { this.keep = keep; this.seen = []; }
  loud(rms) { this.seen.push(rms); if (this.seen.length > this.keep) this.seen.shift(); const room = [...this.seen].sort((a, b) => a - b)[Math.floor(this.seen.length * 0.2)]; return rms > Math.max(0.012, room * 2.4); }
}
/** Cuts a stream of sound into clips at pauses. Plain logic, no browser needed. */
export class Cutter {
  /** pause: silence that may end a clip once it is `min` long. max: longest clip. rest: silence that ends the turn. */
  constructor({ rate, min, max, pause, rest, onClip, onRest }) { Object.assign(this, { rate, min, max, pause, rest, onClip, onRest }); this.gate = new Gate(); this.reset(); }
  reset() { this.pre = []; this.cur = []; this.quiet = 0; this.spoke = 0; this.ever = false; }
  push(block) {
    const ms = block.length / this.rate * 1000; let sum = 0; for (const x of block) sum += x * x;
    const loud = this.gate.loud(Math.sqrt(sum / block.length));
    if (!this.cur.length) {
      this.pre.push(block); if (this.pre.length * ms > 400) this.pre.shift();
      if (loud) { this.cur = [...this.pre]; this.pre = []; this.spoke = ms; this.quiet = 0; }
      else if (this.ever && (this.quiet += ms) >= this.rest) { this.ever = false; this.onRest?.(); }
      return loud;
    }
    this.cur.push(block); if (loud) { this.spoke += ms; this.quiet = 0; } else this.quiet += ms;
    const total = this.cur.length * ms;
    if (total >= this.max || (this.quiet >= this.pause && total >= this.min) || this.quiet >= this.rest) this.flush();
    return loud;
  }
  flush() {
    const blocks = this.cur, spoke = this.spoke; this.cur = []; this.pre = []; this.spoke = 0;
    if (!blocks.length || spoke < 250) return; // a clank, not a word
    const all = new Float32Array(blocks.reduce((n, b) => n + b.length, 0)); let at = 0; for (const b of blocks) { all.set(b, at); at += b.length; }
    this.ever = true; this.onClip(toWav(all, this.rate));
  }
}
const TAP = `registerProcessor('tap', class extends AudioWorkletProcessor {
  constructor(){super();this.b=new Float32Array(2048);this.n=0}
  process(i){const c=i[0][0];if(c)for(const x of c){this.b[this.n++]=x;if(this.n===2048){this.port.postMessage(this.b.slice());this.n=0}}return true}})`;
export class Mic {
  constructor(options) { this.options = options; this.on = false; }
  async open() {
    const c = audio(); this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }));
    try { if (!c.tapped) { await c.audioWorklet.addModule(url); c.tapped = true; } } catch (e) { this.close(); throw e; } finally { URL.revokeObjectURL(url); }
    this.cutter = new Cutter({ rate: c.sampleRate, ...this.options });
    this.src = c.createMediaStreamSource(this.stream); this.node = new AudioWorkletNode(c, 'tap', { numberOfOutputs: 0 }); this.src.connect(this.node);
    this.node.port.onmessage = ({ data }) => { if (!this.on) return; let top = 0; for (const x of data) top = Math.max(top, Math.abs(x)); this.options.onLevel?.(top, this.cutter.push(data)); };
  }
  listen() { this.cutter.reset(); this.on = true; }
  pause() { this.on = false; }
  /** Stop now and hand over whatever was being said. */
  finish() { this.on = false; this.cutter.flush(); }
  close() { this.on = false; this.src?.disconnect(); this.node?.port.close(); this.stream?.getTracks().forEach((t) => t.stop()); }
}
