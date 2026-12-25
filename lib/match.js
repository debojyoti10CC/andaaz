/** Finds the moment she said something, so a line in the recipe can play her real voice. */
const tokens = (s) => String(s || '').normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];
const near = (a, b) => a === b || (Math.min(a.length, b.length) > 3 && (a.startsWith(b) || b.startsWith(a)));

/** Longest in-order overlap between the quote and one stretch of words. */
function overlap(q, w) {
  let row = new Array(w.length + 1).fill(0);
  for (const a of q) { const next = [0]; for (let j = 1; j <= w.length; j++) next[j] = near(a, w[j - 1]) ? row[j - 1] + 1 : Math.max(row[j], next[j - 1]); row = next; }
  return row[w.length];
}

/** @param clips [{clip, words: [[text, start, end]]}]  @returns {clip, from, to, words} or null when she never said it */
export function findMoment(quote, clips) {
  const q = tokens(quote); if (!q.length) return null;
  let best = null;
  for (const { clip, words } of clips) {
    const flat = words.flatMap(([t, s, e], i) => tokens(t).map((x) => ({ x, s, e, i })));
    if (!flat.length) continue;
    const n = Math.min(q.length, flat.length);
    for (let at = 0; at + n <= flat.length; at++) {
      const part = flat.slice(at, at + n), score = overlap(q, part.map((p) => p.x)) / q.length;
      if (!best || score > best.score + 1e-9) best = { score, clip, from: part[0].s, to: part[n - 1].e, a: part[0].i, b: part[n - 1].i, words };
    }
  }
  if (!best || best.score < (q.length < 3 ? 1 : 0.6)) return null;
  return { clip: best.clip, from: +Math.max(0, best.from - 0.2).toFixed(2), to: +Math.min(best.to + 0.35, best.from + 16).toFixed(2), words: best.words.slice(best.a, best.b + 1).map((w) => w[0]).join(' ').replace(/[\s,;:–-]+$/, '') };
}
