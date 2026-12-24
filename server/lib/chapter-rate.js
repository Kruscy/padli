/* ── Fejezet-megnyitási korlát (2026-12-24) ─────────────────────
   Tömeges letöltés (szkriptes végigtöltés) ellen: egy felhasználó 15 perc alatt legfeljebb
   CHAPTER_RATE_MAX különböző fejezetet nyithat meg (weboldali olvasó /api/pages + app online
   olvasás /api/app/read — közös számláló). Ugyanaz a fejezet újra nem számít (az olvasó lapozáskor
   kétszer is lekéri). Adminra nem vonatkozik. Az app offline letöltésének saját napi kerete van.
   Első túllépéskor biztonsági esemény → riasztás (#riasztás, ntfy) a security-log szabálya szerint. */
import { logSecurityEvent } from "./security-log.js";

const WINDOW_MS = 15 * 60e3;
const MAX = parseInt(process.env.CHAPTER_RATE_MAX || "60", 10);
const seen = new Map();      // userId → Map(fejezetkulcs → utolsó megnyitás ms)
const flagged = new Map();   // userId → ms (az ablakon belül egyszer naplózunk)

export const CHAPTER_RATE_MSG = "Túl sok fejezetet nyitottál meg rövid idő alatt. Várj néhány percet, utána folytathatod.";

/* true → mehet; false → 429-et kell adni */
export function chapterRateOk(user, slug, chapter, { req = null, via = "web" } = {}) {
  if (!user?.id || user.role === "admin") return true;
  const now = Date.now(), key = `${slug}\n${chapter}`;
  let m = seen.get(user.id);
  if (!m) seen.set(user.id, (m = new Map()));
  for (const [k, t] of m) if (now - t > WINDOW_MS) m.delete(k);
  if (m.has(key)) { m.set(key, now); return true; }
  if (m.size >= MAX) {
    if (now - (flagged.get(user.id) || 0) > WINDOW_MS) {
      flagged.set(user.id, now);
      logSecurityEvent({ req, type: "chapter_rate_limited", severity: "warn", userId: user.id, username: user.username,
                         dedupeKey: `u:${user.id}`, details: { count: m.size, via, slug, chapter } });
    }
    return false;
  }
  m.set(key, now);
  return true;
}

/* takarítás: a régi bejegyzések kiesnek */
setInterval(() => {
  const now = Date.now();
  for (const [uid, m] of seen) {
    for (const [k, t] of m) if (now - t > WINDOW_MS) m.delete(k);
    if (!m.size) seen.delete(uid);
  }
  for (const [uid, t] of flagged) if (now - t > WINDOW_MS) flagged.delete(uid);
}, 5 * 60e3).unref();
