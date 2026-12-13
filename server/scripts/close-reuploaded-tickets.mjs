// Visszamenőleges hibajegy-lezárás (2026-12-13): azok a nyitott jegyek, amelyek fejezetét
// a bejelentés UTÁN újra feltöltötték. Két megbízható jel:
//   1) admin_action_log chapter_fix_replace (feltöltői csere; pages módban a mentésből
//      derül ki, mely oldalak cserélődtek)
//   2) a fejezet sora a jegy után jött létre (törölték és újra feltöltötték)
// Alapból PRÓBAFUTTATÁS (tranzakció + ROLLBACK). Éles: --apply
import "dotenv/config";
import fs from "fs"; import path from "path";
import { pool } from "../db.js";
import { closeTicketsAfterReplace } from "../lib/fix-tickets.js";
import { extractPageNumber } from "../lib/chapter-fix.js";
const APPLY = process.argv.includes("--apply");
const client = await pool.connect();
const tot = { images: 0, chapters: 0, notified: 0 }; const per = [];
try {
  await client.query("BEGIN");
  // 1) csere-napló — időrendben
  const { rows: reps } = await client.query(
    `SELECT a.created_at, a.admin_id, a.admin_username, a.target_id, a.target_title, a.details FROM admin_action_log a
     WHERE a.action = 'chapter_fix_replace' AND EXISTS (SELECT 1 FROM chapter c WHERE c.id = a.target_id) ORDER BY a.created_at`);
  for (const r of reps) {
    const mode = r.details?.mode === "pages" ? "pages" : "full";
    let pageNums = [];
    if (mode === "pages") {
      const b = path.resolve("/opt/padli", r.details?.backup || "");
      for (const sub of ["local", "r2"]) { try { for (const f of fs.readdirSync(path.join(b, sub))) { const n = extractPageNumber(f); if (n != null) pageNums.push(n); } } catch {} }
      if (!pageNums.length) continue;   // nem tudni, mely oldalak cserélődtek → kihagyjuk
    }
    const res = await closeTicketsAfterReplace({ db: client, chapterId: r.target_id, mode, pageNums, actorId: r.admin_id, actorName: r.admin_username, before: r.created_at });
    if (res.images || res.chapters) { per.push(`csere  ${r.created_at.toISOString().slice(0, 10)} ${r.target_title} [${mode}] → ${res.images} kép, ${res.chapters} fejezet, ért. ${res.notified}`); for (const k in tot) tot[k] += res[k]; }
  }
  // 2) újra létrehozott fejezetek: van nyitott jegy, ami a fejezet sora előtt készült
  const { rows: rec } = await client.query(
    `SELECT DISTINCT c.id, c.scanned_at, m.title, c.folder, l.name lib FROM chapter c JOIN manga m ON m.id = c.manga_id JOIN library l ON l.id = c.library_id
     WHERE EXISTS (SELECT 1 FROM bug_reports b WHERE b.manga_slug = m.slug AND b.chapter = c.folder AND NOT b.is_closed AND b.created_at < c.scanned_at - interval '1 hour')
        OR EXISTS (SELECT 1 FROM chapter_bug_reports b WHERE b.manga_slug = m.slug AND b.chapter = c.folder AND NOT b.is_fixed AND b.created_at < c.scanned_at - interval '1 hour')`);
  for (const c of rec) {
    const { rows: [u] } = await client.query(`SELECT u.id, u.username FROM uploader_names un JOIN patreon_status ps ON ps.uploader_root = un.root_path JOIN users u ON u.id = ps.user_id WHERE un.root_path = $1 LIMIT 1`, [c.lib]).catch(() => ({ rows: [] }));
    const res = await closeTicketsAfterReplace({ db: client, chapterId: c.id, mode: "full", actorId: u?.id || null, actorName: u?.username || "", before: new Date(+c.scanned_at - 3600e3) });
    if (res.images || res.chapters) { per.push(`újra   ${c.scanned_at.toISOString().slice(0, 10)} ${c.title} / ${c.folder} (${c.lib}) → ${res.images} kép, ${res.chapters} fejezet, ért. ${res.notified}`); for (const k in tot) tot[k] += res[k]; }
  }
  console.log(per.join("\n"));
  console.log(`\nÖSSZESEN: ${tot.images} képjegy + ${tot.chapters} fejezetjegy lezárva, ${tot.notified} értesítés — ${APPLY ? "ÉLES" : "PRÓBA (visszagörgetve)"}`);
  await client.query(APPLY ? "COMMIT" : "ROLLBACK");
} catch (e) { await client.query("ROLLBACK"); console.error("HIBA:", e); }
client.release(); await pool.end();
