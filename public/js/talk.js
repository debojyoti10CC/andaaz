import { $, api, dabba, fill } from './kit.js';
import { audio, hush, load, Mic, play } from './audio.js';
import { FONT, WORDS } from './words.js';

const [id, key] = location.hash.slice(1).split('.');
let W = WORDS.en, turn = null, mic = null, state = 'ready', asked = 0, sending = Promise.resolve(), waiting = 0, lost = [], heard = 0;
const show = (o) => { for (const [k, v] of Object.entries(o)) { if (typeof v === 'boolean') $(k).hidden = !v; else $(k).textContent = v; } };
const clip = (c) => `/api/clip?id=${id}&c=${c}`;
$('bowl').innerHTML = dabba(0);

function send(wav) {
  waiting++; heard++;
  sending = sending.then(async () => {
    for (let i = 0; i < 3; i++) { try { await api(`hear?id=${id}&key=${key}`, wav); return; } catch (e) { if (e.status && e.status < 500) throw e; await new Promise((r) => setTimeout(r, 800 * (i + 1))); } }
    lost.push(wav);
  }).catch((e) => { console.warn(e.message); }).finally(() => { waiting--; });
}
function listen() {
  state = 'listening'; heard = 0; mic.listen(); $('bowl').classList.add('live'); navigator.vibrate?.(40);
  show({ say: W.listen, main: true, end: asked > 0, again: true }); show({ main: W.done, end: W.end });
}
async function ask() {
  state = 'speaking'; mic?.pause(); $('bowl').classList.remove('live'); show({ ask: turn.text, say: W.speaking, main: false, again: false, end: false });
  try { await play(clip(turn.clip)); } catch { /* the words are on screen */ }
  if (state === 'speaking') listen();
}
/** She has finished one answer. */
async function answered(stop = false) {
  if (state !== 'listening') return; mic.finish();
  if (!heard && !stop) return listen();
  state = 'thinking'; $('bowl').classList.remove('live'); show({ say: W.think, main: false, end: false, again: false });
  await sending; if (lost.length) { const again = lost; lost = []; again.forEach(send); await sending; if (lost.length) return stuck(); }
  asked++; fill($('bowl'), Math.min(6, asked));
  if (stop) return finish();
  try {
    const out = await api('next', { id, key });
    if (out.turn) turn = out.turn;
    if (out.done) return finish(out.turn);
    ask();
  } catch (e) { stuck(e); }
}
function stuck(e) { state = 'stuck'; show({ say: e?.status === 402 || e?.status === 429 ? e.message : W.fail }); }
async function finish(last) {
  state = 'done'; mic?.close(); mic = null; fill($('bowl'), 7); show({ ask: last?.text || W.thanks, say: last ? W.thanks : '', main: true, end: false, again: false }); show({ main: W.more });
  if (last) play(clip(last.clip)).catch(() => {});
  api('finish', { id }).catch((e) => console.warn(e.message));
}
async function begin() {
  audio();
  if (state === 'listening') return answered();
  if (state === 'speaking') { hush(); return; } // tapping skips the question
  if (state === 'stuck') { state = 'listening'; heard = 1; return answered(); }
  if (state === 'thinking' || state === 'opening') return;
  const before = state; state = 'opening';
  try {
    mic ??= new Mic({ min: 9000, max: 27000, pause: 700, rest: 6000, onClip: send, onRest: () => answered(), onLevel: (v) => $('bowl').style.setProperty('--level', v.toFixed(2)) });
    if (!mic.stream) await mic.open();
  } catch { mic = null; state = before; show({ say: W.mic }); return; }
  if (before === 'done') { turn = null; try { const h = await api('hello', { id, key }); turn = h.turn; } catch { /* she can still talk */ } }
  if (turn) ask(); else { show({ ask: W.more }); listen(); }
}
$('bowl').onclick = begin; $('main').onclick = begin; $('end').onclick = () => answered(true);
$('again').onclick = () => { if (state === 'listening' && turn) { mic.finish(); ask(); } };
addEventListener('pagehide', () => mic?.close());

try {
  const d = await api('hello', { id, key }); W = WORDS[d.lang]; turn = d.turn; document.documentElement.lang = d.lang; document.title = d.dish;
  if (FONT[d.lang] && FONT[d.lang] !== 'Devanagari') { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `https://fonts.googleapis.com/css2?family=Anek+${FONT[d.lang]}:wght@400..700&display=swap`; document.head.append(l); $('page').style.fontFamily = `"Anek ${FONT[d.lang]}", "Anek Latin", "Nirmala UI", system-ui, sans-serif`; }
  if (d.ready && !turn) { state = 'done'; fill($('bowl'), 7); show({ ask: W.thanks, main: true }); show({ main: W.more }); }
  else { show({ ask: turn ? turn.text : d.dish, main: true }); show({ main: W.start }); }
  show({ save: W.save, again: W.again }); $('again').hidden = true; $('bowl').setAttribute('aria-label', W.start);
  if (turn) load(clip(turn.clip)).catch(() => {});
} catch (e) { show({ ask: e.message }); $('bowl').disabled = true; state = 'opening'; }
