import express from "express";
import fs from "fs";
import path from "path";
import { pool } from "../db.js";
import { requireLogin } from "../middleware/auth.js";
import { requireUserNoKey } from "../lib/flex-auth.js";
import { chapterRateOk, CHAPTER_RATE_MSG } from "../lib/chapter-rate.js";
import { getPresignedUrl, mangaImageToR2Key, objectExists, listFiles, localPathToR2Key, pipeFetchBody, r2Fetch } from "../r2.js";
import { isAdultVerified, resolveAdultMode, ADULT_GENRE_EXISTS_SQL } from "../lib/age.js";
import { denyReason, flagsFromRows, getChapterFlags } from "../lib/chapter-access.js";
import { createTtlCache } from "../lib/ttl-cache.js";
import { fillMissingAnilistRelated } from "../lib/manga-duplicates.js";
import { noteEmptyChapter } from "../lib/content-issues.js";
import { filterExcluded } from "../lib/tag-exclude.js";
import { canManageManga } from "../lib/manga-manage.js";

const router = express.Router();

// /image: fejezetenkénti útvonal- és jogosultsági adatok (lásd lent)
const imageChapterCache = createTtlCache({ ttlMs: 60 * 1000, maxEntries: 2000 });
// Kezdőlapi / lista-végpontok: minden oldalbetöltésnél a teljes mangatáblán
// aggregáltak; rövid ideig (a változás max. ennyi késéssel látszik) cache-eljük
const listCache = createTtlCache({ ttlMs: 60 * 1000, maxEntries: 20 });
/* ================= HELPERS ================= */

function extractPageNumber(filename) {
  const base = filename.replace(/\.[^.]+$/, "");
  const match = base.match(/(\d+)(?!.*\d)/);
  return match ? parseInt(match[1], 10) : null;
}

async function isAdultManga(slug) {
  const { rows } = await pool.query(`
    SELECT EXISTS (
      SELECT 1 FROM manga m
      JOIN manga_genre mg ON mg.manga_id = m.id
      JOIN genre g ON g.id = mg.genre_id
      WHERE m.slug = $1 AND g.name IN ('Hentai','Ecchi')
    ) AS is_adult
  `, [slug]);
  return rows[0]?.is_adult || false;
}
/* ================= MANGA LIST ================= */
router.get("/manga", requireLogin, async (req, res) => {
  try {
    // 18+ mód: ?adult=1 csak akkor enged felnőtt (Hentai/Ecchi) tartalmat,
    // ha a user igazoltan 18+ (birth_date alapján) — máskülönben csendben
    // visszaesik a normál (nem-felnőtt) listára. Alapból (adult mód nélkül)
    // a felnőtt tartalom teljesen ki van zárva a listából, nem csak
    // elrejtve a felületen.
    const adultMode = await resolveAdultMode(pool, req);

    const rows = await listCache.wrap(`manga|${adultMode}`, async () => (await pool.query(`
      SELECT m.title, m.slug, m.cover_url, COALESCE(m.alt_titles, '{}') AS alt_titles,
        COUNT(DISTINCT c.id)::int AS chapter_count
      FROM manga m
      LEFT JOIN chapter c ON c.manga_id = m.id
      WHERE ${ADULT_GENRE_EXISTS_SQL} = $1
      GROUP BY m.id
      ORDER BY m.title
    `, [adultMode])).rows);
    res.json(await filterExcluded(req, rows));   // kizárt műfajok/címkék (2026-12-22)
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "DB error" });
  }
});
router.get("/manga-list", requireLogin, async (_req, res) => {
  try {
    const rows = await listCache.wrap("manga-list", async () => (await pool.query(`
      SELECT
        m.slug,
    m.anilist_id,
    m.mal_id,
    m.mangadex_id,
        COALESCE(m.uploaders, '{}') AS uploaders,
        COALESCE(ARRAY_AGG(DISTINCT g.name) FILTER (WHERE g.name IS NOT NULL), '{}') AS genres,
        COALESCE(ARRAY_AGG(DISTINCT t.name) FILTER (WHERE t.name IS NOT NULL), '{}') AS tags
      FROM manga m
      LEFT JOIN manga_genre mg ON mg.manga_id = m.id
      LEFT JOIN genre g ON g.id = mg.genre_id
      LEFT JOIN manga_tag mt ON mt.manga_id = m.id
      LEFT JOIN tag t ON t.id = mt.tag_id
      GROUP BY m.id
    `)).rows);

    // slug → { genres, tags } map
    const result = {};
    rows.forEach(r => {
      result[r.slug] = {
        genres: r.genres,
        tags: r.tags,
        uploaders: r.uploaders,
        anilist_id: r.anilist_id,
        mal_id: r.mal_id,
        mangadex_id: r.mangadex_id
      };
    });

    res.json(result);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "DB error" });
  }
});
/* ================= MANGA METADATA ================= */
router.get("/manga/:slug", requireLogin, async (req, res) => {
  const { slug } = req.params;

  // Duplikált slug esetén (két manga-bejegyzés ugyanazzal a slug-gal)
  // determinisztikusan a több fejezettel rendelkezőt (a "teljesebb"
  // bejegyzést) részesítjük előnyben, hogy a metaadat ne "villogjon"
  // kérésenként a két duplikátum között.
  const { rows } = await pool.query(
    `SELECT
      m.title, m.slug, m.cover_url, m.description,
      m.status, m.average_score, m.total_chapters,
      m.uploaders, m.anilist_id, COALESCE(m.alt_titles, '{}') AS alt_titles,
      COALESCE(ARRAY_AGG(DISTINCT g.name) FILTER (WHERE g.name IS NOT NULL), '{}') AS genres,
      COALESCE(ARRAY_AGG(DISTINCT t.name) FILTER (WHERE t.name IS NOT NULL), '{}') AS tags,
      COUNT(DISTINCT c.id) AS chapter_count
     FROM manga m
     LEFT JOIN manga_genre mg ON mg.manga_id = m.id
     LEFT JOIN genre g ON g.id = mg.genre_id
     LEFT JOIN manga_tag mt ON mt.manga_id = m.id
     LEFT JOIN tag t ON t.id = mt.tag_id
     LEFT JOIN chapter c ON c.manga_id = m.id
     WHERE m.slug = $1
     GROUP BY m.id
     ORDER BY chapter_count DESC, m.id ASC`,
    [slug]
  );

  if (!rows.length) return res.status(404).end();
  delete rows[0].chapter_count;
  res.json(rows[0]);
});

/* ================= recommended ================= */
router.get("/manga/:slug/recommendations", requireLogin, async (req, res) => {
  const { slug } = req.params;
  fillMissingAnilistRelated();   // háttérben; a következő megnyitásra már él

  try {
    const { rows } = await pool.query(
      /* Nálunk fent lévő mű: azonos AniList-bejegyzés, vagy ugyanannak a műnek másik bejegyzése (regény ↔ manga,
         anilist_related), vagy – ha a mi művünknek nincs AniList-azonosítója – azonos cím/alternatív név.
         Csak fejezettel rendelkező mű számít, és maga a mű nem (2026-12-04). */
      `SELECT r.anilist_id, r.title, r.cover_url, lm.slug AS local_slug
       FROM recommendation r
       JOIN manga m ON m.slug = $1
       LEFT JOIN LATERAL (
         SELECT x.slug FROM manga x
         WHERE x.id <> m.id
           AND (x.anilist_id = r.anilist_id
                OR r.anilist_id = ANY(x.anilist_related)
                OR (x.anilist_id IS NULL AND r.title IS NOT NULL
                    AND (lower(x.title) = lower(r.title)
                         OR lower(r.title) IN (SELECT lower(a) FROM unnest(x.alt_titles) a))))
           AND EXISTS (SELECT 1 FROM chapter c WHERE c.manga_id = x.id)
         ORDER BY (x.anilist_id = r.anilist_id) DESC NULLS LAST, (SELECT count(*) FROM chapter c WHERE c.manga_id = x.id) DESC
         LIMIT 1) lm ON TRUE
       WHERE r.manga_id = m.id`,
      [slug]
    );
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "DB error" });
  }
});
/* ================= CHAPTER LIST ================= */

router.get("/chapters/:slug", requireLogin, async (req, res) => {
  try {
    const { slug } = req.params;
    const userId = req.session.user?.id;
    const userRole = req.session.user?.role;

    // ===== SZABAD-E? =====
    let isFree = true;
    try {
      if (userRole === "admin") {
        isFree = false;
      } else {
        const ps = await pool.query(
          `SELECT active FROM patreon_status WHERE user_id = $1 LIMIT 1`,
          [userId]
        );
        if (ps.rows.length && ps.rows[0].active === true) {
          isFree = false;
        }
      }
    } catch (patronErr) {
      console.error("Patreon check error:", patronErr);
      // hiba esetén marad isFree = true, de a lista megjelenik
    }

const { rows } = await pool.query(
  `SELECT c.folder, c.title, c.scanned_at, c.unlocks_at, c.display_name
   FROM chapter c
   JOIN manga m ON m.id = c.manga_id
   WHERE m.slug = $1
   ORDER BY
     -- a névben szereplő ELSŐ szám (2026-11-21: a régi minden számjegyet
     -- összefűzött: „001 - Episode 1” → 11, „CH135” → 135 → rossz sorrend)
     CAST(SPLIT_PART(SUBSTRING(c.folder FROM '[0-9]+(?:[.][0-9]+)?'), '.', 1) AS NUMERIC) NULLS LAST,
     CAST(COALESCE(NULLIF(SPLIT_PART(SUBSTRING(c.folder FROM '[0-9]+(?:[.][0-9]+)?'), '.', 2), ''), '0') AS NUMERIC),
     c.folder`,
  [slug]
);

// ===== MEGNYITÁSOK SZÁMA =====
// daily_stats: napi összesítő május 10. óta (a server/daily-stats.js tölti
// reggel 6-kor a tegnapi napra); chapter_reads: a nyers napló, 30 napig
// őrizzük. Összes megnyitás = a napi összesítők összege + a még nem
// összesített (utolsó összesített nap utáni) nyers sorok. Egyedi olvasó
// csak a nyers naplóból számolható pontosan → az elmúlt 30 napra.
// Csak bejelentkezett olvasók; egy megnyitás akkor számít, ha a user
// egy másik fejezetről lép erre (lásd routes/progress.js).
const viewStats = {};
try {
  const { rows: vs } = await pool.query(
    `WITH ids AS (SELECT id FROM manga WHERE slug = $1),
          last_day AS (SELECT COALESCE(MAX(stat_date), '1970-01-01')::date AS d FROM daily_stats),
          agg AS (SELECT chapter, SUM(read_count)::int n FROM daily_stats
                  WHERE manga_id IN (SELECT id FROM ids) GROUP BY chapter),
          raw AS (SELECT chapter,
                         COUNT(*) FILTER (WHERE read_at >= (SELECT d FROM last_day) + 1)::int n_new,
                         COUNT(DISTINCT user_id)::int readers30
                  FROM chapter_reads WHERE manga_id IN (SELECT id FROM ids) GROUP BY chapter)
     SELECT COALESCE(agg.chapter, raw.chapter) AS chapter,
            COALESCE(agg.n, 0) + COALESCE(raw.n_new, 0) AS views,
            COALESCE(raw.readers30, 0) AS readers30
     FROM agg FULL JOIN raw ON raw.chapter = agg.chapter`,
    [slug]
  );
  for (const v of vs) viewStats[v.chapter] = { views: v.views, readers30: v.readers30 };
} catch (statErr) {
  console.error("Chapter view stats error:", statErr.message); // a lista enélkül is megjelenik
}

const now = new Date();
const result = rows.map(ch => {
  const locked = isFree && ch.unlocks_at && new Date(ch.unlocks_at) > now;
  const vs = viewStats[ch.folder];
  return { ...ch, locked, views: vs?.views ?? 0, readers30: vs?.readers30 ?? 0 };
});

// ===== 18+ KORHATÁR ELLENŐRZÉS =====
let ageBlocked = false;
if (userRole !== "admin" && await isAdultManga(slug)) {
  const u = await pool.query(`SELECT birth_date FROM users WHERE id = $1`, [userId]);
  ageBlocked = !isAdultVerified(u.rows[0]?.birth_date);
}

// a fejezetek megjelenő nevét (pl. „S2 End”) a mű feltöltői és az adminok írhatják át (2026-12-24)
const canEditNames = await canManageManga(req.session.user, slug).catch(() => false);
res.json({ chapters: result, lockHours: parseInt(process.env.LOCK_HOURS || "24", 10), ageBlocked, canEditNames });

  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "DB error" });
  }
});
/* ================= FEJEZET MEGJELENŐ NEVE (2026-12-24) =================
   pl. „S2 End”, „S3 Start”. Üresre állítva is 'manual' marad → a MangaUpdates-automatika nem írja vissza. */
router.post("/chapter-name", requireLogin, async (req, res) => {
  const slug = String(req.body?.slug || ""), folder = String(req.body?.folder || "");
  const name = String(req.body?.name ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim();
  if (!slug || !folder) return res.status(400).json({ error: "Hiányzó adat." });
  if (name.length > 40) return res.status(400).json({ error: "Legfeljebb 40 karakter lehet." });
  if (!(await canManageManga(req.session.user, slug).catch(() => false))) return res.status(403).json({ error: "Csak a mű feltöltői és az adminok nevezhetik át." });
  const { rowCount } = await pool.query(
    `UPDATE chapter c SET display_name = NULLIF($3, ''), display_name_source = 'manual', display_name_by = $4, display_name_at = now()
       FROM manga m WHERE m.id = c.manga_id AND m.slug = $1 AND c.folder = $2`, [slug, folder, name, req.session.user.id]);
  if (!rowCount) return res.status(404).json({ error: "Nincs ilyen fejezet." });
  res.json({ ok: true, display_name: name || null });
});

/* ================= PAGE LIST ================= */
router.get("/pages/:slug/:chapter", requireLogin, async (req, res) => {
  const { slug, chapter } = req.params;
  // ===== 18+ KORHATÁR + ZÁROLÁS (Patreon) ELLENŐRZÉS =====
  // Közös döntés a képekkel (/image) és a PadliCrome-importtal
  // (lib/chapter-access.js). Hiba esetén zárva marad (korábban a
  // zárolás-ellenőrzés hibája átengedte a kérést).
  try {
    const reason = await denyReason(req.session.user, await getChapterFlags(slug, chapter));
    if (reason) return res.status(reason === "login" ? 401 : 403).json({ error: reason });
  } catch (accessErr) {
    console.error("Chapter access check error:", accessErr);
    return res.status(403).json({ error: "locked" });
  }
  // tömeges letöltés elleni korlát (15 perc alatt legfeljebb 60 különböző fejezet; 2026-12-24)
  if (!chapterRateOk(req.session.user, slug, chapter, { req, via: "web" })) return res.status(429).json({ error: "rate_limited", message: CHAPTER_RATE_MSG });

  // Duplikált slug esetén (két manga-bejegyzés ugyanazzal a slug-gal,
  // pl. két külön scan/uploader) LIMIT 1 nélkül lekérjük az ÖSSZES
  // egyező jelöltet, és azt használjuk, amelyiknél ténylegesen van fájl —
  // nem bízzuk a sorrendet a Postgres-re.
  const candidates = await pool.query(
    `
    SELECT
      l.path AS library_path,
      l.name AS library_name,
      m.folder AS manga_folder,
      m.r2_migrated
    FROM chapter c
    JOIN manga m ON m.id = c.manga_id
    JOIN library l ON l.id = c.library_id
    WHERE m.slug = $1 AND c.folder = $2
    `,
    [slug, chapter]
  );

  if (!candidates.rows.length) {
    return res.status(404).json({ error: "Chapter not found" });
  }

  async function tryLoadFiles({ library_path, manga_folder, r2_migrated }) {
    const dir = path.join(library_path, manga_folder, chapter);
    if (r2_migrated) {
      const prefix = localPathToR2Key(`${library_path}/${manga_folder}/${chapter}/`.replace(/\/+/g, "/"));
      let files = (await listFiles(prefix)).filter(f => /\.(jpg|jpeg|png|webp)$/i.test(f));
      // Fallback: ha R2-n még nincs fent (pl. friss feltöltés scan előtt), lokálisból
      if (files.length === 0 && fs.existsSync(dir)) {
        files = fs.readdirSync(dir).filter(f => /\.(jpg|jpeg|png|webp)$/i.test(f));
      }
      return files;
    }
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter(f => /\.(jpg|jpeg|png|webp)$/i.test(f));
  }

  try {
    let files = [];
    let chosen = candidates.rows[0];
    for (const candidate of candidates.rows) {
      const found = await tryLoadFiles(candidate);
      if (found.length) {
        files = found;
        chosen = candidate;
        break;
      }
    }
    const { library_name } = chosen;

    const pages = files
      .map(f => ({ f, n: extractPageNumber(f) }))
      .sort((a, b) => {
        if (a.n !== null && b.n !== null) return a.n - b.n;
        if (a.n !== null) return -1;
        if (b.n !== null) return 1;
        return a.f.localeCompare(b.f, undefined, { numeric: true });
      })
      .map(p => p.f);

    if (!pages.length) {
      noteEmptyChapter(slug, chapter);   // „Figyelmet igényel” lista (2026-12-22)
      return res.status(404).json({ error: "Pages not found" });
    }

    // Javított képek verziói — böngésző cache-bust
    const { rows: fixRows } = await pool.query(
      `SELECT image_file, EXTRACT(EPOCH FROM fixed_at)::bigint AS v
       FROM bug_fixes
       WHERE manga_slug = $1 AND chapter = $2 AND is_applied = true`,
      [slug, chapter]
    );
    const fixVersions = {};
    for (const r of fixRows) {
      if (r.image_file) fixVersions[r.image_file] = Number(r.v);
    }

    res.json({ pages, library: library_name, fixVersions });
  } catch (e) {
    console.error(e);
    res.status(404).json({ error: "Pages not found" });
  }
});

/* ================= IMAGE ================= */

// Csak képfájl szolgálható ki: a fejezetmappában lévő más fájl (pl. .html)
// saját originről kiszolgálva szkriptként futhatna
const SERVABLE_IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]);

router.get("/image/:library/:slug/:chapter/:file", requireUserNoKey, async (req, res) => {   // weboldal VAGY belépett app; fordítási kulccsal NEM (2026-11-15)
  const { library, slug, chapter, file } = req.params;
  if (!SERVABLE_IMAGE_EXTS.has(path.extname(file).toLowerCase())) return res.status(404).end();

  // A library.name szűrés a legtöbb esetben már egyértelművé teszi a
  // sort, de duplikált slug esetén (ha véletlenül ugyanabban a
  // könyvtárban is előfordulna) LIMIT 1 nélkül minden jelöltet
  // megnézünk, és azt választjuk, amelyiknél tényleg létezik a fájl.
  // Egy fejezet megnyitása 60+ képkérés ugyanarra a fejezetre: a fejezet
  // adatait rövid ideig memóriában tartjuk (korábban képenként DB-lekérdezés)
  const result = { rows: await imageChapterCache.wrap(`${library}\n${slug}\n${chapter}`, async () => (await pool.query(
    `
    SELECT
      l.path AS library_path,
      m.folder AS manga_folder,
      m.r2_migrated,
      c.unlocks_at,
      ${ADULT_GENRE_EXISTS_SQL} AS is_adult
    FROM chapter c
    JOIN manga m ON m.id = c.manga_id
    JOIN library l ON l.id = c.library_id
    WHERE l.name = $1 AND m.slug = $2 AND c.folder = $3
    `,
    [library, slug, chapter]
  )).rows) };

  if (!result.rows.length) return res.status(404).end();

  // Zárolt / 18+ fejezet képe csak jogosultnak (korábban bejelentkezés
  // nélkül is letölthető volt). A jogosultsághoz kötött választ a
  // Cloudflare nem tárolhatja (private), különben bárkinek kiadná.
  const flags = flagsFromRows(result.rows);
  const reason = await denyReason(req.anyUser, flags);
  if (reason) return res.status(reason === "login" ? 401 : 403).end();
  const cacheControl = (flags.locked || flags.adult) ? "private, max-age=3600" : "public, max-age=86400";

  let chosen = result.rows[0];
  if (result.rows.length > 1) {
    for (const candidate of result.rows) {
      const candidatePath = path.join(candidate.library_path, candidate.manga_folder, chapter, file);
      if (candidate.r2_migrated) {
        try {
          const key = mangaImageToR2Key(candidate.library_path, candidate.manga_folder, chapter, file);
          if (await objectExists(key)) { chosen = candidate; break; }
        } catch {}
      }
      if (fs.existsSync(candidatePath)) { chosen = candidate; break; }
    }
  }

  const { library_path, manga_folder, r2_migrated } = chosen;

  // Path traversal védelem
  const baseDir = path.resolve(path.join(library_path, manga_folder, chapter));
  const imgPath = path.resolve(path.join(baseDir, file));
  if (!imgPath.startsWith(baseDir + path.sep) && imgPath !== baseDir) return res.status(403).end();

  const R2_PUBLIC = process.env.R2_PUBLIC_URL;

  function serveLocal() {
    if (!fs.existsSync(imgPath)) return res.status(404).end();
    res.setHeader("Cache-Control", cacheControl);
    res.sendFile(imgPath);
  }

  async function proxyR2(r2Key) {
    // Hitelesített lekérés (nem a publikus címen) — a fejezetképek publikus
    // elérése letiltható, így a zárolt fejezetek nem tölthetők le közvetlenül
    // 20 mp a fejlécig, utána 2 perc a letöltésre (egy 10 MB-os oldal lassú
    // vonalon tovább tart 20 mp-nél); ha a látogató közben elnavigál, az
    // R2-letöltést is leállítjuk.
    const ctrl = new AbortController();
    let timer = setTimeout(() => ctrl.abort(), 20000);
    res.on("close", () => { clearTimeout(timer); ctrl.abort(); });
    let r2Res;
    try {
      r2Res = await r2Fetch(r2Key, { signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
    }
    timer = setTimeout(() => ctrl.abort(), 120000);
    if (!r2Res.ok) {
      // R2-ből nem jön → fallback lokális SSD-re (pl. új feltöltés még nem scannelt)
      serveLocal();
      return;
    }
    res.setHeader("Content-Type", r2Res.headers.get("content-type") || "image/jpeg");
    for (const h of ["content-length", "etag", "last-modified"]) {
      const v = r2Res.headers.get(h);
      if (v) res.setHeader(h, v);
    }
    res.setHeader("Cache-Control", cacheControl);
    pipeFetchBody(r2Res.body, res, r2Key);
  }

  // R2-migrated manga: proxy R2-ről, fallback lokálisra ha nincs fent még
  if (r2_migrated) {
    const r2Key = mangaImageToR2Key(library_path, manga_folder, chapter, file);
    return proxyR2(r2Key).catch(() => serveLocal());
  }

  // Nem migrált manga: elsőként a helyi fájl (ez sosem régebbi az R2-nél —
  // a javítások mindkét helyre íródnak). Korábban minden képnél előbb egy
  // R2 HEAD + R2 GET futott, akkor is, ha a fájl helyben megvolt.
  if (fs.existsSync(imgPath)) return serveLocal();

  // Helyben nincs (pl. a migráció már feltöltötte és törölte) → R2
  try {
    const r2Key = mangaImageToR2Key(library_path, manga_folder, chapter, file);
    return proxyR2(r2Key).catch(() => res.status(404).end());
  } catch (r2Err) {
    console.warn("R2 key error:", r2Err.message);
    return res.status(404).end();
  }
});

/* ================= NEXT / PREV ================= */

router.get("/chapter-nav/:slug/:chapter", requireLogin, async (req, res) => {
  const { slug, chapter } = req.params;

  const { rows } = await pool.query(
    `
    SELECT c.folder
    FROM chapter c
    JOIN manga m ON m.id = c.manga_id
    WHERE m.slug = $1
ORDER BY
  CAST(COALESCE(NULLIF(SPLIT_PART(REGEXP_REPLACE(c.folder, '[^0-9\.]', '', 'g'), '.', 1), ''), '0') AS INT),
  CAST(COALESCE(NULLIF(SPLIT_PART(REGEXP_REPLACE(c.folder, '[^0-9\.]', '', 'g'), '.', 2), ''), '0') AS INT)
    `,
    [slug]
  );

  const list = rows.map(r => r.folder);
  const idx = list.indexOf(chapter);

  res.json({
    prev: idx > 0 ? list[idx - 1] : null,
    next: idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null
  });
});


router.get("/featured", requireLogin, async (req, res) => {
  const adultMode = await resolveAdultMode(pool, req);
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

  // A napi kiválasztás egy napon belül ugyanaz → nem kell minden
  // kezdőlap-betöltésnél az összes leírást lekérni és újrakeverni
  // A napi keverés teljes listáját tároljuk, és a felhasználó kizárásai (2026-12-22) után vesszük az első 5-öt
  const cached = listCache.get(`featured|${today}|${adultMode}`);
  if (cached) return res.json((await filterExcluded(req, cached)).slice(0, 5));

  const { rows } = await pool.query(`
    SELECT title, slug, cover_url, description
    FROM manga m
    WHERE cover_url IS NOT NULL
      AND description IS NOT NULL
      AND ${ADULT_GENRE_EXISTS_SQL} = $1
  `, [adultMode]);

  // egyszerű seedelt random
  function seededRandom(seed) {
    let h = 0;
    for (let i = 0; i < seed.length; i++) {
      h = Math.imul(31, h) + seed.charCodeAt(i) | 0;
    }
    return () => {
      h = Math.imul(48271, h) % 0x7fffffff;
      return (h & 0xfffffff) / 0xfffffff;
    };
  }

  const rand = seededRandom(today);

  const shuffled = [...rows].sort(() => rand() - 0.5);

  listCache.set(`featured|${today}|${adultMode}`, shuffled);
  res.json((await filterExcluded(req, shuffled)).slice(0, 5));
});

export default router;
