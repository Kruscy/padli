// server/lib/fix-tickets.js
// Feltöltői rész-csere (javítás) után a fejezet hibajegyeinek LEZÁRÁSA (nem törlés)
// + értesítés a bejelentőknek (2026-12-13).
//   mode "full"  — az egész fejezet cseréje: minden nyitott kép- és fejezet-jegy lezárul
//   mode "pages" — csak a cserélt oldalak: csak azok a képjegyek, amelyek oldalszáma
//                  a feltöltött oldalak között van; a fejezet-szintű jegyek nyitva maradnak
// A lezárt jegy visszakereshető; a feltöltő/admin újranyithatja.
import { pool } from "../db.js";
import { extractPageNumber } from "./chapter-fix.js";

export const REUPLOAD_REASON = "A fejezet újra fel lett töltve (feltöltői javítás/csere).";

const ticketPage = r => {
  const n = extractPageNumber(String(r.image_file || "").split("?")[0]);
  return n ?? (r.image_index != null ? Number(r.image_index) : null);
};

/**
 * @param {object} o
 * @param {number} o.chapterId
 * @param {"full"|"pages"} o.mode
 * @param {number[]} [o.pageNums]  pages módban a feltöltött oldalszámok
 * @param {number} [o.actorId]     a cserét végző felhasználó (closed_by / fixed_by)
 * @param {string} [o.actorName]
 * @param {Date}   [o.before]      csak az ennél korábban bejelentett jegyek (visszamenőleges futtatáshoz)
 * @param {object} [o.db]          pool vagy tranzakciós kliens
 * @param {boolean} [o.notify]     értesítés a bejelentőknek (alapból igen)
 */
export async function closeTicketsAfterReplace({ chapterId, mode, pageNums = [], actorId = null, actorName = "", before = null, db = pool, notify = true, reason = REUPLOAD_REASON, what = "A rész újra fel lett töltve" }) {
  const { rows: [ch] } = await db.query(
    `SELECT c.folder, m.slug, m.title FROM chapter c JOIN manga m ON m.id = c.manga_id WHERE c.id = $1`, [chapterId]);
  if (!ch) return { images: 0, chapters: 0, notified: 0 };
  const cutoff = before || new Date();

  const { rows: open } = await db.query(
    `SELECT id, image_file, image_index, user_id FROM bug_reports
     WHERE manga_slug = $1 AND chapter = $2 AND NOT is_closed AND created_at < $3`, [ch.slug, ch.folder, cutoff]);
  const pages = new Set(pageNums.map(Number));
  const imgIds = open.filter(r => mode === "full" || (ticketPage(r) != null && pages.has(ticketPage(r)))).map(r => r.id);
  if (imgIds.length) {
    await db.query(
      `UPDATE bug_reports SET is_closed = true, closed_at = NOW(), closed_by = $2, close_reason = $3, closed_without_fix = false
       WHERE id = ANY($1::int[]) AND NOT is_closed`, [imgIds, actorId, reason]);
  }

  let chIds = [];
  if (mode === "full") {
    const { rows } = await db.query(
      `UPDATE chapter_bug_reports SET is_fixed = true, fixed_by = $3, fixed_at = NOW()
       WHERE manga_slug = $1 AND chapter = $2 AND NOT is_fixed AND created_at < $4::timestamptz
       RETURNING id, reported_by`, [ch.slug, ch.folder, actorId, cutoff]);
    chIds = rows;
  }

  let notified = 0;
  if (notify) {
    const users = new Set([...open.filter(r => imgIds.includes(r.id)).map(r => r.user_id), ...chIds.map(r => r.reported_by)]
      .filter(u => u && u !== actorId));
    const link = `/reader.html?slug=${encodeURIComponent(ch.slug)}&chapter=${encodeURIComponent(ch.folder)}`;
    const msg = `✅ Javítva: ${ch.title} – ${ch.folder}. ${what}${actorName ? ` (${actorName})` : ""}, ezért lezártuk a rá bejelentett hibádat. Ha a hiba megmaradt, kérjük, jelentsd be újra.`;
    for (const u of users) {
      await db.query(`INSERT INTO notifications (user_id, type, message, link) VALUES ($1, 'bug_closed', $2, $3)`, [u, msg, link]);
      notified++;
    }
  }
  return { images: imgIds.length, chapters: chIds.length, notified, imageIds: imgIds, chapterIds: chIds.map(r => r.id) };
}
