#!/usr/bin/env node
/* Forrásfigyelés + értesítés a fordítónak (2026-12-22)
   Naponta egyszer (cron): a fordítóval rendelkező műveknél megnézi a MangaUpdates
   nyilvános API-ján, hányadik résznél tart a forrás (angol fordítás), és ha az előrébb
   jár, mint a nálunk feltöltött legutolsó rész, értesíti a mű fordítóit (csak az
   aktívan fordított műveknél, és egy újabb forrás-részről csak egyszer).
   Képet / tartalmat semmilyen oldalról nem tölt le.

   Kapcsolók:
     --dry-run     semmit nem ír az adatbázisba, csak kiírja, mit csinálna
     --limit N     legfeljebb N művet néz meg (teszteléshez)
     --slug S      csak ezt a művet
     --no-notify   a forrásállást menti, de értesítést nem küld
     --from-cache  nem kérdez le semmit, a már tárolt forrásállásból értesít (2026-12-22) */
import { pool } from "../db.js";
import { findSeriesId, getSeriesLatest } from "../lib/mangaupdates.js";

const args = process.argv.slice(2);
const DRY = args.includes("--dry-run");
const NO_NOTIFY = args.includes("--no-notify");
const FROM_CACHE = args.includes("--from-cache");
const LIMIT = (() => { const i = args.indexOf("--limit"); return i >= 0 ? parseInt(args[i + 1], 10) || 0 : 0; })();
const ONLY = (() => { const i = args.indexOf("--slug"); return i >= 0 ? args[i + 1] : null; })();

const ACTIVE_DAYS = 60;          // ennyi napon belül töltöttek fel részt → aktívan fordított
const RESEARCH_DAYS = 14;        // nem talált MangaUpdates-azonosító: ennyi nap múlva újra keresi
const DELAY_MS = 1100;           // a MangaUpdates API kímélése
const sleep = ms => new Promise(r => setTimeout(r, ms));
const firstNum = s => { const m = String(s).match(/\d+(?:[.,]\d+)?/); return m ? parseFloat(m[0].replace(",", ".")) : null; };
const fmt = n => (Number.isInteger(n) ? String(n) : String(n).replace(".", ","));
// névelő a szám elé: az 1., az 5., az 50., az 500., az 1000–1999. – a többi „a”
const az = n => { const d = String(Math.floor(n)); return (d === "1" || d[0] === "5" || (d.length === 4 && d[0] === "1")) ? "az" : "a"; };

async function ensureTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS manga_source_watch (
      manga_id        integer PRIMARY KEY REFERENCES manga(id) ON DELETE CASCADE,
      mu_id           bigint,
      mu_searched_at  timestamptz,
      source_title    text,
      source_latest   numeric,
      our_latest      numeric,
      checked_at      timestamptz,
      notified_number numeric,
      notified_at     timestamptz
    )`);
}

async function translatorsOf(names) {
  if (!names?.length) return [];
  const low = names.map(n => String(n).trim().toLowerCase()).filter(Boolean);
  const { rows } = await pool.query(
    `SELECT DISTINCT u.id FROM users u
      WHERE lower(u.username) = ANY($1::text[]) OR lower(COALESCE(u.display_name, '')) = ANY($1::text[])
         OR u.id IN (SELECT user_id FROM uploader_user_map WHERE lower(uploader_name) = ANY($1::text[]))`, [low]);
  return rows.map(r => r.id);
}

async function main() {
  if (!DRY) await ensureTable();
  const hasTable = (await pool.query(`SELECT to_regclass('manga_source_watch') AS t`)).rows[0].t;
  const { rows: mangas } = await pool.query(
    `SELECT m.id, m.slug, m.title, m.alt_titles, m.uploaders, m.status,
            MAX(c.scanned_at) AS last_upload, array_agg(c.folder) AS folders
       FROM manga m JOIN chapter c ON c.manga_id = m.id
      WHERE m.uploaders <> '{}' ${ONLY ? "AND m.slug = $1" : ""}
      GROUP BY m.id ORDER BY MAX(c.scanned_at) DESC NULLS LAST`, ONLY ? [ONLY] : []);
  const watch = new Map();
  if (hasTable) for (const r of (await pool.query(`SELECT * FROM manga_source_watch`)).rows) watch.set(r.manga_id, r);

  const perUser = new Map();   // user_id → [{ title, slug, src, ours }]
  let checked = 0, found = 0, ahead = 0;
  for (const m of LIMIT ? mangas.slice(0, LIMIT) : mangas) {
    const w = watch.get(m.id) || {};
    const ours = Math.max(...m.folders.map(firstNum).filter(n => n !== null), 0);
    const active = m.last_upload && (Date.now() - new Date(m.last_upload)) < ACTIVE_DAYS * 86400_000;

    let muId = w.mu_id || null;
    try {
      if (FROM_CACHE) {
        const src = Number(w.source_latest);
        if (!(src > 0)) continue;
        checked++; found++;
        if (src < Math.floor(ours) + 1) continue;
        ahead++;
        if (!active || (w.notified_number && src <= Number(w.notified_number))) continue;
        for (const uid of await translatorsOf(m.uploaders)) {
          if (!perUser.has(uid)) perUser.set(uid, []);
          perUser.get(uid).push({ id: m.id, title: m.title, slug: m.slug, src, ours });
        }
        continue;
      }
      if (!muId) {
        const recently = w.mu_searched_at && (Date.now() - new Date(w.mu_searched_at)) < RESEARCH_DAYS * 86400_000;
        if (recently) continue;
        muId = await findSeriesId([m.title, ...(m.alt_titles || [])].slice(0, 4));
        await sleep(DELAY_MS);
        if (!DRY) await pool.query(
          `INSERT INTO manga_source_watch (manga_id, mu_id, mu_searched_at) VALUES ($1, $2, now())
           ON CONFLICT (manga_id) DO UPDATE SET mu_id = EXCLUDED.mu_id, mu_searched_at = now()`, [m.id, muId]);
        if (!muId) { if (DRY) console.log(`  – ${m.title}: nincs MangaUpdates-találat`); continue; }
      }
      const s = await getSeriesLatest(muId);
      await sleep(DELAY_MS);
      checked++;
      if (!s?.latest) continue;
      found++;
      const src = s.latest;
      const isAhead = src >= Math.floor(ours) + 1;
      if (!DRY) await pool.query(
        `UPDATE manga_source_watch SET source_title = $2, source_latest = $3, our_latest = $4, checked_at = now() WHERE manga_id = $1`,
        [m.id, s.title, src, ours]);
      if (DRY) console.log(`  ${isAhead ? "⚠️" : "✓"} ${m.title}: forrás ${fmt(src)}, nálunk ${fmt(ours)}${active ? "" : " (nem aktív)"}`);
      if (!isAhead) continue;
      ahead++;
      if (!active || (w.notified_number && src <= Number(w.notified_number))) continue;
      for (const uid of await translatorsOf(m.uploaders)) {
        if (!perUser.has(uid)) perUser.set(uid, []);
        perUser.get(uid).push({ id: m.id, title: m.title, slug: m.slug, src, ours });
      }
    } catch (err) {
      console.error(`[forrásfigyelés] ${m.slug}:`, err.message);
    }
  }

  // Értesítések: felhasználónként egy (több műnél összesítve)
  let sent = 0;
  const notifiedManga = new Set();
  for (const [uid, items] of perUser) {
    const msg = items.length === 1
      ? `📢 ${items[0].title}: a forrásban már ${az(items[0].src)} ${fmt(items[0].src)}. rész is kint van, nálunk ${az(items[0].ours)} ${fmt(items[0].ours)}. a legutolsó.`
      : `📢 ${items.length} fordításodnál új rész jelent meg a forrásban (összesen ${items.reduce((a, i) => a + Math.floor(i.src) - Math.floor(i.ours), 0)}): ` +
        items.slice(0, 3).map(i => `${i.title} +${Math.floor(i.src) - Math.floor(i.ours)}`).join(", ") + (items.length > 3 ? " …" : "") + " — kattints az összesítőért!";
    const link = "/uj-reszek-forras.html";   // 12-22: összesítő oldal a fordító műveiről
    if (DRY || NO_NOTIFY) console.log(`  → értesítés #${uid}: ${msg}`);
    else {
      await pool.query(`INSERT INTO notifications (user_id, type, message, link) VALUES ($1, 'source_ahead', $2, $3)`, [uid, msg.slice(0, 900), link]);
      sent++;
    }
    items.forEach(i => notifiedManga.add(i.id));
  }
  if (!DRY && !NO_NOTIFY)
    for (const id of notifiedManga) {
      const w = await pool.query(`SELECT source_latest FROM manga_source_watch WHERE manga_id = $1`, [id]);   // (a --from-cache is a tárolt állást jelöli)
      await pool.query(`UPDATE manga_source_watch SET notified_number = $2, notified_at = now() WHERE manga_id = $1`, [id, w.rows[0]?.source_latest]);
    }
  console.log(`[forrásfigyelés] ${new Date().toISOString()} megnézve: ${checked}, forrásállás: ${found}, előrébb jár: ${ahead}, értesítés: ${sent}${DRY ? " (próbafutás)" : ""}`);
}

main().catch(err => { console.error("[forrásfigyelés] hiba:", err); process.exitCode = 1; }).finally(() => pool.end());
