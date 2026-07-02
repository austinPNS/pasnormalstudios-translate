#!/usr/bin/env node
// Deterministic FR product/uberProduct title fixer.
//
// Reuses the same transform as the translate pipeline (lib/title-transform.ts),
// so the one-off backfill and live translation stay in lockstep. Targets every
// doc of the given type that already has an FR title, recomputes the correct FR
// title from the EN title, and patches where it differs. Titles whose type noun
// can't be identified are FLAGGED and left untouched.
//
// Run (Node 18+):
//   node --experimental-strip-types scripts/fix-fr-titles.mjs                 # dry-run, products
//   node --experimental-strip-types scripts/fix-fr-titles.mjs --type=uberProduct
//   node --experimental-strip-types scripts/fix-fr-titles.mjs --type=uberProduct --apply
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { frProductTitle } from '../lib/title-transform.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APPLY = process.argv.includes('--apply');
const TYPE = (process.argv.find((a) => a.startsWith('--type=')) || '--type=product').split('=')[1];

const env = {};
for (const line of readFileSync(join(ROOT, '.env'), 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const BASE = `https://${env.NEXT_PUBLIC_SANITY_PROJECT_ID}.api.sanity.io/v${env.NEXT_PUBLIC_SANITY_API_VERSION}/data`;
const TOKEN = env.SECRET_SANITY_ADMIN_TOKEN;
const DS = env.NEXT_PUBLIC_SANITY_DATASET;

const query = async (groq) => {
  const r = await fetch(`${BASE}/query/${DS}?perspective=raw&query=${encodeURIComponent(groq)}`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  if (!r.ok) throw new Error(`query ${r.status}: ${await r.text()}`);
  return (await r.json()).result;
};
const mutate = async (mutations) => {
  const r = await fetch(`${BASE}/mutate/${DS}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ mutations }),
  });
  if (!r.ok) throw new Error(`mutate ${r.status}: ${await r.text()}`);
  return r.json();
};

const docs = await query(
  `*[_type=="${TYPE}" && defined(title[_key=="fr"][0].value)]{
     "id": _id, "en": title[_key=="en"][0].value, "fr": title[_key=="fr"][0].value } | order(en)`
);

console.log(`${APPLY ? 'APPLY' : 'DRY-RUN'} — ${docs.length} ${TYPE} docs with an FR title\n`);
let changes = 0, already = 0, flagged = 0;
const muts = [];
const flags = [];
for (const d of docs) {
  if (!d.en) { flags.push(`${d.id}: no EN title`); flagged++; continue; }
  const fr = frProductTitle(d.en);
  if (fr === null) { flags.push(`${d.id}: "${d.en}" — unknown type noun (current FR: "${d.fr}")`); flagged++; continue; }
  if (fr === d.fr) { already++; continue; }
  changes++;
  console.log(`  ${d.en}\n     current: ${d.fr}\n     new:     ${fr}\n`);
  muts.push({ patch: { id: d.id, set: { 'title[_key=="fr"].value': fr } } });
}

console.log(`\n${changes} to change · ${already} already correct · ${flagged} flagged`);
if (flags.length) { console.log('\nFLAGGED (not touched):'); flags.forEach((f) => console.log('  ' + f)); }

if (APPLY && muts.length) {
  console.log(`\nApplying ${muts.length} patches in batches of 25...`);
  for (let i = 0; i < muts.length; i += 25) { await mutate(muts.slice(i, i + 25)); console.log(`  ${Math.min(i + 25, muts.length)}/${muts.length}`); }
  console.log('Done.');
} else if (!APPLY) {
  console.log('\nDry-run only. Re-run with --apply to write.');
}
