import { $, api, dabba, esc, shelf } from './kit.js';
import { hush, load, play } from './audio.js';
import { LANGUAGE, WORDS } from './words.js';
import { icon } from './icons.js';

$('mark').innerHTML = dabba(); $('tin').innerHTML = dabba(0); requestAnimationFrame(() => setTimeout(() => $('tin').querySelectorAll('.spice').forEach((c, i) => { c.style.transitionDelay = `${i * 90}ms`; c.style.transform = 'scale(1)'; }), 150));
$('lang').innerHTML = Object.entries(LANGUAGE).map(([k, v]) => `<option value="${k}">${v}${k === 'en' ? '' : ` (${new Intl.DisplayNames('en', { type: 'language' }).of(k)})`}</option>`).join('');

const books = shelf.all(); $('mine').hidden = !books.length;
$('shelf').innerHTML = books.map((b) => `<li><a href="/cook#${esc(b.id)}"><span>${esc(b.dish)}<br><small>from ${esc(b.who)}</small></span><small>${b.ready ? 'Ready to cook' : 'Waiting for them'}</small></a></li>`).join('');

/** One real moment of the sample: her vague words, the question, her answer, the line in the recipe. */
(async () => {
  const d = await (await fetch('/sample/recipe.json')).json(), r = d.recipe, m = r.hero; if (!m) return;
  const src = (c) => `/sample/${c}.mp3`, rows = [
    ['', m.vague.clip, m.vague, m.vague.words, `She said: ${m.vague.english}`],
    ['ai', m.ask.clip, {}, m.ask.text, `Andaaz asked: ${m.ask.english}`],
    ['', m.reply.clip, m.reply, m.reply.words, `She said: ${m.reply.english}`],
  ];
  $('turns').innerHTML = rows.map(([c, , , a, b], i) => `<div class="turn ${c}"><button class="play" data-i="${i}" aria-label="Play">${icon.play}</button><p><b class="her">${esc(a)}</b><span>${esc(b)}</span></p></div>`).join('') + `<div class="turn out"><span class="play" style="background:#fff;color:#8E170E" aria-hidden="true">${icon.tick}</span><p><span>In your recipe</span><b class="got">${esc(m.line)}</b></p></div>`;
  $('turns').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return; const was = b.classList.contains('on'); hush(); if (was) return;
    for (let i = Number(b.dataset.i); i < rows.length; i++) { // plays on from here, like the call itself
      const el = $('turns').querySelector(`[data-i="${i}"]`); el.classList.add('on'); el.innerHTML = icon.stop; if (rows[i + 1]) load(src(rows[i + 1][1])).catch(() => {});
      const over = await play(src(rows[i][1]), rows[i][2]).catch(() => false); el.classList.remove('on'); el.innerHTML = icon.play; if (!over) return;
    }
  });
})().catch(() => {});

$('form').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), go = $('go'); go.disabled = true; go.textContent = 'Writing the first question…'; $('note').textContent = '';
  try { const made = await api('new', f); shelf.put({ ...made, ...f, created: Date.now() }); location.href = `/cook#${made.id}`; }
  catch (err) { $('note').textContent = err.message; $('note').className = 'note small bad'; go.disabled = false; go.textContent = 'Make the link'; }
});
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
