/* Évadnevek a MangaUpdates állapot-szövegéből (2026-12-24)
   „S1: 47 Chapters (1-47)”, „**S2:** 53 Chapters (48-100)”, „S3: 7 Chapters (101\~)”, „Season 2 (Ch. 49-120)”
   → [{ n, a, b }] (b = null, ha még tart). Csak a sor elején álló S<n>/Season <n> és a zárójeles tartomány számít. */
export function parseSeasons(text) {
  const out = [];
  for (const raw of String(text || "").replace(/\*\*/g, "").replace(/\\/g, "").split(/\r?\n/)) {
    const m = raw.match(/^\s*(?:S|Season\s*)(\d{1,2})\b\s*:?(.*)$/i);
    if (!m) continue;
    const r = m[2].match(/\(\s*(?:ch(?:apters?|s)?\.?\s*)?(\d+(?:\.\d+)?)\s*(?:-|–|~|to)\s*(\d+(?:\.\d+)?)?\s*~?\s*\)/i);
    if (!r) continue;
    out.push({ n: +m[1], a: parseFloat(r[1]), b: r[2] !== undefined ? parseFloat(r[2]) : null });
  }
  return out;
}

/* Évadok → részszám → felirat („S1 End”, „S2 Start”). Ellentmondásos (nem növekvő / átfedő) bontásnál üres. */
export function seasonLabels(seasons) {
  const labels = new Map();
  const s = [...seasons].sort((x, y) => x.n - y.n);
  for (let i = 0; i < s.length; i++) {
    const { a, b } = s[i];
    if (!(a >= 0) || a > 5000 || (b !== null && (b < a || b > 5000))) return new Map();
    if (i && (s[i].n === s[i - 1].n || s[i - 1].b === null || a <= s[i - 1].b)) return new Map();
  }
  for (const { n, a, b } of s) {
    if (b !== null) labels.set(b, `S${n} End`);
    if (n >= 2 && !labels.has(a)) labels.set(a, `S${n} Start`);
  }
  return labels;
}
