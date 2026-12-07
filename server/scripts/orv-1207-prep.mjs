/* 12-07: Omniscient Reader's Viewpoint (manga 42) Ch057–Ch306 törlése előtt: mentés + a hibajegyek lezárása Stukker nevén („Újrafordítva”) */
import dotenv from "dotenv"; dotenv.config();
import fs from "fs";
const { pool } = await import("../db.js");
const S = "omniscient-reader-s-viewpoint", R = `(substring(chapter from '[0-9]+'))::int BETWEEN 57 AND 306`, D = "/opt/padli/backups/orv-2026-12-07";
const save = async (name, sql, p = []) => { const { rows } = await pool.query(sql, p); fs.writeFileSync(`${D}/${name}.json`, JSON.stringify(rows, null, 1)); return rows.length; };
const out = {
  chapter: await save("chapter", `SELECT * FROM chapter WHERE manga_id = 42 AND (substring(folder from '[0-9]+'))::int BETWEEN 57 AND 306 ORDER BY id`),
  reading_progress: await save("reading_progress", `SELECT * FROM reading_progress WHERE manga_id = 42`),
  chapter_reads: await save("chapter_reads", `SELECT * FROM chapter_reads WHERE manga_id = 42 AND ${R}`),
  daily_stats: await save("daily_stats", `SELECT * FROM daily_stats WHERE manga_id = 42 AND ${R}`),
  bug_reports: await save("bug_reports", `SELECT * FROM bug_reports WHERE manga_slug = $1 AND ${R}`, [S]),
  chapter_bug_reports: await save("chapter_bug_reports", `SELECT * FROM chapter_bug_reports WHERE manga_slug = $1 AND ${R}`, [S]),
  bug_fixes: await save("bug_fixes", `SELECT * FROM bug_fixes WHERE manga_slug = $1 AND ${R}`, [S]),
};
console.log("mentés:", JSON.stringify(out));
const c = await pool.connect();
try {
  await c.query("BEGIN");
  const a = await c.query(`UPDATE bug_reports SET is_closed = true, close_reason = 'Újrafordítva', closed_without_fix = false, closed_at = NOW(), closed_by = 100
                           WHERE manga_slug = $1 AND ${R} AND NOT is_closed RETURNING id, chapter`, [S]);
  const b = await c.query(`UPDATE chapter_bug_reports SET is_fixed = true, fixed_by = 100, fixed_at = NOW(),
                             description = COALESCE(NULLIF(description, ''), '') || CASE WHEN COALESCE(description, '') = '' THEN 'Újrafordítva' ELSE E'\\n— Újrafordítva' END
                           WHERE manga_slug = $1 AND ${R} AND NOT is_fixed RETURNING id, chapter`, [S]);
  await c.query("COMMIT");
  console.log("lezárva: bug_reports", a.rowCount, a.rows.map(r => `#${r.id} ${r.chapter}`).join(", "), "| chapter_bug_reports", b.rowCount, b.rows.map(r => `#${r.id} ${r.chapter}`).join(", "));
} catch (e) { await c.query("ROLLBACK"); console.error("HIBA, visszagörgetve:", e.message); } finally { c.release(); }
process.exit(0);
