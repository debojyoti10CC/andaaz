import { PRICE } from './budget.js';

const API = 'https://api.sarvam.ai';

export class SarvamError extends Error {
  constructor(status, detail) { super(`Sarvam ${status}: ${detail}`); this.status = status; }
}

export class Sarvam {
  constructor(key, budget, fetchFn = (...a) => fetch(...a)) { this.key = key; this.budget = budget; this.fetch = fetchFn; }

  async #post(path, { json, form, timeout = 20000 }) {
    const headers = { 'api-subscription-key': this.key };
    if (json) headers['Content-Type'] = 'application/json';
    const res = await this.fetch(API + path, { method: 'POST', headers, body: json ? JSON.stringify(json) : form, signal: AbortSignal.timeout(timeout) });
    if (!res.ok) throw new SarvamError(res.status, (await res.text()).slice(0, 300));
    return res.json();
  }

  /** Run a paid call; refund the reservation only if Sarvam rejected the request. */
  async #paid(product, estimate, run, actual) {
    const ticket = await this.budget.reserve(product, estimate);
    try {
      const out = await run();
      if (actual) await this.budget.settle(ticket, actual(out) ?? estimate);
      return out;
    } catch (e) {
      if (e instanceof SarvamError && e.status < 500) await this.budget.settle(ticket, 0);
      throw e;
    }
  }

  /** Bulbul v4 Flash. Returns an mp3 Buffer. Now and then one request hangs, so a slow one is dropped and asked again. */
  async speak(line) { try { return await this.#speak(line, 15000); } catch (e) { if (e.name !== 'TimeoutError' && !(e.status >= 500)) throw e; return this.#speak(line, 40000); } }
  async #speak({ text, code, voice, pace = 1, codec = 'mp3', rate = 24000 }, timeout) {
    const out = await this.#paid('Bulbul v4 Flash', [...text].length * PRICE.ttsPerChar, () =>
      this.#post('/text-to-speech', { timeout, json: { text, language_code: code, speaker: voice, model: 'bulbul:v4-flash', pace, output_audio_codec: codec, speech_sample_rate: rate, enable_preprocessing: true } }));
    return Buffer.from(out.audios.join(''), 'base64');
  }

  async #hear(wav, fields) {
    const seconds = Math.max(1, (wav.length - 44) / 32000), form = new FormData();
    form.append('file', new Blob([wav], { type: 'audio/wav' }), 'voice.wav');
    form.append('model', 'saaras:v4');
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    return this.#paid('Saaras v4', seconds * PRICE.sttPerSecond, () => this.#post('/speech-to-text', { form, timeout: 25000 }));
  }
  /** Her own words, with the second each word was spoken, so we can play that moment back later. */
  async listen(wav, code) {
    const out = await this.#hear(wav, { mode: 'transcribe', language_code: code, timestamp_granularity: 'word' });
    const words = (out.words || []).filter((w) => w.start != null && w.end != null).map((w) => [w.text ?? w.word, w.start, w.end]);
    return { text: (out.transcript || '').trim(), words };
  }
  /** The cook may speak any language: Saaras gives us English. */
  async understand(wav) { return ((await this.#hear(wav, { mode: 'translate', language_code: 'unknown' })).transcript || '').trim(); }

  /** Sarvam 105B, JSON answer. */
  async write({ system, user, schema, max = 700, model = 'sarvam-105b-conversations', temperature = 0.3 }) {
    const estimate = (system.length + user.length) * PRICE.llmInPerToken + max * PRICE.llmOutPerToken;
    const out = await this.#paid('Sarvam 105B', estimate, () =>
      this.#post('/v1/chat/completions', { timeout: 60000, json: { model, temperature, max_tokens: max,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        response_format: { type: 'json_schema', json_schema: { name: 'answer', schema } } } }),
    (o) => o.usage && o.usage.prompt_tokens * PRICE.llmInPerToken + o.usage.completion_tokens * PRICE.llmOutPerToken);
    const body = out.choices?.[0]?.message?.content || '';
    try { return JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1)); }
    catch { throw new Error('105B did not return usable JSON'); }
  }

  /** Sarvam Prism: do her recorded words really say what the answer claims she said? */
  async supports(words, claim, question) {
    const out = await this.#paid('Sarvam Prism', 1500 * PRICE.prismPerToken, () =>
      this.#post('/v2/systemone', { timeout: 8000, json: { model: 'sarvam-prism', state: { her_exact_words: words, claim, ...(question && { cook_asked: question }) },
        questions: { ...(question && { useful: { type: 'noul', instructions: 'Do her exact words directly answer what the cook asked? If something has already gone wrong, a warning not to let it happen does not answer: only what to do about it now does.' } }), said: { type: 'noul', instructions: 'Do her exact words themselves state everything the claim says she said, including any amount, time or action? A related warning or topic is not enough. Words like "adjust the rest" may be ignored.' } } } }), (o) => o.usage && o.usage.input_tokens * PRICE.prismPerToken);
    return Math.min(out.answers.said.noul, out.answers.useful?.noul ?? 1);
  }

  /** Sarvam Prism: would this question annoy her, because she has already told us? */
  async answered(said, question) {
    const out = await this.#paid('Sarvam Prism', 2500 * PRICE.prismPerToken, () =>
      this.#post('/v2/systemone', { timeout: 8000, json: { model: 'sarvam-prism', state: { what_she_has_said: said, next_question: question },
        questions: { told: { type: 'noul', instructions: 'Has she already given the answer to next_question, with a clear number, measure, time or sign? Vague words such as "a little", "some" or "by feel" are not an answer. An amount given for a different ingredient is not an answer.' } } } }), (o) => o.usage && o.usage.input_tokens * PRICE.prismPerToken);
    return out.answers.told.noul;
  }

  /** Sarvam Prism: what does the cook want? */
  async intent(said, step) {
    const out = await this.#paid('Sarvam Prism', 1500 * PRICE.prismPerToken, () =>
      this.#post('/v2/systemone', { timeout: 8000, json: { model: 'sarvam-prism',
        state: { situation: 'A person is cooking hands-free. A voice guide reads them one step at a time and a kitchen microphone heard this.', current_step: step, said },
        questions: { want: { type: 'choice', instructions: 'What does the person want from the voice guide?', criteria: {
          next: 'They finished this step or want the next one',
          back: 'They want the previous step',
          repeat: 'They want this step read again',
          timer: 'They want a timer started',
          question: 'They are asking something about the dish, an amount, a time, how it should look, or a problem with the food',
          other: 'Talking to someone else, background speech, television, or nothing to do with the cooking',
        } } } } }), (o) => o.usage && o.usage.input_tokens * PRICE.prismPerToken);
    const p = out.answers.want.probabilities;
    return Object.keys(p).reduce((a, b) => (p[b] > p[a] ? b : a));
  }
}
