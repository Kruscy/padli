import { pool } from "../db.js";

/* Műfaj- / címkekizárás (2026-12-22, a csapat ötlete alapján, saját megvalósítás).
   A felhasználó beállíthatja, mely műfajú/címkéjű műveket nem akarja látni: ezek a
   listákból (katalógus, kereső, kezdőlap) kimaradnak. A mű oldala közvetlen linkkel
   továbbra is elérhető (ez nem hozzáférés-korlátozás). A listák gyorsítótárát nem
   bontjuk meg: a kész listából szűrünk slug alapján. */

let ready = null;
function ensureTable() {
  ready ??= pool.query(`
    CREATE TABLE IF NOT EXISTS user_tag_excludes (
      user_id    integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      genres     text[] NOT NULL DEFAULT '{}',
      tags       text[] NOT NULL DEFAULT '{}',
      updated_at timestamptz NOT NULL DEFAULT now()
    )`).catch(err => { ready = null; throw err; });
  return ready;
}

const cache = new Map();          // user_id → { at, prefs, slugs:Set }
const TTL = 5 * 60_000;

export async function getExcludePrefs(userId) {
  await ensureTable();
  const { rows } = await pool.query(`SELECT genres, tags FROM user_tag_excludes WHERE user_id = $1`, [userId]);
  return { genres: rows[0]?.genres || [], tags: rows[0]?.tags || [] };
}

export async function saveExcludePrefs(userId, { genres, tags }) {
  await ensureTable();
  const clean = a => [...new Set((Array.isArray(a) ? a : []).map(x => String(x).trim()).filter(Boolean).map(x => x.slice(0, 60)))].slice(0, 60);
  const g = clean(genres), t = clean(tags);
  if (!g.length && !t.length) await pool.query(`DELETE FROM user_tag_excludes WHERE user_id = $1`, [userId]);
  else await pool.query(
    `INSERT INTO user_tag_excludes (user_id, genres, tags, updated_at) VALUES ($1, $2::text[], $3::text[], now())
     ON CONFLICT (user_id) DO UPDATE SET genres = EXCLUDED.genres, tags = EXCLUDED.tags, updated_at = now()`, [userId, g, t]);
  cache.delete(userId);
  return { genres: g, tags: t };
}

/* A felhasználó elől elrejtendő művek slugjai (Set), vagy null, ha nincs kizárás */
export async function excludedSlugs(req) {
  const userId = req.session?.user?.id;
  if (!userId) return null;
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < TTL) return hit.slugs;
  let slugs = null;
  try {
    const { genres, tags } = await getExcludePrefs(userId);
    if (genres.length || tags.length) {
      const { rows } = await pool.query(
        `SELECT DISTINCT m.slug FROM manga m
          WHERE EXISTS (SELECT 1 FROM manga_genre mg JOIN genre g ON g.id = mg.genre_id
                         WHERE mg.manga_id = m.id AND lower(g.name) = ANY($1::text[]))
             OR EXISTS (SELECT 1 FROM manga_tag mt JOIN tag t ON t.id = mt.tag_id
                         WHERE mt.manga_id = m.id AND lower(t.name) = ANY($2::text[]))`,
        [genres.map(x => x.toLowerCase()), tags.map(x => x.toLowerCase())]);
      slugs = new Set(rows.map(r => r.slug));
    }
  } catch (err) {
    console.error("[kizárás] hiba:", err.message);   // hiba esetén nem szűrünk (a lista ne tűnjön el)
  }
  cache.set(userId, { at: Date.now(), slugs });
  if (cache.size > 5000) cache.clear();
  return slugs;
}

export async function filterExcluded(req, rows) {
  const ex = await excludedSlugs(req);
  return ex && ex.size ? rows.filter(r => !ex.has(r.slug)) : rows;
}
