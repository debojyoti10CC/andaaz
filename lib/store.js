import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Recipes on your own computer: one folder each. Every change is one synchronous step, so nothing overlaps. */
export class FolderStore {
  constructor(dir) { this.dir = dir; }
  #at(id, name) { if (!/^[A-Za-z0-9]{16}$/.test(id)) throw new Error('Bad id'); return join(this.dir, id, ...(name ? [name] : [])); }
  #save(d) { const f = this.#at(d.id, 'recipe.json'); writeFileSync(f + '.tmp', JSON.stringify(d)); renameSync(f + '.tmp', f); }
  get(id) { const f = this.#at(id, 'recipe.json'); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null; }
  create(d) { mkdirSync(this.#at(d.id), { recursive: true }); this.#save(d); }
  patch(id, change) { this.#save({ ...this.get(id), ...change }); }
  append(id, turn) { const d = this.get(id); d.turns.push(turn); this.#save(d); }
  remove(id) { rmSync(this.#at(id), { recursive: true, force: true }); }
  putClip(id, name, data) { mkdirSync(this.#at(id), { recursive: true }); writeFileSync(this.#at(id, name), data); }
  hasClip(id, name) { return existsSync(this.#at(id, name)); }
  clip(id, name) { return this.hasClip(id, name) ? readFileSync(this.#at(id, name)) : null; }
}
