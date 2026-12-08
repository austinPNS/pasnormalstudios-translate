---
name: pns-translate
description: Safe workflow for translating Pas Normal Studios Sanity content (EN → DE/FR) with this app or by direct Sanity writes. Use whenever asked to translate, fix or review a translation of a Sanity document (product, uberProduct, feature, category, collection, hero, page), to fill missing translations, or to write anything to Sanity from this repo.
---

# Translating Sanity content safely

Writes from this repo go to the **production** Sanity dataset behind pasnormalstudios.com. A published document without a draft changes on the live site immediately. Follow every step below.

## Rules that never bend

- **Priority of rules:** `data/protected-terms.json` (never translated) > `data/prompts.json` (general, then language; `campaignRules` in campaign mode) > `.claude/memory/translation-style-de.md` / `translation-style-fr.md`.
- **English is the source and is final.** If the English looks wrong (duplicated sentence, repeated word), translate it faithfully and tell the user; never silently fix it only in the translation.
- **Empty English stays empty.** Never fill a DE/FR field whose `en` item is empty or missing.
- **FR product/uberProduct titles are generated in code** (`lib/title-transform.ts`, see `.claude/memory/fr-title-rule.md`), never by hand or by the model.
- **Never print tokens** from `.env`. Source it into the environment and use the variables.

## Before writing: read

1. Fetch both `<id>` and `drafts.<id>` with `perspective=raw`.
2. If a draft exists, write to the draft (it goes live only when someone publishes it in Studio) and tell the user to publish. Otherwise the write is live immediately — say so.
3. Note the document's `_rev` for the revision guard.

## Writing: change only the target language

Every translated field is an internationalized array: one item per language, `{ "_key": "<lang>", "_type": "<same as en>", "value": … }`.

- **Exactly one item per `_key`.** If a `de`/`fr` item exists, `set` its `.value`; if it doesn't, `insert` one after `field[-1]`. Never insert a second item with the same key — Studio then shows "Non-unique keys".
- **Copy `_type` from the `en` item** (String / Text / PortableText value types). A wrong `_type` makes Studio reject the item and re-add the language, which creates duplicate keys.
- **Address by key path, never rewrite arrays:** `byline[_key=="de"].value`, `ctaButtons[_key=="<btn key>"].btnText[_key=="fr"].value`, `blocks[_key=="<block key>"].title`. For pages, never resend the `blocks` array.
- **Portable text:** keep every block and span `_key` from English; replace only span `text`.
- **Revision guard:** put `ifRevisionID: <_rev>` on the first patch of each document in the mutation.
- Use the Sanity HTTP API (`/data/mutate/<dataset>`) or the app's routes. No Sanity SDK, no Sanity MCP writes.

## Campaign copy (heroes, pages, banners): dry-run first

Heroes translate in campaign mode automatically. Always preview before writing:

```bash
npm run dev   # if not running
curl -s -X POST localhost:3000/api/translate -H 'content-type: application/json' \
  -d '{"docId":"<id>","target":"de","retranslate":true,"dryRun":true}'
```

Run it twice if the copy matters; compare the runs. Check against the English:

- Same facts: seasons, temperatures, numbers, products, claims. Nothing added or dropped.
- Natural idioms, not word-for-word (`Kept in rotation` → DE `Immer im Einsatz`, FR `Toujours de sortie`).
- Buttons in capitals with no full stop (`MEHR ENTDECKEN`, `DÉCOUVRIR`).
- DE: du-form, gender-neutral (`Radfahrende`, never `Fahrende` alone), `Männer`/`Frauen`.
- FR: vous-form, `maillots`/`cuissards` in prose, never `soldes` for promotions, non-breaking space before `:` and `%`.
- A promotion with exclusions says so in every language.

Show the user the proposed text in a table (EN / DE / FR) and write only after they approve. When a reviewer corrects copy, add the corrected pair as an example under that language's `campaignRules` in `data/prompts.json`.

## After writing: verify

Read the document back and confirm, per changed field: one item per language key, `_type` equal to the `en` item's, the new value present, and nothing else in the document changed. Report what is live versus what sits in a draft.

## Bulk runs

Use the app's Documents screen → filter "<lang> missing" → select → Bulk Translate (or `POST /api/bulk-translate` with `{"docIds":[…],"targets":["fr"]}`). Check the selection for drafts first; a translation written into someone's unpublished draft only goes live when they publish it. Spot-check a few results in Studio afterwards.
