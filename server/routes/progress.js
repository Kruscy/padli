import express from "express";
import { pool } from "../db.js";
import { requireLogin } from "../middleware/auth.js";
import { resolveAdultMode, ADULT_GENRE_EXISTS_SQL } from "../lib/age.js";
import fs from "fs";
import path from "path";

const router = express.Router();

// ✅ Chapter számok természetes rendezése
function parseChapterNumber(str) {
  const m = str.match(/\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : Infinity;
}

// A "legmagasabb olvasott fejezet" összehasonlításához: eltérően a fenti
// parseChapterNumber-től (ami +Infinity-t ad vissza szám nélküli
// fejezetnévre, hogy rendezéskor a lista végére kerüljön), itt -Infinity
// kell fallbacknek — különben egy szám nélküli fejezetnév mindig "a
// legmagasabbnak" tűnne, és tévesen felülírná a valódi legmagasabbat.
function chapterCompareValue(str) {
  const m = str.match(/\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : -Infinity;
}

/* ===== SAVE PROGRESS ===== */
router.post("/", async (req, res) => {
  const userId = req.session.user?.id;
  const { slug, chapter, page } = req.body;

  if (!userId) return res.status(401).json({ error: "Not logged in" });
  if (typeof slug !== "string" || !slug || typeof chapter !== "string" || !chapter) {
    return res.status(400).json({ error: "Hibás adatok" });
  }

  // Duplikált slug esetén (két manga-bejegyzés ugyanazzal a slug-gal)
  // azt a bejegyzést részesítjük előnyben, amelyiknél TÉNYLEGESEN
  // létezik ez a fejezet — így a progress a helyes oldalhoz kötődik.
  const manga = await pool.query(
    `SELECT m.id,
            EXISTS (SELECT 1 FROM chapter c WHERE c.manga_id = m.id AND c.folder = $2) AS has_chapter
     FROM manga m WHERE m.slug = $1
     ORDER BY has_chapter DESC`,
    [slug, chapter]
  );
  if (!manga.rows.length) return res.status(404).json({ error: "Manga not found" });

  const mangaId = manga.rows[0].id;

  // Lekérjük az előző fejezetet és a legmagasabb olvasott fejezetet
  const prev = await pool.query(
    `SELECT chapter, highest_chapter FROM reading_progress WHERE user_id = $1 AND manga_id = $2`,
    [userId, mangaId]
  );
  const prevChapter = prev.rows[0]?.chapter || null;
  const prevHighest = prev.rows[0]?.highest_chapter || null;

  // A legmagasabb olvasott fejezet csak nőhet — akkor is megőrzi, hogy a
  // user ténylegesen meddig jutott, ha most egy korábbi fejezetet nyit meg
  // (pl. újraolvasás, keresés miatt visszalapozás).
  const highestChapter = (!prevHighest || chapterCompareValue(chapter) > chapterCompareValue(prevHighest))
    ? chapter
    : prevHighest;

  await pool.query(
    `INSERT INTO reading_progress (user_id, manga_id, chapter, page, highest_chapter)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id, manga_id)
     DO UPDATE SET chapter = EXCLUDED.chapter, page = EXCLUDED.page,
                   highest_chapter = EXCLUDED.highest_chapter, updated_at = now()`,
    [userId, mangaId, chapter, page, highestChapter]
  );

  // Chapter read log - csak ha fejezet változott (vagy első olvasás)
  if (prevChapter !== chapter) {
    await pool.query(
      `INSERT INTO chapter_reads (user_id, manga_id, chapter)
       VALUES ($1, $2, $3)`,
      [userId, mangaId, chapter]
    ).catch(() => {}); // ha a tábla még nem létezik, nem dob hibát
  }

  res.json({ ok: true });
});

/* ===== OLVASOTTNAK JELÖLÖM IDÁIG (2026-12-22) =====
   A mű oldalán a rész előtti jelölőre kattintva: aki máshol kezdte a művet,
   egy kattintással beállíthatja, meddig jutott. Kifejezett kérés, ezért a
   legmagasabb olvasott részt is erre állítja (akár visszafelé is), az
   olvasásnaplóba (chapter_reads) viszont NEM ír — a statisztikát nem torzítja. */
router.post("/mark", async (req, res) => {
  const userId = req.session.user?.id;
  if (!userId) return res.status(401).json({ error: "Be kell jelentkezned" });
  const { slug, chapter } = req.body || {};
  if (typeof slug !== "string" || !slug || typeof chapter !== "string" || !chapter || chapter.length > 300)
    return res.status(400).json({ error: "Hibás adatok" });
  try {
    const { rows } = await pool.query(
      `SELECT m.id FROM manga m
        WHERE m.slug = $1 AND EXISTS (SELECT 1 FROM chapter c WHERE c.manga_id = m.id AND c.folder = $2)
        ORDER BY m.id LIMIT 1`, [slug, chapter]);
    if (!rows.length) return res.status(404).json({ error: "Nincs ilyen rész" });
    await pool.query(
      `INSERT INTO reading_progress (user_id, manga_id, chapter, page, highest_chapter)
       VALUES ($1, $2, $3, 1, $3)
       ON CONFLICT (user_id, manga_id)
       DO UPDATE SET chapter = EXCLUDED.chapter, page = 1, highest_chapter = EXCLUDED.highest_chapter, updated_at = now()`,
      [userId, rows[0].id, chapter]);
    res.json({ ok: true, chapter, highest_chapter: chapter });
  } catch (err) {
    console.error("[progress] mark:", err.message);
    res.status(500).json({ error: "Szerver hiba" });
  }
});

/* ===== now reading ===== */
router.get("/recent-reading", async (req, res) => {
  try {
    if (!req.session?.user) return res.json([]);

    const userId = req.session.user.id;
    const adultMode = await resolveAdultMode(pool, req);

    // Progress + az összes fejezet DB-ből egy lekérdezésben
    const { rows } = await pool.query(`
      SELECT
        rp.chapter,
        rp.page,
        rp.highest_chapter,
        rp.updated_at,
        m.slug AS manga_slug,
        m.title,
        m.cover_url,
        l.name AS library_name,
        ARRAY(
          SELECT c.folder FROM chapter c
          WHERE c.manga_id = m.id
        ) AS chapters
      FROM reading_progress rp
      INNER JOIN manga m ON m.id = rp.manga_id
      LEFT JOIN chapter pc ON pc.manga_id = m.id AND pc.folder = rp.chapter
      LEFT JOIN library l ON l.id = COALESCE(pc.library_id, m.library_id)
      WHERE rp.user_id = $1
        AND ${ADULT_GENRE_EXISTS_SQL} = $2
      ORDER BY rp.updated_at DESC
    `, [userId, adultMode]);

    if (!rows.length) return res.json([]);

    const results = rows.map(p => {
      if (!p.chapters?.length) return null;

      // Természetes rendezés (számszerű)
      const folders = [...p.chapters].sort(
        (a, b) => parseChapterNumber(a) - parseChapterNumber(b)
      );

      // A "hol tart a user" mostantól a legmagasabb olvasott fejezet alapján
      // dől el, nem az utoljára megnyitott alapján — így egy visszalapozás
      // (újraolvasás, keresés) nem jelöli tévesen "van új rész"-nek azt, amit
      // a user valójában már régen olvasott, és nem viszi vissza egy korábbi
      // fejezethez "folytatásként".
      const referenceChapter = p.highest_chapter || p.chapter;

      const lastChapter = folders[folders.length - 1];
      if (referenceChapter === lastChapter) return null; // felzárkózott

      const currentIndex = folders.indexOf(referenceChapter);
      if (currentIndex === -1) return null;

      const hasNewChapter = currentIndex < folders.length - 1;
      const nextChapter = hasNewChapter ? folders[currentIndex + 1] : null;

      return {
        slug: p.manga_slug,
        title: p.title,
        cover_url: p.cover_url,
        library: p.library_name,
        chapter: p.chapter,
        highest_chapter: referenceChapter,
        page: p.page,
        updated_at: p.updated_at,
        lastChapter,
        hasNewChapter,
        nextChapter,
        totalChapters: folders.length,
        currentIndex,
      };
    }).filter(Boolean);

    // Prioritás rendezés: majdnem kész → legutóbb olvasott
    results.sort((a, b) => {
      const aAlmost = a.hasNewChapter && a.currentIndex === a.totalChapters - 2;
      const bAlmost = b.hasNewChapter && b.currentIndex === b.totalChapters - 2;
      if (aAlmost && !bAlmost) return -1;
      if (!aAlmost && bAlmost) return 1;
      return new Date(b.updated_at) - new Date(a.updated_at);
    });

    res.json(results);
  } catch (err) {
    console.error("[ERROR] Recent reading:", err);
    res.status(500).json({ error: "Server error" });
  }
});

/* ===== ÖSSZES PROGRESS EGY KÉRÉSBEN ===== */
// A listaoldalak (Összes manga, Olvasási lista, Statisztika) korábban
// mangánként külön GET /:slug kérést küldtek — az Összes manga oldal egy
// megnyitása így ~600 párhuzamos kérés volt. Ez a végpont a user összes
// állását egy lekérdezéssel adja vissza: { slug: { chapter, page, ... } }.
// Duplikált slug esetén (lásd lent) itt is a legutóbb frissített nyer.
// Az "_all" nem ütközhet manga-sluggal (a slugify aláhúzást nem hagy meg).
router.get("/_all", requireLogin, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT DISTINCT ON (m.slug) m.slug, rp.chapter, rp.page, rp.highest_chapter, rp.updated_at
       FROM reading_progress rp
       JOIN manga m ON m.id = rp.manga_id
       WHERE rp.user_id = $1
       ORDER BY m.slug, rp.updated_at DESC NULLS LAST`,
      [req.session.user.id]
    );
    const map = {};
    for (const { slug, ...p } of rows) map[slug] = p;
    res.json(map);
  } catch (err) {
    console.error("[progress] _all hiba:", err.message);
    res.status(500).json({ error: "Server error" });
  }
});

/* ===== LOAD PROGRESS ===== */
router.get("/:slug?", requireLogin, async (req, res) => {
  if (!req.session.user) return res.json(null);

  const slug = req.params.slug || req.query.slug;
  if (!slug) return res.json(null);
  const userId = req.session.user.id;

  // Duplikált slug esetén (két manga-bejegyzés ugyanazzal a slug-gal)
  // előfordulhat, hogy a felhasználónak mindkettő alatt van külön
  // reading_progress sora — ilyenkor a legutóbb frissítettet vesszük.
  const { rows } = await pool.query(
    `SELECT rp.chapter, rp.page, rp.highest_chapter, rp.updated_at
     FROM reading_progress rp
     JOIN manga m ON m.id = rp.manga_id
     WHERE rp.user_id = $1 AND m.slug = $2
     ORDER BY rp.updated_at DESC NULLS LAST
     LIMIT 1`,
    [userId, slug]
  );

  res.json(rows[0] || null);
});

/* ===== DELETE PROGRESS ===== */
router.delete("/:slug", requireLogin, async (req, res) => {
  const userId = req.session.user?.id;
  const { slug } = req.params;

  try {
    // Duplikált slug esetén mindkét (vagy több) manga-bejegyzés alatti
    // progresszust töröljük, hogy a könyvjelző valóban eltűnjön.
    await pool.query(
      `DELETE FROM reading_progress WHERE user_id = $1
       AND manga_id IN (SELECT id FROM manga WHERE slug = $2)`,
      [userId, slug]
    );

    res.json({ ok: true });
  } catch (err) {
    console.error("DELETE PROGRESS ERROR:", err);
    res.status(500).json({ error: "Server error" });
  }
});

export default router;
