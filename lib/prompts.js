import { LANGS } from './languages.js';

const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const str = { type: 'string' }, list = (items) => ({ type: 'array', items });
const speaker = (d) => d.who || 'Mummy';

/** What was said so far, each of her recordings numbered. */
export const talk = (d) => d.turns.map((t) => t.by === 'her' ? `HER [${t.clip}]: ${t.text}` : `ANDAAZ: ${t.text}`).join('\n');

export function openingPrompt(d) {
  const L = LANGS[d.lang];
  return { max: 220, schema: obj({ spoken: str }),
    system: `You are Andaaz, a warm young family friend. Write the first thing a voice says aloud to ${speaker(d)}, in simple everyday spoken ${L.name}, in ${L.name} script. Address her or him respectfully, as you would address a friend's parent. Do not use a name for yourself. At most 30 words. Two short sentences: who wants to learn which dish, then ask them to explain it from the start, exactly as they would explain it at home. Write the person's name and the dish in ${L.name} script too. No emoji.`,
    user: JSON.stringify({ child: d.child, child_calls_them: speaker(d), dish: d.dish }) };
}

export function nextPrompt(d, left, skip = []) {
  const L = LANGS[d.lang];
  return { max: 700, schema: obj({ known: list(str), gap: str, about: { type: 'string', enum: ['amount', 'time', 'heat', 'look', 'ingredient', 'order', 'nothing'] }, vague_words: str, enough: { type: 'boolean' }, spoken: str, english: str }),
    system: `You help a family save a recipe. ${speaker(d)} is explaining "${d.dish}" by voice in ${L.name}. Home cooks measure by feel, so they skip things a beginner needs. Find the ONE gap that would most ruin the dish for a beginner, and ask about it.

How to choose:
- First: amounts they left vague ("a little", "some", "by feel") or never gave for main ingredients, spices, salt and water. Then cooking time or how it should look when it is ready. Then flame. Then a missing step.
- Never ask what they already answered. Never repeat an earlier question, even in other words. If they already said they do it by feel or do not know, leave it and pick another gap.
- One gap per question, never two. Sound like a curious, affectionate niece or nephew in the kitchen, not a form: never say that an amount is important, required or hard. For amounts, offer two everyday measures to choose from, such as one small spoon or half, one bowl or two, a pinch or two pinches.
- If they asked you something or wandered off, answer in three or four kind words first, then ask.
- "enough" is true only when a beginner could cook this dish from what has been said, or nothing important is left. If enough is true, "spoken" is a short warm thank you and "english" is its translation.

"known": first list EVERY ingredient, waiting time and flame they mentioned, each as "item = what they said", using their latest answer, or "item = ?" when no measure was given, or "item = vague" for words like "a little". Never ask about an item that has a measure here. Ask about a "vague" or "?" item, the one that matters most: main ingredients and water, then salt, then onion, tomato and fat, then spices. Coriander or lemon on top never matter.
"gap": the gap in English, a few words. "vague_words": their own vague words about this very gap copied exactly from the transcript, such as "a little" with the item, or "" if there are none.
"spoken": what the voice says, in simple everyday spoken ${L.name}, ${L.name} script, respectful, at most 25 words, no emoji. "english": its plain English translation.
You can ask at most ${left} more question${left === 1 ? '' : 's'}.`,
    user: `How many people it is for, if they said it, matters too.\n\nTRANSCRIPT\n${talk(d)}${skip.length ? `\n\nALREADY ANSWERED, do not ask again: ${skip.join(' / ')}` : ''}` };
}

export function pendingPrompt(d, question) {
  const L = LANGS[d.lang];
  return { max: 220, schema: obj({ spoken: str }),
    system: `Write what a warm voice asks ${speaker(d)} aloud in simple everyday spoken ${L.name}, ${L.name} script, respectful, at most 28 words, no emoji. ${d.child} was cooking their dish and got stuck. Say that in a few words, then ask the question. If it is about an amount, offer two everyday measures.`,
    user: JSON.stringify({ child: d.child, dish: d.dish, question }) };
}

export function recipePrompt(d) {
  return { max: 4000, model: 'sarvam-105b-conversations', temperature: 0.1,
    schema: obj({ title: str, title_native: str, serves: str, serves_her_words: str,
      ingredients: list(obj({ name: str, amount: str, her_words: str })),
      steps: list(obj({ short: str, text: str, look: str, her_words: str })),
      tips: list(obj({ text: str, her_words: str })) }),
    system: `Turn this recording of a home cook into a recipe in clear, simple English for a beginner. Everything must come from what HER lines say. Write every field in English except "her_words" and "title_native": ingredient names too (toor dal, ghee, cumin seeds). ANDAAZ lines are only the questions she was answering: use them to understand a short answer like "yes, that much", but never as something she said.

- "her_words" is copied exactly from one HER line, in the original script, 4 to 25 words in a row, no changes, no translation. For an ingredient, pick the words where she says how much of it. For a step, pick the words where she explains that step.
- "amount": what she said, in English, such as "2 tablespoons" or "1 small bowl". A later answer beats an earlier vague one, here and in the steps. If she never gave an amount, write "" and do not guess. Water, salt and oil are ingredients too.
- Translate measures as home cooks use them: चम्मच / spoon is "spoon", छोटा चम्मच is "teaspoon", बड़ा चम्मच is "tablespoon", कटोरी is "small bowl", चुटकी is "pinch".
- "steps": 4 to 10, in cooking order, one action each, whatever order she said them in. "short" is a title of 2 to 5 words. "text" is one or two short sentences to be read aloud, and it names the amount of every ingredient that has one above: never "to taste" or "a little" when you know the amount. "look" is how it looks, smells or sounds when that step is done, only if she said so, else "".
- "tips": useful advice, a family habit or a warning from her, at most 3, written as she would say it. Leave out empty remarks such as "I do everything by feel" "adjust to taste" and "estimate the rest", and anything already in a step. May be empty.
- "serves": the number of people she said, such as "3 people", and "serves_her_words" the exact words where she said it. Both "" if she never said how many people. "title_native" is the dish name in ${LANGS[d.lang].name} script.`,
    user: `DISH: ${d.dish}\nCOOK: ${speaker(d)}\n\nRECORDING\n${talk(d)}` };
}

export function answerPrompt(d, step, said, note = '') {
  const who = speaker(d);
  return { max: 420, schema: obj({ her_words: str, source: { type: 'string', enum: ['her', 'general', 'ask_her'] }, answer: str, question_for_her: str }),
    system: `${d.child} is cooking ${who}'s ${d.dish} and asks something. Fill the fields in this order.

1. "her_words": search ALL the HER lines, and the recipe amounts, for the answer to exactly this question. She often gives an amount late, in a short reply. If a HER line answers it, copy the exact words from that one line, original script. If something has already gone wrong (burning, too much salt, too watery), her warning or her usual amount is NOT an answer: only her own way to rescue it counts. If no HER line answers it, "".
2. "source": "her" when her_words is filled. Otherwise "general" when something went wrong (burning, too salty, too thick, a missing ingredient) or it is common cooking knowledge. Otherwise "ask_her", when only ${who} could know.
3. "answer": always in English: one or two short spoken sentences, at most 24 words. For "her", one sentence only: "${who} said" and then only what those words say, translated into English, nothing added. For "general", start with "${who} didn't mention it, but usually" and say what to do; if the food cannot be saved, say to start that part again. For "ask_her", say in a few words that ${who} did not say.
4. "question_for_her": for "general" and "ask_her", the question to ask ${who}, in plain English. Otherwise "".
Never claim ${who} said something that is not in a HER line.`,
    user: `RECIPE\n${JSON.stringify({ ingredients: d.recipe.ingredients.map((i) => `${i.name}: ${i.amount || 'she did not say how much'}`), steps: d.recipe.steps.map((s, i) => `${i + 1}. ${s.text}`) })}\n\nRECORDING\n${talk(d)}\n\nTHEY ARE ON STEP ${step + 1}. THEY ASK: ${said}${note}` };
}
