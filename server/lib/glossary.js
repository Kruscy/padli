import { pool } from "../db.js";

/* Művenkénti szószedet (2026-12-22). A fordítók egyszer megadják a mű neveit,
   kifejezéseit (és hogy pl. egy szereplő hogyan beszél), és minden fordításnál
   (PadliCrome / Studio Torii-hívás, buborékszöveg-fordítás) automatikusan a
   modell elé kerül. Kulcs: manga slug (a slug több könyvtárban is lehet ugyanaz,
   a szószedet közös). Tábla: manga_glossary (lásd ensureGlossaryTable). */

export const GLOSSARY_LIMITS = { entries: 300, source: 100, target: 100, note: 200, notes: 1500 };

let tableReady = null;
export function ensureGlossaryTable() {
  tableReady ??= pool.query(`
    CREATE TABLE IF NOT EXISTS manga_glossary (
      manga_slug  text PRIMARY KEY,
      entries     jsonb NOT NULL DEFAULT '[]'::jsonb,
      notes       text NOT NULL DEFAULT '',
      updated_by  integer REFERENCES users(id) ON DELETE SET NULL,
      updated_at  timestamptz NOT NULL DEFAULT now()
    )`).catch(err => { tableReady = null; throw err; });
  return tableReady;
}

const clean = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/* Bemenet → { entries: [{ s, t, n }], notes } vagy hibaszöveg */
export function normalizeGlossary(body) {
  const raw = body?.entries;
  if (!Array.isArray(raw)) return "Az „entries” lista kötelező";
  const seen = new Set();
  const entries = [];
  for (const e of raw) {
    const s = clean(e?.s ?? e?.source, GLOSSARY_LIMITS.source);
    const t = clean(e?.t ?? e?.target, GLOSSARY_LIMITS.target);
    const n = clean(e?.n ?? e?.note, GLOSSARY_LIMITS.note);
    if (!s || (!t && !n)) continue;              // üres sor, vagy se fordítás, se megjegyzés
    const key = s.toLowerCase();
    if (seen.has(key)) continue;                 // ugyanaz a kifejezés kétszer: az első marad
    seen.add(key);
    entries.push({ s, t, n });
  }
  if (entries.length > GLOSSARY_LIMITS.entries) return `Legfeljebb ${GLOSSARY_LIMITS.entries} bejegyzés lehet`;
  const notes = typeof body?.notes === "string" ? body.notes.trim().slice(0, GLOSSARY_LIMITS.notes) : "";
  return { entries, notes };
}

export async function getGlossary(slug) {
  if (!slug) return null;
  await ensureGlossaryTable();
  const { rows } = await pool.query(
    `SELECT g.entries, g.notes, g.updated_at, COALESCE(u.display_name, u.username) AS updated_by_name
       FROM manga_glossary g LEFT JOIN users u ON u.id = g.updated_by
      WHERE g.manga_slug = $1`, [slug]);
  return rows[0] || null;
}

export async function saveGlossary(slug, { entries, notes }, userId) {
  await ensureGlossaryTable();
  if (!entries.length && !notes) {
    await pool.query(`DELETE FROM manga_glossary WHERE manga_slug = $1`, [slug]);
    return;
  }
  await pool.query(
    `INSERT INTO manga_glossary (manga_slug, entries, notes, updated_by, updated_at)
     VALUES ($1, $2::jsonb, $3, $4, now())
     ON CONFLICT (manga_slug) DO UPDATE
       SET entries = EXCLUDED.entries, notes = EXCLUDED.notes, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [slug, JSON.stringify(entries), notes, userId || null]);
}

const line = e => `${e.s}${e.t ? ` = ${e.t}` : ""}${e.n ? ` (${e.n})` : ""}`;

/* Torii custom_prompt: a felhasználó saját utasítása megmarad, a maradék helyre
   a szószedet kerül (soronként, amennyi befér). budget: a teljes hossz felső határa. */
export function mergeIntoPrompt(userPrompt, glossary, budget = 1000) {
  const base = (userPrompt || "").trim();
  if (!glossary || (!glossary.entries?.length && !glossary.notes)) return base;
  const head = "Szószedet (ezeket a neveket/kifejezéseket mindig így fordítsd):";
  let out = base ? `${base}\n\n${head}` : head;
  if (out.length >= budget) return base.slice(0, budget);
  let added = 0;
  for (const e of glossary.entries || []) {
    const l = "\n" + line(e);
    if (out.length + l.length > budget) break;
    out += l; added++;
  }
  if (glossary.notes) {
    const l = `\nMegjegyzés: ${glossary.notes}`;
    if (out.length + l.length <= budget) { out += l; added++; }
    else if (budget - out.length > 40) { out += l.slice(0, budget - out.length); added++; }
  }
  return added ? out : base;
}

/* Buborékszöveg-fordítás ([[forrás, cél]] lista): a kérésben küldött szójegyzék
   az elsőbbség, a tárolt kiegészíti (ami még nincs benne). */
export function mergeIntoPairs(requestPairs, glossary, max = 200) {
  const out = [...(requestPairs || [])];
  const have = new Set(out.map(([s]) => s.toLowerCase()));
  for (const e of glossary?.entries || []) {
    if (out.length >= max) break;
    if (have.has(e.s.toLowerCase())) continue;
    out.push([e.s, e.t ? (e.n ? `${e.t} (${e.n})` : e.t) : `(${e.n})`]);
    have.add(e.s.toLowerCase());
  }
  return out;
}
