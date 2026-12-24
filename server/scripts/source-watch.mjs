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
     --from-cache  a MangaUpdates-et nem kérdezi le, a tárolt állásból értesít (2026-12-22)
     --no-sites    a fordítói oldalakat (Asura Scans) nem nézi meg
   12-22: a MangaUpdates mellett az Asura Scans nyilvános listáját is megnézi (sokszor előrébb jár). */
import { pool } from "../db.js";
import { findSeriesId, getSeriesLatest } from "../lib/mangaupdates.js";
import { BULK_SITES, PAGE_SITES, SEARCH_SITES, PREF_ONLY, prefKeys, Blocked, normTitle, ensureSitesTable, sleep as wait } from "../lib/source-sites.js";

const args = process.argv.slice(2);
const DRY = args.includes("--dry-run");
const NO_NOTIFY = args.includes("--no-notify");
const FROM_CACHE = args.includes("--from-cache");
const NO_SITES = args.includes("--no-sites");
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

  // Fordítói oldalak (Asura, Hive, Vortex, Drake, Elf Toon, Flame, Thunderscans; keresve: MangaDex, Manhua Top, Manhuaplus, Mgeko, Demonic Scans) — cím / alternatív cím szerint párosítva
  const siteBest = new Map();   // manga_id → a legmagasabb ingyenes rész bármelyik oldalon
  if (!NO_SITES) {
    if (!DRY) await ensureSitesTable(pool);
    const prev = new Map();
    if (!DRY) for (const r of (await pool.query(`SELECT manga_id, site, ext_id, searched_at FROM manga_source_sites`)).rows) prev.set(`${r.manga_id}:${r.site}`, r);
    const save = (m, site, v) => DRY ? null : pool.query(
      `INSERT INTO manga_source_sites (manga_id, site, url, site_title, latest, checked_at, ext_id, searched_at) VALUES ($1, $2, $3, $4, $5, now(), $6, now())
       ON CONFLICT (manga_id, site) DO UPDATE SET url = EXCLUDED.url, site_title = EXCLUDED.site_title, latest = EXCLUDED.latest, checked_at = now(),
         ext_id = COALESCE(EXCLUDED.ext_id, manga_source_sites.ext_id), searched_at = now()`,
      [m.id, site, v.url || null, v.title || null, v.latest ?? null, v.ext_id || null]);
    const note = (m, l) => { if (l > 0) siteBest.set(m.id, Math.max(siteBest.get(m.id) || 0, l)); };
    const hitOf = (list, m) => [m.title, ...(m.alt_titles || [])].map(t => list.get(normTitle(t))).find(Boolean);
    for (const site of [...BULK_SITES, ...PAGE_SITES]) {
      try {
        const list = await site.list();
        let n = 0;
        for (const m of mangas) {
          const hit = hitOf(list, m);
          if (!hit) continue;
          n++;
          if (site.latest) { try { hit.latest = await site.latest(hit.id); } catch (e) { console.error(`[forrásfigyelés] ${site.name} ${m.slug}:`, e.message); if (e instanceof Blocked) break; continue; } await wait(1500); }   /* 12-24: Flame, Thunderscans — sorozatlapból */
          note(m, hit.latest);
          await save(m, site.key, { ...hit, ext_id: hit.id ? String(hit.id) : null });
        }
        console.log(`[forrásfigyelés] ${site.name}: ${list.size} sorozat, ${n} egyezés`);
      } catch (err) { console.error(`[forrásfigyelés] ${site.name} kimarad:`, err.message); }
    }
    // Kereséssel figyelt oldalak (MangaDex; 12-24: Manhua Top, Manhuaplus, Mgeko, Demonic Scans): műveként keres
    // (csak az aktívan fordítottaknál; a nem találtat 14 naponta keresi újra). A PREF_ONLY oldalakat csak azoknál a műveknél,
    // amelyek fordítója a „Honnan töltesz” mezőbe beírta az oldalt.
    const prefNames = new Map();   // oldal → a fordítók nevei (kisbetűvel: felhasználónév, megjelenő név, feltöltői név)
    for (const r of (await pool.query(`SELECT p.sites, array_remove(ARRAY[lower(trim(u.username)), lower(trim(NULLIF(u.display_name, '')))] || COALESCE((SELECT array_agg(lower(trim(uploader_name))) FROM uploader_user_map WHERE user_id = u.id), '{}'), NULL) AS names
                                        FROM translator_source_prefs p JOIN users u ON u.id = p.user_id WHERE p.sites <> ''`).catch(() => ({ rows: [] }))).rows)
      for (const k of prefKeys(r.sites)) { if (!prefNames.has(k)) prefNames.set(k, new Set()); r.names.forEach(n => prefNames.get(k).add(n)); }
    const wants = (S, m) => !PREF_ONLY.has(S.key) || (m.uploaders || []).some(u => prefNames.get(S.key)?.has(String(u).trim().toLowerCase()));
    for (const S of SEARCH_SITES) {
      let sN = 0, sFail = 0;
      try {
        for (const m of mangas) {
          const active = m.last_upload && (Date.now() - new Date(m.last_upload)) < ACTIVE_DAYS * 86400_000;
          if (!active || !wants(S, m)) continue;
          const p = prev.get(`${m.id}:${S.key}`);
          let id = p?.ext_id || null;
          try {
            if (!id) {
              if (p?.searched_at && Date.now() - new Date(p.searched_at) < RESEARCH_DAYS * 86400_000) continue;
              id = await S.find([m.title, ...(m.alt_titles || [])]);
              await wait(S === SEARCH_SITES[0] ? 400 : 900);
              if (!id) { await save(m, S.key, {}); continue; }
            }
            const latest = await S.latest(id);
            await wait(S === SEARCH_SITES[0] ? 300 : 900);
            sN++; note(m, latest);
            await save(m, S.key, { url: S.url(id), latest, ext_id: id });
          } catch (e) { if (e instanceof Blocked) throw e; if (++sFail <= 3) console.error(`[forrásfigyelés] ${S.name} ${m.slug}:`, e.message); }
        }
        console.log(`[forrásfigyelés] ${S.name}: ${sN} mű${sFail ? `, ${sFail} hiba` : ""}`);
      } catch (err) { console.error(`[forrásfigyelés] ${S.name} kimarad:`, err.message); }
    }
  }

  const perUser = new Map();   // user_id → [{ title, slug, src, ours }]
  let checked = 0, found = 0, ahead = 0;
  for (const m of LIMIT ? mangas.slice(0, LIMIT) : mangas) {
    const w = watch.get(m.id) || {};
    const ours = Math.max(...m.folders.map(firstNum).filter(n => n !== null), 0);
    const active = m.last_upload && (Date.now() - new Date(m.last_upload)) < ACTIVE_DAYS * 86400_000;

    let muId = w.mu_id || null;
    try {
      if (FROM_CACHE || (!muId && siteBest.has(m.id))) {
        const src = Math.max(Number(w.source_latest) || 0, siteBest.get(m.id) || 0);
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
      if (!s?.latest && !siteBest.has(m.id)) continue;
      found++;
      const src = Math.max(s?.latest || 0, siteBest.get(m.id) || 0);
      const isAhead = src >= Math.floor(ours) + 1;
      if (!DRY) await pool.query(
        `UPDATE manga_source_watch SET source_title = $2, source_latest = $3, our_latest = $4, checked_at = now() WHERE manga_id = $1`,
        [m.id, s?.title || null, s?.latest || null, ours]);   // a source_latest csak a MangaUpdates-állás (az oldalaké a manga_source_sites-ban)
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
  const notifiedManga = new Map();
  for (const [uid, items] of perUser) {
    const msg = items.length === 1
      ? `📢 ${items[0].title}: a forrásban már ${az(items[0].src)} ${fmt(items[0].src)}. rész is kint van, nálunk ${az(items[0].ours)} ${fmt(items[0].ours)}. a legutolsó.`
      : `📢 ${items.length} fordításodnál új rész jelent meg a forrásban (összesen ${items.reduce((a, i) => a + Math.floor(i.src) - Math.floor(i.ours), 0)}): ` +
        items.slice(0, 3).map(i => `${i.title} +${Math.floor(i.src) - Math.floor(i.ours)}`).join(", ") + (items.length > 3 ? " …" : "") + " — kattints az összesítőért!";
    const link = "/my-uploads.html#uj-reszek";   // 12-22: összesítő (a Feltöltéseim oldal „Új részek” füle)
    if (DRY || NO_NOTIFY) console.log(`  → értesítés #${uid}: ${msg}`);
    else {
      await pool.query(`INSERT INTO notifications (user_id, type, message, link) VALUES ($1, 'source_ahead', $2, $3)`, [uid, msg.slice(0, 900), link]);
      sent++;
    }
    items.forEach(i => notifiedManga.set(i.id, Math.max(notifiedManga.get(i.id) || 0, i.src)));
  }
  if (!DRY && !NO_NOTIFY)
    for (const [id, src] of notifiedManga)   // 12-22: a ténylegesen jelzett (MangaUpdates vagy oldal) részszám
      await pool.query(
        `INSERT INTO manga_source_watch (manga_id, notified_number, notified_at) VALUES ($1, $2, now())
         ON CONFLICT (manga_id) DO UPDATE SET notified_number = $2, notified_at = now()`, [id, src]);
  console.log(`[forrásfigyelés] ${new Date().toISOString()} megnézve: ${checked}, forrásállás: ${found}, előrébb jár: ${ahead}, értesítés: ${sent}${DRY ? " (próbafutás)" : ""}`);
}

main().catch(err => { console.error("[forrásfigyelés] hiba:", err); process.exitCode = 1; }).finally(() => pool.end());
