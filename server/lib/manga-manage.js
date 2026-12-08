import path from "path";
import { pool } from "../db.js";

/* Ki kezelheti egy mű hibajegyeit (törlés, lezárás, javítás jóváhagyása)?
   - Admin (patreon_status.tier = 'Admin'): minden művét.
   - Feltöltő (tier 'Uploader' vagy users.can_upload): a saját művét, azaz
     amelynek a könyvtára (a mű vagy bármely része) a feltöltő gyökérmappáján
     belül van, illetve amelynél fordítóként meg van jelölve (manga.uploaders:
     a felhasználóneve vagy az uploader_names-ben a mappájához rendelt név).
   Ugyanaz a tulajdon-fogalom, mint a feltöltő oldali javítás-feltöltésnél
   (routes/uploader.js canFixChapter). 2026-12-08. */

const BASE_DIR = "/mnt/manga/Kavita";
const baseOf = root => {
  const r = String(root).replace(/\\/g, "/");
  return r.startsWith("/") ? path.resolve(r) : path.join(BASE_DIR, r);
};
const insideBase = (p, base) => {
  const r = path.resolve(String(p));
  return r === base || r.startsWith(base + path.sep);
};

/* { all: true } adminnak, különben { all: false, slugs: Set } */
export async function manageScope(user) {
  const none = { all: false, slugs: new Set() };
  if (!user?.id) return none;
  const { rows } = await pool.query(
    `SELECT u.username, u.can_upload, ps.tier, ps.uploader_root
     FROM users u LEFT JOIN patreon_status ps ON ps.user_id = u.id
     WHERE u.id = $1 LIMIT 1`,
    [user.id]
  );
  const me = rows[0];
  if (!me) return none;
  if (me.tier === "Admin") return { all: true, slugs: new Set() };
  if (me.tier !== "Uploader" && !me.can_upload) return none;

  const base = baseOf(me.uploader_root || me.username);
  if (base === BASE_DIR || !base.startsWith(BASE_DIR + path.sep)) return none;

  const { rows: libs } = await pool.query(`SELECT id, path FROM library`);
  const libIds = libs.filter(l => insideBase(l.path, base)).map(l => l.id);

  const { rows: names } = await pool.query(
    `SELECT name, root_path FROM uploader_names WHERE root_path IS NOT NULL AND root_path <> ''`
  );
  const credited = [String(me.username).trim().toLowerCase()];
  for (const n of names) if (baseOf(n.root_path) === base) credited.push(String(n.name).trim().toLowerCase());

  const { rows: own } = await pool.query(
    `SELECT m.slug FROM manga m
     WHERE m.library_id = ANY($1::int[])
        OR EXISTS (SELECT 1 FROM chapter c WHERE c.manga_id = m.id AND c.library_id = ANY($1::int[]))
        OR EXISTS (SELECT 1 FROM unnest(COALESCE(m.uploaders, '{}')) n WHERE lower(trim(n)) = ANY($2::text[]))`,
    [libIds, credited]
  );
  return { all: false, slugs: new Set(own.map(r => r.slug)) };
}

export const scopeAllows = (scope, slug) => !!scope && (scope.all || scope.slugs.has(slug));

export async function canManageManga(user, slug) {
  if (!slug) return false;
  return scopeAllows(await manageScope(user), slug);
}

/* Middleware-gyár: a kérésből kinyert mű-slug alapján enged.
   slugOf(req) → slug | null (null → 404). req.manageScope-ot beállítja. */
export function requireManage(slugOf) {
  return async (req, res, next) => {
    if (!req.session?.user) return res.status(401).json({ error: "Bejelentkezés szükséges" });
    try {
      const slug = await slugOf(req);
      if (!slug) return res.status(404).json({ error: "Nem található" });
      const scope = await manageScope(req.session.user);
      if (!scopeAllows(scope, slug)) return res.status(403).json({ error: "Ez nem a te műved hibajegye" });
      req.manageScope = scope;
      next();
    } catch (err) {
      console.error("[hibajegy-jog] hiba:", err.message);
      res.status(500).json({ error: "Jogosultság-ellenőrzési hiba" });
    }
  };
}

/* Nem admin a saját beküldött javításáért nem kaphat pontot, ha ő hagyja jóvá. */
export async function blockSelfAward(scope, userId, fixWhere, params) {
  if (scope?.all) return;
  await pool.query(`UPDATE bug_fixes SET award_points = false WHERE fixed_by = $1 AND is_applied = false AND (${fixWhere})`,
    [userId, ...params]);
}
