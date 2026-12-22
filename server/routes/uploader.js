import express from "express";
import fs from "fs";
import path from "path";
import multer from "multer";
import { pool } from "../db.js";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { localPathToR2Key } from "../r2.js";
import { requestScan, getScanStatus, SCAN_OWNER_USER_ID } from "../lib/scan-runner.js";
import { findExistingSeries } from "../lib/manga-duplicates.js";
import { logSecurityEvent } from "../lib/security-log.js";
import { isImageBuffer } from "../lib/safe-path.js";
import { compressPageImage } from "../lib/image-compress.js";
import { updateMangaCore, CoverFetchError } from "../lib/manga-meta.js";
import { snapshotMeta, recordMetaChanges } from "../lib/manga-locks.js";
import { purgeChapterImages } from "../lib/cf-purge.js";
import { trackUploadRequest, handleClientUploadReport } from "../lib/upload-log.js";
import { processUploadedCover } from "../lib/cover-image.js";
import { notifyNtfy } from "../lib/ntfy.js";
import { logAdminAction } from "../lib/admin-log.js";
import { manageScope } from "../lib/manga-manage.js";
import { resolveChapterTarget, createFixToken, loadFixToken, stagedFilePath, commitFix, cleanupStaging, markQueued, unmarkQueued, listQueued } from "../lib/chapter-fix.js";
import { closeTicketsAfterReplace } from "../lib/fix-tickets.js";
import { deleteChapter, deleteManga, deletePath, moveChapter, restoreTrash, listOwnManga, listOwnChapters, listTrash, startJob, getJob, registerIdleCheck, inside } from "../lib/content-trash.js";

const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]);

async function uploadToR2(fullPath, buffer) {
  const ext = path.extname(fullPath).toLowerCase();
  if (!IMAGE_EXTS.has(ext)) return;
  const key = localPathToR2Key(fullPath);
  const contentType = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
    ".png": "image/png", ".webp": "image/webp",
    ".gif": "image/gif", ".avif": "image/avif",
  }[ext] ?? "application/octet-stream";
  await r2.send(new PutObjectCommand({
    Bucket: process.env.R2_BUCKET_NAME,
    Key: key,
    Body: buffer,
    ContentType: contentType,
  }));
}

// R2 sync sor: max 2 egyidejű feltöltés, többi várakozik
const r2SyncQueue = [];
let r2SyncActive = 0;
const R2_SYNC_CONCURRENCY = 2;

// A scan.js által indított teljes-könyvtár migráció (migrate-to-r2.js) ezt a
// lock fájlt tartja fenn, amíg fut. Amíg él, itt nem indítunk új feltöltést,
// hogy a két folyamat ne terhelje egyszerre a memóriát/hálózatot.
const R2_MIGRATE_LOCK = "/tmp/padlizsanfansub.r2migrate.lock";

function enqueueR2Sync(task) {
  r2SyncQueue.push(task);
  drainR2Queue();
}

function drainR2Queue() {
  if (fs.existsSync(R2_MIGRATE_LOCK)) return; // migrate-to-r2.js fut, várunk
  while (r2SyncActive < R2_SYNC_CONCURRENCY && r2SyncQueue.length > 0) {
    const task = r2SyncQueue.shift();
    r2SyncActive++;
    task().finally(() => {
      r2SyncActive--;
      drainR2Queue();
    });
  }
}

// Ha a migráció lock-ja miatt állt meg a sor, új feltöltés hiányában is
// induljon újra, amint a lock felszabadul.
setInterval(drainR2Queue, 10_000);
// A törlés/áthelyezés megvárja, amíg a már elindult R2-feltöltések befejeződnek
registerIdleCheck(() => r2SyncActive === 0);

const router = express.Router();
const BASE_DIR = "/mnt/manga/Kavita";

// Feltöltés kikapcsolása (pl. szerverköltözéskor): ha a jelzőfájl létezik,
// a fájlokat módosító végpontok 423-at adnak (a kliens 4xx-nél nem próbálja
// újra, a hibaüzenetet kiírja). A fájl az /opt/padli-n KÍVÜL van, így a
// kód-/adatszinkron nem viszi át egy másik gépre.
const UPLOAD_DISABLED_FLAG = "/etc/padli/upload-disabled";
const UPLOAD_WRITE_PATHS = new Set(["/upload", "/mkdir", "/file", "/scan", "/fix-start", "/fix-commit", "/content/delete", "/content/move", "/content/restore"]);
router.use((req, res, next) => {
  if (req.method === "GET" || !UPLOAD_WRITE_PATHS.has(req.path)) return next();
  if (!fs.existsSync(UPLOAD_DISABLED_FLAG)) return next();
  res.status(423).json({ error: "A feltöltés átmenetileg szünetel (szerverköltözés). Próbáld újra később." });
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024 }, // 200MB / fájl
});

/* ── Auth middleware ────────────────────────────────────── */
function requireLogin(req, res, next) {
  if (!req.session?.user) return res.status(401).json({ error: "Bejelentkezés szükséges" });
  next();
}

async function requireUploader(req, res, next) {
  if (!req.session?.user) return res.status(401).json({ error: "Bejelentkezés szükséges" });
  try {
    const { rows } = await pool.query(
      `SELECT ps.tier, ps.uploader_root, u.can_upload
       FROM users u
       LEFT JOIN patreon_status ps ON ps.user_id = u.id
       WHERE u.id = $1 LIMIT 1`,
      [req.session.user.id]
    );
    const { tier, uploader_root, can_upload } = rows[0] || {};
    if (tier !== "Admin" && tier !== "Uploader" && !can_upload) {
      return res.status(403).json({ error: "Nincs feltöltési jogosultság" });
    }
    req.uploaderRoot = (uploader_root || req.session.user.username).replace(/\\/g, "/");
    next();
  } catch { return res.status(500).json({ error: "Auth hiba" }); }
}

/* ── Fejezet-mappa a gyökérben tiltva (ch015, ch15, chapter15, chapters, stb.) ── */
const CHAPTER_FOLDER_RE = /^(chapters?|ch)[\s._-]*\d*$/i;

/* ── Már fent lévő mű új néven ──────────────────────────────
   Új sorozat-mappa (a feltöltő gyökerében még nem létező mappa) csak
   akkor jöhet létre, ha a mű nincs még fent. Ha más feltöltő tölti,
   tiltjuk (más mappájába sem tölthet); ha a saját, más nevű mappája,
   oda kerül. Ha a feltöltő jelzi, hogy ez egy teljesen másik mű (force),
   újként mehet — kivéve, ha a mappanév slugja már foglalt (2026-10-16).
   Az eredményt mappanevenként 10 percig megjegyezzük, hogy
   ne fusson AniList-keresés minden egyes fájlnál. ── */
const seriesCheckCache = new Map(); // `${userBase}\n${folder}` -> { at, result }
const SERIES_CHECK_TTL = 10 * 60e3;

function userBaseOf(uploaderRoot) {
  return uploaderRoot.startsWith("/") ? path.resolve(uploaderRoot) : path.join(BASE_DIR, uploaderRoot);
}

async function checkSeriesCached(userBase, folder) {
  const key = `${userBase}\n${folder}`;
  const hit = seriesCheckCache.get(key);
  if (hit && Date.now() - hit.at < SERIES_CHECK_TTL) return hit.result;
  const result = await findExistingSeries(folder, userBase);
  seriesCheckCache.set(key, { at: Date.now(), result });
  for (const [k, v] of seriesCheckCache) if (Date.now() - v.at > SERIES_CHECK_TTL) seriesCheckCache.delete(k);
  return result;
}

function seriesBlockMessage(folder, found) {
  if (found.own && found.ownFolder) {
    return `„${folder}” már fent van nálad „${found.ownFolder}” néven (${found.title}) — abba a mappába töltsd fel.`;
  }
  const who = found.others.map(o => o.library).join(", ") || "más feltöltő";
  return `„${folder}” már fent van az oldalon „${found.title}” néven (${found.chapters} rész, feltöltő: ${who}). Más feltöltő sorozatát nem töltheted fel.`;
}

// A scan a mappanévből képzett slug alapján köti a fejezeteket a műhöz
// (server/scan.js slugify) — ha a slug már foglalt, a „másik mű” is a
// meglévőhöz kerülne, ezért ilyenkor át kell nevezni a mappát.
const slugify = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
async function slugTaken(folder) {
  const { rowCount } = await pool.query(`SELECT 1 FROM manga WHERE slug = $1 LIMIT 1`, [slugify(folder)]);
  return rowCount > 0;
}

// „Ez egy másik mű” jelzések naplózása (fájlonként is jön a kérés → egyszer/óra/mappa)
const overrideLogged = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [k, at] of overrideLogged) if (now - at > 3600e3) overrideLogged.delete(k);
}, 3600e3).unref();
function logSeriesOverride(req, folder, found) {
  const key = `${req.session.user.id}\n${folder}`;
  const prev = overrideLogged.get(key);
  if (prev && Date.now() - prev < 3600e3) return;
  overrideLogged.set(key, Date.now());
  logSecurityEvent({
    req, type: "upload_series_override", severity: "info",
    details: { folder, matchedTitle: found.title, matchedMangaId: found.mangaId, matchedBy: found.matchedBy,
               uploaders: found.others.map(o => o.library) },
  });
}

/* Szerepel-e a bejelentkezett feltöltő a mű fordítói (manga.uploaders)
   között. A lista megjelenő neveket tárol: ez lehet a felhasználónév, vagy
   az uploader_names-ben a feltöltő mappájához rendelt név (pl. SKYPRO →
   „SKYPRO18”). Kis-/nagybetű nem számít. */
async function isCreditedTranslator(req, uploaders) {
  if (!Array.isArray(uploaders) || !uploaders.length) return false;
  const credited = new Set(uploaders.map(n => String(n).trim().toLowerCase()));
  if (credited.has(String(req.session.user.username).trim().toLowerCase())) return true;
  try {
    const base = userBaseOf(req.uploaderRoot);
    const { rows } = await pool.query(
      `SELECT name, root_path FROM uploader_names WHERE root_path IS NOT NULL AND root_path != ''`
    );
    return rows.some(r => userBaseOf(String(r.root_path).replace(/\\/g, "/")) === base
                          && credited.has(String(r.name).trim().toLowerCase()));
  } catch (err) {
    console.warn("[fordító-ellenőrzés] hiba:", err.message);
    return false;
  }
}

// Fordítóként más könyvtárában lévő műbe töltés naplózása (egyszer/óra/mappa)
function logCoTranslatorUpload(req, folder, found) {
  const key = `co\n${req.session.user.id}\n${folder}`;
  const prev = overrideLogged.get(key);
  if (prev && Date.now() - prev < 3600e3) return;
  overrideLogged.set(key, Date.now());
  logSecurityEvent({
    req, type: "upload_credited_translator", severity: "info",
    details: { folder, mangaId: found.mangaId, title: found.title, uploaders: found.uploaders,
               libraries: found.others.map(o => o.library) },
  });
}

/* Ha a feltöltött felső mappa egy meglévő műhöz tartozik (ugyanaz a slug), de a neve eltér a mű nyilvántartott
   mappanevétől (pl. ' helyett ’, más kis-/nagybetű), a mű nevére igazítjuk. Az olvasó, a képkiszolgáló és a törlés
   ugyanis a nyilvántartott névvel keres (2026-12-05: Stukker Blinker-feltöltése emiatt nem volt olvasható). */
async function canonicalSeriesPath(req, relativePath) {
  const parts = String(relativePath || "").replace(/\\/g, "/").split("/").filter(Boolean);
  if (!parts.length) return relativePath;
  const folder = parts[0];
  const userBase = userBaseOf(req.uploaderRoot);
  if (fs.existsSync(path.join(userBase, folder))) return relativePath;      // meglévő mappába tölt
  let found;
  try { found = await checkSeriesCached(userBase, folder); } catch { return relativePath; }
  if (!found?.folder || found.folder === folder) return relativePath;
  if (slugify(folder) !== found.slug || slugify(found.folder) !== found.slug) return relativePath;
  parts[0] = found.folder;
  return parts.join("/");
}

// null = mehet; különben a 409-es válasz törzse
async function checkNewSeriesFolder(req, relativePath, { isFolder }) {
  const parts = String(relativePath || "").replace(/\\/g, "/").split("/").filter(Boolean);
  if (!parts.length || (!isFolder && parts.length < 2)) return null; // gyökérbe tett fájl
  const folder = parts[0];
  const userBase = userBaseOf(req.uploaderRoot);
  if (fs.existsSync(path.join(userBase, folder))) return null; // meglévő mappa
  let found;
  try {
    found = await checkSeriesCached(userBase, folder);
  } catch (err) {
    console.warn("[duplikátum-ellenőrzés] hiba:", err.message);
    return null; // ellenőrzési hiba miatt ne álljon le a feltöltés
  }
  if (!found) return null;
  // Saját sorozat, de a helyi mappája nem található → a saját művét ne tiltsuk
  if (found.own && !found.ownFolder) return null;
  // Fordítóként meg van jelölve a műnél (manga.uploaders) → tölthet bele
  // (2026-11-11). A saját könyvtárában ugyanazzal a mappanévvel kell
  // feltöltenie, mert a scan a mappanév slugja alapján köti a fejezeteket
  // a meglévő műhöz (ahogy pl. a több könyvtárra osztott sorozatoknál).
  if (!found.own && await isCreditedTranslator(req, found.uploaders)) {
    if (slugify(folder) === found.slug) {
      logCoTranslatorUpload(req, folder, found);
      return null;
    }
    return {
      error: `„${found.title}” fordítójaként meg vagy jelölve, ezért feltölthetsz bele — a mappa neve pontosan „${found.folder}” legyen, különben nem a meglévő műhöz kerül.`,
      code: "series_exists",
      folder,
      series: found,
      canOverride: false,
      nameClash: true,
      creditedFolder: found.folder,
    };
  }
  // „Ez egy teljesen másik mű, újként töltöm fel” — bárki jelezheti, ha a
  // mappanév nem ütközik egy meglévő mű slugjával (különben a scan úgyis a
  // meglévőhöz kötné). Naplózzuk, hogy visszaélés esetén látszódjon.
  const nameClash = await slugTaken(folder);
  const force = req.body?.force === true || req.body?.force === "1";
  if (force && !nameClash) {
    logSeriesOverride(req, folder, found);
    return null;
  }
  return {
    error: seriesBlockMessage(folder, found),
    code: "series_exists",
    folder,
    series: found,
    canOverride: !nameClash,
    nameClash,
  };
}

/* ── Path security ──────────────────────────────────────── */
function safeUserPath(uploaderRoot, relativePath = "") {
  const userBase = uploaderRoot.startsWith("/")
    ? path.resolve(uploaderRoot)
    : path.join(BASE_DIR, uploaderRoot);
  const normalized = path.normalize(relativePath || "").replace(/^(\.\.[\\/])+/, "");
  const full = path.join(userBase, normalized);
  // Megakadályozza hogy a felhasználó kilépjen a saját mappájából
  if (!full.startsWith(userBase + path.sep) && full !== userBase) {
    return null;
  }
  return full;
}

/* ── GET /api/uploader/files?path= ─────────────────────── */
router.get("/files", requireUploader, async (req, res) => {
  const uploaderRoot = req.uploaderRoot;
  const relativePath = req.query.path || "";
  const fullPath = safeUserPath(uploaderRoot, relativePath);

  if (!fullPath) return res.status(400).json({ error: "Érvénytelen útvonal" });

  // Felhasználó mappájának automatikus létrehozása
  const userBase = uploaderRoot.startsWith("/")
    ? path.resolve(uploaderRoot)
    : path.join(BASE_DIR, uploaderRoot);
  if (!fs.existsSync(userBase)) {
    try { fs.mkdirSync(userBase, { recursive: true }); } catch {}
  }

  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ error: "A mappa nem létezik" });
  }

  try {
    const entries = fs.readdirSync(fullPath, { withFileTypes: true });
    const items = entries.map(e => {
      const stat = fs.statSync(path.join(fullPath, e.name));
      return {
        name: e.name,
        type: e.isDirectory() ? "dir" : "file",
        size: e.isDirectory() ? null : stat.size,
        modified: stat.mtime,
      };
    }).sort((a, b) => {
      if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    res.json({ path: relativePath, items });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ── Manga megkeresése egy fizikai fájlútvonalból ──────────
   Egy manga mappaneve TÖBB különböző könyvtár (uploader root)
   alatt is előfordulhat (pl. Ascyra ÉS Stukker mappájában is
   van "Tomb Raider King" alkönyvtár, mert a fejezetek szét
   vannak osztva köztük) — ezért NEM szabad a manga saját,
   "otthoni" library_id-jére szűrni. Előbb megkeressük, melyik
   library alá esik a fájl (path-prefix egyezés), utána a
   library ALATTI mappanév alapján a mangát (nem a manga rögzített
   library_id-je alapján). ── */
async function findMangaForPath(fullPath) {
  const { rows: libRows } = await pool.query(
    `SELECT id, path, name FROM library WHERE $1 LIKE (path || '/%') ORDER BY length(path) DESC LIMIT 1`,
    [fullPath]
  );
  if (!libRows.length) return null;
  const lib = libRows[0];
  const rel = fullPath.slice(lib.path.length + 1);
  const mangaFolder = rel.split("/")[0];
  if (!mangaFolder) return null;

  const { rows: mangaRows } = await pool.query(
    `SELECT slug, r2_migrated FROM manga WHERE folder = $1 LIMIT 1`,
    [mangaFolder]
  );
  if (!mangaRows.length) return null;
  return { slug: mangaRows[0].slug, r2_migrated: mangaRows[0].r2_migrated, library_name: lib.name };
}

/* ── CF cache purge egy felülírt képre ──────────────────── */
async function purgeOverwrittenFile(fullPath, filename, chapter) {
  const CF_ZONE   = process.env.CF_ZONE_ID;
  const CF_TOKEN  = process.env.CF_API_TOKEN;
  const CF_DOMAIN = process.env.CF_DOMAIN || "http://localhost:3000";
  if (!CF_ZONE || !CF_TOKEN || !chapter) return;

  try {
    const found = await findMangaForPath(fullPath);
    if (!found) return;
    const { slug, library_name } = found;

    const base = `${CF_DOMAIN}/api/image/${encodeURIComponent(library_name)}/${encodeURIComponent(slug)}/${encodeURIComponent(chapter)}/${encodeURIComponent(filename)}`;
    // Mindkét URL-t töröljük: alap és ?r2=1-es (CF ezeket külön cache-eli)
    await fetch(`https://api.cloudflare.com/client/v4/zones/${CF_ZONE}/purge_cache`, {
      method: "POST",
      headers: { "Authorization": `Bearer ${CF_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ files: [base, `${base}?r2=1`] })
    });
    console.log("[CF purge] felülírt kép:", base);
  } catch (err) {
    console.warn("[CF purge] hiba:", err.message);
  }
}

/* ── R2 upload ha a manga már migrált (sorba rendezve) ─── */
function syncToR2IfMigrated(fullPath, buffer) {
  const ext = path.extname(fullPath).toLowerCase();
  if (!IMAGE_EXTS.has(ext)) return;
  enqueueR2Sync(async () => {
    try {
      const found = await findMangaForPath(fullPath);
      if (!found || !found.r2_migrated) return;
      // Időközben törölték/áthelyezték (vagy a migráció már felvitte és ellenőrizte) → ne írjuk vissza
      if (!fs.existsSync(fullPath)) return;
      await uploadToR2(fullPath, buffer);
      console.log("[R2 sync] feltöltve:", fullPath);
    } catch (err) {
      console.warn("[R2 sync] hiba:", err.message);
    }
  });
}

/* ── POST /api/uploader/upload ──────────────────────────── */
router.post("/upload", trackUploadRequest, requireUploader, upload.single("file"), async (req, res) => {
  const uploaderRoot = req.uploaderRoot;
  let relativePath = req.body.path || "";

  if (!req.file) return res.status(400).json({ error: "Nincs fájl" });

  // Javítás egy már fent lévő részhez: a kép az átmeneti mappába kerül,
  // a cserét a /fix-commit végzi el, amikor a rész minden képe felért
  if (req.body.fixToken) return handleFixUpload(req, res, relativePath);
  relativePath = await canonicalSeriesPath(req, relativePath);

  const topFolder = relativePath.replace(/\\/g, "/").split("/").filter(Boolean)[0];
  if (topFolder && CHAPTER_FOLDER_RE.test(topFolder)) {
    return res.status(400).json({
      error: `"${topFolder}" nevű mappa nem hozható létre a gyökérben — ez fejezet-mappának tűnik, egy manga/sorozat mappáján belül kell lennie.`,
    });
  }

  const fullPath = safeUserPath(uploaderRoot, relativePath);
  if (!fullPath) return res.status(400).json({ error: "Érvénytelen útvonal" });

  // Csak kép tölthető fel: a fejezetmappák tartalmát az /api/image saját
  // originről szolgálja ki, egy feltöltött .html/.svg ott szkriptként futna
  if (!IMAGE_EXTS.has(path.extname(fullPath).toLowerCase()) || !(await isImageBuffer(req.file.buffer))) {
    return res.status(415).json({ error: "Csak képfájl tölthető fel (jpg, png, webp, gif, avif)" });
  }

  const blocked = await checkNewSeriesFolder(req, relativePath, { isFolder: false });
  if (blocked) return res.status(409).json(blocked);

  try {
    const wasOverwrite = fs.existsSync(fullPath);

    // JPEG-tömörítés (a fájlnév marad); hiba esetén az eredeti buffer jön vissza
    const { buffer } = await compressPageImage(req.file.buffer, fullPath);

    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, buffer);

    // R2 sync: sorba rendezve, max 2 egyidejű feltöltés
    syncToR2IfMigrated(fullPath, buffer);

    if (wasOverwrite) {
      const parts = relativePath.replace(/\\/g, "/").split("/").filter(Boolean);
      const filename = parts[parts.length - 1];
      const chapter  = parts.length >= 2 ? parts[parts.length - 2] : null;
      purgeOverwrittenFile(fullPath, filename, chapter).catch(() => {});
    }

    res.json({ ok: true, path: relativePath });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ── POST /api/uploader/client-error – a böngésző jelenti a feltöltési
   kör hibás fájljait (lásd lib/upload-log.js) ── */
router.post("/client-error", requireUploader, express.json({ limit: "256kb" }), handleClientUploadReport);

/* ── POST /api/uploader/scan – scan a sikeres feltöltés után ───────
   A kliens akkor hívja, ha a feltöltési sor minden fájlja hibátlanul
   felment. Ha már fut scan, a kérés sorba áll (és összevonódik), így
   sok egyszerre végző feltöltő sem indít párhuzamos scaneket.
   A requestedAt szerveridő: a kliens ehhez viszonyítva dönti el, hogy
   a kérése UTÁN indult scan befejeződött-e (a scan-status alapján). ── */
router.post("/scan", requireUploader, (req, res) => {
  try {
    const requestedAt = new Date();
    const state = requestScan(userBaseOf(req.uploaderRoot));
    console.log(`🔄 Feltöltés utáni scan kérés: ${req.session.user.username} (${state})`);
    res.json({ ok: true, state, requestedAt });
  } catch (err) {
    console.error("❌ Feltöltés utáni scan hiba:", err);
    res.status(500).json({ error: "Nem sikerült elindítani a scant" });
  }
});

router.get("/scan-status", requireUploader, (req, res) => {
  res.json(getScanStatus());
});

/* ── GET /api/uploader/speedtest/ping – kör-idő (latency) mérés ─── */
router.get("/speedtest/ping", requireUploader, (req, res) => {
  res.json({ ok: true, t: Date.now() });
});

/* ── POST /api/uploader/speedtest/upload – feltöltési sávszélesség
   mérés. A kapott adatot NEM írjuk lemezre, csak eldobjuk — kizárólag
   az átvitel időzítésére kell a kliens oldalon. ── */
const speedtestUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});
router.post("/speedtest/upload", requireUploader, speedtestUpload.single("blob"), (req, res) => {
  res.json({ ok: true, receivedBytes: req.file?.size || 0 });
});

/* ── POST /api/uploader/check – meglévő fájlok ellenőrzése ─ */
router.post("/check", requireUploader, express.json(), async (req, res) => {
  const uploaderRoot = req.uploaderRoot;
  const paths = req.body.paths; // string[]
  if (!Array.isArray(paths)) return res.status(400).json({ error: "paths tömb szükséges" });

  const existing = paths.filter(rel => {
    const full = safeUserPath(uploaderRoot, rel);
    return full && fs.existsSync(full);
  });

  res.json({ existing });
});

/* ── DELETE /api/uploader/file ──────────────────────────── */
router.delete("/file", requireUploader, express.json(), async (req, res) => {
  const uploaderRoot = req.uploaderRoot;
  const relativePath = req.body.path || "";

  if (!relativePath) return res.status(400).json({ error: "Hiányzó útvonal" });

  const fullPath = safeUserPath(uploaderRoot, relativePath);
  if (!fullPath) return res.status(400).json({ error: "Érvénytelen útvonal" });

  if (!fs.existsSync(fullPath)) return res.status(404).json({ error: "Nem található" });

  const base = userBaseOf(uploaderRoot);
  const full = path.resolve(fullPath);
  if (!canOwnBase(base) || full === base || !inside(base, full)) return res.status(400).json({ error: "A saját gyökérmappád nem törölhető" });
  // Teljes törlés (helyi + R2 + adatbázis) kukába, háttérben
  res.json({ ok: true, jobId: startJob(req.session.user.id, p => deletePath(full, base, actorOf(req), p)) });
});

/* ── Saját művek és részek: törlés, áthelyezés, visszaállítás (2026-12-01, lib/content-trash.js) ──
   Saját = ami a feltöltő saját könyvtárában van (a fordítóként más mappájába töltött rész nem). */
const actorOf = req => ({ id: req.session.user.id, username: req.session.user.username });
const canOwnBase = base => base !== BASE_DIR && base.startsWith(BASE_DIR + path.sep);
// A tulajdonos (Ascyra) bárki törlését látja és visszaállíthatja
const isOwner = req => req.session.user.id === SCAN_OWNER_USER_ID;
const intOf = v => (Number.isInteger(v) && v > 0 && v < 2 ** 31 ? v : null);
function ownBase(req, res, next) {
  req.ownBase = userBaseOf(req.uploaderRoot);
  if (!canOwnBase(req.ownBase)) return res.status(403).json({ error: "Nincs saját feltöltő-mappád" });
  next();
}
const guard = fn => (req, res) => Promise.resolve(fn(req, res)).catch(e => {
  if (!e.status) console.error("[saját tartalom]", e);
  res.status(e.status || 500).json({ error: e.status ? e.message : "Szerverhiba" });
});
router.get("/content", requireUploader, ownBase, guard(async (req, res) => res.json(await listOwnManga(req.ownBase))));
router.get("/content/chapters/:id", requireUploader, ownBase, guard(async (req, res) => {
  const id = intOf(Number(req.params.id));
  res.json(id ? await listOwnChapters(id, req.ownBase) : []);
}));
router.get("/content/trash", requireUploader, ownBase, guard(async (req, res) => res.json(await listTrash(isOwner(req) ? null : req.session.user.id))));
router.get("/content/job/:id", requireUploader, (req, res) => {
  const job = getJob(String(req.params.id), req.session.user.id);
  if (!job) return res.status(404).json({ error: "A művelet már nem követhető (az oldal újraindulhatott)" });
  res.json(job);
});
router.post("/content/delete", requireUploader, ownBase, guard(async (req, res) => {
  const mangaId = intOf(req.body?.mangaId);
  const ids = Array.isArray(req.body?.chapterIds) ? [...new Set(req.body.chapterIds.map(intOf))] : [];
  if (!mangaId && (!ids.length || ids.length > 200 || ids.includes(null))) return res.status(400).json({ error: "Nincs mit törölni" });
  const actor = actorOf(req), base = req.ownBase;
  const jobId = startJob(actor.id, async progress => {
    if (mangaId) {
      const r = await deleteManga(mangaId, base, actor, progress);
      notifyNtfy(`${actor.username} törölte: ${r.title} (${r.files} kép, 14 napig visszaállítható)`, { title: "Mű törölve", priority: 3 });
      return r;
    }
    // Részenként külön kukaelem; hibánál a már töröltek a kukában vannak, a többi érintetlen
    let n = 0;
    for (const id of ids) {
      try { await deleteChapter(id, base, actor); }
      catch (e) { throw Object.assign(new Error(`${n} rész törölve, utána hiba: ${e.message}`), { status: e.status }); }
      progress(++n, ids.length);
    }
    return { count: n };
  });
  res.json({ ok: true, jobId });
}));
router.post("/content/move", requireUploader, ownBase, guard(async (req, res) => {
  const id = intOf(req.body?.chapterId), target = intOf(req.body?.mangaId);
  if (!id || !target) return res.status(400).json({ error: "Hiányzó rész vagy célmű" });
  const actor = actorOf(req), base = req.ownBase;
  res.json({ ok: true, jobId: startJob(actor.id, p => moveChapter(id, target, base, actor, p)) });
}));
router.post("/content/restore", requireUploader, ownBase, guard(async (req, res) => {
  const id = String(req.body?.id || "");
  if (!/^[a-f0-9]{16}$/.test(id)) return res.status(400).json({ error: "Érvénytelen azonosító" });
  const actor = actorOf(req);
  res.json({ ok: true, jobId: startJob(actor.id, p => restoreTrash(id, isOwner(req) ? null : actor.id, actor, p)) });
}));

/* ── Javítás feltöltése már fent lévő részhez (2026-11-11) ──────────
   Lásd lib/chapter-fix.js. Folyamat a kliensen:
   1) /fix-candidates: a feltöltendő (manga-mappa, rész-mappa) párok közül
      melyik van már fent → rákérdezés, hogy javítás-e;
   2) /fix-start részenként → token;
   3) /upload fixToken-nel → a képek átmeneti mappába;
   4) /fix-commit, ha a rész minden képe felért → a régi képek cseréje. ── */
async function canFixChapter(req, target) {
  const base = userBaseOf(req.uploaderRoot);
  const lib = path.resolve(target.library_path);
  if (lib === base || lib.startsWith(base + path.sep)) return true;
  return isCreditedTranslator(req, target.uploaders);
}

router.post("/fix-candidates", requireUploader, express.json(), async (req, res) => {
  const pairs = Array.isArray(req.body?.pairs) ? req.body.pairs.slice(0, 300) : [];
  const out = [];
  try {
    for (const p of pairs) {
      const mangaFolder = String(p?.mangaFolder || ""), chapterFolder = String(p?.chapterFolder || "");
      if (!mangaFolder || !chapterFolder) continue;
      const t = await resolveChapterTarget(mangaFolder, chapterFolder);
      if (!t) continue;
      if (t.ambiguous) {
        out.push({ mangaFolder, chapterFolder, title: t.title, allowed: false, reason: "A rész több helyen is fent van — szólj egy adminnak." });
        continue;
      }
      const allowed = await canFixChapter(req, t);
      const lib = path.resolve(t.library_path), base = userBaseOf(req.uploaderRoot);
      out.push({
        mangaFolder, chapterFolder, title: t.title, pages: t.currentPages.length,
        // Más néven van fent (szám szerinti egyezés) — sima feltöltés duplikált részt hozna létre
        siteChapter: t.chapter_folder, renamed: !!t.matchedByNumber,
        library: t.library_name, own: lib === base || lib.startsWith(base + path.sep), allowed,
        reason: allowed ? null : "Ez más feltöltő része, és nem vagy fordítóként megjelölve a műnél.",
      });
    }
    res.json({ existing: out });
  } catch (err) {
    console.error("[javítás] fix-candidates hiba:", err);
    res.status(500).json({ error: "Ellenőrzési hiba" });
  }
});

router.post("/fix-start", requireUploader, express.json(), async (req, res) => {
  const mangaFolder = String(req.body?.mangaFolder || ""), chapterFolder = String(req.body?.chapterFolder || "");
  try {
    const t = await resolveChapterTarget(mangaFolder, chapterFolder);
    if (!t) return res.status(404).json({ error: "A rész nincs fent az oldalon" });
    if (t.ambiguous) return res.status(409).json({ error: "A rész több helyen is fent van — szólj egy adminnak" });
    if (!(await canFixChapter(req, t))) return res.status(403).json({ error: "Ehhez a részhez nincs jogod javítást feltölteni" });
    const mode = req.body?.mode === "pages" ? "pages" : "full";
    const token = createFixToken({ userId: req.session.user.id, mangaFolder, chapterFolder, chapterId: t.chapter_id, mode });
    res.json({ token });
  } catch (err) {
    console.error("[javítás] fix-start hiba:", err);
    res.status(500).json({ error: "Hiba a javítás indításakor" });
  }
});

async function handleFixUpload(req, res, relativePath) {
  const fix = loadFixToken(req.body.fixToken, req.session.user.id);
  if (!fix) return res.status(400).json({ error: "A javítás lejárt vagy érvénytelen — indítsd újra a feltöltést" });
  // A kép közvetlenül a javított rész mappájában legyen
  const parts = relativePath.replace(/\\/g, "/").split("/").filter(Boolean);
  const filename = parts[parts.length - 1];
  if (parts.length < 2 || parts[parts.length - 2] !== fix.chapterFolder) {
    return res.status(400).json({ error: "A kép nem a javított rész mappájában van" });
  }
  const dest = stagedFilePath(fix, filename);
  if (!dest) return res.status(400).json({ error: "Érvénytelen fájlnév" });
  if (!(await isImageBuffer(req.file.buffer))) {
    return res.status(415).json({ error: "Csak képfájl tölthető fel (jpg, png, webp, gif, avif)" });
  }
  try {
    const { buffer } = await compressPageImage(req.file.buffer, dest);
    fs.writeFileSync(dest, buffer);
    res.json({ ok: true, path: relativePath, fix: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

router.post("/fix-commit", requireUploader, express.json(), async (req, res) => {
  const fix = loadFixToken(req.body?.token, req.session.user.id);
  if (!fix) return res.status(400).json({ error: "A javítás lejárt vagy érvénytelen — indítsd újra a feltöltést" });
  // Az R2-migráció közben ne cseréljünk (az helyben töröl és R2-re ír) — a háttér-sor ilyenkor magától vár
  // 12-13: background — a szerver sorba teszi és maga végzi el; a feltöltő bezárhatja a lapot
  if (req.body?.background) {
    const actor = { user: { id: req.session.user.id, username: req.session.user.username, role: req.session.user.role }, uploaderRoot: req.uploaderRoot };
    markQueued(fix, actor);
    enqueueFix(req.body.token, actor);
    return res.status(202).json({ queued: true, ahead: fixQueue.length - 1 });
  }
  if (fs.existsSync(R2_MIGRATE_LOCK)) {
    return res.status(423).json({ error: "Éppen fut az R2-áthelyezés, a csere pár perc múlva megy", retry: true });
  }
  try {
    const out = await runFixCommit(fix, { session: { user: req.session.user }, uploaderRoot: req.uploaderRoot });
    res.json(out);
  } catch (err) {
    console.error("[javítás] csere hiba:", err);
    res.status(err.status || 500).json({ error: err.message || "Hiba a csere közben" });
  }
});

/* A csere maga — a kérésből (azonnali) és a háttér-sorból is ezt hívjuk. `areq`: { session: { user }, uploaderRoot } */
async function runFixCommit(fix, areq) {
  const result = await commitFix(fix, { checkAccess: t => canFixChapter(areq, t) });
  console.log(`[javítás] ${areq.session.user.username}: ${result.title} / ${result.chapter} — ${result.pages} kép (régi: ${result.oldPages}, törölve: ${result.removed}), mentés: ${result.backup}`);
  logAdminAction(areq, {
    action: "chapter_fix_replace", targetType: "chapter", targetId: result.chapterId,
    targetTitle: `${result.title} / ${result.chapter}`,
    details: { mode: result.mode, library: result.library, pages: result.pages, oldPages: result.oldPages, replaced: result.replaced,
               added: result.added, removed: result.removed, backup: result.backup },
  });
  let tickets = null;
  try {
    tickets = await closeTicketsAfterReplace({ chapterId: result.chapterId, mode: result.mode, pageNums: result.pageNums,
      actorId: areq.session.user.id, actorName: areq.session.user.username });
    if (tickets.images || tickets.chapters) console.log(`[javítás] lezárt hibajegyek: ${tickets.images} kép, ${tickets.chapters} fejezet, értesítve ${tickets.notified}`);
  } catch (e) { console.error("[javítás] hibajegy-lezárás hiba:", e.message); }
  return { ok: true, ...result, closedTickets: tickets ? tickets.images + tickets.chapters : 0 };
}

/* ── 12-13: háttér-sor — egyszerre egy csere, sorban; R2-áthelyezés alatt vár. Felhasználónként összesít,
   és amikor az ő cseréi elfogytak a sorból, egy értesítést kap (hány rész kész, melyik nem sikerült). ── */
const fixQueue = [];             // [{ token, actor }]
const fixTally = new Map();      // userId → { ok, closed, failed: [] }
let fixWorking = false;
function enqueueFix(token, actor) {
  if (fixQueue.some(j => j.token === token)) return;
  fixQueue.push({ token, actor });
  if (!fixWorking) runFixQueue();
}
export function fixQueueStatus(userId) {
  const mine = fixQueue.filter(j => j.actor.user.id === userId).length, t = fixTally.get(userId);
  return { pending: mine, done: t?.ok || 0, failed: t?.failed.length || 0, working: fixWorking };
}
async function runFixQueue() {
  fixWorking = true;
  try {
    while (fixQueue.length) {
      if (fs.existsSync(R2_MIGRATE_LOCK)) { await new Promise(r => setTimeout(r, 30e3)); continue; }
      const job = fixQueue[0], uid = job.actor.user.id;
      const t = fixTally.get(uid) || { ok: 0, closed: 0, failed: [] }; fixTally.set(uid, t);
      const fix = loadFixToken(job.token, uid);
      try {
        if (!fix) throw new Error("a feltöltött képek lejártak (24 óra) vagy hiányoznak");
        const out = await runFixCommit(fix, { session: { user: job.actor.user }, uploaderRoot: job.actor.uploaderRoot });
        t.ok++; t.closed += out.closedTickets || 0;
      } catch (err) {
        console.error(`[javítás] háttér-csere hiba (${job.actor.user.username}):`, err.message);
        t.failed.push(`${fix ? `${fix.mangaFolder} / ${fix.chapterFolder}` : job.token.slice(0, 8)}: ${err.message}`);
        if (fix) unmarkQueued(fix);
      }
      fixQueue.shift();
      if (!fixQueue.some(j => j.actor.user.id === uid)) {   // ennek a feltöltőnek elfogytak a cserék → értesítés
        fixTally.delete(uid);
        const msg = `🛠️ A részek cseréje kész: ${t.ok} rész lecserélve${t.closed ? `, ${t.closed} hibajegy lezárva` : ""}.` +
          (t.failed.length ? ` ❌ ${t.failed.length} nem sikerült: ${t.failed.slice(0, 5).join("; ")}${t.failed.length > 5 ? " …" : ""}` : "");
        pool.query(`INSERT INTO notifications (user_id, type, message, link) VALUES ($1, 'upload', $2, '/uploader.html')`, [uid, msg.slice(0, 1000)])
          .catch(e => console.error("[javítás] értesítés hiba:", e.message));
        console.log(`[javítás] háttér-sor kész (${job.actor.user.username}): ${t.ok} ok, ${t.failed.length} hiba`);
      }
    }
  } finally { fixWorking = false; }
}
router.get("/fix-queue", requireUploader, (req, res) => res.json(fixQueueStatus(req.session.user.id)));
// újraindítás után a félbemaradt sor folytatódik
setTimeout(() => { for (const q of listQueued()) if (q.actor?.user?.id) enqueueFix(q.token, q.actor); }, 15e3).unref();

cleanupStaging();
setInterval(cleanupStaging, 3600e3).unref();

/* ── POST /api/uploader/check-series – új mappák előzetes ellenőrzése ─
   A kliens a feltöltés előtt kérdezi meg, hogy az új sorozat-mappák
   közül melyik mű van már fent (ugyanaz a szabály, mint az /upload-ban). */
router.post("/check-series", requireUploader, express.json(), async (req, res) => {
  const folders = Array.isArray(req.body?.folders) ? req.body.folders.slice(0, 50) : [];
  const results = [];
  for (const f of folders) {
    const blocked = await checkNewSeriesFolder(req, String(f), { isFolder: true });
    if (blocked) results.push(blocked);
  }
  res.json({ blocked: results });
});

/* ── POST /api/uploader/mkdir ───────────────────────────── */
router.post("/mkdir", requireUploader, express.json(), async (req, res) => {
  const uploaderRoot = req.uploaderRoot;
  let relativePath = req.body.path || "";

  if (!relativePath) return res.status(400).json({ error: "Hiányzó útvonal" });
  relativePath = await canonicalSeriesPath(req, relativePath);

  const segments = path.normalize(relativePath).split(/[\\/]/).filter(Boolean);
  const folderName = segments[segments.length - 1] || "";
  if (segments.length === 1 && CHAPTER_FOLDER_RE.test(folderName)) {
    return res.status(400).json({
      error: `"${folderName}" nevű mappa nem hozható létre a gyökérben — ez fejezet-mappának tűnik, egy manga/sorozat mappáján belül kell létrehozni.`,
    });
  }

  const fullPath = safeUserPath(uploaderRoot, relativePath);
  if (!fullPath) return res.status(400).json({ error: "Érvénytelen útvonal" });

  const blocked = await checkNewSeriesFolder(req, relativePath, { isFolder: true });
  if (blocked) return res.status(409).json(blocked);

  try {
    fs.mkdirSync(fullPath, { recursive: true });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ── Hibajegyek: feltöltés után rákérdezés, hogy a feltöltő javította-e
   a nyitott hibajegyeket (egyéni kép vagy teljes rész). A kliens a sikeresen
   feltöltött fájlok (manga-mappa, fejezet-mappa) párjait küldi, a szerver
   megkeresi az ezekhez tartozó, még nyitott hibajegyeket. ── */
router.post("/bugfix-check", requireUploader, express.json(), async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 1000) : [];
  if (!items.length) return res.json([]);

  const pairs = [...new Map(
    items.filter(i => i?.mangaFolder && i?.chapterFolder)
      .map(i => [`${i.mangaFolder}\n${i.chapterFolder}`, i])
  ).values()];

  const results = [];
  for (const { mangaFolder, chapterFolder } of pairs) {
    try {
      const { rows } = await pool.query(
        `SELECT br.id, br.image_file, br.image_index, br.type, br.description,
                m.slug AS manga_slug, m.title AS manga_title
         FROM bug_reports br
         JOIN manga m ON m.slug = br.manga_slug
         WHERE m.folder = $1 AND br.chapter = $2 AND br.is_closed = false
         ORDER BY br.image_index NULLS FIRST, br.id`,
        [mangaFolder, chapterFolder]
      );
      if (rows.length) {
        results.push({ mangaFolder, chapterFolder, mangaTitle: rows[0].manga_title, reports: rows });
      }
    } catch (err) {
      console.error("bugfix-check hiba:", err.message);
    }
  }

  res.json(results);
});

/* ── Kijelölt hibajegyek lezárása javítottként (feltöltő) ── */
router.post("/bugfix-close", requireUploader, express.json(), async (req, res) => {
  const ids = Array.isArray(req.body?.ids)
    ? [...new Set(req.body.ids.map(Number).filter(Number.isFinite))].slice(0, 1000)
    : [];
  if (!ids.length) return res.json({ closed: 0 });

  // Csak a saját (vagy fordítóként megjelölt) művek hibajegyei zárhatók le
  const scope = await manageScope(req.session.user);
  const { rows } = await pool.query(
    `UPDATE bug_reports
     SET is_closed = true, close_reason = $1, closed_without_fix = false,
         closed_at = NOW(), closed_by = $2
     WHERE id = ANY($3::int[]) AND is_closed = false
       AND ($4 OR manga_slug = ANY($5::text[]))
     RETURNING id, manga_slug, chapter, image_file`,
    ["Feltöltő javította (újrafeltöltés)", req.session.user.id, ids, scope.all, [...scope.slugs]]
  );

  // CF cache purge fejezetenkénti csoportosítással, hogy a javított kép
  // azonnal (ne csak a következő CF-lejáratnál) frissüljön az olvasóknál.
  const byChapter = new Map();
  for (const r of rows) {
    const key = `${r.manga_slug}\n${r.chapter}`;
    if (!byChapter.has(key)) byChapter.set(key, { mangaSlug: r.manga_slug, chapter: r.chapter, files: new Set() });
    if (r.image_file) byChapter.get(key).files.add(String(r.image_file).replace(/\?r2=1$/, ""));
  }
  for (const { mangaSlug, chapter, files } of byChapter.values()) {
    if (!files.size) continue;
    try {
      const { rows: libRows } = await pool.query(
        `SELECT l.name AS library_name, l.path AS library_path, m.folder AS manga_folder
         FROM manga m JOIN library l ON l.id = m.library_id
         WHERE m.slug = $1 LIMIT 1`,
        [mangaSlug]
      );
      if (libRows.length) {
        await purgeChapterImages({
          libraryName: libRows[0].library_name,
          libraryPath: libRows[0].library_path,
          mangaSlug, mangaFolder: libRows[0].manga_folder,
          chapterFolder: chapter,
          files: [...files],
        });
      }
    } catch (err) {
      console.warn("[bugfix-close] CF purge hiba:", err.message);
    }
  }

  res.json({ closed: rows.length });
});

/* ── GET /api/uploader/my-manga — saját feltöltött mangák listája ── */
router.get("/my-manga", requireUploader, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT slug, title, cover_url FROM manga
       WHERE $1 = ANY(uploaders) ORDER BY title`,
      [req.session.user.username]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: "DB error" });
  }
});

/* ── Manga adatlap szerkesztése — csak a saját (uploaders listában szereplő)
   mangákra, és csak cím/leírás/borító/műfaj/címke (nem státusz, AniList-link,
   uploaders-lista vagy törlés — azok admin-csak jogkörben maradnak). ── */
async function loadEditableManga(req, res, next) {
  const { slug } = req.params;
  try {
    const { rows } = await pool.query(
      `SELECT m.id, m.uploaders FROM manga m
       LEFT JOIN chapter c ON c.manga_id = m.id
       WHERE m.slug = $1
       GROUP BY m.id
       ORDER BY COUNT(DISTINCT c.id) DESC, m.id ASC
       LIMIT 1`,
      [slug]
    );
    if (!rows.length) return res.status(404).json({ error: "Nem található" });
    const manga = rows[0];
    const isOwner = (manga.uploaders || []).includes(req.session.user.username);
    if (req.session.user.role !== "admin" && !isOwner) {
      return res.status(403).json({ error: "Csak a saját feltöltött mangáid adatlapját szerkesztheted" });
    }
    req.editableMangaId = manga.id;
    next();
  } catch (err) {
    res.status(500).json({ error: "DB error" });
  }
}

router.get("/manga/:slug", requireUploader, loadEditableManga, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT m.title, m.description, m.cover_url,
              COALESCE(array_agg(DISTINCT g.name) FILTER (WHERE g.name IS NOT NULL), '{}') AS genres,
              COALESCE(array_agg(DISTINCT t.name) FILTER (WHERE t.name IS NOT NULL), '{}') AS tags
       FROM manga m
       LEFT JOIN manga_genre mg ON mg.manga_id = m.id
       LEFT JOIN genre g ON g.id = mg.genre_id
       LEFT JOIN manga_tag mt ON mt.manga_id = m.id
       LEFT JOIN tag t ON t.id = mt.tag_id
       WHERE m.id = $1
       GROUP BY m.id`,
      [req.editableMangaId]
    );
    res.json(rows[0] || null);
  } catch (err) {
    res.status(500).json({ error: "DB error" });
  }
});

router.post("/manga/:slug", requireUploader, loadEditableManga, express.json(), async (req, res) => {
  const { cover_url, description, title, genres, tags } = req.body;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const before = await snapshotMeta(client, req.editableMangaId);   // mezőzár + napló (2026-12-22)
    const saved = await updateMangaCore(client, req.editableMangaId, { cover_url, description, title, genres, tags });
    await recordMetaChanges(client, req.editableMangaId, before, await snapshotMeta(client, req.editableMangaId),
      { source: "kézi szerkesztés (feltöltő)", userId: req.session.user?.id, lockChanged: true });
    await client.query("COMMIT");
    res.json({ ok: true, cover_url: saved.cover_url || null });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    if (err instanceof CoverFetchError) return res.status(400).json({ error: err.message });
    console.error("UPLOADER MANGA EDIT ERROR:", err);
    res.status(500).json({ error: "DB error" });
  } finally {
    client.release();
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

router.post("/manga/:slug/cover", requireUploader, loadEditableManga, coverUpload.single("cover"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Nincs fájl" });
  let filePath;
  try {
    filePath = (await processUploadedCover(req.file, req.params.slug)).url; // WebP → R2
  } catch (err) {
    return res.status(400).json({ error: "A kép nem dolgozható fel (sérült vagy nem kép?)" });
  }
  try {
    await pool.query(`UPDATE manga SET cover_url = $1 WHERE id = $2`, [filePath, req.editableMangaId]);
    res.json({ ok: true, cover_url: filePath });
  } catch (err) {
    res.status(500).json({ error: "DB error" });
  }
});

export default router;
