/** Small things every page shares. */
export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export async function api(path, body) {
  const wav = body instanceof ArrayBuffer;
  const r = await fetch(`/api/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': wav ? 'audio/wav' : 'application/json' }, body: wav ? body : JSON.stringify(body) });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(out.error || 'Something went wrong. Please try again.'), { status: r.status });
  return out;
}
/** Recipes started or saved on this device. The keys in here never leave it, except in the link you send her. */
export const shelf = {
  all() { try { return JSON.parse(localStorage.getItem('andaaz') || '[]'); } catch { return []; } },
  find(id) { return this.all().find((b) => b.id === id); },
  put(book) { try { localStorage.setItem('andaaz', JSON.stringify([{ ...this.find(book.id), ...book }, ...this.all().filter((b) => b.id !== book.id)].slice(0, 100))); } catch { /* private mode */ } },
  drop(id) { try { localStorage.setItem('andaaz', JSON.stringify(this.all().filter((b) => b.id !== id))); } catch { /* private mode */ } },
};
export const SPICES = ['#F2A900', '#C5281C', '#4E7F2C', '#8A5A2B', '#F7F3E8', '#2B2622', '#D9731A']; // turmeric, chilli, coriander, cumin, salt, mustard, saffron
const SPOTS = [[100, 100], ...[0, 1, 2, 3, 4, 5].map((i) => [100 + 56 * Math.sin(i * Math.PI / 3), 100 - 56 * Math.cos(i * Math.PI / 3)])];
/** The masala dabba: seven bowls that fill up as she tells more. */
export function dabba(filled = 7) {
  return `<svg class="dabba" viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="97" fill="#AEBAB6"/><circle cx="100" cy="100" r="92" fill="#DCE4E1"/><circle cx="100" cy="100" r="88" fill="#BFCAC6"/>${SPOTS.map(([x, y], i) => `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle r="26" fill="#93A19C"/><circle r="24.5" fill="#EDF2F0"/><circle r="22" fill="#A9B6B1"/><circle class="spice" r="21.5" fill="${SPICES[i]}" style="transform:scale(${i < filled ? 1 : 0})"/></g>`).join('')}</svg>`;
}
export function fill(root, n) { root.querySelectorAll('.spice').forEach((c, i) => { c.style.transform = `scale(${i < n ? 1 : 0})`; }); }
export const whatsapp = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;
export async function copy(text, button) { const was = button.textContent; try { await navigator.clipboard.writeText(text); button.textContent = 'Copied'; } catch { prompt('Copy this link', text); } setTimeout(() => { button.textContent = was; }, 1600); }
