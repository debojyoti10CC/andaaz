/** A short upright video of her saying one thing, made on this device, to send to the family. */
import { audio, hush, load } from './audio.js';
import { $, esc, SPICES } from './kit.js';
import { icon } from './icons.js';

const W = 720, H = 1280, INK = '#14241D', HER = '"Anek Devanagari", "Anek Latin", "Nirmala UI", sans-serif', EN = '"Anek Latin", system-ui, sans-serif';
function lines(x, text, width) { const out = []; let cur = ''; for (const w of text.split(' ')) { const t = cur ? `${cur} ${w}` : w; if (x.measureText(t).width > width && cur) { out.push(cur); cur = w; } else cur = t; } out.push(cur); return out; }
/** The biggest type that still fits the space. */
function fitted(x, text, width, height, from, to, weight, face, lead) { for (let s = from; ; s -= 2) { x.font = `${weight} ${s}px ${face}`; const l = lines(x, text, width); if (l.length * s * lead <= height || s <= to) return { size: s, l }; } }
function dabba(x, cx, cy, r, level = 0, onYellow = false) {
  const disc = (a, b, c, f) => { x.beginPath(); x.arc(a, b, c, 0, 7); x.fillStyle = f; x.fill(); };
  if (level) disc(cx, cy, r * (1 + level * 0.3), onYellow ? '#FFFFFF' : '#F2A900'); disc(cx, cy, r * 0.97, '#AEBAB6'); disc(cx, cy, r * 0.88, '#BFCAC6');
  SPICES.forEach((c, i) => { const a = (i - 1) * Math.PI / 3, px = i ? cx + r * 0.56 * Math.sin(a) : cx, py = i ? cy - r * 0.56 * Math.cos(a) : cy; disc(px, py, r * 0.25, '#EDF2F0'); disc(px, py, r * 0.215, c); });
}
/** One frame. `at` is seconds since she started speaking. */
export function paint(x, { who, dish, words, english, photo, ai }, at, length, level) {
  const top = photo ? 560 : 0; x.fillStyle = photo ? '#FFFFFF' : '#F2A900'; x.fillRect(0, 0, W, H); x.textBaseline = 'alphabetic'; x.textAlign = 'left';
  if (photo) { const k = Math.max(W / photo.width, top / photo.height); x.save(); x.beginPath(); x.rect(0, 0, W, top); x.clip(); x.drawImage(photo, (W - photo.width * k) / 2, (top - photo.height * k) / 2, photo.width * k, photo.height * k); x.restore(); }
  if (photo) dabba(x, W - 118, top, 74, level); x.fillStyle = INK;
  const name = fitted(x, `${who}’s ${dish}`, photo ? 480 : W - 96, 120, 54, 34, 700, EN, 1.05); name.l.slice(0, 2).forEach((l, i) => x.fillText(l, 48, top + 92 + i * name.size * 1.05));
  const y0 = top + (photo ? 210 : 290), room = photo ? 280 : 400, big = fitted(x, words, W - 96, room, photo ? 62 : 84, 30, 600, HER, 1.34), all = big.l.join(' ').length;
  const said = at < 0 ? 0 : Math.min(all, at / Math.max(0.1, length - 0.3) * all); let n = 0;
  big.l.forEach((l, i) => { let left = 48; for (const w of l.split(' ')) { x.globalAlpha = n <= said && at >= 0 ? 1 : 0.28; x.fillText(w, left, y0 + i * big.size * 1.34); left += x.measureText(`${w} `).width; n += w.length + 1; } }); x.globalAlpha = 1;
  const y1 = y0 + big.l.length * big.size * 1.34 + 24, small = fitted(x, english, W - 96, Math.max(60, H - 150 - y1), 34, 22, 500, EN, 1.3); small.l.forEach((l, i) => x.fillText(l, 48, y1 + i * small.size * 1.3));
  if (!photo) { const free = H - 130 - (y1 + small.l.length * small.size * 1.3), rad = Math.min(230, free / 2 - 20); if (rad > 60) dabba(x, W / 2, H - 130 - free / 2, rad, level * 0.6, true); x.textAlign = 'left'; x.fillStyle = INK; }
  x.font = `700 34px ${EN}`; x.fillText('Andaaz', 48, H - 56); x.font = `500 26px ${EN}`; x.textAlign = 'right'; x.fillText(ai ? 'Sample, AI voice' : 'Her recipe, her voice', W - 48, H - 56);
}
const LEAD = 0.5, TAIL = 1.4, FPS = 30, RATE = 48000;
const RECORDER = ['video/webm;codecs=h264,opus', 'video/webm;codecs=vp8,opus', 'video/mp4'], recorder = () => RECORDER.find((t) => globalThis.MediaRecorder?.isTypeSupported(t));
export const canClip = () => !!globalThis.VideoEncoder || (!!recorder() && !!HTMLCanvasElement.prototype.captureStream);
const named = (card, blob, end) => new File([blob], `${card.who} ${card.dish}.${end}`.replace(/[\\/:*?"<>|]/g, ''), { type: blob.type });

const VIDEO = { codec: 'avc1.42002A', width: W, height: H, bitrate: 2.5e6, framerate: FPS }, AUDIO = { codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 1, bitrate: 96000 };
const canEncode = async () => { try { return !!globalThis.VideoEncoder && !!globalThis.AudioEncoder && (await VideoEncoder.isConfigSupported(VIDEO)).supported && (await AudioEncoder.isConfigSupported(AUDIO)).supported; } catch { return false; } };
/** Draws and encodes every frame as fast as the phone can. An MP4 is what WhatsApp likes best. */
async function encode(canvas, card, buffer, from, length, onProgress) {
  const { Muxer, ArrayBufferTarget } = await import('../vendor/mp4-muxer.js'), total = LEAD + length + TAIL, x = canvas.getContext('2d');
  const off = new OfflineAudioContext(1, Math.ceil(total * RATE), RATE), node = off.createBufferSource(); node.buffer = buffer; node.connect(off.destination); node.start(LEAD, from, length); const sound = (await off.startRendering()).getChannelData(0);
  const target = new ArrayBufferTarget(), mux = new Muxer({ target, fastStart: 'in-memory', video: { codec: 'avc', width: W, height: H }, audio: { codec: 'aac', sampleRate: RATE, numberOfChannels: 1 } }); let failed = null; const error = (e) => { failed = e; };
  const v = new VideoEncoder({ output: (c, m) => mux.addVideoChunk(c, m), error }), a = new AudioEncoder({ output: (c, m) => mux.addAudioChunk(c, m), error }); v.configure(VIDEO); a.configure(AUDIO);
  try {
    for (let i = 0; i + 1024 <= sound.length; i += 1024) { const d = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: 1024, numberOfChannels: 1, timestamp: Math.round(i / RATE * 1e6), data: sound.slice(i, i + 1024) }); a.encode(d); d.close(); }
    for (let n = 0, frames = Math.round(total * FPS); n < frames; n++) {
      const t = n / FPS; let top = 0; for (let k = Math.floor(t * RATE); k < Math.min(sound.length, (t + 1 / FPS) * RATE); k += 4) top = Math.max(top, Math.abs(sound[k]));
      paint(x, card, t - LEAD, length, top); const f = new VideoFrame(canvas, { timestamp: Math.round(t * 1e6), duration: Math.round(1e6 / FPS) }); v.encode(f, { keyFrame: n % 60 === 0 }); f.close();
      while (v.encodeQueueSize > 8 && !failed) await new Promise((r) => setTimeout(r, 4)); if (failed) throw failed;
      if (n % 10 === 0) { onProgress(n / frames); await new Promise((r) => setTimeout(r)); }
    }
    await Promise.all([v.flush(), a.flush()]); if (failed) throw failed; mux.finalize();
  } finally { for (const c of [v, a]) if (c.state !== 'closed') c.close(); }
  return named(card, new Blob([target.buffer], { type: 'video/mp4' }), 'mp4');
}
/** For browsers that cannot encode directly: play it once and record what is seen and heard. */
async function tape(canvas, card, buffer, from, length, onProgress) {
  const c = audio(), x = canvas.getContext('2d'), node = c.createBufferSource(), ear = c.createAnalyser(), out = c.createMediaStreamDestination(); node.buffer = buffer; node.connect(ear); ear.connect(out); ear.connect(c.destination); ear.fftSize = 512; const wave = new Uint8Array(512);
  const type = recorder(), stream = new MediaStream([...canvas.captureStream(FPS).getVideoTracks(), ...out.stream.getAudioTracks()]), rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 3e6 }), parts = []; rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); }; const ended = new Promise((r) => { rec.onstop = r; });
  const t0 = c.currentTime; paint(x, card, -1, length, 0); rec.start(500); node.start(t0 + LEAD, from, length);
  await new Promise((done) => { const timer = setInterval(() => { const at = c.currentTime - t0 - LEAD; ear.getByteTimeDomainData(wave); let top = 0; for (const s of wave) top = Math.max(top, Math.abs(s - 128) / 128); paint(x, card, at, length, at > 0 && at < length ? top : 0); onProgress(Math.min(1, (at + LEAD) / (length + LEAD + TAIL))); if (at >= length + TAIL) { clearInterval(timer); done(); } }, 33); });
  rec.stop(); await ended; stream.getTracks().forEach((t) => t.stop()); return named(card, new Blob(parts, { type: type.split(';')[0] }), type.includes('mp4') ? 'mp4' : 'webm');
}
async function record(canvas, card, url, span, onProgress) {
  const buffer = await load(url), from = span?.from || 0, length = Math.min(span?.to ?? buffer.duration, buffer.duration) - from;
  await Promise.all([document.fonts.load(`600 60px ${HER}`, card.words), document.fonts.load(`700 40px ${EN}`)]).catch(() => {});
  if (await canEncode()) { try { return await encode(canvas, card, buffer, from, length, onProgress); } catch (e) { console.warn('encoder:', e.message); } }
  if (!recorder()) throw new Error('No way to record here'); return tape(canvas, card, buffer, from, length, onProgress);
}

/** The sheet where you pick the moment, add a photo, and send. moments: [{label, words, english, url, span}] */
export function clipSheet(host, { who, dish, moments, ai }) {
  let photo = null, file = null, busy = false, pick = 0; const card = () => ({ who, dish, ai, photo, words: moments[pick].words, english: moments[pick].english });
  host.hidden = false; document.body.style.overflow = 'hidden'; host.style.setProperty('--bg', '#E3EAE7'); host.style.setProperty('--fg', INK);
  host.innerHTML = `<div class="bar"><span>Send ${esc(who)}’s voice</span><button class="text" id="cx">Close</button></div><div class="clipper"><canvas id="cv" width="${W}" height="${H}" role="img" aria-label="Preview of the video"></canvas><div class="opts">
  <label><span>The moment</span><select id="cm">${moments.map((m, i) => `<option value="${i}">${esc(m.label)}</option>`).join('')}</select></label>
  <label class="btn plain" for="cp">Add a photo of your dish</label><input class="sr" type="file" accept="image/*" id="cp">
  <button class="btn red" id="cg">Make the video</button><a class="btn plain" id="cd" hidden>Save it</a><p class="note small" id="cn" role="status">Made on this phone. Your photo is not uploaded.</p></div></div>`;
  const x = $('cv').getContext('2d'), show = () => { file = null; $('cn').textContent = 'Made on this phone. Your photo is not uploaded.'; $('cg').textContent = 'Make the video'; $('cd').hidden = true; paint(x, card(), 1e6, 1, 0); }; show(); document.fonts.load(`600 60px ${HER}`, moments[0].words).then(show).catch(() => {});
  const shut = () => { if (busy) return; hush(); host.hidden = true; host.innerHTML = ''; document.body.style.overflow = ''; }; $('cx').onclick = shut;
  $('cm').onchange = (e) => { pick = Number(e.target.value); show(); };
  $('cp').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { photo = await createImageBitmap(f); show(); } catch { $('cn').textContent = 'This photo could not be opened.'; } };
  $('cg').onclick = async () => {
    if (busy) return;
    if (file) { try { await navigator.share({ files: [file] }); } catch { /* changed their mind */ } return; }
    busy = true; hush(); audio(); for (const id of ['cg', 'cm', 'cp', 'cx']) $(id).disabled = true;
    try {
      file = await record($('cv'), card(), moments[pick].url, moments[pick].span, (p) => { $('cg').textContent = `Making it, ${Math.round(p * 100)}%`; }); const d = $('cd'); if (d.href) URL.revokeObjectURL(d.href); d.href = URL.createObjectURL(file); d.download = file.name; d.hidden = false;
      if (navigator.canShare?.({ files: [file] })) $('cg').textContent = 'Send it'; else { $('cg').textContent = 'Make the video'; file = null; } $('cn').textContent = 'Your video is ready.';
    } catch (err) { console.warn(err.message); $('cg').textContent = 'Make the video'; $('cn').textContent = 'The video could not be made. Please try again.'; }
    finally { busy = false; for (const id of ['cg', 'cm', 'cp', 'cx']) if ($(id)) $(id).disabled = false; }
  };
}
