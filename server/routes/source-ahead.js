import express from "express";
import { pool } from "../db.js";

/* Fordítói összesítő (2026-12-22): a bejelentkezett fordító művei közül azok, amelyeknél
   a forrásban (MangaUpdates) több rész van kint, mint nálunk — és hány.
   GET /api/source-ahead   (admin: ?all=1 → minden fordító műve) */
const router = express.Router();
const NUM = `NULLIF(replace(substring(c.folder from '[0-9]+(?:[.,][0-9]+)?'), ',', '.'), '')::numeric`;

router.get("/", async (req, res) => {
  const uid = req.session?.user?.id;
  if (!uid) return res.status(401).json({ error: "Bejelentkezés szükséges" });
  try {
    if (!(await pool.query(`SELECT to_regclass('manga_source_watch') t`)).rows[0].t) return res.json({ items: [], isAdmin: false });
    const { rows: [u] } = await pool.query(`SELECT tier FROM patreon_status WHERE user_id = $1`, [uid]);
    const isAdmin = u?.tier === "Admin", all = isAdmin && req.query.all === "1";
    const { rows } = await pool.query(`
      WITH me AS (
        SELECT array_agg(DISTINCT n) AS names FROM (
          SELECT lower(trim(username)) n FROM users WHERE id = $1
          UNION SELECT lower(trim(display_name)) FROM users WHERE id = $1 AND COALESCE(display_name, '') <> ''
          UNION SELECT lower(trim(uploader_name)) FROM uploader_user_map WHERE user_id = $1) x)
      SELECT m.id, m.slug, m.title, m.cover_url, m.uploaders, m.status,
             w.source_latest::float8 AS src, w.checked_at,
             (SELECT MAX(${NUM})::float8 FROM chapter c WHERE c.manga_id = m.id) AS ours,
             (SELECT MAX(c.scanned_at) FROM chapter c WHERE c.manga_id = m.id) AS last_upload
        FROM manga m JOIN manga_source_watch w ON w.manga_id = m.id, me
       WHERE w.source_latest IS NOT NULL AND m.uploaders <> '{}'
         AND ($2 OR EXISTS (SELECT 1 FROM unnest(m.uploaders) up WHERE lower(trim(up)) = ANY(me.names)))`, [uid, all]);
    const items = rows.map(r => ({ ...r, ours: r.ours || 0, diff: Math.floor(r.src) - Math.floor(r.ours || 0) }))
      .filter(r => r.diff >= 1)
      .sort((a, b) => new Date(b.last_upload || 0) - new Date(a.last_upload || 0));
    res.json({ items, isAdmin, all });
  } catch (err) {
    console.error("[source-ahead]", err.message);
    res.status(500).json({ error: "Nem sikerült betölteni" });
  }
});

export default router;
