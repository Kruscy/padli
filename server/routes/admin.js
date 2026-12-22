import express from "express";
import { deleteChapter, runExclusive } from "../lib/content-trash.js";
import fetch from "node-fetch";
import { pool } from "../db.js";
import { sendMail } from "../mail.js";
import multer from "multer";
import { refreshMetadataForManga } from "../refresh-metadata.js";
import { getStatus as getGeminiStatus, validateGeminiKey, invalidateKeyCache } from "../lib/gemini-client.js";
import { requestScan, SCAN_OWNER_USER_ID } from "../lib/scan-runner.js";
import { logAdminAction } from "../lib/admin-log.js";
import { buildUploaderRoots, matchUploaderRoot, assignUploaderIfEmpty } from "../lib/uploader-roots.js";
import { updateMangaCore, CoverFetchError } from "../lib/manga-meta.js";
import { snapshotMeta, recordMetaChanges, getLocks, setLocks, getMetaLog, LOCKABLE, FIELD_LABEL } from "../lib/manga-locks.js";
import fs from "fs";
import path from "path";
import { processUploadedCover } from "../lib/cover-image.js";

const router = express.Router();
/* ================= ADMIN GUARD ================= */

router.use((req, res, next) => {
  if (!req.session.user || req.session.user.role !== "admin") {
    return res.status(403).json({ error: "Forbidden" });
  }
  next();
});

/* ================= SCAN LIBRARY ================= */

// A sor/lock kezelése a server/lib/scan-runner.js-ben van, közösen a
// feltöltő oldal automatikus scanjével.
router.post("/scan", (req, res) => {
  // Kézi scant csak Ascyra indíthat (a header gombja is csak neki látszik)
  if (req.session.user.id !== SCAN_OWNER_USER_ID) {
    return res.status(403).json({ error: "Forbidden" });
  }
  try {
    console.log(`🔄 Admin scan kérés: ${req.session.user.username}`);
    const result = requestScan();
    res.json({ ok: true, queued: result === "queued" });
  } catch (err) {
    console.error("❌ Scan spawn failed", err);
    res.status(500).json({ error: "Scan failed" });
  }
});


/* ================= UPDATE MANGA META ================= */
router.post("/manga/:slug", async (req, res) => {
  const { slug } = req.params;
  const { cover_url, description, title, genres, tags, uploaders, anilist_id, status } = req.body;

  // Státusz csak a fix, AniList-kompatibilis értékek közül jöhet — ismeretlen
  // értéket nem írunk az adatbázisba (a badge különben nyers stringet mutatna).
  const ALLOWED_STATUS = ["RELEASING", "FINISHED", "HIATUS", "CANCELLED", "NOT_YET_RELEASED"];
  if (status !== undefined && status !== null && status !== "" && !ALLOWED_STATUS.includes(status)) {
    return res.status(400).json({ error: "Invalid status" });
  }
  // undefined  → nem érkezett a mezo, marad a jelenlegi
  // "" / null  → a szerkesztő kiürítette, töröljük
  const statusValue = (status === undefined) ? undefined : (status || null);

  try {
    // Duplikált slug esetén ugyanazt a kanonikus bejegyzést válasszuk,
    // mint a GET /api/manga/:slug (a több fejezettel rendelkezőt) —
    // különben az admin olyan példányt szerkeszt, amit az olvasók nem
    // is látnak.
    const mangaRes = await pool.query(
      `SELECT m.id
       FROM manga m
       LEFT JOIN chapter c ON c.manga_id = m.id
       WHERE m.slug = $1
       GROUP BY m.id
       ORDER BY COUNT(DISTINCT c.id) DESC, m.id ASC
       LIMIT 1`,
      [slug]
    );
    if (!mangaRes.rows.length) return res.status(404).json({ error: "Not found" });
    const mangaId = mangaRes.rows[0].id;

    // Egy tranzakcióban: korábban egy félbeszakadt kérés után a műfajok/címkék
    // törölve maradhattak; és műfajonként/címkénként 2 külön lekérdezés helyett
    // csoportosan írunk.
    let savedCover = null;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const before = await snapshotMeta(client, mangaId);   // mezőzár + napló (2026-12-22)
      ({ cover_url: savedCover } = await updateMangaCore(client, mangaId, { cover_url, description, title, genres, tags }));
      await client.query(
        `UPDATE manga SET
          uploaders = $1::text[],
          anilist_id = CASE WHEN $2::int IS NOT NULL THEN $2::int ELSE anilist_id END,
          status = CASE WHEN $3::boolean THEN $4::text ELSE status END
         WHERE id = $5`,
        [uploaders || [], anilist_id || null,
         statusValue !== undefined, statusValue ?? null, mangaId]
      );
      // A kézzel megváltoztatott mezők lezárulnak: a szkennelés / AniList-frissítés nem írja felül
      await recordMetaChanges(client, mangaId, before, await snapshotMeta(client, mangaId),
        { source: "kézi szerkesztés (admin)", userId: req.session.user?.id, lockChanged: true });
      await client.query("COMMIT");
    } catch (txErr) {
      await client.query("ROLLBACK").catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }

    res.json({ ok: true, cover_url: savedCover || null });
  } catch (err) {
    if (err instanceof CoverFetchError) return res.status(400).json({ error: err.message });
    console.error("ADMIN EDIT ERROR:", err);
    res.status(500).json({ error: "DB error", detail: err.message });
  }
});
/* ================= Users ================= */
router.get("/users", async (req, res) => {
  try {
    const { rows } = await pool.query(`
SELECT u.id, u.username, u.role, u.created_at, ps.tier, ps.active, u.anilist_connected,
        u.email_verified,
        COALESCE(SUM(up.points) FILTER (WHERE up.spent = false), 0)::int AS points
      FROM users u
      LEFT JOIN patreon_status ps ON ps.user_id = u.id
      LEFT JOIN user_points up ON up.user_id = u.id
      GROUP BY u.id, u.username, u.role, u.created_at, ps.tier, ps.active, u.anilist_connected, u.email_verified
      ORDER BY u.created_at DESC
    `);

    res.json(rows);
  } catch (err) {
    console.error("ADMIN USERS ERROR:", err);
    res.status(500).json({ error: "DB error" });
  }
});
/* ================= UPLOADERS ================= */
router.get("/uploaders", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT name FROM uploader_names ORDER BY name`
    );
    res.json(rows.map(r => r.name));
  } catch (err) {
    res.status(500).json({ error: "DB error" });
  }
});

router.post("/uploaders", async (req, res) => {
  const { name } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: "Hiányzó név" });
  try {
    await pool.query(
      `INSERT INTO uploader_names (name) VALUES ($1) ON CONFLICT DO NOTHING`,
      [name.trim()]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "DB error" });
  }
});

/* ================= MANGA LIST ADMIN ================= */
router.get("/mangas", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, title, slug FROM manga ORDER BY title`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: "DB error" });
  }
});

router.get("/manga/:slug/chapters", async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT c.id, c.folder, c.scanned_at, c.unlocks_at
      FROM chapter c
      JOIN manga m ON m.id = c.manga_id
      WHERE m.slug = $1
      ORDER BY
        CAST(COALESCE(NULLIF(SPLIT_PART(REGEXP_REPLACE(c.folder, '[^0-9\.]', '', 'g'), '.', 1), ''), '0') AS INT),
        CAST(COALESCE(NULLIF(SPLIT_PART(REGEXP_REPLACE(c.folder, '[^0-9\.]', '', 'g'), '.', 2), ''), '0') AS INT)
    `, [req.params.slug]);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: "DB error" });
  }
});

// Fejezet feloldási idejének eltolása ±órával (admin manga-lista gombjai).
// Minden módosítás bekerül az admin-műveleti naplóba (előtte/utána értékkel).
async function loadChapterForLog(id) {
  const { rows } = await pool.query(
    `SELECT c.id, c.folder, c.unlocks_at, m.title FROM chapter c JOIN manga m ON m.id = c.manga_id WHERE c.id = $1`,
    [id]
  );
  return rows[0] || null;
}

router.post("/chapter/:id/unlock", async (req, res) => {
  const hours = Number(req.body?.hours);
  if (!Number.isFinite(hours) || Math.abs(hours) > 24 * 366) {
    return res.status(400).json({ error: "Érvénytelen óraszám" });
  }
  try {
    const before = await loadChapterForLog(req.params.id);
    if (!before) return res.status(404).json({ error: "Fejezet nem található" });
    const { rows } = await pool.query(
      `UPDATE chapter
       SET unlocks_at = COALESCE(unlocks_at, now()) + ($1 * interval '1 hour')
       WHERE id = $2 RETURNING unlocks_at`,
      [hours, req.params.id]
    );
    await logAdminAction(req, {
      action: "chapter_unlock_adjust", targetType: "chapter", targetId: before.id,
      targetTitle: `${before.title} – ${before.folder}`,
      details: { hours, before: before.unlocks_at, after: rows[0]?.unlocks_at },
    });
    res.json({ ok: true, unlocks_at: rows[0]?.unlocks_at });
  } catch (err) {
    res.status(500).json({ error: "DB error" });
  }
});

// Fejezet azonnali feloldása (a sok "−24h" kattintás helyett egy gomb).
router.post("/chapter/:id/unlock-now", async (req, res) => {
  try {
    const before = await loadChapterForLog(req.params.id);
    if (!before) return res.status(404).json({ error: "Fejezet nem található" });
    const { rows } = await pool.query(
      `UPDATE chapter SET unlocks_at = now() - interval '1 second' WHERE id = $1 RETURNING unlocks_at`,
      [req.params.id]
    );
    await logAdminAction(req, {
      action: "chapter_unlock_now", targetType: "chapter", targetId: before.id,
      targetTitle: `${before.title} – ${before.folder}`,
      details: { before: before.unlocks_at, after: rows[0]?.unlocks_at },
    });
    res.json({ ok: true, unlocks_at: rows[0]?.unlocks_at });
  } catch (err) {
    res.status(500).json({ error: "DB error" });
  }
});

// Teljes törlés kukába (helyi + R2 + adatbázis + CF), 14 napig visszaállítható — lib/content-trash.js
router.delete("/chapter/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: "Érvénytelen azonosító" });
  try {
    const u = req.session.user;
    await runExclusive(() => deleteChapter(id, null, { id: u.id, username: u.username }));
    res.json({ ok: true });
  } catch (err) {
    if (!err.status) console.error("[chapter-delete]", err);
    res.status(err.status || 500).json({ error: err.status ? err.message : "A törlés nem sikerült, a rész megmaradt" });
  }
});

const coverStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, "uploads/"),
  filename: (req, file, cb) => {
    const ext = file.mimetype.split("/")[1].toLowerCase();
    cb(null, `cover-${Date.now()}.${ext}`);
  }
});
const coverUpload = multer({ storage: coverStorage, limits: { fileSize: 5 * 1024 * 1024 } });

router.post("/manga/:slug/cover", coverUpload.single("cover"), async (req, res) => {
  const { slug } = req.params;
  if (!req.file) return res.status(400).json({ error: "Nincs fájl" });
  let filePath;
  try {
    filePath = (await processUploadedCover(req.file, slug)).url; // WebP → R2
  } catch (err) {
    return res.status(400).json({ error: "A kép nem dolgozható fel (sérült vagy nem kép?)" });
  }
  try {
    await pool.query(`UPDATE manga SET cover_url = $1 WHERE slug = $2`, [filePath, slug]);
    res.json({ ok: true, cover_url: filePath });
  } catch (err) {
    res.status(500).json({ error: "DB error" });
  }
});

/* ===== Mezőzár + változásnapló (2026-12-22) ===== */
async function canonicalMangaId(slug) {
  const { rows } = await pool.query(
    `SELECT m.id FROM manga m LEFT JOIN chapter c ON c.manga_id = m.id
      WHERE m.slug = $1 GROUP BY m.id ORDER BY COUNT(DISTINCT c.id) DESC, m.id ASC LIMIT 1`, [slug]);
  return rows[0]?.id || null;
}
router.get("/manga/:slug/meta-locks", async (req, res) => {
  try {
    const id = await canonicalMangaId(req.params.slug);
    if (!id) return res.status(404).json({ error: "Not found" });
    res.json({ locked: [...await getLocks(pool, id)], fields: LOCKABLE, labels: FIELD_LABEL, log: await getMetaLog(id, 60) });
  } catch (err) {
    console.error("meta-locks get:", err.message);
    res.status(500).json({ error: "DB error" });
  }
});
router.post("/manga/:slug/meta-locks", async (req, res) => {
  try {
    const id = await canonicalMangaId(req.params.slug);
    if (!id) return res.status(404).json({ error: "Not found" });
    if (!Array.isArray(req.body?.locked)) return res.status(400).json({ error: "locked: lista kell" });
    res.json({ ok: true, locked: await setLocks(pool, id, req.body.locked.map(String)) });
  } catch (err) {
    console.error("meta-locks set:", err.message);
    res.status(500).json({ error: "DB error" });
  }
});

router.post("/manga/:slug/refresh-metadata", async (req, res) => {
  const { slug } = req.params;
  const { anilist_id } = req.body;
 
  try {
    // Duplikált slug esetén ugyanazt a kanonikus bejegyzést válasszuk,
    // mint a GET /api/manga/:slug (a több fejezettel rendelkezőt).
    const mangaRes = await pool.query(
      `SELECT m.id
       FROM manga m
       LEFT JOIN chapter c ON c.manga_id = m.id
       WHERE m.slug = $1
       GROUP BY m.id
       ORDER BY COUNT(DISTINCT c.id) DESC, m.id ASC
       LIMIT 1`,
      [slug]
    );
    if (!mangaRes.rows.length) return res.status(404).json({ error: "Not found" });
    const mangaId = mangaRes.rows[0].id;

    // Mezőzár (2026-12-22): a lezárt mezőket nem ürítjük és a frissítés sem írja felül
    const before = await snapshotMeta(pool, mangaId);
    const locks = await getLocks(pool, mangaId);
    const L = f => locks.has(f);
if (anilist_id) {
      await pool.query(
        `UPDATE manga SET
          alt_titles     = CASE WHEN anilist_id IS DISTINCT FROM $1 THEN NULL ELSE alt_titles END,
          anilist_related = CASE WHEN anilist_id IS DISTINCT FROM $1 THEN NULL ELSE anilist_related END,
          anilist_id     = $1,
          anilist_failed = FALSE,
          cover_url      = CASE WHEN $3 THEN cover_url ELSE NULL END,
          description    = CASE WHEN $4 THEN description ELSE NULL END,
          status         = CASE WHEN $5 THEN status ELSE NULL END,
          average_score  = NULL,
          total_chapters = NULL
         WHERE id = $2`,
        [anilist_id, mangaId, L("cover"), L("description"), L("status")]
      );
    } else {
      await pool.query(
        `UPDATE manga SET
          anilist_failed = FALSE,
          cover_url      = CASE WHEN $2 THEN cover_url ELSE NULL END,
          description    = CASE WHEN $3 THEN description ELSE NULL END,
          status         = CASE WHEN $4 THEN status ELSE NULL END,
          average_score  = NULL,
          total_chapters = NULL
         WHERE id = $1`, [mangaId, L("cover"), L("description"), L("status")]
      );
    } 
    // Közvetlen függvényhívás – nem spawn, megvárjuk az eredményt
    let result;
    try {
      result = await refreshMetadataForManga(mangaId, anilist_id || null);
    } finally {
      await recordMetaChanges(pool, mangaId, before, await snapshotMeta(pool, mangaId),
        { source: "metaadat-frissítés", userId: req.session.user?.id }).catch(e => console.error("[mezőzár] napló:", e.message));
    }
 
    res.json({ ok: true, anilist_id: result.anilist_id, matched_title: result.title, locked: [...locks] });
  } catch (err) {
    console.error("refresh-metadata error:", err);
    res.status(500).json({ error: err.message || "DB error" });
  }
});

/* ================= KÉPFELTÖLTÉS (blog) ================= */

const blogImageStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = "uploads/blog";
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = (file.mimetype.split("/")[1] || "jpg").toLowerCase();
    cb(null, `blog-${Date.now()}-${Math.random().toString(36).slice(2,7)}.${ext}`);
  }
});

const blogImageUpload = multer({
  storage: blogImageStorage,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = ["image/jpeg","image/png","image/gif","image/webp"].includes(file.mimetype);
    cb(null, ok);
  }
});

router.post("/upload-image", blogImageUpload.single("image"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Nincs fájl vagy nem kép formátum" });
  res.json({ url: `/uploads/blog/${req.file.filename}`, name: req.file.filename });
});

/* ================= KÉPEK LISTÁZÁSA (uploads mappa) ================= */

router.get("/images", (req, res) => {
  const blogDir   = path.join(process.cwd(), "uploads", "blog");
  const imageExts = new Set([".jpg",".jpeg",".png",".gif",".webp"]);

  try {
    if (!fs.existsSync(blogDir)) {
      fs.mkdirSync(blogDir, { recursive: true });
      return res.json([]);
    }

    const files = fs.readdirSync(blogDir)
      .filter(f => imageExts.has(path.extname(f).toLowerCase()))
      .map(f => {
        const stat = fs.statSync(path.join(blogDir, f));
        return { name: f, url: `/uploads/blog/${f}`, size: stat.size, mtime: stat.mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime);

    res.json(files);
  } catch (err) {
    console.error("Images list error:", err);
    res.status(500).json({ error: "Hiba a fájlok listázásánál" });
  }
});

/* ═══════════════════════════════════════════════════════════
   KÖNYVTÁRAK – uploader root kezelés
   ═══════════════════════════════════════════════════════════ */
const KAVITA_BASE = "/mnt/manga/Kavita";

router.get("/uploader-roots", async (req, res) => {
  try {
    const [usersRes, namesRes, canUploadRes] = await Promise.all([
      pool.query(`
        SELECT u.id, u.username, ps.tier, ps.uploader_root, COALESCE(ps.active, false) AS supporter_access
        FROM users u
        JOIN patreon_status ps ON ps.user_id = u.id
        WHERE ps.tier IN ('Admin', 'Uploader')
        ORDER BY ps.tier, u.username
      `),
      pool.query(`SELECT name, root_path FROM uploader_names ORDER BY name`),
      pool.query(`
        SELECT u.id, u.username, u.can_upload, COALESCE(ps.uploader_root, '') AS uploader_root,
               COALESCE(ps.active, false) AS supporter_access
        FROM users u
        LEFT JOIN patreon_status ps ON ps.user_id = u.id
        WHERE u.upload_granted = true AND COALESCE(ps.tier, '') NOT IN ('Admin', 'Uploader')
        ORDER BY u.username
      `)
    ]);
    res.json({ users: usersRes.rows, uploaderNames: namesRes.rows, canUploadUsers: canUploadRes.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch("/supporter-access/:userId", express.json(), async (req, res) => {
  const { userId } = req.params;
  const { active } = req.body;
  if (typeof active !== "boolean") return res.status(400).json({ error: "Hiányzó active boolean" });
  try {
    const { rowCount } = await pool.query(
      `UPDATE patreon_status SET active = $1 WHERE user_id = $2`,
      [active, userId]
    );
    if (!rowCount) {
      await pool.query(
        `INSERT INTO patreon_status (patreon_user_id, user_id, active) VALUES ($1, $2, $3)`,
        [`manual_${userId}`, userId, active]
      );
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/users/search", async (req, res) => {
  const q = (req.query.q || "").trim();
  if (!q) return res.json([]);
  try {
    const { rows } = await pool.query(
      `SELECT id, username FROM users WHERE username ILIKE $1 ORDER BY username LIMIT 10`,
      [`%${q}%`]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/kavita-dirs", (req, res) => {
  try {
    if (!fs.existsSync(KAVITA_BASE)) return res.json([]);
    const dirs = fs.readdirSync(KAVITA_BASE, { withFileTypes: true })
      .filter(e => e.isDirectory())
      .map(e => e.name)
      .sort();
    res.json(dirs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function resolveRoot(root) {
  // Ha abszolút út (/-vel kezdődik): közvetlenül elfogadja, de csak /mnt/ alatt
  // Ha relatív: KAVITA_BASE alá illeszti
  if (root.startsWith("/")) {
    const full = path.resolve(root);
    if (!full.startsWith("/mnt/") && full !== "/mnt") return null;
    return full;
  }
  const full = path.resolve(path.join(KAVITA_BASE, root));
  if (!full.startsWith(KAVITA_BASE + path.sep) && full !== KAVITA_BASE) return null;
  return full;
}

router.post("/uploader-root/:userId", express.json(), async (req, res) => {
  const { userId } = req.params;
  let { root } = req.body;
  root = (root || "").trim().replace(/\\/g, "/");

  if (root && !resolveRoot(root)) {
    return res.status(400).json({ error: "Érvénytelen útvonal" });
  }

  await pool.query(
    `UPDATE patreon_status SET uploader_root = $1 WHERE user_id = $2`,
    [root || null, userId]
  );
  res.json({ ok: true });
});

/* ── Feltöltő jog nem-admin felhasználónak (users.can_upload) ──
   Saját mappát kap a Kavita alatt, és úgy töltöget, mint a többi
   feltöltő, de admin/scan/biztonsági napló jog nélkül. Egy lépésben:
   mappa + libraries.json (ebből veszi fel a scan a library táblába) +
   uploader_names (manga.uploaders) + patreon_status.uploader_root. ── */
const LIBRARIES_FILE = path.join(process.cwd(), "libraries.json");
const UPLOADER_FOLDER_RE = /^[\p{L}\p{N}][\p{L}\p{N} _.-]{1,39}$/u;

function readLibraries() {
  return JSON.parse(fs.readFileSync(LIBRARIES_FILE, "utf8"));
}

// Soronként egy könyvtár, ahogy kézzel is szerkesztik; tmp + rename, hogy egy
// épp induló scan sose olvasson félig írt fájlt
function writeLibraries(libs) {
  const body = "[\n" + libs.map(l => "  " + JSON.stringify(l)).join(",\n") + "\n]\n";
  JSON.parse(body);
  const tmp = LIBRARIES_FILE + ".tmp";
  fs.writeFileSync(tmp, body);
  fs.renameSync(tmp, LIBRARIES_FILE);
}

router.post("/uploader-grant", express.json(), async (req, res) => {
  const userId = parseInt(req.body.userId, 10);
  const folder = String(req.body.folder || "").trim();
  if (!userId) return res.status(400).json({ error: "Hiányzó felhasználó" });
  if (!UPLOADER_FOLDER_RE.test(folder) || folder.includes("..")) {
    return res.status(400).json({ error: "A mappanév 2–40 karakter: betű, szám, szóköz, _ . - (perjel nélkül)" });
  }
  const fullPath = resolveRoot(folder);
  if (!fullPath || path.dirname(fullPath) !== KAVITA_BASE) return res.status(400).json({ error: "Érvénytelen mappa" });

  try {
    const { rows: [user] } = await pool.query(`SELECT id, username, role FROM users WHERE id = $1`, [userId]);
    if (!user) return res.status(404).json({ error: "Nincs ilyen felhasználó" });

    // A mappa nem lehet más feltöltőé (könyvtár, névsor vagy gyökér szerint).
    // Meglévő könyvtárat csak akkor veszünk át, ha bizonyíthatóan ugyanezé a
    // felhasználóé (újra-megadás visszavonás után) — pl. Ascyra könyvtárának
    // root_path-ja üres, a puszta név-egyezés nem elég.
    const libs = readLibraries();
    const existingLib = libs.find(l => path.resolve(l.path) === fullPath);
    const [{ rows: nameClash }, { rows: rootClash }, { rows: ownRoot }] = await Promise.all([
      pool.query(`SELECT name FROM uploader_names WHERE root_path = $1 AND name <> $2`, [folder, user.username]),
      pool.query(`SELECT user_id FROM patreon_status WHERE uploader_root = $1 AND user_id <> $2`, [folder, userId]),
      pool.query(`SELECT 1 FROM patreon_status WHERE user_id = $1 AND uploader_root = $2`, [userId, folder]),
    ]);
    const ownLib = existingLib && ownRoot.length ? existingLib : null;
    const nested = libs.some(l => path.resolve(l.path).startsWith(fullPath + "/"));
    if (nameClash.length || rootClash.length || nested || (existingLib && !ownLib)) {
      return res.status(409).json({ error: `A(z) „${folder}” mappa már más feltöltőhöz tartozik` });
    }
    // Létező, de senkihez nem rendelt mappát (pl. régi, letiltott könyvtár) csak üresen veszünk át
    if (!ownLib && fs.existsSync(fullPath) && fs.readdirSync(fullPath).length) {
      return res.status(409).json({ error: `A(z) „${folder}” mappa már létezik és nem üres — válassz másik nevet` });
    }

    fs.mkdirSync(fullPath, { recursive: true });
    if (!ownLib) {
      const nextId = Math.max(0, ...libs.map(l => parseInt(String(l.id).replace(/\D/g, ""), 10) || 0)) + 1;
      libs.push({ id: `lib${nextId}`, name: folder, path: fullPath, enabled: true });
      writeLibraries(libs);
    } else if (!ownLib.enabled) {
      ownLib.enabled = true;
      writeLibraries(libs);
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`UPDATE users SET can_upload = true, upload_granted = true WHERE id = $1`, [userId]);
      const { rowCount } = await client.query(`UPDATE patreon_status SET uploader_root = $1 WHERE user_id = $2`, [folder, userId]);
      if (!rowCount) {
        await client.query(
          `INSERT INTO patreon_status (patreon_user_id, user_id, active, uploader_root) VALUES ($1, $2, false, $3)`,
          [`manual_${userId}`, userId, folder]
        );
      }
      await client.query(
        `INSERT INTO uploader_names (name, root_path) VALUES ($1, $2)
         ON CONFLICT (name) DO UPDATE SET root_path = EXCLUDED.root_path`,
        [user.username, folder]
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }

    await logAdminAction(req, {
      action: "uploader_grant", targetType: "user", targetId: userId, targetTitle: user.username,
      details: { folder, path: fullPath, newLibrary: !ownLib },
    });
    res.json({ ok: true, folder, path: fullPath, newLibrary: !ownLib });
  } catch (err) {
    console.error("[uploader-grant]", err);
    res.status(500).json({ error: err.message });
  }
});

// Visszavonás: a mappa, a könyvtár és a feltöltött művek maradnak,
// csak feltölteni nem tud többé (újra megadható ugyanazzal a mappával)
router.post("/uploader-revoke/:userId", async (req, res) => {
  const userId = parseInt(req.params.userId, 10);
  try {
    const { rows: [user] } = await pool.query(
      `UPDATE users SET can_upload = false WHERE id = $1 RETURNING username`, [userId]
    );
    if (!user) return res.status(404).json({ error: "Nincs ilyen felhasználó" });
    await logAdminAction(req, { action: "uploader_revoke", targetType: "user", targetId: userId, targetTitle: user.username });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/uploader-name-root", express.json(), async (req, res) => {
  let { name, root } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: "Hiányzó név" });
  root = (root || "").trim().replace(/\\/g, "/");

  if (root && !resolveRoot(root)) {
    return res.status(400).json({ error: "Érvénytelen útvonal" });
  }

  await pool.query(
    `UPDATE uploader_names SET root_path = $1 WHERE name = $2`,
    [root || null, name.trim()]
  );
  res.json({ ok: true });
});

/* ── Hiányzó fordítók kitöltése (2026-11-06) ──────────────────
   Ugyanaz a szabály, mint a scanben (lib/uploader-roots.js): a mappa
   tulajdonosának neve CSAK azokhoz a mangákhoz kerül, ahol még nincs
   fordító — az admin által beírt (más) fordítót nem írja felül és nem
   bővíti. Korábban minden mangához hozzáfűzte a mappa tulajdonosát.
   Csak a tulajdonos (SCAN_OWNER_USER_ID) futtathatja. ── */
router.post("/sync-uploader-manga", async (req, res) => {
  if (req.session.user.id !== SCAN_OWNER_USER_ID) {
    return res.status(403).json({ error: "Ezt csak az oldal tulajdonosa futtathatja." });
  }
  try {
    const roots = await buildUploaderRoots(pool);
    if (!roots.length) return res.json({ updated: 0, items: [] });

    const { rows: mangas } = await pool.query(`
      SELECT m.id, m.title, l.path AS lib_path, m.folder
      FROM manga m
      JOIN library l ON l.id = m.library_id
      WHERE cardinality(COALESCE(m.uploaders, '{}')) = 0
    `);

    const items = [];
    for (const manga of mangas) {
      const ur = matchUploaderRoot(roots, path.join(manga.lib_path, manga.folder || manga.title));
      if (ur && await assignUploaderIfEmpty(pool, manga.id, ur.name)) {
        items.push({ id: manga.id, title: manga.title, uploader: ur.name });
      }
    }

    if (items.length) {
      await logAdminAction(req, {
        action: "uploader_credit_sync", targetType: "manga",
        details: { updated: items.length, items: items.slice(0, 200) },
      });
    }
    res.json({ updated: items.length, items });
  } catch (err) {
    console.error("[sync-uploader-manga]", err);
    res.status(500).json({ error: err.message });
  }
});

/* ═══════════════════════════════════════════════════════════
   PATREON GIFT KEZELÉS
   ═══════════════════════════════════════════════════════════ */

router.get("/patreon-gifts", async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT g.id, g.duration_months, g.cost_points, g.status, g.created_at, g.purchased_at,
             u.username AS purchased_by_name,
             -- Megvásárolt kódnál csak az első 36 char + **** jelenik meg (link vége rejtett)
             CASE WHEN g.status = 'purchased'
               THEN LEFT(g.patreon_link, 36) || '****'
               ELSE g.patreon_link
             END AS display_link
      FROM patreon_gifts g
      LEFT JOIN users u ON u.id = g.purchased_by
      ORDER BY g.status ASC, g.created_at DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/patreon-gifts", express.json(), async (req, res) => {
  const { links, duration_months, cost_points } = req.body;
  if (!Array.isArray(links) || !links.length) return res.status(400).json({ error: "Hiányzó linkek" });
  const dur = parseInt(duration_months) || 1;
  const cost = parseInt(cost_points) ?? 100;
  let added = 0;
  for (const raw of links) {
    const link = (raw || "").trim();
    if (!link) continue;
    const segment = link.split("/").pop().toUpperCase();
    const code = "GIFT-" + segment;
    try {
      const r = await pool.query(
        `INSERT INTO patreon_gifts (gift_code, patreon_link, duration_months, cost_points, status)
         VALUES ($1, $2, $3, $4, 'available')
         ON CONFLICT (gift_code) DO NOTHING
         RETURNING id`,
        [code, link, dur, cost]
      );
      if (r.rows.length) added++;
    } catch {}
  }
  res.json({ ok: true, added });
});

router.delete("/patreon-gifts/:id", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `DELETE FROM patreon_gifts WHERE id = $1 AND status = 'available' RETURNING id`,
      [req.params.id]
    );
    if (!rows.length) return res.status(400).json({ error: "Nem törölhető (már megvásárolt vagy nem létezik)" });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ── POST /admin/send-verification-emails ────────────────── */
// Tömeges verifikációs email küldés a meglévő, nem verifikált felhasználóknak
import { randomBytes, createHash } from "crypto";

router.post("/send-verification-emails", async (req, res) => {
  try {
    // Lekérjük az összes nem verifikált felhasználót (max 200/hívás)
    const { rows: users } = await pool.query(`
      SELECT id, username, email FROM users
      WHERE email_verified = false OR email_verified IS NULL
      ORDER BY id ASC
      LIMIT 200
    `);

    if (!users.length) return res.json({ ok: true, sent: 0, message: "Nincs verifikálandó felhasználó." });

    const BASE_URL = process.env.BASE_URL || "https://padlizsanfansub.hu";
    const deadline = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000); // 14 nap

    let sent = 0, failed = 0;

    for (const user of users) {
      try {
        const rawToken    = randomBytes(32).toString("hex");
        const hashedToken = createHash("sha256").update(rawToken).digest("hex");

        await pool.query(`
          UPDATE users SET
            email_verification_token = $1,
            email_verification_expires = NOW() + INTERVAL '15 days',
            verified_deadline = $2
          WHERE id = $3
        `, [hashedToken, deadline, user.id]);

        const link = `${BASE_URL}/verify-email.html?token=${rawToken}`;
        const html = `
          <div style="font-family:sans-serif;max-width:520px;margin:0 auto;background:#1a1a2e;color:#e0e0e0;border-radius:12px;padding:32px 28px">
            <img src="${BASE_URL}/assets/logo.png" style="height:48px;margin-bottom:20px" alt="PadlizsanFanSub">
            <h2 style="color:#a78bfa;margin:0 0 12px">Erősítsd meg az email címed!</h2>
            <p style="color:#bbb;line-height:1.7">Szia <strong style="color:#fff">${user.username}</strong>!</p>
            <p style="color:#bbb;line-height:1.7">Bevezettük az email megerősítést a PadlizsanFanSub oldalon. Kérjük, erősítsd meg a regisztrált email címed az alábbi gombra kattintva.</p>
            <p style="color:#f59e0b;font-size:0.9rem">⚠️ <strong>14 napod van</strong> megerősíteni a fiókod (${deadline.toLocaleDateString("hu-HU")}). Utána a bejelentkezés korlátozott lesz.</p>
            <a href="${link}" style="display:inline-block;background:linear-gradient(135deg,#7c3aed,#5b21b6);color:#fff;padding:14px 32px;border-radius:10px;font-weight:700;text-decoration:none;margin:16px 0">
              ✉️ Email megerősítése
            </a>
            <p style="color:#888;font-size:0.82rem;margin-top:20px">A link 15 napig érvényes.</p>
            <hr style="border-color:#2a2a3a;margin:20px 0">
            <p style="color:#555;font-size:0.78rem">PadlizsanFanSub · padlizsanfansub.hu</p>
          </div>`;

        await sendMail({ to: user.email, subject: "✉️ Erősítsd meg az email címed – PadlizsanFanSub", html });
        sent++;

        // Kis szünet hogy ne legyen SMTP spam
        await new Promise(r => setTimeout(r, 200));
      } catch (mailErr) {
        console.warn(`[verify-mass] ${user.email}: ${mailErr.message}`);
        failed++;
      }
    }

    res.json({ ok: true, sent, failed, total: users.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ================= API KULCSOK HASZNÁLATA ================= */
router.get("/api-usage", async (req, res) => {
  try {
    const geminiStatus = await getGeminiStatus();

    const monthRows = await pool.query(`
      SELECT provider, key_label,
        COUNT(*) FILTER (WHERE created_at >= date_trunc('month', now()))::int AS this_month,
        COUNT(*) FILTER (WHERE created_at >= date_trunc('month', now()) AND success = false)::int AS this_month_failures,
        COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE)::int AS today
      FROM api_key_usage
      GROUP BY provider, key_label
    `);

    const gemini = geminiStatus.map(g => {
      const row = monthRows.rows.find(r => r.provider === "gemini" && r.key_label === g.label);
      return {
        label: g.label,
        thisMonth: row ? row.this_month : 0,
        thisMonthFailures: row ? row.this_month_failures : 0,
        today: row ? row.today : 0,
        exhausted: g.exhausted,
      };
    });

    const deeplRow = monthRows.rows.find(r => r.provider === "deepl");
    let deeplUsage = null;
    if (process.env.DEEPL_API_KEY) {
      try {
        const usageRes = await fetch("https://api-free.deepl.com/v2/usage", {
          headers: { "Authorization": `DeepL-Auth-Key ${process.env.DEEPL_API_KEY}` },
          signal: AbortSignal.timeout(8000),
        });
        if (usageRes.ok) deeplUsage = await usageRes.json();
      } catch (err) {
        console.error("DeepL usage lekérdezési hiba:", err.message);
      }
    }

    res.json({
      gemini,
      deepl: {
        thisMonthRequests: deeplRow ? deeplRow.this_month : 0,
        thisMonthFailures: deeplRow ? deeplRow.this_month_failures : 0,
        characterCount: deeplUsage?.character_count ?? null,
        characterLimit: deeplUsage?.character_limit ?? null,
      },
    });
  } catch (err) {
    console.error("api-usage hiba:", err);
    res.status(500).json({ error: "Szerver hiba" });
  }
});

/* ================= 192.168.0.90 (OCR / LaMa) HASZNÁLAT ================= */
router.get("/remote-usage", async (req, res) => {
  try {
    const totals = await pool.query(`
      SELECT service,
        COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE)::int AS today,
        COUNT(*) FILTER (WHERE created_at >= date_trunc('month', now()))::int AS this_month,
        COUNT(*) FILTER (WHERE created_at >= date_trunc('month', now()) AND success = false)::int AS this_month_failures,
        AVG(duration_ms) FILTER (WHERE created_at >= date_trunc('month', now()) AND success = true)::int AS avg_duration_ms
      FROM remote_service_usage
      GROUP BY service
    `);

    const daily = await pool.query(`
      SELECT service, date_trunc('day', created_at)::date AS day,
        COUNT(*)::int AS count,
        COUNT(*) FILTER (WHERE success = false)::int AS failures
      FROM remote_service_usage
      WHERE created_at >= now() - interval '14 days'
      GROUP BY service, day
      ORDER BY day
    `);

    const recentErrors = await pool.query(`
      SELECT service, status_code, error_message, created_at
      FROM remote_service_usage
      WHERE success = false
      ORDER BY created_at DESC
      LIMIT 20
    `);

    res.json({
      totals: totals.rows,
      daily: daily.rows,
      recentErrors: recentErrors.rows,
    });
  } catch (err) {
    console.error("remote-usage hiba:", err);
    res.status(500).json({ error: "Szerver hiba" });
  }
});

/* ================= GEMINI KULCSOK KEZELÉSE ================= */
function maskKey(key) {
  if (!key || key.length < 10) return "••••••••";
  return key.slice(0, 6) + "…" + key.slice(-4);
}

router.get("/gemini-keys", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, label, api_key, is_active, created_at FROM gemini_keys ORDER BY id`
    );
    res.json(rows.map(r => ({
      id: r.id,
      label: r.label,
      keyMasked: maskKey(r.api_key),
      isActive: r.is_active,
      createdAt: r.created_at,
    })));
  } catch (err) {
    console.error("gemini-keys lekérdezési hiba:", err);
    res.status(500).json({ error: "Szerver hiba" });
  }
});

router.post("/gemini-keys", async (req, res) => {
  try {
    const { apiKey } = req.body;
    let { label } = req.body;
    if (!apiKey?.trim()) return res.status(400).json({ error: "Hiányzó API kulcs" });

    const check = await validateGeminiKey(apiKey.trim());
    if (!check.valid) return res.status(400).json({ error: check.message });

    if (!label?.trim()) {
      const { rows } = await pool.query(`SELECT COUNT(*)::int AS c FROM gemini_keys`);
      label = "Gemini-" + (rows[0].c + 1);
    }

    const { rows } = await pool.query(
      `INSERT INTO gemini_keys (label, api_key) VALUES ($1,$2) RETURNING id, label, is_active, created_at`,
      [label.trim(), apiKey.trim()]
    );
    invalidateKeyCache();
    res.json({ id: rows[0].id, label: rows[0].label, isActive: rows[0].is_active, createdAt: rows[0].created_at });
  } catch (err) {
    console.error("gemini-keys hozzáadási hiba:", err);
    res.status(500).json({ error: "Szerver hiba" });
  }
});

router.delete("/gemini-keys/:id", async (req, res) => {
  try {
    await pool.query(`DELETE FROM gemini_keys WHERE id = $1`, [req.params.id]);
    invalidateKeyCache();
    res.json({ ok: true });
  } catch (err) {
    console.error("gemini-keys törlési hiba:", err);
    res.status(500).json({ error: "Szerver hiba" });
  }
});

/* ================= HETI MANGA-POSZTER: ELŐNÉZET MOST ================= */
// A péntek esti előnézet kézi indítása (a #riasztás csatornába megy).
// body: { slug? } — ha nincs, a heti választó dönt. (2026-11-15)
router.post("/poster-preview", express.json(), async (req, res) => {
  const slug = typeof req.body?.slug === "string" && req.body.slug.trim() ? req.body.slug.trim() : null;
  res.status(202).json({ ok: true, message: "Készül, 1–2 perc múlva megjelenik a Discordon." });
  try {
    const { createPreview } = await import("../lib/manga-poster-preview.js");
    await createPreview({ slug, note: `kézi indítás (${req.session.user.username})` });
  } catch (e) { console.error("[poster] kézi előnézet:", e.message); }
});

/* Instagram lapozós részlet előnézet kézzel (2026-11-15) */
router.post("/snippet-preview", express.json(), async (req, res) => {
  const slug = typeof req.body?.slug === "string" && req.body.slug.trim() ? req.body.slug.trim() : null;
  res.status(202).json({ ok: true, message: "Készül, 1–2 perc múlva megjelenik a Discordon." });
  try {
    const { createSnippetPreview } = await import("../lib/ig-snippet-preview.js");
    await createSnippetPreview({ slug, note: `kézi indítás (${req.session.user.username})` });
  } catch (e) { console.error("[ig-snippet] kézi előnézet:", e.message); }
});

export default router;
