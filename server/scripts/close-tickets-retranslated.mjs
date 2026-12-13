/* 12-13: a duplikált-rész összevonás után (merge-duplicate-chapters.js) a megtartott (újrafordított) részek
   hibajegyeinek lezárása „újra lett fordítva” indoklással + értesítés a bejelentőknek.
   Használat: node server/scripts/close-tickets-retranslated.mjs <lista.json> <előtte ISO-idő> [--apply] */
import fs from "fs";
import { pool } from "../db.js";
import { closeTicketsAfterReplace } from "../lib/fix-tickets.js";
const [listFile, beforeIso] = process.argv.slice(2).filter(a => !a.startsWith("--")), apply = process.argv.includes("--apply");
const before = new Date(beforeIso); if (isNaN(before)) { console.error("rossz idő"); process.exit(1); }
const items = JSON.parse(fs.readFileSync(listFile, "utf8"));
const REASON = "Újra lett fordítva — a rész új fordítása felkerült (Ascyra, 2026-12-13).";
let tot = { images: 0, chapters: 0, notified: 0 };
for (const it of items) {
  const { rows: [c] } = await pool.query(`SELECT c.id FROM chapter c JOIN manga m ON m.id=c.manga_id WHERE m.slug=$1 AND c.folder=$2`, [it.slug, it.keep]);
  if (!c) { console.log("nincs:", it.slug, it.keep); continue; }
  if (!apply) {
    const { rows: [n] } = await pool.query(`SELECT (SELECT count(*) FROM bug_reports WHERE manga_slug=$1 AND chapter=$2 AND NOT is_closed AND created_at < $3)::int img,
      (SELECT count(*) FROM chapter_bug_reports WHERE manga_slug=$1 AND chapter=$2 AND NOT is_fixed AND created_at < $3)::int ch`, [it.slug, it.keep, before]);
    if (n.img || n.ch) console.log(it.slug, it.keep, n); tot.images += n.img; tot.chapters += n.ch; continue;
  }
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const r = await closeTicketsAfterReplace({ chapterId: c.id, mode: "full", actorId: 5, actorName: "Ascyra", before, db, reason: REASON, what: "A rész újra lett fordítva" });
    await db.query("COMMIT");
    for (const k of Object.keys(tot)) tot[k] += r[k];
    if (r.images || r.chapters) console.log(it.slug, it.keep, r.images, "kép-jegy,", r.chapters, "rész-jegy, értesítve:", r.notified);
  } catch (e) { await db.query("ROLLBACK"); console.error("❌", it.slug, it.keep, e.message); } finally { db.release(); }
}
console.log(apply ? "KÉSZ" : "DRY-RUN", tot);
await pool.end();
