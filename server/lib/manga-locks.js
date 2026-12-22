import { pool } from "../db.js";

/* Metaadat-mezőzár + változásnapló (2026-12-22, Kavita-ötlet alapján).
   - Amit valaki kézzel átír (cím, leírás, borító, státusz, műfajok, címkék), az
     automatikusan lezárul: sem az óránkénti szkennelés, sem az AniList-frissítés
     nem írja felül. A lakat a szerkesztőben feloldható.
   - Minden változás (kézi, szkennelés, frissítés) a manga_meta_log táblába kerül:
     mi, mikor, mire változott, ki/mi csinálta. */

export const LOCKABLE = ["title", "description", "cover", "status", "genres", "tags"];
export const FIELD_LABEL = { title: "Cím", description: "Leírás", cover: "Borító", status: "Státusz", genres: "Műfajok", tags: "Címkék" };

/* Külön tábla (a manga táblát nem módosítjuk). db: pool vagy tranzakciós kliens. */
let ready = null;
export function ensureLockSchema(db = pool) {
  ready ??= (async () => {
    await db.query(`
      CREATE TABLE IF NOT EXISTS manga_field_locks (
        manga_id   integer PRIMARY KEY REFERENCES manga(id) ON DELETE CASCADE,
        fields     text[] NOT NULL DEFAULT '{}',
        updated_at timestamptz NOT NULL DEFAULT now()
      )`);
    await db.query(`
      CREATE TABLE IF NOT EXISTS manga_meta_log (
        id         bigserial PRIMARY KEY,
        manga_id   integer NOT NULL REFERENCES manga(id) ON DELETE CASCADE,
        field      text NOT NULL,
        old_value  text,
        new_value  text,
        source     text NOT NULL,
        user_id    integer REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    await db.query(`CREATE INDEX IF NOT EXISTS manga_meta_log_manga ON manga_meta_log (manga_id, created_at DESC)`);
  })().catch(err => { ready = null; throw err; });
  return ready;
}

/* A mű lezárt mezői (Set) */
export async function getLocks(db, mangaId) {
  await ensureLockSchema(db || pool);
  const { rows } = await (db || pool).query(`SELECT fields FROM manga_field_locks WHERE manga_id = $1`, [mangaId]);
  return new Set(rows[0]?.fields || []);
}

export async function setLocks(db, mangaId, fields) {
  await ensureLockSchema(db || pool);
  const clean = [...new Set(fields.filter(f => LOCKABLE.includes(f)))];
  await (db || pool).query(
    `INSERT INTO manga_field_locks (manga_id, fields, updated_at) VALUES ($1, $2::text[], now())
     ON CONFLICT (manga_id) DO UPDATE SET fields = EXCLUDED.fields, updated_at = now()`, [mangaId, clean]);
  return clean;
}

/* A naplózott mezők pillanatképe (műfaj/címke: ábécérendben, vesszővel) */
export async function snapshotMeta(db, mangaId) {
  const q = (db || pool);
  const { rows: [m] } = await q.query(`SELECT title, description, cover_url, status FROM manga WHERE id = $1`, [mangaId]);
  if (!m) return null;
  const names = async (table, link) => (await q.query(
    `SELECT t.name FROM ${link} l JOIN ${table} t ON t.id = l.${table}_id WHERE l.manga_id = $1 ORDER BY t.name`, [mangaId]))
    .rows.map(r => r.name).join(", ");
  return {
    title: m.title || "", description: m.description || "", cover: m.cover_url || "", status: m.status || "",
    genres: await names("genre", "manga_genre"), tags: await names("tag", "manga_tag"),
  };
}

/* A két pillanatkép különbsége → napló; lockChanged: a megváltozott mezőket le is zárja (kézi szerkesztés).
   Visszaadja a megváltozott mezők listáját. */
export async function recordMetaChanges(db, mangaId, before, after, { source, userId = null, lockChanged = false } = {}) {
  if (!before || !after) return [];
  await ensureLockSchema(db || pool);
  const changed = LOCKABLE.filter(f => (before[f] || "") !== (after[f] || ""));
  if (!changed.length) return [];
  const q = (db || pool);
  for (const f of changed) {
    await q.query(
      `INSERT INTO manga_meta_log (manga_id, field, old_value, new_value, source, user_id) VALUES ($1, $2, $3, $4, $5, $6)`,
      [mangaId, f, String(before[f] || "").slice(0, 4000), String(after[f] || "").slice(0, 4000), source, userId]);
  }
  if (lockChanged)
    await q.query(
      `INSERT INTO manga_field_locks (manga_id, fields, updated_at) VALUES ($2, $1::text[], now())
       ON CONFLICT (manga_id) DO UPDATE
         SET fields = ARRAY(SELECT DISTINCT unnest(manga_field_locks.fields || $1::text[])), updated_at = now()`,
      [changed, mangaId]);
  return changed;
}

export async function getMetaLog(mangaId, limit = 100) {
  await ensureLockSchema(pool);
  const { rows } = await pool.query(
    `SELECT l.field, l.old_value, l.new_value, l.source, l.created_at, COALESCE(u.display_name, u.username) AS user_name
       FROM manga_meta_log l LEFT JOIN users u ON u.id = l.user_id
      WHERE l.manga_id = $1 ORDER BY l.created_at DESC, l.id DESC LIMIT $2`, [mangaId, limit]);
  return rows;
}
