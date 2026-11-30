/* ── Összegyűjtött új-rész értesítés kiküldése Discordra (2026-11-29) ──
   Cron, 5 percenként. Akkor küld, ha a legrégebbi sorban álló tétel legalább
   30 perce vár, ÉS az utolsó feltöltés óta legalább 5 perc csend van (hogy egy
   épp zajló feltöltés-sorozatot ne vágjunk ketté) — de 60 perc után mindenképp.
   Műveként összevonja a részszámokat; több mint 20 műnél több posztra bont.
   Használat: node server/scripts/flush-chapter-announcements.js [--now] */
import dotenv from "dotenv";
dotenv.config();
import { pool } from "../db.js";
import { sendChapterAnnouncement } from "../lib/chapter-announce.js";
import { notifyNtfy } from "../lib/ntfy.js";
import fs from "fs";

const now = process.argv.includes("--now");
const db = await pool.connect();
let code = 0;
try {
  // Egyszerre csak egy példány (advisory lock), a lock a kapcsolat végéig él
  const { rows: [{ ok }] } = await db.query("SELECT pg_try_advisory_lock(842117) AS ok");
  if (!ok) { console.log("másik példány fut"); process.exit(0); }
  const { rows } = await db.query("SELECT * FROM discord_chapter_queue ORDER BY id");
  if (!rows.length) process.exit(0);
  const oldest = Date.now() - new Date(rows[0].queued_at).getTime();
  const newest = Date.now() - Math.max(...rows.map(r => new Date(r.queued_at).getTime()));
  const due = now || (oldest >= 30 * 60e3 && (newest >= 5 * 60e3 || oldest >= 60 * 60e3));
  if (!due) process.exit(0);
  // Összevonás műveként (első megjelenés sorrendjében), a legfrissebb borító/feltöltők
  const bySlug = new Map();
  for (const r of rows) {
    const m = bySlug.get(r.slug);
    if (m) {
      m.count += r.count;
      if (r.cover_url) m.cover_url = r.cover_url;
      if (r.uploaders?.length) m.uploaders = r.uploaders;
    } else bySlug.set(r.slug, { slug: r.slug, title: r.title, cover_url: r.cover_url, uploaders: r.uploaders || [], count: r.count });
  }
  const list = [...bySlug.values()];
  console.log(`[${new Date().toISOString()}] 📢 ${rows.length} sorbanálló tétel → ${list.length} mű: ${list.map(m => `${m.title} +${m.count}`).join(", ")}`);
  // Posztonként törlünk a sorból (csak a most beolvasott id-ket), amint az adott poszt kiment
  await sendChapterAnnouncement(list, async chunk => {
    const slugs = new Set(chunk.map(m => m.slug));
    await db.query("DELETE FROM discord_chapter_queue WHERE id = ANY($1)", [rows.filter(r => slugs.has(r.slug)).map(r => r.id)]);
  });
} catch (e) {
  code = 1;
  console.error(`[${new Date().toISOString()}] ❌ Discord-értesítés hiba (a sor megmarad, 5 perc múlva újra):`, e.message);
  // ntfy legfeljebb óránként egyszer, hogy 5 perces újrapróbálás ne árassza el
  const stamp = "/tmp/padli-chapter-announce-alert";
  if (!fs.existsSync(stamp) || Date.now() - fs.statSync(stamp).mtimeMs > 3600e3) {
    fs.writeFileSync(stamp, "");
    await notifyNtfy(`Az új részek Discord-értesítése nem ment ki: ${e.message}`, { title: "Discord #új-fejezetek hiba", priority: 3 });
  }
} finally {
  db.release();
  await pool.end();
}
process.exit(code);
