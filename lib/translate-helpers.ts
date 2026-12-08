import {
  SANITY_TYPES,
  aliasFor,
  enTypeAlias,
  keysAlias,
  type SanityTypeConfig,
} from './translatable-fields';
import type { TranslationItem } from './translator';
import { deterministicTitle } from './title-transform';

// `_type` of the value object inside each internationalized-array field, by
// field kind. Required when inserting a brand-new language item.
const I18N_VALUE_TYPE: Record<string, string> = {
  string: 'internationalizedArrayStringValue',
  text: 'internationalizedArrayTextValue',
  portableText: 'internationalizedArrayPortableTextValue',
};

// One language item to insert into an i18n-array field that has no item for the
// target language yet (e.g. { _key: "fr", _type: "...", value }).
export interface PatchInsert {
  fieldPath: string;
  item: { _key: string; _type: string; value: unknown };
}

export const TARGETS = ['de', 'fr', 'it'] as const;
export type Target = (typeof TARGETS)[number];
export const isTarget = (v: unknown): v is Target =>
  typeof v === 'string' && (TARGETS as readonly string[]).includes(v);

// Items v1 supports: flat string/text fields (incl. portableText, reassembled
// span-by-span per feedback rule #2), nested-array string/text subfields,
// i18nArrays. Still skipped: polymorphic arrays (frontPage).
const COLLECTABLE = new Set(['string', 'text']);

export interface CollectedItem extends TranslationItem {
  // Sanity patch path (e.g. "title", "specifications[_key==\"abc\"].description")
  patchPath: string;
  // Whether a `[_key=="<target>"]` item already exists in this field's array.
  // True → set the existing item's `.value`; false → insert a new lang item.
  targetExists: boolean;
  // `_type` of the EN item in this i18n array. New language items copy it so
  // they match the schema (falls back to I18N_VALUE_TYPE[kind] when absent).
  valueType?: string;
  // True for the product/uberProduct title field, where the target value is
  // generated deterministically (see deterministicTitle) instead of the model's.
  isTitle?: boolean;
}

export interface PortableTextSpan {
  _type?: string;
  _key?: string;
  text?: unknown;
  marks?: unknown;
  [k: string]: unknown;
}

export interface PortableTextBlock {
  _type?: string;
  _key?: string;
  children?: unknown;
  [k: string]: unknown;
}

export interface PortableTextField {
  fieldPath: string;
  enBlocks: PortableTextBlock[];
  targetExists: boolean;
  valueType?: string;
}

// Does the projected key-list for a field contain an item for `target`?
const hasTargetKey = (keys: unknown, target: string): boolean =>
  Array.isArray(keys) && keys.includes(target);

const asType = (v: unknown): string | undefined =>
  typeof v === 'string' && v.length > 0 ? v : undefined;

const isMissing = (target: unknown): boolean =>
  target === null || target === undefined || (typeof target === 'string' && target.trim() === '');

const isPresent = (en: unknown): en is string =>
  typeof en === 'string' && en.trim().length > 0;

const isPortableTextMissing = (target: unknown): boolean =>
  !Array.isArray(target) || target.length === 0;

const isPortableTextPresent = (en: unknown): en is PortableTextBlock[] =>
  Array.isArray(en) && en.length > 0;

const ptItemKey = (fieldPath: string, blockKey: string, spanKey: string): string =>
  `${fieldPath}[${blockKey}].children[${spanKey}]`;

export const getConfig = (sanityType: string): SanityTypeConfig => {
  const cfg = SANITY_TYPES[sanityType];
  if (!cfg) throw new Error(`Unsupported _type: ${sanityType}`);
  return cfg;
};

// Walk a projected row and produce the list of translation items + the raw
// portable-text fields that need reassembly after translation.
export const collectItems = (
  row: Record<string, unknown>,
  config: SanityTypeConfig,
  target: Target,
  force = false
): { items: CollectedItem[]; portableTextFields: PortableTextField[] } => {
  const items: CollectedItem[] = [];
  const portableTextFields: PortableTextField[] = [];

  for (const f of config.fields) {
    if (f.kind === 'portableText') {
      const en = row[aliasFor(f.path, 'en')];
      const tg = row[aliasFor(f.path, target)];
      if (!isPortableTextPresent(en)) continue;
      if (!force && !isPortableTextMissing(tg)) continue;
      const targetExists = hasTargetKey(row[keysAlias(f.path)], target);
      portableTextFields.push({
        fieldPath: f.path,
        enBlocks: en,
        targetExists,
        valueType: asType(row[enTypeAlias(f.path)]),
      });
      for (const block of en) {
        if (!block || typeof block !== 'object') continue;
        const b = block as PortableTextBlock;
        if (b._type !== 'block' || typeof b._key !== 'string') continue;
        if (!Array.isArray(b.children)) continue;
        for (const span of b.children) {
          if (!span || typeof span !== 'object') continue;
          const s = span as PortableTextSpan;
          if (s._type !== 'span' || typeof s._key !== 'string') continue;
          if (typeof s.text !== 'string' || s.text.length === 0) continue;
          items.push({
            key: ptItemKey(f.path, b._key, s._key),
            kind: 'text',
            source: s.text,
            patchPath: f.path,
            targetExists,
          });
        }
      }
      continue;
    }
    if (!COLLECTABLE.has(f.kind)) continue;
    const en = row[aliasFor(f.path, 'en')];
    const tg = row[aliasFor(f.path, target)];
    if (isPresent(en) && (force || isMissing(tg))) {
      // The product/uberProduct title is generated deterministically (see
      // buildPatchSets) rather than translated by the model.
      const isTitle =
        (config.uiType === 'product' || config.uiType === 'uberProduct') &&
        f.path === (config.titleField ?? 'title');
      items.push({
        key: f.path,
        kind: f.kind as 'string' | 'text',
        source: en,
        patchPath: f.path,
        targetExists: hasTargetKey(row[keysAlias(f.path)], target),
        valueType: asType(row[enTypeAlias(f.path)]),
        isTitle,
      });
    }
  }

  for (const group of config.nestedArrays ?? []) {
    const arr = row[group.path];
    if (!Array.isArray(arr)) continue;
    for (const entry of arr) {
      if (!entry || typeof entry !== 'object') continue;
      const item = entry as Record<string, unknown>;
      const key = typeof item._key === 'string' ? item._key : null;
      if (!key) continue;
      for (const sub of group.subFields) {
        if (!COLLECTABLE.has(sub.kind)) continue;
        const en = item[aliasFor(sub.path, 'en')];
        const tg = item[aliasFor(sub.path, target)];
        if (isPresent(en) && (force || isMissing(tg))) {
          items.push({
            key: `${group.path}[${key}].${sub.path}`,
            kind: sub.kind as 'string' | 'text',
            source: en,
            patchPath: `${group.path}[_key=="${key}"].${sub.path}`,
            targetExists: hasTargetKey(item[keysAlias(sub.path)], target),
            valueType: asType(item[enTypeAlias(sub.path)]),
          });
        }
      }
    }
  }

  return { items, portableTextFields };
};

// Rebuild a portable text block array, replacing each span's `text` with its
// translation (looked up by ptItemKey). Spans missing a translation keep their
// EN text — caller surfaces them via missingKeys.
export const rebuildPortableText = (
  pt: PortableTextField,
  translations: Record<string, string>,
  missingKeys: string[]
): unknown[] => {
  return pt.enBlocks.map((block) => {
    if (!block || typeof block !== 'object') return block;
    if (block._type !== 'block' || typeof block._key !== 'string') return block;
    if (!Array.isArray(block.children)) return block;
    const newChildren = block.children.map((span) => {
      if (!span || typeof span !== 'object') return span;
      const s = span as PortableTextSpan;
      if (s._type !== 'span' || typeof s._key !== 'string') return span;
      if (typeof s.text !== 'string' || s.text.length === 0) return span;
      const key = ptItemKey(pt.fieldPath, block._key as string, s._key);
      const translated = translations[key];
      if (typeof translated !== 'string') {
        missingKeys.push(key);
        return span;
      }
      return { ...s, text: translated };
    });
    return { ...block, children: newChildren };
  });
};

// Combine collected items + translator output into Sanity-ready mutations.
// For each translatable field, the target language is written by either:
//   - set    — `field[_key=="<target>"].value` when that lang item exists, or
//   - insert — a new `{ _key, _type, value }` appended to the array otherwise.
// Portable-text items are reassembled into a single field-level value.
export const buildPatchSets = (
  items: CollectedItem[],
  portableTextFields: PortableTextField[],
  translations: Record<string, string>,
  target: Target
): { sets: Record<string, unknown>; inserts: PatchInsert[]; missingFromResponse: string[] } => {
  const sets: Record<string, unknown> = {};
  const inserts: PatchInsert[] = [];
  const missingFromResponse: string[] = [];

  const portableTextItemKeys = new Set<string>();
  for (const pt of portableTextFields) {
    for (const item of items) {
      if (item.patchPath === pt.fieldPath) portableTextItemKeys.add(item.key);
    }
  }

  for (const item of items) {
    if (portableTextItemKeys.has(item.key)) continue;
    let value: string | undefined;
    // Product titles are generated in code (deterministic, variant-consistent),
    // overriding the model. Falls back to the model translation when the
    // transform can't identify the type noun (returns null).
    if (item.isTitle && typeof item.source === 'string') {
      const det = deterministicTitle(item.source, target);
      if (det !== null) value = det;
    }
    if (value === undefined) {
      const translated = translations[item.key];
      if (typeof translated !== 'string') {
        missingFromResponse.push(item.key);
        continue;
      }
      value = translated;
    }
    if (item.targetExists) {
      sets[`${item.patchPath}[_key=="${target}"].value`] = value;
    } else {
      inserts.push({
        fieldPath: item.patchPath,
        item: {
          _key: target,
          _type: item.valueType ?? I18N_VALUE_TYPE[item.kind],
          value,
        },
      });
    }
  }

  for (const pt of portableTextFields) {
    const blocks = rebuildPortableText(pt, translations, missingFromResponse);
    if (pt.targetExists) {
      sets[`${pt.fieldPath}[_key=="${target}"].value`] = blocks;
    } else {
      inserts.push({
        fieldPath: pt.fieldPath,
        item: {
          _key: target,
          _type: pt.valueType ?? I18N_VALUE_TYPE.portableText,
          value: blocks,
        },
      });
    }
  }

  return { sets, inserts, missingFromResponse };
};

// Build the Sanity patch mutations for one document from a buildPatchSets
// result. Existing-item updates collapse into a single `set` patch; each
// missing language item becomes its own idempotent upsert.
//
// The insert is idempotent by design: `setIfMissing` guards the array when the
// whole field is absent, `unset` removes any pre-existing item for this exact
// language key, then `insert` appends the fresh value. Sanity applies unset
// before insert within one patch, so the array always converges to exactly one
// item per key — even if a stale/duplicate item already exists (e.g. a
// concurrent or repeated translate run that read the doc before this write
// landed). This closes the duplicate-`_key` class of bug at the source.
// All mutations target the same doc and apply in one transaction.
export const buildMutations = (
  id: string,
  sets: Record<string, unknown>,
  inserts: PatchInsert[]
): import('./sanity').SanityMutation[] => {
  const mutations: import('./sanity').SanityMutation[] = [];
  if (Object.keys(sets).length > 0) {
    mutations.push({ patch: { id, set: sets } });
  }
  for (const ins of inserts) {
    mutations.push({
      patch: {
        id,
        setIfMissing: { [ins.fieldPath]: [] },
        unset: [`${ins.fieldPath}[_key=="${ins.item._key}"]`],
        insert: { after: `${ins.fieldPath}[-1]`, items: [ins.item] },
      },
    });
  }
  return mutations;
};
