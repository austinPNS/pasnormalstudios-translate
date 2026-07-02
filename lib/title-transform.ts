// Deterministic FR product-title generator.
//
// An FR product title is a mechanical transform of the EN title: front the
// English type noun, keep the collection/model descriptors in English, and map
// Men's -> Homme / Women's -> Femme as a suffix at the end. Because it's fully
// rule-based, we generate it in code rather than via the LLM — guaranteeing
// consistency across colorway/size variants and preventing the title drift that
// happens when the model re-translates ("Jersey Essential Femme" one run,
// "Essential Jersey Femme" the next). Only FR is deterministic today; other
// targets return null and fall back to the model.

// Multi-word type nouns fronted as a unit (checked first).
const MULTI = ['Cargo Bibs', 'Shell Jacket', 'Rain Jacket', 'Base Layer', 'Arm Warmers', 'Knee Warmers', 'Leg Warmers', 'Bucket Hat'];

// Garment qualifiers that belong to the type and front together with it
// (sleeve length, zip construction) — e.g. "Long Sleeve Jersey", "Zipless Jersey".
const QUALIFIERS = ['Long Sleeve', 'Short Sleeve', 'Sleeveless', 'Zipless', 'Insulated', 'Half Zip'];

// Single-word type nouns (the last word of the EN title). Anything else → the
// transform bails out (returns null) rather than guessing, so the caller falls
// back to the model translation.
const SINGLE = new Set([
  'Jersey', 'Bibs', 'Speedsuit', 'Skinsuit', 'Baselayer', 'Jacket', 'Gilet', 'Vest', 'Shorts', 'Pants',
  'Skirt', 'Helmet', 'Socks', 'Oversocks', 'Cap', 'Gloves', 'Mitts', 'Bidon', 'Bottle', 'Beanie', 'Necktube',
  'Overshirt', 'Musette', 'Briefcase', 'Bandana', 'Hoodie', 'Sweatshirt', 'Sweat', 'Tee', 'T-Shirt', 'Tshirt',
  'Tights', 'Bra', 'Top', 'Shirt', 'Snood', 'Scarf', 'Belt', 'Bag', 'Hat', 'Towel', 'Saddle',
  'T-shirt', 'Overshoes', 'Headband', 'Mitt', 'Singlet', 'Bib', 'Knickers', 'Poncho', 'Carabiner', 'Bartape',
]);

// Transform an EN product title to its FR form, or null if the type noun can't
// be identified (caller should fall back to the model).
export const frProductTitle = (enRaw: string): string | null => {
  if (typeof enRaw !== 'string' || !enRaw.trim()) return null;
  let s = enRaw.trim().replace(/\s+/g, ' ');
  let gender = '';
  if (/^men['’]s\s+/i.test(s)) { gender = 'Homme'; s = s.replace(/^men['’]s\s+/i, ''); }
  else if (/^women['’]s\s+/i.test(s)) { gender = 'Femme'; s = s.replace(/^women['’]s\s+/i, ''); }
  else if (/^unisex\s+/i.test(s)) { s = s.replace(/^unisex\s+/i, ''); }

  let noun: string | null = null;
  let base = '';
  for (const mw of MULTI) {
    if (new RegExp(`\\b${mw}$`, 'i').test(s)) { noun = mw; base = s.slice(0, s.length - mw.length).trim(); break; }
  }
  if (!noun) {
    const words = s.split(' ');
    const last = words[words.length - 1];
    if (SINGLE.has(last)) { noun = last; base = words.slice(0, -1).join(' '); }
  }
  if (!noun) return null;

  // Garment qualifiers belong to the type — front them WITH the type noun
  // (e.g. "Mechanism Pro Long Sleeve Jersey" → "Long Sleeve Jersey Mechanism Pro
  // Homme"; "Mechanism Pro Zipless Jersey" → "Zipless Jersey Mechanism Pro Homme").
  for (const ql of QUALIFIERS) {
    if (new RegExp(`\\b${ql}$`, 'i').test(base)) { noun = `${ql} ${noun}`; base = base.slice(0, base.length - ql.length).trim(); break; }
  }

  return [noun, base, gender].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
};

// Target-aware entry point used by the translate pipeline. Only FR is
// deterministic today; every other target returns null (→ model translation).
export const deterministicTitle = (en: string, target: string): string | null =>
  target === 'fr' ? frProductTitle(en) : null;
