import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { cut, quick } from '../lib/api.js';
import { Budget, OverBudget } from '../lib/budget.js';
import { LANGS } from '../lib/languages.js';
import { findMoment } from '../lib/match.js';
import { amountOf, ground, minutesIn, verify } from '../lib/recipe.js';
import { SAMPLE } from '../lib/sample.js';
import { FolderStore } from '../lib/store.js';
import { Cutter, Gate, toWav } from '../public/js/audio.js';
import { LANGUAGE, WORDS } from '../public/js/words.js';
import { createApp } from '../server.js';

const said = (clip, text, from = 0) => ({ by: 'her', clip, text, words: text.split(' ').map((w, i) => [w, from + i * 0.5, from + i * 0.5 + 0.4]) });
const A = said('hAAAAAAAAAAAAAAAA', 'पहले दाल धो ले फिर थोड़ी सी हल्दी और नमक अंदाज़ से'), B = said('hBBBBBBBBBBBBBBBB', 'नमक एक छोटा चम्मच डालना है');
const dir = () => mkdtempSync(join(tmpdir(), 'andaaz-'));

test('finds the second she said it, and refuses words she never said', () => {
  const m = findMoment('नमक अंदाज़ से', [A, B]); assert.equal(m.clip, A.clip); assert.equal(m.from, 3.8 + 0.5); assert.equal(m.words, 'नमक अंदाज़ से');
  assert.equal(findMoment('नमक एक छोटा चम्मच', [A, B]).clip, B.clip);
  assert.equal(findMoment('चीनी दो कप मिला दो', [A, B]), null); assert.equal(findMoment('', [A]), null);
});
test('a recipe line only keeps amounts she can be heard saying', () => {
  const r = ground({ title: 'Dal', title_native: 'दाल', serves: '', serves_her_words: '', tips: [{ text: 'I do it by feel', her_words: 'नमक अंदाज़ से' }],
    ingredients: [{ name: 'salt', amount: '1 teaspoon', her_words: 'नमक एक छोटा चम्मच' }, { name: 'sugar', amount: '2 cups', her_words: 'चीनी दो कप' }],
    steps: [{ short: 'Season', text: 'Add salt to taste and wait half an hour.', look: '', her_words: 'नमक अंदाज़ से' }] }, [A, B]);
  assert.equal(r.ingredients[0].amount, '1 teaspoon'); assert.equal(r.ingredients[1].amount, ''); assert.equal(r.steps[0].text, 'Add 1 teaspoon of salt and wait half an hour.'); assert.equal(r.steps[0].minutes, 30); assert.equal(r.tips.length, 0);
  assert.equal(ground({ steps: [{ short: 'x', text: 'दाल धो लें', her_words: '' }], ingredients: [] }, [A]), null, 'not in English');
  assert.equal(ground({}, [A]), null);
});
test('the second check moves a wrong clip, and removes what nobody said', async () => {
  const base = { ...ground({ title: 'Dal', serves: '3 people', serves_her_words: 'पहले दाल धो', ingredients: [{ name: 'salt', amount: '1 teaspoon', her_words: 'नमक अंदाज़ से' }, { name: 'turmeric', amount: '2 spoons', her_words: 'थोड़ी सी हल्दी' }], steps: [{ short: 'a', text: 'Add 2 spoons of turmeric.', her_words: '' }] }, [A, B]) };
  const v = await verify(base, [A, B], async (words, claim) => claim.includes('salt') && words.includes('एक छोटा चम्मच') ? 0.9 : 0.1);
  assert.equal(v.ingredients[0].voice.clip, B.clip); assert.equal(v.ingredients[1].amount, ''); assert.equal(v.serves, ''); assert.equal(v.steps[0].text, 'Add some turmeric.'); assert.deepEqual(v.ask, ['How much turmeric do you put?']);
});
test('waiting times are read from the step', () => { for (const [t, n] of [['Soak for half an hour.', 30], ['Cook for 5 minutes.', 5], ['Fry 10 to 12 minutes', 10], ['Rest for 2 hours', 120], ['Add 3 bowls', 0]]) assert.equal(minutesIn(t), n, t); });
test('plain commands need no model, and questions are never taken for one', () => {
  for (const [t, w] of [['Next.', 'next'], ['Okay, next step please.', 'next'], ['Go back', 'back'], ['Say that again', 'repeat'], ['Start the timer', 'timer'], ['How much salt next?', null], ['Tell me the next step.', 'next'], ['Is it done?', null]]) assert.equal(quick(t), w, t);
});
test('"how much" is answered from the checked recipe, or not at all', () => {
  const ask = (q) => amountOf(q, SAMPLE)?.answer ?? null;
  assert.equal(ask('How much ghee and cumin?'), 'Mummy said 2 tablespoons of ghee and 1 teaspoon of cumin seeds.'); assert.equal(ask('how many tomatoes'), 'Mummy said 2 tomato.'); assert.match(ask('How much chili powder did she add'), /half teaspoon of red chilli/);
  for (const q of ['How much salt?', 'How much sugar?', 'How much ghee and sugar?', 'How long do I fry the garlic?', 'I put too much chilli']) assert.equal(ask(q), null, q);
});
test('only the asked seconds of a recording are sent', () => {
  const wav = Buffer.from(toWav(new Float32Array(16000 * 4).fill(0.1), 16000)), part = cut(wav, '1', '2.5');
  assert.equal(part.length, 44 + 48000); assert.equal(part.readUInt32LE(40), 48000); assert.equal(cut(wav, null, null).length, wav.length); assert.equal(cut(wav, '3', '1').length, wav.length);
});
const block = (level, i) => Float32Array.from({ length: 2048 }, (_, k) => Math.sin(k * 0.2 + i) * level);
test('a loud steady cooker is not speech, and a voice over it is', () => {
  const g = new Gate(); let cooker = 0; for (let i = 0; i < 100; i++) cooker += g.loud(0.06); assert.ok(cooker < 2, `${cooker}`); assert.ok(g.loud(0.2));
});
test('speech is cut at pauses, a pause ends the turn, and a clank is ignored', () => {
  const clips = []; let rests = 0; const c = new Cutter({ rate: 16000, min: 2000, max: 5000, pause: 600, rest: 2500, onClip: (w) => clips.push(w.byteLength), onRest: () => { rests++; } }), feed = (ms, level) => { for (let i = 0; i < ms / 128; i++) c.push(block(level, i)); };
  feed(1500, 0.005); feed(120, 0.5); feed(3500, 0.005); assert.equal(clips.length, 0, 'clank'); assert.equal(rests, 0);
  feed(3000, 0.3); feed(900, 0.005); assert.equal(clips.length, 1); feed(12000, 0.3); assert.ok(clips.length >= 3); assert.ok(Math.max(...clips) <= 44 + 32000 * 5.3); feed(4000, 0.005); assert.equal(rests, 1);
});
test('every language has every word on her page', () => { assert.deepEqual(Object.keys(WORDS).sort(), Object.keys(LANGS).sort()); assert.deepEqual(Object.keys(LANGUAGE).sort(), Object.keys(LANGS).sort()); for (const [l, w] of Object.entries(WORDS)) { assert.deepEqual(Object.keys(w), Object.keys(WORDS.en), l); for (const t of Object.values(w)) if (l !== 'en') assert.match(t, LANGS[l].script, `${l}: ${t}`); } });
test('the spending cap holds', () => { const d = dir(), b = new Budget(join(d, 'c.json'), 1); b.reserve('x', 0.9); assert.throws(() => b.reserve('x', 0.2), OverBudget); assert.equal(JSON.parse(readFileSync(join(d, 'c.json'))).spent, 0.9); rmSync(d, { recursive: true }); });

/** A stand-in for Sarvam, so the whole journey runs without credits. */
const fake = () => {
  let turns = 0; return { asked: [], async speak() { return Buffer.from('mp3'); }, async listen() { return { text: B.text, words: B.words }; }, async understand() { return this.say || 'next'; }, async intent() { return 'question'; }, async supports() { return 0.9; }, async answered() { return 0.1; },
    async write({ schema }) { const p = schema.properties; if (p.enough) return { about: 'amount', vague_words: '', enough: ++turns > 1, spoken: turns > 1 ? 'धन्यवाद' : 'नमक कितना?', english: 'How much salt?' }; if (p.steps) return { title: 'Dal', title_native: 'दाल', ingredients: ['salt', 'dal', 'ghee', 'cumin', 'water'].map((name) => ({ name, amount: name === 'salt' ? '1 teaspoon' : '', her_words: 'नमक एक छोटा चम्मच' })), steps: [{ short: 'Salt', text: 'Add salt.', her_words: B.text }, { short: 'Eat', text: 'Serve.', her_words: '' }], tips: [] }; if (p.source) return this.reply || { source: 'ask_her', answer: 'Mummy did not say.', her_words: '', question_for_her: 'How much chilli?' }; return { spoken: 'मम्मी, बताइए' }; } };
};
test('from a link to a recipe, a question in the kitchen, and back to her', async (t) => {
  const d = dir(), sarvam = fake(), budget = { spent: 0, cap: 1, state: { by: {} } }, app = createApp({ sarvam, budget, hasKey: true, store: new FolderStore(d) }); await new Promise((r) => app.listen(0, '127.0.0.1', r)); t.after(() => { app.close(); rmSync(d, { recursive: true }); });
  const base = `http://127.0.0.1:${app.address().port}`, post = async (p, b, origin = base) => { const r = await fetch(`${base}/api/${p}`, { method: 'POST', headers: { origin }, body: b instanceof ArrayBuffer ? b : JSON.stringify(b) }); return [r.status, await r.json()]; };
  const wav = toWav(new Float32Array(32000).fill(0.2), 16000), [ok, m] = await post('new', { child: 'Riya', who: 'Mummy', dish: 'Dal', lang: 'hi' }); assert.equal(ok, 200);
  assert.equal((await post('new', { child: 'R', who: 'M', dish: 'D', lang: 'constructor' }))[0], 400); assert.equal((await post('new', {}, 'https://evil.example'))[0], 403);
  const her = { id: m.id, key: m.talk }; assert.equal((await post('hello', { id: m.id, key: 'x' }))[0], 403); assert.equal((await post('hello', { id: m.id, key: m.owner }))[0], 403);
  assert.ok((await post('hello', her))[1].turn.clip); assert.equal((await post('next', her))[0], 400);
  assert.equal((await post(`hear?id=${m.id}&key=${m.talk}`, wav))[1].text, B.text); assert.equal((await post('next', her))[1].done, false); assert.equal((await post('next', her))[1].done, true); assert.equal((await post('finish', { id: m.id }))[0], 200);
  const seen = await (await fetch(`${base}/api/recipe?id=${m.id}`)).json(); assert.equal(seen.keys, undefined); assert.ok(!JSON.stringify(seen).includes(m.talk)); assert.equal(seen.recipe.ingredients[0].voice.clip, seen.turns.find((x) => x.by === 'her').clip);
  const c = await fetch(`${base}/api/clip?id=${m.id}&c=${seen.recipe.ingredients[0].voice.clip}&from=0&to=0.5`); assert.equal((await c.arrayBuffer()).byteLength, 44 + 16000); assert.equal((await fetch(`${base}/api/clip?id=${m.id}&c=../recipe.json`)).status, 404);
  assert.equal((await post(`ask?id=${m.id}&step=0`, wav))[1].want, 'next'); sarvam.say = 'how much chilli is there'; const [, a] = await post(`ask?id=${m.id}&step=0`, wav); assert.equal(a.source, 'ask_her'); assert.ok((await post('answer', { id: m.id, line: a.line }))[1].clip);
  sarvam.reply = { source: 'her', answer: 'Mummy said two cups of sugar.', her_words: 'चीनी दो कप', question_for_her: '' }; const [, lie] = await post(`ask?id=${m.id}&step=0`, wav); assert.equal(lie.voice, null); assert.ok(!lie.answer.startsWith('Mummy said'), 'never puts words in her mouth');
  assert.equal((await post('hello', her))[1].turn.english, 'How much chilli?'); assert.equal((await post('delete', { id: m.id, key: m.talk }))[0], 403); assert.equal((await post('delete', { id: m.id, key: m.owner }))[0], 200); assert.equal((await fetch(`${base}/api/recipe?id=${m.id}`)).status, 404);
  const [, s] = await post(`ask?id=${SAMPLE.id}&step=1`, wav); assert.equal(s.want, 'question'); assert.equal(SAMPLE.pending.length, 0);
});

test('a sign the step already mentions is not repeated', async () => {
  const { fresh } = await import('../lib/recipe.js');
  assert.equal(fresh('The cumin seeds start crackling', 'Add cumin seeds. When they start crackling, add garlic.'), '');
  assert.equal(fresh('Golden at the edges', 'Fry the onion.'), 'Golden at the edges');
});
