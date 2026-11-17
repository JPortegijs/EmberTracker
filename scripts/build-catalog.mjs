// Builds crates/ember-save/catalog/catalog.json from two MIT-licensed community data sets
// (both extracted from the game's own resources):
//   - nicolasferreiraxn/Enshrouded-Save-Editor: data/items.json, data/conhecimento.json
//   - Kimikozi/enshrouded-save-editor:          data/progress.json
//
// Usage: node scripts/build-catalog.mjs <path to Enshrouded-Save-Editor> <path to kimikozi editor>

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [nicolasDir, kimikoziDir] = process.argv.slice(2);
if (!nicolasDir || !kimikoziDir) {
  console.error('Usage: node scripts/build-catalog.mjs <Enshrouded-Save-Editor dir> <kimikozi editor dir>');
  process.exit(1);
}

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const items = readJson(join(nicolasDir, 'data', 'items.json'));
const knowledge = readJson(join(nicolasDir, 'data', 'conhecimento.json'));
const progress = readJson(join(kimikoziDir, 'data', 'progress.json'));

// Appearance options and currency are not collectables.
const EXCLUDED_CATEGORIES = new Set(['Customization', 'ColorPalette', 'Currency']);

const entries = [];
for (const [id, k] of Object.entries(knowledge)) {
  if (k.t !== 'i' && k.t !== 'r') continue;
  const item = items[k.i];
  if (!item || !item.en || !k.c || EXCLUDED_CATEGORIES.has(k.c)) continue;
  entries.push([Number(id), k.t, Number(k.i), k.c, item.en, item.debug]);
}
entries.sort((a, b) => a[0] - b[0]);

const rewards = progress.rewards
  .filter((r) => r.a === 1 || r.a === 3)
  .map((r) => ({ id: r.id, kind: r.a === 3 ? 'well' : 'root', region: r.g, name: r.n }))
  .sort((a, b) => a.id - b.id);

const catalog = {
  source: 'Community data extracted from Enshrouded game resources (Enshrouded-Save-Editor by Nicolas Ferreira; Enshrouded Save Editor by Kimikozi; both MIT)',
  gameData: progress.source ?? 'unknown',
  knowledge: entries,
  rewards,
};

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '..', 'crates', 'ember-save', 'catalog', 'catalog.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(catalog));
console.log(`Wrote ${entries.length} knowledge entries and ${rewards.length} rewards to ${out}`);
