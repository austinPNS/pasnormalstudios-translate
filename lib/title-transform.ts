// Deterministic FR product-title generator.
//
// Final rule (decided 2026-07-03): FR product titles are NOT reordered and NOT
// translated. If the English title starts with a gender prefix ("Men's" /
// "Women's"), strip that prefix and append "Homme" / "Femme" at the end, keeping
// the rest of the title exactly as in English. If there is no gender prefix, the
// FR title is identical to the English title.
//
//   "Men's Off-Race Shell Jacket" -> "Off-Race Shell Jacket Homme"
//   "Women's Essential Jersey"    -> "Essential Jersey Femme"
//   "Off-Race Fleece Jacket"      -> "Off-Race Fleece Jacket"   (unchanged)
//
// Generated in code (not the LLM) so titles are exact and variant-consistent.
// Only FR is deterministic today; other targets return null (→ model translation).

// Returns the FR title, or null for empty input.
export const frProductTitle = (enRaw: string): string | null => {
  if (typeof enRaw !== 'string' || !enRaw.trim()) return null;
  const s = enRaw.trim().replace(/\s+/g, ' ');
  const m = s.match(/^(men|women)['’]s\s+(.+)$/i);
  if (m) {
    const gender = /^men/i.test(m[1]) ? 'Homme' : 'Femme';
    return `${m[2]} ${gender}`;
  }
  return s;
};

// Target-aware entry point used by the translate pipeline. Only FR is
// deterministic today; every other target returns null (→ model translation).
export const deterministicTitle = (en: string, target: string): string | null =>
  target === 'fr' ? frProductTitle(en) : null;
