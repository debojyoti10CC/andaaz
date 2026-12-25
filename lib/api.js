import { OverBudget } from './budget.js';
import { GUIDE, LANGS } from './languages.js';
import { findMoment } from './match.js';
import { answerPrompt, nextPrompt, openingPrompt, pendingPrompt, recipePrompt } from './prompts.js';
import { amountOf, clean, ground, stepLine, verify } from './recipe.js';
import { SAMPLE } from './sample.js';

/** One API for both homes: the Node server on your computer and the Cloudflare Worker behind the public site. */
class Refuse extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const MAX_QUESTIONS = 6, MAX_RECORDINGS = 60, ID = /^[A-Za-z0-9]{16}$/;

const makeKey = () => { let out = ''; while (out.length < 16) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 248 && out.length < 16) out += 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[b % 62]; return out; };
async function digest(s) { return Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).toString('hex').slice(0, 16); }

async function read(request, limit) {
  if (Number(request.headers.get('content-length')) > limit) throw new Refuse(413, 'Too large');
  const buf = Buffer.from(await request.arrayBuffer());
  if (buf.length > limit) throw new Refuse(413, 'Too large');
  return buf;
}
const body = async (request) => { const b = JSON.parse(await read(request, 4000)); if (!b || typeof b !== 'object') throw new Refuse(400, 'Bad data'); return b; };
async function readWav(request, seconds) {
  const wav = await read(request, 44 + 32000 * seconds);
  if (wav.length < 8000 || wav.toString('latin1', 0, 4) !== 'RIFF') throw new Refuse(400, 'Expected a short WAV');
  return wav;
}
async function open(env, id, key) {
  const d = id === SAMPLE.id ? SAMPLE : ID.test(id || '') && await env.store.get(id);
  if (!d) throw new Refuse(404, 'This recipe does not exist, or was deleted');
  if (key && !(d.keys && Object.hasOwn(d.keys, key.role) && d.keys[key.role] === key.value)) throw new Refuse(403, 'This link is not allowed to do that');
  return d;
}
const asHer = (env, b) => open(env, b.id, { role: 'talk', value: b.key });

/** Speak a line once, keep the audio with the recipe, and reuse it after that. */
async function voiced(env, id, text, { code, voice }, pace) {
  const name = `v${await digest(JSON.stringify([voice, pace, text]))}`;
  if (!await env.store.hasClip(id, name)) await env.store.putClip(id, name, await env.sarvam.speak({ text, code, voice, pace }));
  return name;
}
async function say(env, d, text, english, extra = {}) {
  const turn = { by: 'ai', text, english, clip: await voiced(env, d.id, text, LANGS[d.lang], 0.95), ...extra };
  await env.store.append(d.id, turn);
  return turn;
}
/** The model must answer in her script. Try twice, then give up. */
async function inHerScript(env, d, prompt) {
  for (let i = 0; i < 2; i++) { const out = await env.sarvam.write(prompt), spoken = clean(out.spoken, 260); if (spoken && LANGS[d.lang].script.test(spoken)) return { ...out, spoken }; }
  throw new Error('No usable question');
}
/** Questions from the kitchen first, then amounts she never gave. Nothing is asked twice. */
const waiting = (d) => [...new Set([...d.pending, ...(d.recipe?.ask || [])])].filter((q) => !d.turns.some((t) => t.english === q)).slice(0, 5);
async function askPending(env, d) {
  const [q] = waiting(d), rest = d.pending.filter((x) => x !== q), { spoken } = await inHerScript(env, d, pendingPrompt(d, q));
  await env.store.patch(d.id, { pending: rest });
  return say(env, d, spoken, q, { stuck: true });
}

const routes = {
  /** The child starts a recipe. The first question is written and voiced now, so her page opens ready. */
  async new(request, env) {
    const b = await body(request), child = clean(b.child, 30), who = clean(b.who, 30), dish = clean(b.dish, 60);
    if (!child || !who || !dish) throw new Refuse(400, 'Name, person and dish are needed');
    if (!Object.hasOwn(LANGS, b.lang)) throw new Refuse(400, 'Unknown language');
    const d = { id: makeKey(), keys: { talk: makeKey(), owner: makeKey() }, child, who, dish, lang: b.lang, created: Date.now(), turns: [], pending: [], recipe: null };
    const { spoken } = await inHerScript(env, d, openingPrompt(d));
    await env.store.create(d);
    try { await say(env, d, spoken, `${child} wants to learn your ${dish}. Please explain it from the start.`); } catch (e) { await env.store.remove(d.id); throw e; }
    return { id: d.id, talk: d.keys.talk, owner: d.keys.owner };
  },
  /** Her page opens: the question waiting for her, if any. */
  async hello(request, env) {
    const d = await asHer(env, await body(request)), last = d.turns.at(-1), about = { lang: d.lang, dish: d.dish, child: d.child, who: d.who };
    if (last?.by === 'ai' && !last.done) return { ...about, turn: last };
    if (d.recipe && waiting(d).length) return { ...about, turn: await askPending(env, d) };
    return { ...about, turn: null, ready: !!d.recipe };
  },
  /** One stretch of her speech, up to 28 seconds. Her recording is kept only after Saaras hears words in it. */
  async hear(request, env, url) {
    const wav = await readWav(request, 29), d = await asHer(env, { id: url.searchParams.get('id'), key: url.searchParams.get('key') });
    if (d.turns.filter((t) => t.by === 'her').length >= MAX_RECORDINGS) throw new Refuse(429, 'This recipe is full');
    const { text, words } = await env.sarvam.listen(wav, LANGS[d.lang].code);
    if (!text) return { text: '' };
    const clip = `h${makeKey()}`;
    await env.store.putClip(d.id, clip, wav);
    await env.store.append(d.id, { by: 'her', clip, text, words, seconds: +((wav.length - 44) / 32000).toFixed(1) });
    return { text };
  },
  /** She paused. Is anything important still missing? */
  async next(request, env) {
    const d = await asHer(env, await body(request));
    if (!d.turns.some((t) => t.by === 'her')) throw new Refuse(400, 'Nothing recorded yet');
    if (d.recipe) {
      if (waiting(d).length) return { turn: await askPending(env, d) };
      return { done: true };
    }
    const left = MAX_QUESTIONS - (d.turns.filter((t) => t.by === 'ai').length - 1);
    if (left <= 0) return { done: true };
    const said = d.turns.filter((t) => t.by === 'her').map((t) => t.text).join('\n'), skip = []; let out;
    for (let i = 0; i < 3; i++) { out = await inHerScript(env, d, nextPrompt(d, left, skip)); if (out.enough === true || await env.sarvam.answered(said, clean(out.english)) < 0.5) break; skip.push(clean(out.english)); }
    if (skip.length === 3) return { done: true }; // it can only think of things she has already told us
    const done = out.enough === true || out.about === 'nothing';
    const about = ['amount', 'time', 'heat', 'look', 'ingredient', 'order'].includes(out.about) ? out.about : 'order';
    const heard = clean(out.vague_words, 80), turn = await say(env, d, out.spoken, clean(out.english, 260), done ? { done } : { about, heard: d.turns.some((t) => t.by === 'her' && t.text.includes(heard)) && !/\d/.test(heard) ? heard : '' });
    return { turn, done };
  },
  /** Write the recipe and tie every line to the second she said it. Anyone with the family link may ask for it. */
  async finish(request, env) {
    const { id } = await body(request), d = await open(env, id);
    if (!d.turns.some((t) => t.by === 'her')) throw new Refuse(400, 'Nothing recorded yet');
    const heard = d.turns.filter((t) => t.by === 'her').length;
    if (d.recipe && d.recipe.heard === heard) return { ready: true };
    let recipe = null;
    const size = (r) => r ? r.ingredients.length + r.steps.length : 0;
    for (let i = 0; i < 3 && size(recipe) < 7; i++) { const r = ground(await env.sarvam.write(recipePrompt(d)), d.turns); if (size(r) > size(recipe)) recipe = r; } // now and then a draft comes back nearly empty
    if (!recipe) throw new Error('No usable recipe');
    recipe = await verify(recipe, d.turns, (words, claim) => env.sarvam.supports(words, claim));
    await env.store.patch(d.id, { recipe: { ...recipe, heard } });
    return { ready: true };
  },
  /** The guide's voice for one step. */
  async step(request, env) {
    const b = await body(request), d = await open(env, b.id), s = d.recipe?.steps[b.step];
    if (!s) throw new Refuse(404, 'No such step');
    return { clip: await voiced(env, d.id, stepLine(s, b.step, d.recipe.steps.length), GUIDE, 1) };
  },
  /** The cook said something, in any language. */
  async ask(request, env, url) {
    const wav = await readWav(request, 13), d = await open(env, url.searchParams.get('id')), at = Number(url.searchParams.get('step')), s = d.recipe?.steps[at];
    if (!s) throw new Refuse(404, 'No such step');
    const said = clean(await env.sarvam.understand(wav), 240);
    if (!said) return { said: '', want: 'other' };
    const known = amountOf(said, d);
    if (known) { const line = `t${await digest(known.answer)}`; await env.store.putClip(d.id, line, Buffer.from(known.answer)); return { said, want: 'question', source: 'her', ...known, line }; }
    const want = quick(said) || await env.sarvam.intent(said, s.text);
    if (want !== 'question') return { said, want };
    const hers = d.turns.filter((t) => t.by === 'her');
    const reply = async (note) => { for (let i = 0; ; i++) { const o = await env.sarvam.write(answerPrompt(d, at, said, note)); if (i || /^[^\u0900-\u0D7F]+$/.test(o.answer)) return o; } };
    let out = await reply(), voice = out.source === 'her' ? findMoment(out.her_words, hers) : null;
    if (voice && await env.sarvam.supports(voice.words, out.answer, said) < 0.5) voice = null;
    if (out.source === 'her' && !voice) out = await reply(`\n(She did not say this in the recording. Use "general" or "ask_her".)`);
    // "She said" is only allowed when we can play her saying it.
    const source = out.source === 'her' && !voice ? 'ask_her' : out.source, q = clean(out.question_for_her, 160) || said;
    const text = out.source === 'her' && !voice ? `I can't find ${d.who} saying that. I've saved it to ask.` : clean(out.answer, 260);
    const line = `t${await digest(text)}`, fresh = d.id === SAMPLE.id ? null : await env.store.get(d.id);
    await env.store.putClip(d.id, line, Buffer.from(text));
    if (fresh && source !== 'her' && !fresh.pending.includes(q) && fresh.pending.length < 8) await env.store.patch(d.id, { pending: [...fresh.pending, q] });
    return { said, want, source, answer: text, voice, line };
  },
  /** Speaks the last answer. Separate, so the words can be on screen while the voice is being made. */
  async answer(request, env) {
    const b = await body(request), d = await open(env, b.id), text = /^t[0-9a-f]{16}$/.test(b.line || '') && await env.store.clip(d.id, b.line);
    if (!text) throw new Refuse(404, 'Nothing to say');
    return { clip: await voiced(env, d.id, Buffer.from(text).toString(), GUIDE, 1) };
  },
  async delete(request, env) {
    const b = await body(request), d = await open(env, b.id, { role: 'owner', value: b.key });
    await env.store.remove(d.id);
    return { deleted: true };
  },
};

/** Commands so plain that no model is needed. */
export function quick(said) {
  const s = said.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.split(' ').length > 6) return null;
  if (/^(ok(ay)? |yes |and )?(next|(tell me |read |what s )?(the )?next step|go on|go ahead|continue|move on|done|it s done|what s next|what next|what is next)( please)?$/.test(s)) return 'next';
  if (/^(please )?(go back|back|previous|previous step)( please)?$/.test(s)) return 'back';
  if (/^(please )?(repeat|say (that|it) again|repeat (that|it)|again|once more|one more time)( please)?$/.test(s)) return 'repeat';
  if (/^(please )?(start|set|begin)( the| a)? timer( please)?$/.test(s)) return 'timer';
  return null;
}

/** Only the seconds asked for, so a slow phone does not download half a minute to play three words. */
export function cut(data, from, to) {
  const wav = Buffer.from(data), a = Number(from), b = Number(to);
  if (to === null || !(a >= 0) || !(b > a)) return wav;
  const pcm = wav.subarray(44 + Math.floor(a * 16000) * 2, 44 + Math.ceil(b * 16000) * 2), out = Buffer.concat([wav.subarray(0, 44), pcm]);
  out.writeUInt32LE(36 + pcm.length, 4); out.writeUInt32LE(pcm.length, 40);
  return out;
}

/** What someone with the family link may see: everything except the keys. */
const shown = ({ keys, ...d }) => ({ ...d, waiting: waiting(d), turns: d.turns.map(({ words, ...t }) => t) });

/** @param env {sarvam, store, hasKey, status(), allow?(kind)} */
export async function handle(request, env) {
  const url = new URL(request.url), name = url.pathname.split('/api/')[1];
  try {
    if (request.method === 'GET') {
      if (name === 'status') return json(200, { live: env.hasKey, ...await env.status() });
      const id = url.searchParams.get('id');
      if (name === 'recipe') return json(200, shown(await open(env, id)));
      if (name === 'clip') {
        const c = url.searchParams.get('c') || '', data = ID.test(id || '') && /^[hv][A-Za-z0-9]{16}$/.test(c) && await env.store.clip(id, c);
        if (!data) throw new Refuse(404, 'Not found');
        return new Response(c[0] === 'h' ? cut(data, url.searchParams.get('from'), url.searchParams.get('to')) : data, { headers: { 'Content-Type': c[0] === 'h' ? 'audio/wav' : 'audio/mpeg', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
      }
      throw new Refuse(404, 'Not found');
    }
    if (request.method !== 'POST' || !Object.hasOwn(routes, name)) return json(404, { error: 'Not found' });
    const origin = request.headers.get('origin'); // only our own pages may spend credits
    if (!URL.canParse(origin) || new URL(origin).host !== url.host) return json(403, { error: 'Wrong origin' });
    if (!env.hasKey && name !== 'delete') return json(503, { error: 'No Sarvam key set' });
    if (env.allow && !await env.allow(name)) return json(429, { error: 'That is enough for today from this connection' });
    return json(200, await routes[name](request, env, url));
  } catch (e) {
    if (e instanceof Refuse) return json(e.status, { error: e.message });
    if (e instanceof OverBudget) return json(402, { error: 'The credits set aside for today are used up' });
    if (e instanceof SyntaxError) return json(400, { error: 'Bad data' });
    console.error(name, e.message);
    return json(502, { error: 'Something went wrong. Please try again.' });
  }
}
