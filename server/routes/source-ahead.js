import express from "express";
import { pool } from "../db.js";
import { SITE_NAMES } from "../lib/source-sites.js";

/* Fordítói összesítő (2026-12-22): a bejelentkezett fordító művei közül azok, amelyeknél
   a forrásban (MangaUpdates) több rész van kint, mint nálunk — és hány.
   GET /api/source-ahead   ?all=1 → az új részeknél mindenki műve (12-22: bárkinek)
                           ?pall=1 → a problémás műveknél mindenki műve (csak adminnak; a többiek csak a sajátjukat) */
const router = express.Router();
const NUM = `NULLIF(replace(substring(c.folder from '[0-9]+(?:[.,][0-9]+)?'), ',', '.'), '')::numeric`;

router.get("/", async (req, res) => {
  const uid = req.session?.user?.id;
  if (!uid) return res.status(401).json({ error: "Bejelentkezés szükséges" });
  try {
    if (!(await pool.query(`SELECT to_regclass('manga_source_watch') t`)).rows[0].t) return res.json({ items: [], problems: [], slugs: [], isAdmin: false });
    const { rows: [u] } = await pool.query(`SELECT tier FROM patreon_status WHERE user_id = $1`, [uid]);
    const isAdmin = u?.tier === "Admin", all = req.query.all === "1", pall = isAdmin && req.query.pall === "1";
    const hasSites = !!(await pool.query(`SELECT to_regclass('manga_source_sites') t`)).rows[0].t;
    const sitesSql = hasSites ? `(SELECT json_agg(json_build_object('site', s.site, 'url', s.url, 'latest', s.latest::float8, 'checked_at', s.checked_at)) FROM manga_source_sites s WHERE s.manga_id = m.id AND s.latest IS NOT NULL)` : `NULL::json`;
    const { rows } = await pool.query(`
      WITH me AS (
        SELECT array_agg(DISTINCT n) AS names FROM (
          SELECT lower(trim(username)) n FROM users WHERE id = $1
          UNION SELECT lower(trim(display_name)) FROM users WHERE id = $1 AND COALESCE(display_name, '') <> ''
          UNION SELECT lower(trim(uploader_name)) FROM uploader_user_map WHERE user_id = $1) x)
      SELECT m.id, EXISTS (SELECT 1 FROM unnest(m.uploaders) up WHERE lower(trim(up)) = ANY(me.names)) AS mine, m.slug, m.title, m.cover_url, m.uploaders, m.status,
             w.source_latest::float8 AS mu_latest, w.mu_id::text AS mu_id, w.checked_at, ${sitesSql} AS sites,
             (SELECT MAX(${NUM})::float8 FROM chapter c WHERE c.manga_id = m.id) AS ours,
             (SELECT MAX(c.scanned_at) FROM chapter c WHERE c.manga_id = m.id) AS last_upload
        FROM manga m LEFT JOIN manga_source_watch w ON w.manga_id = m.id, me
       WHERE m.uploaders <> '{}'
         AND ($2 OR EXISTS (SELECT 1 FROM unnest(m.uploaders) up WHERE lower(trim(up)) = ANY(me.names)))`, [uid, all || pall]);
    const all_ = rows.map(r => {
      const ours = r.ours || 0, sources = [];
      if (r.mu_latest) sources.push({ name: "MangaUpdates", latest: r.mu_latest, url: r.mu_id ? `https://www.mangaupdates.com/series/${BigInt(r.mu_id).toString(36)}` : null, checked_at: r.checked_at });
      for (const x of r.sites || []) sources.push({ name: SITE_NAMES[x.site] || x.site, latest: x.latest, url: x.url, checked_at: x.checked_at });
      sources.sort((a, b) => b.latest - a.latest);
      const src = sources[0]?.latest || 0;
      // csak azok az oldalak, ahol tényleg új rész van
      const ahead = sources.filter(x => Math.floor(x.latest) > Math.floor(ours));
      const { mu_latest, mu_id, sites, ...rest } = r;
      /* 12-22: gyanús esetek (valószínű rossz párosítás vagy hiányos feltöltés) a „Problémás művek” részhez */
      const issues = [], fmt = n => String(n).replace(".", ",");
      const active = r.last_upload && Date.now() - new Date(r.last_upload) < 60 * 86400_000;
      /* 12-22 (user): csak az a gyanús, ha nálunk TÖBB rész van, mint a forrásban („átléptük”) — a sok új rész
         vagy az eltérő források önmagukban nem (pl. TENSEI SHITARA DAI NANA OUJI: kint csak 20 rész van, a MangaUpdates 156-ot ír) */
      // (csak ha fordítói oldal is látja: a MangaUpdates „legutolsó” értéke gyakran elavult, az önmagában nem gyanús)
      if (src && Math.floor(ours) > Math.floor(src) && sources.some(x => x.name !== "MangaUpdates")) issues.push(`Nálunk több rész van (${fmt(ours)}), mint a forrásban (${fmt(src)}) — rossz párosítás, vagy más számozás.`);
      if (!sources.length && active && r.checked_at) issues.push("Egyik figyelt oldalon sem találtuk (más címen fut a forrásban?).");
      return { ...rest, ours, src, diff: Math.floor(src) - Math.floor(ours), sources: ahead, allSources: sources, issues };
    });
    const pref = new Set(prefKeys(await getPref(uid).catch(() => "")));
    const keyOf = name => Object.entries({ ...SITE_NAMES, mangaupdates: "MangaUpdates" }).find(([, n]) => n === name)?.[0];
    for (const r of all_) for (const list of [r.sources, r.allSources]) {
      for (const x of list) x.pref = pref.has(keyOf(x.name));
      list.sort((a, b) => (b.pref - a.pref) || (b.latest - a.latest));
    }
    const byUpload = (a, b) => new Date(b.last_upload || 0) - new Date(a.last_upload || 0);
    const items = all_.filter(r => r.diff >= 1 && (all || r.mine)).sort(byUpload).map(({ allSources, issues, ...x }) => x);
    const pOk = r => pall || r.mine;
    const problems = all_.filter(r => r.issues.length && pOk(r)).sort(byUpload)
      .map(r => ({ slug: r.slug, title: r.title, cover_url: r.cover_url, uploaders: r.uploaders, ours: r.ours, issues: r.issues, sources: r.allSources }));
    res.json({ items, problems, slugs: all_.filter(pOk).map(r => r.slug), isAdmin, all, pall });
  } catch (err) {
    console.error("[source-ahead]", err.message);
    res.status(500).json({ error: "Nem sikerült betölteni" });
  }
});

/* 12-22 (user: „be lehessen írni, ki honnan szokott tölteni … és arra beállítani a figyelőt”):
   a fordító saját forrásoldalai (szabad szöveg: oldalnevek / linkek). Az ismert oldalakat felismerjük
   (azok ⭐-gal elöl jelennek meg), az ismeretleneket összegyűjtjük, hogy figyelőt írhassunk rájuk. */
const KNOWN = { asura: /asura/i, flame: /flame/i, hive: /hive/i, vortex: /vortex/i, drake: /drake/i, mangadex: /mangadex/i, mangaupdates: /mangaupdates|baka-?updates/i };
export const prefKeys = txt => Object.entries(KNOWN).filter(([, re]) => re.test(txt || "")).map(([k]) => k);
let prefReady = null;
const ensurePref = () => (prefReady ??= pool.query(`CREATE TABLE IF NOT EXISTS translator_source_prefs (
  user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, sites text NOT NULL DEFAULT '', updated_at timestamptz NOT NULL DEFAULT now())`).catch(e => { prefReady = null; throw e; }));
export async function getPref(uid) {
  await ensurePref();
  return (await pool.query(`SELECT sites FROM translator_source_prefs WHERE user_id = $1`, [uid])).rows[0]?.sites || "";
}
router.get("/prefs", async (req, res) => {
  const uid = req.session?.user?.id;
  if (!uid) return res.status(401).json({ error: "Bejelentkezés szükséges" });
  try {
    const sites = await getPref(uid);
    const { rows: [u] } = await pool.query(`SELECT tier FROM patreon_status WHERE user_id = $1`, [uid]);
    let everyone = null;
    if (u?.tier === "Admin") everyone = (await pool.query(
      `SELECT COALESCE(NULLIF(u.display_name, ''), u.username) AS name, p.sites, p.updated_at FROM translator_source_prefs p JOIN users u ON u.id = p.user_id WHERE p.sites <> '' ORDER BY p.updated_at DESC`)).rows
      .map(r => ({ ...r, known: prefKeys(r.sites) }));
    res.json({ sites, known: prefKeys(sites), everyone });
  } catch (err) { console.error("[source-prefs]", err.message); res.status(500).json({ error: "Hiba" }); }
});
router.put("/prefs", express.json(), async (req, res) => {
  const uid = req.session?.user?.id;
  if (!uid) return res.status(401).json({ error: "Bejelentkezés szükséges" });
  const sites = String(req.body?.sites || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 500);
  try {
    await ensurePref();
    await pool.query(`INSERT INTO translator_source_prefs (user_id, sites, updated_at) VALUES ($1, $2, now())
      ON CONFLICT (user_id) DO UPDATE SET sites = $2, updated_at = now()`, [uid, sites]);
    res.json({ ok: true, sites, known: prefKeys(sites) });
  } catch (err) { console.error("[source-prefs]", err.message); res.status(500).json({ error: "Hiba" }); }
});

export default router;
