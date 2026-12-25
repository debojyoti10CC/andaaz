// Runs the whole product once with real Sarvam calls: a made-up mother, voiced by Bulbul, explains a dish and answers
// the questions she is asked. The result becomes the sample on the site. Costs about 6 credits.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Budget } from '../lib/budget.js';
import { loadEnv } from '../lib/env.js';
import { findMoment } from '../lib/match.js';
import { Sarvam } from '../lib/sarvam.js';
import { FolderStore } from '../lib/store.js';
import { createApp } from '../server.js';

const HER = { code: 'hi-IN', voice: 'roopa_hi_conversational' };
const STORY = [
  'हाँ बेटा, सुन। दाल तड़का तो बहुत आसान है। पहले अरहर की दाल ले, उसको अच्छे से दो-तीन पानी धो ले, और आधा घंटा भिगो दे।',
  'फिर कुकर में डाल, थोड़ी सी हल्दी, नमक अंदाज़ से, और पानी डाल दे। तीन सीटी आने दे।',
  'अब तड़के के लिए घी गरम कर, उसमें जीरा डाल, जब जीरा चटकने लगे तब लहसुन डाल, और लहसुन को गुलाबी होने दे। जलाना मत, नहीं तो कड़वा हो जाएगा।',
  'फिर प्याज़ और टमाटर डाल के अच्छे से भून ले, और लाल मिर्च डाल दे। तड़का दाल में डाल के पाँच मिनट धीमी आँच पर पका ले। ऊपर से हरा धनिया। तेरे पापा को तो ऊपर से नींबू भी चाहिए होता है।',
];
const FACTS = 'दाल एक कटोरी, पानी तीन कटोरी, हल्दी आधा छोटा चम्मच, नमक एक छोटा चम्मच, घी दो बड़े चम्मच, जीरा एक छोटा चम्मच, लहसुन छह-सात कलियाँ, एक प्याज़, दो टमाटर, लाल मिर्च आधा छोटा चम्मच। टमाटर तब तक भूनना जब तक घी किनारे न छोड़ दे। तीन लोगों के लिए।';

const env = loadEnv(), DATA = fileURLToPath(new URL('../data/', import.meta.url));
if (!env.key) { console.error('No key yet. Paste your Sarvam key into the .env file first.'); process.exit(1); }
const budget = new Budget(join(DATA, 'credits.json'), env.cap), sarvam = new Sarvam(env.key, budget), store = new FolderStore(join(DATA, 'recipes')), before = budget.spent;
const app = createApp({ sarvam, budget, hasKey: true, store }); await new Promise((r) => app.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${app.address().port}`;
const call = async (path, body) => {
  const t = Date.now(), raw = Buffer.isBuffer(body), r = await fetch(`${base}/api/${path}`, { method: 'POST', headers: { origin: base, 'Content-Type': raw ? 'audio/wav' : 'application/json' }, body: raw ? body : JSON.stringify(body) }), out = await r.json();
  if (!r.ok) throw new Error(`${path}: ${r.status} ${out.error}`);
  console.log(`  [${path.split('?')[0]} ${Date.now() - t} ms]`); return out;
};
const speak = (text, who = HER) => sarvam.speak({ text, ...who, codec: 'wav', rate: 16000, pace: 1.05 });

const { id, talk: key } = await call('new', { child: 'Riya', who: 'Mummy', dish: 'Dal tadka', lang: 'hi' }), hear = `hear?id=${id}&key=${key}`;
let { turn } = await call('hello', { id, key }); console.log('ASKS:', turn.text);
for (const line of STORY) console.log('HEARD:', (await call(hear, await speak(line))).text);
for (let i = 0; i < 8; i++) {
  const out = await call('next', { id, key }); if (!out.turn) break;
  turn = out.turn; console.log(`ASKS (${turn.about || 'done'}; heard "${turn.heard || ''}"):`, turn.text, '|', turn.english); if (out.done) break;
  const { reply } = await sarvam.write({ max: 200, temperature: 0.6, schema: { type: 'object', properties: { reply: { type: 'string' } }, required: ['reply'], additionalProperties: false },
    system: `You are a mother from Lucknow talking on the phone. Answer the question in one short, natural, spoken Hindi sentence in Devanagari, using only these facts: ${FACTS} If the fact is not there, say you do it by feel.`, user: turn.text });
  console.log('SHE SAYS:', reply); console.log('HEARD:', (await call(hear, await speak(reply))).text);
}
await call('finish', { id });
const d = store.get(id), r = d.recipe;
console.log(`\n${r.title} / ${r.native} / serves ${r.serves}`);
for (const i of r.ingredients) console.log(` - ${i.name}: ${i.amount || '(not said)'}  <- ${i.voice ? `"${i.voice.words}" ${i.voice.from}-${i.voice.to}s` : 'NOT FOUND'}`);
for (const [n, s] of r.steps.entries()) console.log(` ${n + 1}. ${s.short}: ${s.text} | look: ${s.look} | ${s.minutes} min <- ${s.voice ? `"${s.voice.words}" ${s.voice.from}-${s.voice.to}s` : 'NOT FOUND'}`);
for (const t of r.tips) console.log(' * tip:', t.text); console.log(' ? ask her:', r.ask);

for (const [i, s] of r.steps.entries()) s.guide = (await call('step', { id, step: i })).clip;
for (const q of ['How much salt did she put?', 'My garlic is burning, what do I do?', 'अगला स्टेप बताओ', 'Can you turn off the television please?']) {
  const a = await call(`ask?id=${id}&step=2`, await speak(q, /[a-z]/i.test(q) ? { code: 'en-IN', voice: 'neha_en_customer' } : HER)); console.log('COOK:', q, '->', JSON.stringify(a));
}
const OUT = fileURLToPath(new URL('../public/sample/', import.meta.url)); rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const { keys, ...open } = d; open.id = 'SampleDalTadka01'; writeFileSync(new URL('../lib/sample.js', import.meta.url), `// Made by scripts/make-sample.js\nexport const SAMPLE = ${JSON.stringify({ ...open, pending: [] })};\n`); open.pending = []; open.waiting = r.ask; open.turns = d.turns.map(({ words, ...t }) => t);
for (const name of new Set([...open.turns.map((t) => t.clip), ...r.steps.map((s) => s.guide)])) { if (name[0] === 'v') writeFileSync(join(OUT, name + '.mp3'), store.clip(id, name)); else spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', '-', '-b:a', '64k', join(OUT, name + '.mp3')], { input: store.clip(id, name) }); }
// The moment shown on the home page: turmeric goes from "a little" to a measure.
const hers = d.turns.filter((t) => t.by === 'her'), item = r.ingredients.find((i) => /turmeric/i.test(i.name)), at = d.turns.findIndex((t) => t.clip === item?.voice?.clip), first = findMoment('थोड़ी सी हल्दी, नमक अंदाज़ से', hers), asked = d.turns[at - 1];
if (item?.amount && first && asked?.by === 'ai') open.recipe = { ...r, hero: { vague: { ...first, english: 'a little turmeric, salt by feel' }, ask: { clip: asked.clip, text: asked.text, english: asked.english }, reply: { ...item.voice, english: `${item.amount} of turmeric` }, line: `Turmeric: ${item.amount}` } };
else console.log('No turmeric moment this time: run again before publishing.');
writeFileSync(join(OUT, 'recipe.json'), JSON.stringify(open));
console.log(`\nSample written. This run cost ${(budget.spent - before).toFixed(2)} credits.`); app.close();
