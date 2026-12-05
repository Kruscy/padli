/* ── Fegyverek és szerszámok kopása (12-05) ──
   A rakatban (game_items: tárgy + minőség) egyszerre egy darab „van használatban”: annak a kopását a game_gear tartja.
   Ha eléri a tartósságot, az a darab eltörik (eltűnik a táskából), és a következő darab ép. */
import { maxDur } from "../../public/js/game/craft-data.js";

/* db: pool vagy tranzakciós kliens; visszaad: { left, max } vagy { broke: true } vagy null (nem kopó tárgy) */
export async function addWear(db, uid, item, q, n = 1) {
  const max = maxDur(item, q); if (!max) return null;
  const { rows: [g] } = await db.query(`INSERT INTO game_gear (user_id, item, q, wear) VALUES ($1, $2, $3, $4)
    ON CONFLICT (user_id, item, q) DO UPDATE SET wear = game_gear.wear + $4 RETURNING wear`, [uid, item, q, n]);
  if (g.wear < max) return { left: max - g.wear, max };
  await db.query(`UPDATE game_items SET qty = qty - 1 WHERE user_id = $1 AND item = $2 AND q = $3`, [uid, item, q]);
  await db.query(`DELETE FROM game_items WHERE user_id = $1 AND qty <= 0`, [uid]);
  await db.query(`DELETE FROM game_gear WHERE user_id = $1 AND item = $2 AND q = $3`, [uid, item, q]);
  return { broke: true, max };
}
