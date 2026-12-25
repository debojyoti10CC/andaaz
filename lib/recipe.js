import { findMoment } from './match.js';

const clean = (s, n = 300) => typeof s === 'string' ? s.replace(/[\p{Extended_Pictographic}*_#`]/gu, '').replace(/\s+/g, ' ').trim().slice(0, n) : '';
/** The recipe is in English; words left in her script are not. */
const english = (s) => /[\u0900-\u0D7F]/.test(s) ? '' : s;
const HOLLOW = /by feel|estimat|to (your )?taste|same (quantity|amount)|rest of the/i;
/** Waiting time in a step, read from its own words: "half an hour", "5 minutes", "10 to 12 minutes". */
/** A sign to look for is only worth adding when the step does not already say it. */
export const fresh = (look, text) => { const has = new Set(String(text).toLowerCase().match(/[a-z]{4,}/g)); return (look.toLowerCase().match(/[a-z]{4,}/g) || []).every((w) => has.has(w)) ? '' : look; };
export function minutesIn(text) {
  const t = text.toLowerCase().replace(/half an hour/g, '30 minutes').replace(/\b(an|one) hour/g, '60 minutes').replace(/(\d+) hours?/g, (_, n) => `${n * 60} minutes`);
  const m = t.match(/(\d+)(?:\s*(?:-|to)\s*\d+)?\s*min/); return m ? Math.min(720, Number(m[1])) : 0;
}
const plain = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "a little salt" becomes "1 teaspoon of salt" once she has told us how much. */
function withAmounts(text, items) {
  for (const { name, amount } of items) if (/\d|half/i.test(amount)) { const n = plain(name); text = text.replace(new RegExp(`\\b(?:a little|some|a bit of) ${n}\\b(?: to taste)?|\\b${n} to taste\\b`, 'gi'), `${amount}${/[a-z]/i.test(amount) ? ' of' : ''} ${name}`); }
  return text;
}
const arr = (v) => Array.isArray(v) ? v : [];

/**
 * The model proposes, the recording decides. A line keeps her voice only if her exact words are found in it,
 * and an amount counts as hers only if she can be heard saying it.
 */
export function ground(raw, turns) {
  const clips = turns.filter((t) => t.by === 'her' && t.words?.length);
  const hear = (quote) => findMoment(quote, clips);
  const ingredients = arr(raw.ingredients).slice(0, 30).map((i) => { const voice = hear(i.her_words); return { name: clean(i.name, 60), amount: voice ? english(clean(i.amount, 60)) : '', voice }; }).filter((i) => i.name);
  const steps = arr(raw.steps).slice(0, 12).map((s) => ({ short: clean(s.short, 60), text: withAmounts(clean(s.text, 320), ingredients), look: fresh(english(clean(s.look, 200)), s.text),  voice: hear(s.her_words) })).filter((s) => s.text).map((s) => ({ ...s, minutes: minutesIn(s.text) }));
  if (!steps.length || steps.some((s) => !english(s.text) || !english(s.short)) || ingredients.some((i) => !english(i.name))) return null;
  return {
    title: clean(raw.title, 80), native: clean(raw.title_native, 80), serves: hear(raw.serves_her_words) ? english(clean(raw.serves, 40)) : '', servesVoice: hear(raw.serves_her_words),
    ingredients,
    steps,
    tips: arr(raw.tips).slice(0, 5).map((t) => ({ text: clean(t.text, 240), voice: hear(t.her_words) })).filter((t) => english(t.text) && t.voice && !HOLLOW.test(t.text)),
  };
}
const measured = (a) => /\d|half|one|two|pinch/i.test(a);
/**
 * The second check: Prism reads her words for every amount and says whether she really said it. If the words picked are
 * the wrong ones, her other recordings are tried. An amount nobody can find is taken out, and goes on the list to ask.
 */
export async function verify(recipe, turns, supports) {
  const hers = turns.filter((t) => t.by === 'her' && t.words?.length);
  const whole = (t) => ({ clip: t.clip, from: +Math.max(0, t.words[0][1] - 0.2).toFixed(2), to: +Math.min(t.words.at(-1)[2] + 0.35, t.words[0][1] + 12).toFixed(2), words: t.text });
  const find = async (voice, claim) => {
    if (voice && await supports(voice.words, claim) >= 0.5) return voice;
    const scores = await Promise.all(hers.map((t) => supports(t.text, claim))), top = Math.max(...scores);
    return top >= 0.5 ? whole(hers[scores.indexOf(top)]) : null;
  };
  const ingredients = await Promise.all(recipe.ingredients.map(async (i) => {
    if (!measured(i.amount)) return i;
    const voice = await find(i.voice, `The amount of ${i.name} is ${i.amount}`); return voice ? { ...i, voice } : { ...i, amount: '' };
  }));
  const { servesVoice, ...rest } = recipe, serves = recipe.serves && await find(servesVoice, `This is for ${recipe.serves}`) ? recipe.serves : '';
  // Garnishes hardly matter, so they are not worth a phone call.
  const ask = ingredients.filter((i) => !measured(i.amount) && !/coriander|cilantro|lemon|lime|leaves|garnish/i.test(i.name)).slice(0, 4).map((i) => `How much ${i.name.toLowerCase()} do you put?`);
  // An amount that was taken out must not live on inside a step.
  const steps = rest.steps.map((s) => ({ ...s, text: recipe.ingredients.reduce((t, i, n) => i.amount && !ingredients[n].amount ? t.replace(new RegExp(`\\b${plain(i.amount)}(?: of)? ${plain(i.name)}`, 'gi'), `some ${i.name}`) : t, s.text) }));
  return { ...rest, steps, serves, ingredients, ask };
}
/** "How much ghee and cumin?" is already in the checked recipe, so it needs no model. Null when any part is not. */
export function amountOf(said, d) {
  if (!/how (much|many)|what (amount|quantity)/i.test(said)) return null;
  const norm = (s) => s.toLowerCase().replace(/chill?(i|y|ie)s?\b/g, 'chili').match(/[a-z]{3,}/g)?.map((w) => w.replace(/(oes|s)$/, (e) => e === 'oes' ? 'o' : '')) || [];
  const asked = new Set(norm(said)), plainWords = new Set(['seed', 'powder', 'leave', 'fresh', 'green', 'red', 'black', 'oil', 'chopped']);
  const hit = d.recipe.ingredients.filter((i) => norm(i.name).some((w) => asked.has(w) && (!plainWords.has(w) || norm(i.name).length === 1)));
  if (!hit.length || hit.length > 3 || hit.some((i) => !i.amount || !i.voice || !measured(i.amount)) || (/ and |,/.test(said) && hit.length < 2)) return null;
  const parts = hit.map((i) => `${i.amount}${/[a-z]/i.test(i.amount) ? ' of' : ''} ${i.name}`);
  return { voice: hit[0].voice, answer: `${d.who} said ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]}.` };
}
export const stepLine = (s, i, n) => `${i === 0 ? 'First' : i === n - 1 ? 'Last step' : `Step ${i + 1}`}. ${s.text}${s.look ? ` ${s.look}` : ''}`;
export { clean };
