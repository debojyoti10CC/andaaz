import { $, api, copy, dabba, esc, shelf, SPICES, whatsapp } from './kit.js';
import { audio, hush, load, Mic, play } from './audio.js';
import { WORDS } from './words.js';
import { icon } from './icons.js';
import { canClip, clipSheet } from './clip.js';

const id = location.hash.slice(1), SAMPLE = id === 'SampleDalTadka01', mine = shelf.find(id);
let d = null, r = null, poll = 0;
$('mark').innerHTML = dabba(); addEventListener('hashchange', () => location.reload());

const still = new Set(); // clips that ship with the site
const src = (c, v) => still.has(c) ? `sample/${c}.mp3` : `api/clip?id=${id}&c=${c}${v ? `&from=${v.from}&to=${v.to}` : ''}`;
/** Her exact seconds. The server cuts them out; the sample's files are whole, so there the player does it. */
const hers = (v) => still.has(v.clip) ? play(src(v.clip), v) : play(src(v.clip, v));
const talkLink = () => mine && new URL(`talk#${id}.${mine.talk}`, location.href).href;
const message = () => `${WORDS[d.lang].share} ${talkLink()}`;
const button = (v, label) => v ? `<button class="play" data-voice='${esc(JSON.stringify({ clip: v.clip, from: v.from, to: v.to }))}' aria-label="${esc(label)}">${icon.play}</button>` : '';
document.addEventListener('click', async (e) => {
  const b = e.target.closest('#page [data-voice], #page [data-clip]'); if (!b) return;
  const was = b.classList.contains('on'); hush(); if (was) return; b.classList.add('on'); b.innerHTML = icon.stop;
  try { if (b.dataset.voice) await hers(JSON.parse(b.dataset.voice)); else await play(src(b.dataset.clip)); } catch { /* no sound */ }
  b.classList.remove('on'); b.innerHTML = icon.play;
});
const talks = () => `<ul class="talks">${d.turns.map((t) => `<li class="${t.by}"><button class="play" data-clip="${t.clip}" aria-label="Play">${icon.play}</button><p><span class="her">${esc(t.text)}</span>${t.by === 'ai' ? `<small>${esc(t.english)}</small>` : ''}</p></li>`).join('')}</ul>`;
const send = (label) => `<a class="btn red" target="_blank" rel="noopener" href="${esc(whatsapp(message()))}">${label}</a><button class="btn plain" id="copy">Copy the link</button>`;
const wire = () => { if ($('copy')) $('copy').onclick = () => copy(talkLink(), $('copy')); };

/** What is worth sending: her advice first, then each step. Very long stretches make a dull video. */
const moments = () => [...r.tips.map((t) => ({ label: t.text, english: t.text, v: t.voice })), ...r.steps.map((s, i) => ({ label: `Step ${i + 1}: ${s.short}`, english: s.text, v: s.voice }))].filter((m) => m.v).map(({ label, english, v }) => ({ label, english, words: v.words, ...(still.has(v.clip) ? { url: src(v.clip), span: v } : { url: src(v.clip, v), span: null }) }));
function waitingPage() {
  const spoken = d.turns.filter((t) => t.by === 'her').length;
  $('page').innerHTML = `<div class="wait">${dabba(Math.min(6, spoken))}${spoken
    ? `<h1 style="font-size:2.4rem">${esc(d.who)} is telling it</h1><p style="margin-top:12px">What was said so far appears here. The recipe is written when they finish.</p><div class="row"><button class="btn" id="now">Write the recipe from this much</button></div><p class="note bad small" id="note" role="status"></p>${talks()}`
    : `<h1 style="font-size:2.4rem">Now send it to ${esc(d.who)}</h1><p style="margin-top:12px">They tap the link and talk about ${esc(d.dish)}. This page fills in by itself.</p><div class="row">${mine ? send('Send on WhatsApp') : ''}</div>${mine ? `<p style="margin-top:24px" class="soft">In the same kitchen? <a href="${esc(talkLink())}">Open their page here</a></p>` : ''}<h3 style="margin-top:36px">The first question they will hear</h3>${talks()}`}</div>`;
  wire();
  if ($('now')) $('now').onclick = async () => { const b = $('now'); b.disabled = true; b.textContent = 'Writing the recipe…'; try { await api('finish', { id }); await refresh(); } catch (e) { $('note').textContent = e.message; b.disabled = false; b.textContent = 'Write the recipe from this much'; } };
}
function recipePage() {
  if (mine && !mine.ready) shelf.put({ id, ready: true }); else if (!mine && !SAMPLE) shelf.put({ id, dish: r.title, who: d.who, ready: true });
  document.title = `${r.title} from ${d.who}`; const ask = d.waiting || [];
  $('page').innerHTML = `<section class="head"><h1>${esc(r.title)}</h1><p class="her">${esc(r.native)}</p><p class="by">The way ${esc(d.who)} makes it${r.serves ? `, for ${esc(r.serves)}` : ''}${SAMPLE ? '. A sample: this voice is AI' : ''}</p><button class="btn red noprint" id="go">Cook with ${esc(d.who)}</button></section>
  <div class="cols"><section><h2>What goes in</h2><ul class="list">${r.ingredients.map((i) => `<li class="item"><div><b>${esc(i.name[0].toUpperCase() + i.name.slice(1))}</b> <em class="${i.amount ? '' : 'none'}">${esc(i.amount || 'no amount given')}</em>${i.voice ? `<div class="her">${esc(i.voice.words)}</div>` : ''}</div>${button(i.voice, `Hear ${d.who} on ${i.name}`)}</li>`).join('')}</ul></section>
  <section><h2>How it is made</h2><ol class="list">${r.steps.map((s, i) => `<li class="stepline"><div><h3>${i + 1}. ${esc(s.short)}</h3><p>${esc(s.text)}${s.look ? ` <span class="soft">${esc(s.look)}.</span>` : ''}</p></div>${button(s.voice, `Hear ${d.who} explain step ${i + 1}`)}</li>`).join('')}</ol>
  ${r.tips.length ? `<h2 style="margin-top:44px">${esc(d.who)} also said</h2><ul class="list">${r.tips.map((t) => `<li class="stepline"><p>${esc(t.text)}</p>${button(t.voice, 'Hear it')}</li>`).join('')}</ul>` : ''}</section></div>
  ${ask.length ? `<section class="card"><h2>Still to ask ${esc(d.who)}</h2><ul>${ask.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>${mine ? `<p style="margin-top:14px">Ask on your next call, or send the link again and Andaaz will ask. The answers go into the recipe.</p><div class="row">${send('Send on WhatsApp')}</div>` : ''}</section>` : ''}
  ${canClip() && moments().length ? `<section class="card yellow noprint"><h2>Send ${esc(d.who)}’s voice to the family</h2><p>Pick a moment, add a photo of your dish, and Andaaz makes a short video.</p><div class="row"><button class="btn" id="clip">Make a video</button></div></section>` : ''}
  <section class="card noprint"><h2>The whole conversation</h2>${talks()}</section>
  <p class="noprint row" style="margin-top:32px"><button class="text" id="share">Share with family</button><button class="text" id="print">Print</button>${mine?.owner ? '<button class="text bad" id="del">Delete recipe and recordings</button>' : ''}</p>`;
  if ($('clip')) $('clip').onclick = () => clipSheet($('sheet'), { who: d.who, dish: r.title, ai: SAMPLE, moments: moments() });
  wire(); $('go').onclick = () => cook(0); $('print').onclick = () => print();
  $('share').onclick = async () => { const url = location.href; if (navigator.share) { try { await navigator.share({ title: document.title, url }); } catch { /* changed their mind */ } } else copy(url, $('share')); };
  if ($('del')) $('del').onclick = async () => { const b = $('del'); if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to delete for everyone'; return; } try { await api('delete', { id, key: mine.owner }); shelf.drop(id); location.href = './'; } catch (e) { b.textContent = e.message; } };
  if (r.steps[0].voice) load(still.has(r.steps[0].voice.clip) ? src(r.steps[0].voice.clip) : src(r.steps[0].voice.clip, r.steps[0].voice)).catch(() => {});
}

/* ---------- the kitchen ---------- */
let step = 0, mic = null, micState = 'off', run = 0, timer = null, wake = null, reply = null, busy = false;
const guides = new Map();
/** The guide's voice for a step, made while the step before it is still being cooked. */
function guide(i) { if (!r.steps[i]) return Promise.reject(new Error('No step')); if (!guides.has(i)) { const s = r.steps[i], p = (SAMPLE && s.guide ? Promise.resolve(s.guide) : api('step', { id, step: i }).then((o) => o.clip)).then((c) => { load(src(c)).catch(() => {}); return c; }); p.catch(() => guides.delete(i)); guides.set(i, p); } return guides.get(i); }
const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const earText = () => ({ off: 'Microphone is off. Use the buttons.', asking: 'Allow the microphone to cook hands free', on: 'Listening. Say “next”, or ask anything.', talking: 'Tap here to stop the voice', thinking: 'One moment…' })[micState === 'on' ? (busy ? 'thinking' : 'on') : micState];
function ear() { const e = $('ear'); if (!e) return; const talking = $('cook').dataset.talking === '1'; e.classList.toggle('off', micState !== 'on' || talking || busy); e.lastElementChild.textContent = talking ? 'Tap here to stop the voice' : earText(); }
function draw() {
  const s = r.steps[step], c = $('cook'), bg = SPICES[[0, 1, 2, 3, 5, 6][step % 6]], dark = ['#F2A900', '#D9731A'].includes(bg);
  c.style.setProperty('--bg', bg); c.style.setProperty('--fg', dark ? '#14241D' : '#fff');
  c.innerHTML = `<div class="bar"><span>Step ${step + 1} of ${r.steps.length}</span><button class="text" id="out">Close</button></div>
  <div class="mid"><h2 tabindex="-1" id="now">${esc(s.short)}</h2><p>${esc(s.text)}${s.look ? ` ${esc(s.look)}.` : ''}</p>
  ${s.voice ? `<button class="quote" id="her"><span class="play">${icon.play}</span><span><small>${esc(d.who)}</small><span class="her">${esc(s.voice.words)}</span></span></button>` : ''}
  ${reply ? `<div class="reply" role="status"><small>${esc(reply.said)}</small>${esc(reply.answer)}${reply.source !== 'her' ? `<small>${SAMPLE ? 'In a real recipe, this would be saved to ask.' : `Saved to ask ${esc(d.who)}.`}</small>` : ''}</div>` : ''}
  ${s.minutes || timer ? `<div class="row"><button class="btn plain clock" id="time"></button></div>` : ''}</div>
  <button class="text ear" id="ear" style="text-decoration:none"><i></i><span></span></button>
  <div class="foot"><button class="btn plain" id="back" ${step ? '' : 'disabled'}>Back</button><button class="btn plain" id="next">${step === r.steps.length - 1 ? 'It’s ready' : 'Next'}</button></div>`;
  $('out').onclick = close; $('back').onclick = () => go(step - 1); $('next').onclick = () => go(step + 1); $('ear').onclick = () => { if (c.dataset.talking === '1') { run++; hush(); quiet(); } else if (micState === 'off') ears(); };
  if ($('her')) $('her').onclick = () => talk([() => hers(s.voice)]); if ($('time')) $('time').onclick = startTimer; tick(); ear();
}
function quiet() { $('cook').dataset.talking = ''; if (micState === 'on' && !busy) mic.listen(); ear(); }
/** Plays lines one after another. The microphone waits, so Andaaz never answers itself. */
async function talk(lines) {
  const mineRun = ++run; hush(); mic?.pause(); $('cook').dataset.talking = '1'; ear();
  for (const line of lines) { try { if (await line() === false) break; } catch { /* the words are on screen */ } if (run !== mineRun) return; }
  if (run === mineRun) quiet();
}
const speakStep = () => { const s = r.steps[step], at = step; talk([...(s.voice ? [() => hers(s.voice)] : []), async () => { const c = await guide(at); return at === step ? play(src(c)) : false; }]); guide(step + 1).catch(() => {}); };
function go(to) { if (to >= r.steps.length) return served(); step = Math.max(0, to); reply = null; draw(); $('now').focus({ preventScroll: true }); speakStep(); }
function startTimer() {
  if (timer) { clearInterval(timer.every); timer = null; draw(); return; }
  const m = r.steps[step].minutes; if (!m) return;
  timer = { end: Date.now() + m * 60000, name: r.steps[step].short }; timer.every = setInterval(tick, 500); draw();
}
function tick() {
  if (timer && Date.now() >= timer.end) { clearInterval(timer.every); const name = timer.name; timer = null; navigator.vibrate?.([400, 200, 400]); if (!$('cook').hidden) { reply = { said: name, answer: 'Your timer is done.', source: 'her' }; draw(); talk([() => play('audio/timer.mp3'), () => play('audio/timer.mp3')]); } return; }
  const b = $('time'); if (b) b.textContent = timer ? `${clock(timer.end - Date.now())} left, tap to cancel` : `Start ${r.steps[step].minutes} minute timer`;
}
async function heard(wav) {
  if (busy || $('cook').hidden) return; busy = true; mic.pause(); ear(); const at = step; let act = quiet;
  try {
    const a = await api(`ask?id=${id}&step=${at}`, wav);
    if (at !== step) return;
    if (a.want === 'next') act = () => go(step + 1); else if (a.want === 'back') act = () => go(step - 1);
    else if (a.want === 'repeat') act = speakStep;
    else if (a.want === 'timer') act = () => { if (!timer && r.steps[step].minutes) startTimer(); quiet(); };
    else if (a.want === 'question') act = () => { reply = a; draw(); const voice = api('answer', { id, line: a.line }); voice.catch(() => {}); talk([...(a.voice ? [() => hers(a.voice)] : []), async () => play(src((await voice).clip))]); };
  } catch (e) { if (e.status === 429 || e.status === 402) { mic.close(); micState = 'off'; reply = { said: '', answer: e.message, source: 'her' }; act = () => { draw(); quiet(); }; } }
  finally { busy = false; if (!$('cook').hidden && $('cook').dataset.talking !== '1') act(); }
}
async function ears() {
  micState = 'asking'; ear();
  try { mic = new Mic({ min: 0, max: 11500, pause: 800, rest: 1e9, onClip: heard, onLevel: (v) => $('ear')?.style.setProperty('--level', v.toFixed(2)) }); await mic.open(); micState = $('cook').hidden ? 'off' : 'on'; if (micState === 'off') mic.close(); else if ($('cook').dataset.talking !== '1') mic.listen(); }
  catch { micState = 'off'; }
  ear();
}
async function cook(at) {
  audio(); $('cook').hidden = false; document.body.style.overflow = 'hidden'; $('cook').dataset.talking = ''; step = at; reply = null; draw();
  history.pushState({ cook: 1 }, ''); navigator.wakeLock?.request('screen').then((w) => { wake = w; }).catch(() => {});
  await ears(); if (!$('cook').hidden) speakStep(); // the permission question must not cover her voice
}
function shut() { run++; hush(); mic?.close(); mic = null; micState = 'off'; wake?.release().catch(() => {}); wake = null; if (timer) { clearInterval(timer.every); timer = null; } $('cook').hidden = true; document.body.style.overflow = ''; if (!SAMPLE) refresh(); }
function close() { if (history.state?.cook) history.back(); else shut(); }
addEventListener('popstate', () => { if (!$('cook').hidden) shut(); });
document.addEventListener('keydown', (e) => { if (!$('cook').hidden && e.key === 'Escape') close(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('cook').hidden && mic) navigator.wakeLock?.request('screen').then((w) => { wake = w; }).catch(() => {}); });

/** The dish is ready. The best part is telling her. */
async function served() {
  run++; hush(); mic?.close(); mic = null; micState = 'off'; const c = $('cook'); c.dataset.talking = ''; c.style.setProperty('--bg', '#2F5D1C'); c.style.setProperty('--fg', '#fff');
  let ask = d.waiting || []; try { if (!SAMPLE) ask = (await api(`recipe?id=${id}`)).waiting; } catch { /* offline */ }
  const phone = shelf.find(id)?.phone || '';
  c.innerHTML = `<div class="bar"><span>${esc(r.title)}</span><button class="text" id="out">Close</button></div><div class="mid"><h2>Now call ${esc(d.who)}.</h2><p>Show them what you made.</p>
  ${ask.length ? `<div class="reply" style="background:#fff;color:#14241D"><b>And ask</b><ul style="padding-left:1.1em">${ask.slice(0, 4).map((q) => `<li>${esc(q)}</li>`).join('')}</ul></div>` : ''}
  <form id="ring" style="padding:0;background:none"><label><span>${esc(d.who)}’s number, kept only on this phone</span><input type="tel" name="phone" autocomplete="off" inputmode="tel" value="${esc(phone)}" style="color:#14241D;border-color:#fff"></label><button class="btn plain">${icon.call} Call ${esc(d.who)}</button></form>${canClip() && moments().length ? '<button class="text" id="after" style="align-self:start">Make a video for the family group</button>' : ''}</div>`;
  if ($('after')) $('after').onclick = () => { close(); setTimeout(() => clipSheet($('sheet'), { who: d.who, dish: r.title, ai: SAMPLE, moments: moments() }), 60); };
  $('out').onclick = close; $('ring').onsubmit = (e) => { e.preventDefault(); const n = e.target.phone.value.replace(/[^\d+]/g, ''); if (n.length < 5) { e.target.phone.focus(); return; } if (!SAMPLE) shelf.put({ id, phone: n }); location.href = `tel:${n}`; };
}

async function refresh() {
  clearTimeout(poll);
  try {
    const was = d ? `${d.turns.length}|${d.recipe?.heard}|${(d.waiting || []).length}` : ''; d = SAMPLE ? await (await fetch('sample/recipe.json')).json() : await api(`recipe?id=${id}`); r = d.recipe;
    if (SAMPLE) { d.turns.forEach((t) => still.add(t.clip)); r.steps.forEach((s) => still.add(s.guide)); }
    if (was !== `${d.turns.length}|${r?.heard}|${(d.waiting || []).length}`) { guides.clear(); if (r) recipePage(); else waitingPage(); }
  } catch (e) { if (!d || e.status === 404) { $('page').innerHTML = `<div class="wait"><h1 style="font-size:2.2rem">${esc(e.message)}</h1><p style="margin-top:16px"><a href="./">Go to the start</a></p></div>`; if (e.status === 404) return; } }
  if (!SAMPLE && !r) poll = setTimeout(refresh, document.hidden ? 15000 : 4000);
}
refresh();
