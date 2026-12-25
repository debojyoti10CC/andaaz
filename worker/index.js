// The public home of Andaaz: the same pages and the same API as server.js, on Cloudflare.
import { DurableObject } from 'cloudflare:workers';
import { handle } from '../lib/api.js';
import { OverBudget } from '../lib/budget.js';
import { Sarvam } from '../lib/sarvam.js';

/** What one connection may ask for in a day. Generous for a family, dull for a script. */
const PER_DAY = { new: 6, hello: 60, hear: 150, next: 60, finish: 25, step: 200, ask: 150, answer: 150, delete: 50 };
const today = () => new Date().toISOString().slice(0, 10), DAY = 86400000;

/** One recipe and its recordings. Deleting it empties this object. */
export class Pot extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.sql = ctx.storage.sql; this.#tables(); }
  #tables() { this.sql.exec('CREATE TABLE IF NOT EXISTS doc (one INTEGER PRIMARY KEY, body TEXT); CREATE TABLE IF NOT EXISTS clips (name TEXT PRIMARY KEY, data BLOB)'); }
  #save(d) { this.sql.exec('INSERT INTO doc VALUES (1, ?) ON CONFLICT DO UPDATE SET body = excluded.body', JSON.stringify(d)); }
  get() { const [r] = this.sql.exec('SELECT body FROM doc').toArray(); return r ? JSON.parse(r.body) : null; }
  async create(d) { this.#save(d); await this.ctx.storage.setAlarm(Date.now() + 30 * DAY); }
  patch(change) { const d = this.get(); if (d) this.#save({ ...d, ...change }); }
  append(turn) { const d = this.get(); if (d) { d.turns.push(turn); this.#save(d); } }
  putClip(name, data) { this.sql.exec('INSERT OR REPLACE INTO clips VALUES (?, ?)', name, data); }
  hasClip(name) { return this.sql.exec('SELECT 1 FROM clips WHERE name = ?', name).toArray().length > 0; }
  clip(name) { return this.sql.exec('SELECT data FROM clips WHERE name = ?', name).toArray()[0]?.data ?? null; }
  async remove() { await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); this.#tables(); }
  /** A link nobody ever answered does not need to be kept. */
  async alarm() { if (!this.get()?.turns.some((t) => t.by === 'her')) await this.remove(); }
}

/** One ledger for the whole site. Spending is written down before each call leaves, so the cap is hard. */
export class Ledger extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS spend (day TEXT, product TEXT, credits REAL, PRIMARY KEY (day, product)); CREATE TABLE IF NOT EXISTS visits (day TEXT, who TEXT, kind TEXT, n INTEGER, PRIMARY KEY (day, who, kind))');
  }
  #sum(where = '', ...a) { return this.sql.exec(`SELECT COALESCE(SUM(credits), 0) AS s FROM spend ${where}`, ...a).one().s; }
  #add(product, credits) { this.sql.exec('INSERT INTO spend VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET credits = credits + excluded.credits', today(), product, credits); }
  reserve(product, cost, cap, dayCap) {
    if (!(cost >= 0) || this.#sum() + cost > cap || this.#sum('WHERE day = ?', today()) + cost > dayCap) return null;
    this.#add(product, cost); return { product, cost };
  }
  settle(ticket, actual) { this.#add(ticket.product, Math.max(0, actual) - ticket.cost); }
  allow(who, kind) {
    this.sql.exec('DELETE FROM visits WHERE day <> ?', today());
    return this.sql.exec('INSERT INTO visits VALUES (?, ?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1 RETURNING n', today(), who, kind).one().n <= (PER_DAY[kind] ?? 0);
  }
  status() { return { spent: +this.#sum().toFixed(2), by: Object.fromEntries(this.sql.exec('SELECT product, SUM(credits) AS c FROM spend GROUP BY product').toArray().map((r) => [r.product, +r.c.toFixed(3)])) }; }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url); // on andaaz.djyo.tech the app lives under /app/, beside the landing page
    if (url.pathname === '/app') return Response.redirect(`${url.origin}/app/${url.search}`, 301);
    if (url.pathname.startsWith('/app/')) { url.pathname = url.pathname.slice(4); request = new Request(url, request); }
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    const ledger = env.LEDGER.get(env.LEDGER.idFromName('site')), cap = Number(env.CREDIT_CAP), dayCap = Number(env.DAY_CAP), pot = (id) => env.POT.get(env.POT.idFromName(id));
    const sarvam = new Sarvam(env.SARVAM_API_KEY, {
      async reserve(product, cost) { const t = await ledger.reserve(product, cost, cap, dayCap); if (!t) throw new OverBudget('Cap reached'); return t; },
      settle: (ticket, actual) => ledger.settle(ticket, actual),
    });
    const work = handle(request, {
      sarvam, hasKey: !!env.SARVAM_API_KEY, status: async () => ({ ...await ledger.status(), cap }),
      store: {
        get: (id) => pot(id).get(), create: (d) => pot(d.id).create(d), patch: (id, c) => pot(id).patch(c), append: (id, t) => pot(id).append(t), remove: (id) => pot(id).remove(),
        putClip: (id, name, data) => pot(id).putClip(name, new Uint8Array(data).buffer), hasClip: (id, name) => pot(id).hasClip(name), clip: (id, name) => pot(id).clip(name),
      },
      allow: async (kind) => {
        const raw = new TextEncoder().encode(`${today()}|${request.headers.get('cf-connecting-ip')}`); // stored only as a hash that changes daily
        return ledger.allow(Buffer.from(await crypto.subtle.digest('SHA-256', raw)).toString('hex').slice(0, 20), kind);
      },
    });
    ctx.waitUntil(work); // she may close the page while the recipe is being written
    return work;
  },
};
