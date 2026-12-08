---
name: FR product-title rule (final)
description: Final FR product/uberProduct title rule (decided 2026-07-03) — English word order, gender prefix becomes a Homme/Femme suffix; generated in code, not by the model
type: reference
---

# FR product-title rule — FINAL (decided and applied 2026-07-03)

French product and uberProduct titles are **not reordered and not translated**.

- English title starts with `Men's` / `Women's` → remove the prefix and append `Homme` / `Femme` at the END. Everything else stays exactly as in English.
  - `Men's Off-Race Shell Jacket` → `Off-Race Shell Jacket Homme`
  - `Women's Essential Jersey` → `Essential Jersey Femme`
- No gender prefix → the FR title is identical to the English title.
  - `Off-Race Fleece Jacket` → `Off-Race Fleece Jacket`

This replaces the older "product type noun first" approach (`Jersey Essential Femme`). Do not use that any more.

**Where it lives:** `lib/title-transform.ts` (`frProductTitle` / `deterministicTitle`), called from `buildPatchSets` in `lib/translate-helpers.ts` for FR product/uberProduct titles. The model's FR title is ignored for these. The rule is mirrored in `data/prompts.json` → `fr.specialRules`.

**Backfill tool:** `node --experimental-strip-types scripts/fix-fr-titles.mjs --type=product|uberProduct` (dry run), add `--apply` to write.

**Only FR is deterministic.** DE and IT titles still go through the model (DE uses the `Männer` / `Frauen` prefix rule from the DE style guide).

**Known content gaps (not title work):** some legacy Off-Race uberProducts have no English title, and a few products have empty English. Nothing can be generated for those until the content team adds the English.
