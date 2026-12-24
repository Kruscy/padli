/* Évadnevek a MangaUpdates-ből (2026-12-24)
   A fejezetek megjelenő nevébe („S1 End”, „S2 Start”) írja az évadhatárokat a MangaUpdates állapot-szövege alapján.
   1) lekérés: a forrásfigyelő által megtalált MangaUpdates-azonosítójú műveknél (manga_source_watch.mu_id) az állapot-szöveget
      hetente frissíti (futásonként legfeljebb --max-fetch darabot, a legrégebbiekkel kezdve) → manga_source_watch.mu_status
   2) alkalmazás: minden tárolt állapot-szövegből kiszámolja a feliratokat, és beírja a megfelelő részszámú fejezetekhez.
      A kézzel írt (vagy kézzel törölt) nevekhez SOSEM nyúl (display_name_source = 'manual'); a korábbi automatikus nevet,
      ami már nem érvényes, törli.
   Kapcsolók: --dry-run (semmit nem ír), --slug <slug>, --max-fetch N (alap 150), --refetch-days N (alap 7)
   Cron: naponta 08:10 (a forrásfigyelő 07:40-es futása után). */
import { pool } from "../db.js";
import { getSeriesStatus } from "../lib/mangaupdates.js";
import { parseSeasons, seasonLabels } from "../lib/season-names.js";

const args = process.argv.slice(2);
const DRY = args.includes("--dry-run");
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const ONLY = opt("--slug", null);
const MAX_FETCH = parseInt(opt("--max-fetch", "150"), 10);
const REFETCH_DAYS = parseInt(opt("--refetch-days", "7"), 10);
const DELAY_MS = 1200;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const firstNum = s => { const m = String(s).match(/\d+(?:[.,]\d+)?/); return m ? parseFloat(m[0].replace(",", ".")) : null; };

async function main() {
  // a migráció (migrate-chapter-names-2026-12-24.sql) előtti próbafutáshoz: hiányzó oszlop → üresnek vesszük
  const cols = new Set((await pool.query(`SELECT table_name || '.' || column_name AS c FROM information_schema.columns
      WHERE (table_name = 'chapter' AND column_name IN ('display_name', 'display_name_source'))
         OR (table_name = 'manga_source_watch' AND column_name IN ('mu_status', 'mu_status_at'))`)).rows.map(r => r.c));
  const migrated = cols.size === 4;
  if (!migrated && !DRY) throw new Error("előbb a migrate-chapter-names-2026-12-24.sql kell");
  // 1) lekérés
  const { rows: due } = await pool.query(
    `SELECT w.manga_id, w.mu_id, m.slug, m.title FROM manga_source_watch w JOIN manga m ON m.id = w.manga_id
      WHERE w.mu_id IS NOT NULL AND EXISTS (SELECT 1 FROM chapter c WHERE c.manga_id = m.id)
        ${ONLY ? "AND m.slug = $2" : ""}
        AND (${migrated ? "w.mu_status_at IS NULL OR w.mu_status_at < now() - ($1 || ' days')::interval" : "$1::int IS NOT NULL"})
      ORDER BY ${migrated ? "w.mu_status_at NULLS FIRST" : "w.manga_id"} LIMIT ${ONLY ? 5 : MAX_FETCH}`, ONLY ? [REFETCH_DAYS, ONLY] : [REFETCH_DAYS]);
  const fresh = new Map();   // manga_id → állapot-szöveg (próbafutásnál csak memóriában)
  let fetched = 0, fetchErr = 0;
  for (const d of due) {
    try {
      const s = await getSeriesStatus(d.mu_id);
      fetched++;
      const ours = (await pool.query(`SELECT folder FROM chapter WHERE manga_id = $1`, [d.manga_id])).rows
        .map(r => firstNum(r.folder)).filter(n => n !== null);
      const ourMax = ours.length ? Math.max(...ours) : 0;
      // gyanúsan kevés rész a MangaUpdates-en (pl. regény vagy másik mű) → nem használjuk
      const suspicious = s?.latest && ourMax >= 20 && s.latest < ourMax * 0.6;
      const status = s && !suspicious ? s.status : "";
      if (suspicious) console.log(`  ? ${d.title}: a MangaUpdates-en ${s.latest} rész, nálunk ${ourMax} → kihagyva (más mű lehet)`);
      fresh.set(d.manga_id, status);
      if (!DRY) await pool.query(`UPDATE manga_source_watch SET mu_status = $2, mu_status_at = now() WHERE manga_id = $1`, [d.manga_id, status]);
    } catch (e) { fetchErr++; console.error(`[évadnevek] ${d.slug}:`, e.message); }
    await sleep(DELAY_MS);
  }

  // 2) alkalmazás (minden tárolt / friss állapot-szövegre)
  const { rows: all } = await pool.query(
    `SELECT w.manga_id, ${migrated ? "w.mu_status" : "NULL::text AS mu_status"}, m.slug, m.title FROM manga_source_watch w JOIN manga m ON m.id = w.manga_id
      WHERE w.mu_id IS NOT NULL ${ONLY ? "AND m.slug = $1" : ""}`, ONLY ? [ONLY] : []);
  let withSeasons = 0, set = 0, cleared = 0, manualKept = 0;
  for (const r of all) {
    const status = fresh.has(r.manga_id) ? fresh.get(r.manga_id) : r.mu_status;
    if (status == null) continue;
    const labels = seasonLabels(parseSeasons(status));
    if (labels.size) withSeasons++;
    const { rows: chs } = await pool.query(
      `SELECT id, folder, ${migrated ? "display_name, display_name_source" : "NULL::text AS display_name, NULL::text AS display_name_source"} FROM chapter WHERE manga_id = $1`, [r.manga_id]);
    // azonos részszámú darabok (pl. „Ch 114”, „Ch 114-2” … „Ch 114-8”): az „End” csak az utolsóra, a „Start” csak az elsőre kerül
    const key = f => (String(f).match(/\d+(?:\.\d+)?/g) || []).map(Number);
    const cmp = (x, y) => { const a = key(x.folder), b = key(y.folder); for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? -1) - (b[i] ?? -1); if (d) return d; } return 0; };
    const byNum = new Map();
    for (const c of chs) { const n = firstNum(c.folder); if (!byNum.has(n)) byNum.set(n, []); byNum.get(n).push(c); }
    const target = new Map();   // chapter id → felirat
    for (const [n, label] of labels) {
      const g = (byNum.get(n) || []).sort(cmp);
      if (g.length) target.set((/End$/.test(label) ? g[g.length - 1] : g[0]).id, label);
    }
    for (const c of chs) {
      const want = target.get(c.id) ?? null;
      if (c.display_name_source === "manual") { if (want && want !== c.display_name) manualKept++; continue; }
      if ((c.display_name || null) === want) continue;
      if (want) set++; else cleared++;
      if (DRY) console.log(`  ${want ? "✎" : "✗"} ${r.title} — ${c.folder}: ${want ? `„${want}”` : `„${c.display_name}” törölve`}`);
      else await pool.query(
        `UPDATE chapter SET display_name = $2, display_name_source = $3, display_name_by = NULL, display_name_at = now()
          WHERE id = $1 AND display_name_source IS DISTINCT FROM 'manual'`, [c.id, want, want ? "mu" : null]);
    }
  }
  console.log(`[évadnevek] ${new Date().toISOString()} lekérve: ${fetched}${fetchErr ? ` (hiba: ${fetchErr})` : ""}, évadbontással: ${withSeasons} mű, beírva: ${set}, törölve: ${cleared}, kézi név maradt: ${manualKept}${DRY ? " (próbafutás)" : ""}`);
}

main().catch(e => { console.error("[évadnevek] hiba:", e); process.exitCode = 1; }).finally(() => pool.end().catch(() => {}));
