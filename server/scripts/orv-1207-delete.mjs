/* 12-07: Omniscient Reader's Viewpoint (manga 42) Ch057–Ch306 a kukába (content-trash, 14 napig visszaállítható), részenként ellenőrizve */
import dotenv from "dotenv"; dotenv.config();
import fs from "fs";
const { pool } = await import("../db.js");
const { deleteChapter } = await import("../lib/content-trash.js");
const list = JSON.parse(fs.readFileSync("/opt/padli/backups/orv-2026-12-07/chapter.json"));
let ok = 0, files = 0, skip = 0, fail = 0;
for (const ch of list) {
  // közvetlenül a törlés előtt újra ellenőrizzük: ugyanaz a mű, ugyanaz a mappanév, a tartományon belül
  const { rows: [c] } = await pool.query(`SELECT id, manga_id, folder FROM chapter WHERE id = $1`, [ch.id]);
  const n = c ? parseInt((c.folder.match(/\d+/) || [])[0]) : NaN;
  if (!c || c.manga_id !== 42 || c.folder !== ch.folder || !(n >= 57 && n <= 306)) { skip++; console.log("KIHAGYVA", ch.id, ch.folder, c ? `${c.manga_id}/${c.folder}` : "nincs már"); continue; }
  try { const r = await deleteChapter(c.id, null, { id: 5, username: "Ascyra" }); ok++; files += r.files; console.log(`OK ${c.folder} (${r.files} kép) ${ok}/${list.length}`); }
  catch (e) { fail++; console.log("HIBA", c.folder, e.message); }
}
console.log(`KÉSZ: ${ok} rész kukában, ${files} kép; kihagyva ${skip}, hiba ${fail}`);
process.exit(0);
