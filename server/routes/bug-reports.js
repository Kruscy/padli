// server/routes/bug-reports.js
import express from "express";
import fsSync from "fs";
import pathSync from "path";
import { pool } from "../db.js";
import { nameOf } from "../lib/display-name.js";
import { r2, BUCKET, localPathToR2Key } from "../r2.js";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import multer from "multer";
import { applyBugFix } from "../lib/apply-bug-fix.js";
import { BUGFIX_STAGING_DIR, findChapter, isImageBuffer, isSafeName, resolveInside } from "../lib/safe-path.js";
import { manageScope, scopeAllows, requireManage, blockSelfAward } from "../lib/manga-manage.js";

/* Feltöltő a saját művének hibajegyeit kezelheti (2026-12-08) */
const reportSlug = async req => (await pool.query(`SELECT manga_slug FROM bug_reports WHERE id = $1`, [Number(req.params.id) || 0])).rows[0]?.manga_slug;
const fixSlug = async req => (await pool.query(`SELECT manga_slug FROM bug_fixes WHERE id = $1`, [Number(req.params.id) || 0])).rows[0]?.manga_slug;
const manageReport = requireManage(reportSlug);
const manageFix = requireManage(fixSlug);

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

const router = express.Router();

/* ── SEGÉD: kép URL feldolgozása ────────────────────────── */
// /api/image/SKYPRO/manga-slug/CH03/Fajlnev_0.jpg
function parseImageUrl(imageUrl) {
  try {
    const match = imageUrl.match(/\/api\/image\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/);
    if (!match) return null;
    const [, provider, mangaSlug, chapter, imageFile] = match;
    const decoded = decodeURIComponent(imageFile);
    // Kép index kinyerése a fájlnévből (_N.jpg végéből)
    const indexMatch = decoded.match(/_(\d+)\.[^.]+$/);
    const imageIndex = indexMatch ? parseInt(indexMatch[1], 10) : null;
    return { provider, mangaSlug, chapter, imageFile: decoded, imageIndex };
  } catch { return null; }
}

/* ── GET /api/bug-reports – admin lista ─────────────────── */
// Csoportosítva: manga → chapter → image
router.get("/", requireLogin, async (req, res) => {
  try {
    const { manga_slug, chapter, closed, type } = req.query;
    
    let query = `
      SELECT
        br.*,
        u.username,
        m.title as manga_title,
        cb.username as closed_by_name,
        m.uploaders as translator,
        (SELECT COUNT(*) FROM bug_report_comments WHERE bug_report_id = br.id) as comment_count,
        COALESCE((
          SELECT json_agg(json_build_object(
            'id', bf2.id,
            'fixed_image_url', bf2.fixed_image_url,
            'fixed_by', bf2.fixed_by,
            'fixed_by_name', bf2.fixed_by_name,
            'fixed_at', bf2.fixed_at,
            'is_applied', bf2.is_applied,
            'award_points', bf2.award_points,
            'likes', bf2.likes,
            'dislikes', bf2.dislikes
          ) ORDER BY bf2.created_at DESC)
          FROM bug_fixes bf2
          WHERE bf2.manga_slug = br.manga_slug
            AND bf2.chapter = br.chapter
            AND (
              (br.image_index IS NOT NULL AND bf2.image_index = br.image_index)
              OR (br.image_index IS NULL AND SPLIT_PART(bf2.image_file, '?', 1) = SPLIT_PART(br.image_file, '?', 1))
            )
        ), '[]') as fixes
      FROM bug_reports br
      LEFT JOIN users u ON u.id = br.user_id
      LEFT JOIN users cb ON cb.id = br.closed_by
      LEFT JOIN manga m ON m.slug = br.manga_slug
      WHERE 1=1
    `;
    
    const params = [];
    let paramCount = 0;

    if (manga_slug) {
      paramCount++;
      query += ` AND br.manga_slug = $${paramCount}`;
      params.push(manga_slug);
    }

    if (chapter) {
      paramCount++;
      query += ` AND br.chapter = $${paramCount}`;
      params.push(chapter);
    }

    if (closed !== undefined) {
      paramCount++;
      const isClosed = closed === 'true' || closed === true;
      query += ` AND br.is_closed = $${paramCount}`;
      params.push(isClosed);
    }

    if (type) {
      paramCount++;
      query += ` AND COALESCE(br.type, 'other') = $${paramCount}`;
      params.push(type);
    }

    query += ` ORDER BY br.created_at DESC`;

    const { rows } = await pool.query(query, params);
    const scope = await manageScope(req.session.user);
    res.json(rows.map(r => ({ ...r, can_manage: scopeAllows(scope, r.manga_slug), is_admin: scope.all })));

  } catch (err) {
    console.error("GET BUG REPORTS ERROR:", err);
    res.status(500).json({ error: "Server error" });
  }
});
/* ── GET /api/bug-reports/image – egy képhez tartozó jegyek */
router.get("/image", requireLogin, async (req, res) => {
  try {
    const { manga_slug, chapter, image_index } = req.query;
    const { rows } = await pool.query(`
      SELECT br.*, u.username
      FROM bug_reports br
      LEFT JOIN users u ON u.id = br.user_id
      WHERE br.manga_slug = $1 AND br.chapter = $2 AND br.image_index = $3
      ORDER BY br.created_at DESC
    `, [manga_slug, chapter, parseInt(image_index)]);

    const fix = await pool.query(`
      SELECT bf.*, u.username as fixer_name,
        COALESCE(
          (SELECT json_agg(json_build_object('user_id', v.user_id, 'vote', v.vote))
           FROM bug_fix_votes v WHERE v.fix_id = bf.id), '[]'
        ) as votes
      FROM bug_fixes bf
      LEFT JOIN users u ON u.id = bf.fixed_by
      WHERE bf.manga_slug = $1 AND bf.chapter = $2 AND bf.image_index = $3
      ORDER BY bf.created_at DESC LIMIT 1
    `, [manga_slug, chapter, parseInt(image_index)]);

    res.json({ reports: rows, fix: fix.rows[0] || null });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── NOTIFICATIONS – specifikus route-ok ELŐBB, :id wildcard UTÁNA ── */
 
// GET összes
router.get("/notifications", requireLogin, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const { rows } = await pool.query(
      "SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50",
      [userId]
    );
    res.json(rows);
  } catch (err) {
    console.error("GET NOTIFICATIONS ERROR:", err);
    res.status(500).json({ error: "Server error" });
  }
});
 
// GET olvasatlan szám
router.get("/notifications/unread-count", requireLogin, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const { rows } = await pool.query(
      "SELECT COUNT(*) as count FROM notifications WHERE user_id = $1 AND is_read = false",
      [userId]
    );
    res.json({ count: parseInt(rows[0].count) });
  } catch (err) {
    console.error("GET UNREAD COUNT ERROR:", err);
    res.status(500).json({ error: "Server error" });
  }
});
 
// POST összes olvasottnak (ELŐBB mint /:id/mark-read)
router.post("/notifications/mark-all-read", requireLogin, async (req, res) => {
  try {
    const userId = req.session.user.id;
    await pool.query(
      "UPDATE notifications SET is_read = true WHERE user_id = $1 AND is_read = false",
      [userId]
    );
    res.json({ success: true });
  } catch (err) {
    console.error("MARK ALL READ ERROR:", err);
    res.status(500).json({ error: "Server error" });
  }
});
 
// DELETE összes (ELŐBB mint /:id)
router.delete("/notifications", requireLogin, async (req, res) => {
  try {
    const userId = req.session.user.id;
    await pool.query("DELETE FROM notifications WHERE user_id = $1", [userId]);
    res.json({ success: true });
  } catch (err) {
    console.error("DELETE ALL NOTIFICATIONS ERROR:", err);
    res.status(500).json({ error: "Server error" });
  }
});
 
// POST egy olvasottnak (wildcard – UTOLSÓ a POST-ok közül)
router.post("/notifications/:id/mark-read", requireLogin, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.session.user.id;
    await pool.query(
      "UPDATE notifications SET is_read = true WHERE id = $1 AND user_id = $2",
      [id, userId]
    );
    res.json({ success: true });
  } catch (err) {
    console.error("MARK READ ERROR:", err);
    res.status(500).json({ error: "Server error" });
  }
});
 
// DELETE egy értesítés (wildcard – UTOLSÓ a DELETE-ek közül)
router.delete("/notifications/:id", requireLogin, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.session.user.id;
    await pool.query(
      "DELETE FROM notifications WHERE id = $1 AND user_id = $2",
      [id, userId]
    );
    res.json({ success: true });
  } catch (err) {
    console.error("DELETE NOTIFICATION ERROR:", err);
    res.status(500).json({ error: "Server error" });
  }
});

/* ── GET /api/bug-reports/:id – egy hibajegy lekérése ───── */
router.get("/:id", requireLogin, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT br.*, u.username 
       FROM bug_reports br 
       LEFT JOIN users u ON u.id = br.user_id 
       WHERE br.id = $1`,
      [req.params.id]
    );
    
    if (rows.length === 0) {
      return res.status(404).json({ error: "Hibajegy nem található" });
    }
    
    res.json(rows[0]);
  } catch (err) {
    console.error("Get bug report error:", err);
    res.status(500).json({ error: err.message });
  }
});

/* ── POST /api/bug-reports – új hibajegy beküldése ─────── */
const VALID_REPORT_TYPES = ["english_remained", "wrong_chapter", "other"];

router.post("/", requireLogin, async (req, res) => {
  try {
    const { image_url, description, image_index: explicitIndex } = req.body;
    const type = VALID_REPORT_TYPES.includes(req.body?.type) ? req.body.type : "other";
    const userId   = req.session.user?.id;
    const username = req.session.user?.username;

    if (!image_url) {
      return res.status(400).json({ error: "image_url kötelező" });
    }
    if (type === "other" && !description?.trim()) {
      return res.status(400).json({ error: "Egyéb típusnál a leírás kötelező" });
    }

    const parsed = parseImageUrl(image_url);
    if (!parsed) {
      return res.status(400).json({ error: "Érvénytelen kép URL" });
    }

    const { provider, mangaSlug, chapter, imageFile } = parsed;
    // Frontend által küldött index prioritást élvez; fallback: URL-ből parsed
    const imageIndex = (explicitIndex !== undefined && explicitIndex !== null && !isNaN(parseInt(explicitIndex)))
      ? parseInt(explicitIndex)
      : parsed.imageIndex;

    // Deduplication: ha már van nyitott, AZONOS TÍPUSÚ hibajegy ugyanarra a
    // képre, növeljük a számlálót ahelyett, hogy duplikátumot hoznánk létre.
    const existing = await pool.query(`
      SELECT id FROM bug_reports
      WHERE manga_slug=$1 AND chapter=$2 AND (image_index=$3 OR (image_index IS NULL AND image_file=$4))
        AND is_closed=false AND COALESCE(type, 'other') = $5
      LIMIT 1
    `, [mangaSlug, chapter, imageIndex, imageFile, type]);

    if (existing.rows.length) {
      const existingId = existing.rows[0].id;
      await pool.query(
        `UPDATE bug_reports SET report_count = report_count + 1 WHERE id=$1`,
        [existingId]
      );
      // Az új bejelentő leírását kommentként mentjük el
      const description = req.body?.description;
      if (description?.trim()) {
        await pool.query(
          `INSERT INTO bug_report_comments (bug_report_id, user_id, comment) VALUES ($1, $2, $3)`,
          [existingId, req.session.user?.id || null, description.trim()]
        );
      }
      return res.status(201).json({ ...existing.rows[0], merged: true });
    }

    const { rows } = await pool.query(`
      INSERT INTO bug_reports
        (provider, manga_slug, chapter, image_file, image_index, image_url, user_id, username, description, type, report_count)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,1)
      RETURNING *
    `, [provider, mangaSlug, chapter, imageFile, imageIndex, image_url,
        userId || null, username || "Névtelen", description?.trim() || null, type]);

    res.status(201).json(rows[0]);
  } catch (err) {
    console.error("Bug report create error:", err);
    res.status(500).json({ error: err.message });
  }
});

/* ══════════════════════════════════════════════════════════
   ADMIN FUNKCIÓK - ÚJ!
   ══════════════════════════════════════════════════════════ */

/* ── POST /api/bug-reports/:id/close – lezárás (javítva/indokkal) ── */
router.post("/:id/close", manageReport, async (req, res) => {
  try {
    const { closed, close_reason, closed_without_fix } = req.body;
    const userId = req.session.user.id;
    const bugId = req.params.id;

    const { rows } = await pool.query(`
      UPDATE bug_reports
      SET is_closed = $1,
          close_reason = $2,
          closed_without_fix = $3,
          closed_at = CASE WHEN $1 THEN NOW() ELSE NULL END,
          closed_by = CASE WHEN $1 THEN $4 ELSE NULL END
      WHERE id = $5
      RETURNING *
    `, [
      closed !== undefined ? closed : true,
      close_reason || null,
      closed_without_fix || false,
      userId,
      bugId
    ]);

    if (rows.length === 0) {
      return res.status(404).json({ error: "Hibajegy nem található" });
    }

    // CF cache purge ha lezárás (nem újranyitás)
    if (closed !== false) {
      const r = rows[0];
      purgeImageCF(r.manga_slug, r.chapter, r.image_file).catch(() => {});
    }

    res.json({ success: true, bug_report: rows[0] });
  } catch (err) {
    console.error("Close bug report error:", err);
    res.status(500).json({ error: err.message });
  }
});

/* ── POST /api/bug-reports/:id/reopen – újranyitás ────── */
router.post("/:id/reopen", manageReport, async (req, res) => {
  try {
    const { rows } = await pool.query(`
      UPDATE bug_reports
      SET is_closed = FALSE,
          close_reason = NULL,
          closed_without_fix = FALSE,
          closed_at = NULL,
          closed_by = NULL
      WHERE id = $1
      RETURNING *
    `, [req.params.id]);
    
    if (rows.length === 0) {
      return res.status(404).json({ error: "Hibajegy nem található" });
    }
    
    res.json({ success: true, bug_report: rows[0] });
  } catch (err) {
    console.error("Reopen bug report error:", err);
    res.status(500).json({ error: err.message });
  }
});

/* ── DELETE /api/bug-reports/:id – törlés ────────────── */
router.delete("/:id", manageReport, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `DELETE FROM bug_reports WHERE id = $1 RETURNING id`,
      [req.params.id]
    );
    
    if (rows.length === 0) {
      return res.status(404).json({ error: "Hibajegy nem található" });
    }
    
    res.json({ success: true, deleted_id: parseInt(req.params.id) });
  } catch (err) {
    console.error("Delete bug report error:", err);
    res.status(500).json({ error: err.message });
  }
});

/* ══════════════════════════════════════════════════════════
   BUG FIXES - JAVÍTÁSOK
   ══════════════════════════════════════════════════════════ */

/* ── PATCH /api/bug-reports/:id/close – RÉGI lezárás (DEPRECATED) ── */
// MEGJEGYZÉS: Ez a régi toggle funkció - az új POST /close használata ajánlott
router.patch("/:id/close", requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query(`
      UPDATE bug_reports
      SET is_closed = NOT is_closed,
          closed_at = CASE WHEN NOT is_closed THEN NOW() ELSE NULL END,
          closed_by = CASE WHEN NOT is_closed THEN $1 ELSE NULL END
      WHERE id = $2 RETURNING *
    `, [req.session.user.id, req.params.id]);
    res.json(rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* (A korábbi POST /api/bug-reports/fix végpont — ami a kliens által
   megadott fixed_image_url / image_file útvonalat mentette ellenőrzés
   nélkül, és ezzel a jóváhagyáskor tetszőleges fájl felülírását/törlését
   tette lehetővé — megszűnt; a kliens a /fix/upload-ot használja.) */

/* ── POST /api/bug-reports/fix/:id/vote – szavazás ─────── */
router.post("/fix/:id/vote", requireLogin, async (req, res) => {
  try {
    const { vote } = req.body; // 1 vagy -1
    const userId = req.session.user.id;
    const fixId  = parseInt(req.params.id);

    if (vote !== 1 && vote !== -1) return res.status(400).json({ error: "vote: 1 vagy -1" });

    // Upsert szavazat
    await pool.query(`
      INSERT INTO bug_fix_votes (fix_id, user_id, vote)
      VALUES ($1, $2, $3)
      ON CONFLICT (fix_id, user_id)
      DO UPDATE SET vote = $3
    `, [fixId, userId, vote]);

    // Összeszámolás
    const { rows } = await pool.query(`
      UPDATE bug_fixes SET
        likes    = (SELECT COUNT(*) FROM bug_fix_votes WHERE fix_id=$1 AND vote=1),
        dislikes = (SELECT COUNT(*) FROM bug_fix_votes WHERE fix_id=$1 AND vote=-1)
      WHERE id = $1 RETURNING likes, dislikes
    `, [fixId]);

    res.json(rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── PATCH /api/bug-reports/fix/:id/award-points – pontrendszer toggle ── */
router.patch("/fix/:id/award-points", manageFix, async (req, res) => {
  try {
    const { award_points } = req.body;
    // Nem admin a saját javítására nem kapcsolhat be pontot
    const { rows } = await pool.query(
      `UPDATE bug_fixes SET award_points = $1 AND ($3 OR fixed_by IS DISTINCT FROM $4)
       WHERE id=$2 RETURNING id, award_points`,
      [award_points !== false, parseInt(req.params.id), !!req.manageScope?.all, req.session.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Nem található" });
    res.json({ ok: true, ...rows[0] });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── POST /api/bug-reports/fix/upload – javított kép feltöltése ── */
router.post("/fix/upload", requireLogin, upload.single("image"), async (req, res) => {
  try {
    const { manga_slug, chapter, image_index, provider } = req.body;
    const userId   = req.session.user.id;
    const username = req.session.user.username;

    if (!req.file) return res.status(400).json({ error: "Nincs fájl" });

    // A slug/fejezet a kliensből jön → csak létező fejezetre, a nevek
    // ellenőrzésével (különben "../" részekkel bárhová lehetett írni)
    const imgIdx = Number(image_index);
    if (!Number.isInteger(imgIdx) || imgIdx < 0) return res.status(400).json({ error: "Hibás képindex" });
    if (!(await findChapter(manga_slug, chapter))) return res.status(404).json({ error: "Fejezet nem található" });
    if (!(await isImageBuffer(req.file.buffer))) return res.status(400).json({ error: "A fájl nem kép" });

    // Az eredeti oldal fájlneve a képhez tartozó hibajegyből: ezt cseréli le
    // az applyBugFix. Korábban a staging-fájl neve ("0_65.jpg") került ide,
    // így jóváhagyáskor az eredeti oldal helyett egy új, plusz oldal jött létre.
    const { rows: reportRows } = await pool.query(
      `SELECT image_file FROM bug_reports
       WHERE manga_slug=$1 AND chapter=$2 AND image_index=$3 AND image_file IS NOT NULL
       ORDER BY is_closed, id DESC LIMIT 1`,
      [manga_slug, chapter, imgIdx]
    );
    const originalFile = reportRows[0]?.image_file.split("?")[0];
    if (!originalFile) return res.status(404).json({ error: "Ehhez a képhez nincs hibajegy" });
    if (!isSafeName(originalFile)) return res.status(400).json({ error: "Érvénytelen fájlnév" });

    // Mappa struktúra: uploads/bugs/javitott/manga_slug/chapter/
    const fs = fsSync;

    const dir = resolveInside(BUGFIX_STAGING_DIR, manga_slug, chapter);
    if (!dir) return res.status(400).json({ error: "Érvénytelen útvonal" });
    fs.mkdirSync(dir, { recursive: true });

    // Fájlnév: image_index_userId.jpg (egy user csak egyet tölthet fel képenként)
    const filename = `${imgIdx}_${userId}.jpg`;
    const filepath = pathSync.join(dir, filename);
    fs.writeFileSync(filepath, req.file.buffer);

    const fixedUrl = `/uploads/bugs/javitott/${manga_slug}/${chapter}/${filename}`;

    // DB mentés — ha már van javítása, frissítjük
    const providerVal = typeof provider === "string" && provider ? provider : "unknown";
    const { rows } = await pool.query(`
      INSERT INTO bug_fixes
        (provider, manga_slug, chapter, image_index, image_file, fixed_image_url,
         fixed_by, fixed_by_name, fixed_at, award_points)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW(),true)
      ON CONFLICT (manga_slug, chapter, image_index, fixed_by)
      DO UPDATE SET fixed_image_url = EXCLUDED.fixed_image_url,
                    image_file = EXCLUDED.image_file,
                    fixed_at = NOW()
      RETURNING *
    `, [providerVal, manga_slug, chapter, imgIdx, originalFile, fixedUrl, userId, username]);

    res.json({ ok: true, fix: rows[0], url: fixedUrl });
  } catch (err) {
    console.error("Fix upload error:", err);
    res.status(500).json({ error: err.message });
  }
});

/* ── POST /api/bug-reports/fix/:id/apply – admin alkalmazza ── */
router.post("/fix/:id/apply", manageFix, async (req, res) => {
  try {
    await blockSelfAward(req.manageScope, req.session.user.id, "id = $2", [Number(req.params.id)]);
    const result = await applyBugFix(req.params.id, req.session.user.id);
    res.json(result);
  } catch (err) {
    console.error("Fix apply error:", err);
    res.status(err.message?.includes("nem található") ? 404 : 500).json({ error: err.message });
  }
});

/* ── POST /api/bug-reports/fix/:id/correct – admin korrekció ── */
router.post("/fix/:id/correct", requireAdmin, upload.single("image"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Nincs fájl" });

    const { rows: fixRows } = await pool.query("SELECT * FROM bug_fixes WHERE id=$1", [req.params.id]);
    if (!fixRows.length) return res.status(404).json({ error: "Fix nem található" });
    const fix = fixRows[0];

    const { rows: reportRows } = await pool.query(
      `SELECT image_file FROM bug_reports WHERE manga_slug=$1 AND chapter=$2 AND image_index=$3 LIMIT 1`,
      [fix.manga_slug, fix.chapter, fix.image_index]
    );
    if (!reportRows.length) return res.status(404).json({ error: "Bug report nem található" });
    const originalFilename = String(reportRows[0].image_file || "").split("?")[0];
    // A bug_reports.image_file a bejelentő által küldött kép-URL-ből jön
    if (!isSafeName(originalFilename)) return res.status(400).json({ error: "Érvénytelen fájlnév" });
    if (!(await isImageBuffer(req.file.buffer))) return res.status(400).json({ error: "A fájl nem kép" });

    const { rows: pathRows } = await pool.query(
      `SELECT l.path AS library_path, m.folder AS manga_folder
       FROM manga m
       JOIN chapter c ON c.manga_id = m.id AND c.folder = $2
       JOIN library l ON l.id = c.library_id
       WHERE m.slug=$1 LIMIT 1`,
      [fix.manga_slug, fix.chapter]
    );
    if (!pathRows.length) return res.status(404).json({ error: "Manga nem található" });

    const { library_path, manga_folder } = pathRows[0];

    const fs = fsSync;
    const path = pathSync;

    const originalPath = resolveInside(library_path, manga_folder, fix.chapter, originalFilename);
    if (!originalPath) return res.status(400).json({ error: "Érvénytelen útvonal" });
    fs.mkdirSync(path.dirname(originalPath), { recursive: true });
    fs.writeFileSync(originalPath, req.file.buffer);

    // R2 feltöltés + updated_at
    try {
      const r2Key = localPathToR2Key(originalPath);
      const ct = /\.png$/i.test(originalFilename) ? "image/png" : "image/jpeg";
      await r2.send(new PutObjectCommand({ Bucket: BUCKET, Key: r2Key, Body: req.file.buffer, ContentType: ct }));
      await pool.query(
        `UPDATE chapter SET updated_at = NOW()
         WHERE folder = $1 AND manga_id = (SELECT id FROM manga WHERE slug = $2 LIMIT 1)`,
        [fix.chapter, fix.manga_slug]
      );
    } catch (r2Err) {
      console.error("[correct] R2 hiba:", r2Err.message);
    }

    await pool.query(`UPDATE bug_fixes SET fixed_at=NOW() WHERE id=$1`, [req.params.id]);

    purgeImageCF(fix.manga_slug, fix.chapter, originalFilename).catch(() => {});

    res.json({ ok: true });
  } catch (err) {
    console.error("Fix correct error:", err);
    res.status(500).json({ error: err.message });
  }
});

/* ══════════════════════════════════════════════════════════
   MIDDLEWARE
   ══════════════════════════════════════════════════════════ */

function requireLogin(req, res, next) {
  if (!req.session?.user) return res.status(401).json({ error: "Bejelentkezés szükséges" });
  next();
}

/* ── CF cache purge egy képre ───────────────────────────── */
async function purgeImageCF(mangaSlug, chapter, imageFile) {
  const CF_ZONE  = process.env.CF_ZONE_ID;
  const CF_TOKEN = process.env.CF_API_TOKEN;
  const CF_DOMAIN = process.env.CF_DOMAIN || "http://localhost:3000";
  if (!CF_ZONE || !CF_TOKEN) return;
  try {
    const { rows } = await pool.query(`
      SELECT l.name AS library_name
      FROM manga m
      JOIN chapter c ON c.manga_id = m.id AND c.folder = $2
      JOIN library l ON l.id = c.library_id
      WHERE m.slug = $1 LIMIT 1
    `, [mangaSlug, chapter]);
    if (!rows.length) return;
    const url = `${CF_DOMAIN}/api/image/${encodeURIComponent(rows[0].library_name)}/${encodeURIComponent(mangaSlug)}/${encodeURIComponent(chapter)}/${encodeURIComponent(imageFile)}`;
    await fetch(`https://api.cloudflare.com/client/v4/zones/${CF_ZONE}/purge_cache`, {
      method: "POST",
      headers: { "Authorization": `Bearer ${CF_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ files: [url] })
    });
  } catch (err) {
    console.warn("[CF purge hiba]", err.message);
  }
}

async function requireAdmin(req, res, next) {
  if (!req.session?.user) return res.status(403).json({ error: "Nincs jogosultság" });
  try {
    const { rows } = await pool.query(
      `SELECT ps.tier FROM patreon_status ps WHERE ps.user_id = $1 LIMIT 1`,
      [req.session.user.id]
    );
    if (!rows.length || rows[0].tier !== "Admin")
      return res.status(403).json({ error: "Nincs jogosultság" });
    next();
  } catch { return res.status(500).json({ error: "Auth hiba" }); }
}

router.get("/:id/comments", requireLogin, async (req, res) => {
  try {
    const { id } = req.params;

    const { rows } = await pool.query(`
      SELECT 
        c.id,
        c.comment,
        c.created_at,
        u.id as user_id,
        COALESCE(u.display_name, u.username) AS username,   -- 12-13: megjelenő név
        u.role
      FROM bug_report_comments c
      JOIN users u ON u.id = c.user_id
      WHERE c.bug_report_id = $1
      ORDER BY c.created_at ASC
    `, [id]);

    res.json(rows);

  } catch (err) {
    console.error("GET COMMENTS ERROR:", err);
    res.status(500).json({ error: "Server error" });
  }
});

/* ──────────────────────────────────────────────────────────
   POST /api/bug-reports/:id/comments - Komment hozzáadása
   ────────────────────────────────────────────────────────── */
router.post("/:id/comments", requireLogin, async (req, res) => {
  try {
    const { id } = req.params;
    const { comment } = req.body;
    const userId = req.session.user.id;

    if (!comment || !comment.trim()) {
      return res.status(400).json({ error: "Comment cannot be empty" });
    }

    // Komment létrehozása
    const { rows } = await pool.query(`
      INSERT INTO bug_report_comments (bug_report_id, user_id, comment)
      VALUES ($1, $2, $3)
      RETURNING *
    `, [id, userId, comment.trim()]);

    // Bug report tulajdonosának lekérése
    const bugReport = await pool.query(`
      SELECT user_id, manga_slug, chapter, image_index
      FROM bug_reports
      WHERE id = $1
    `, [id]);

    if (bugReport.rows.length > 0) {
      const reportUserId = bugReport.rows[0].user_id;
      const { manga_slug, chapter, image_index } = bugReport.rows[0];
      const commenterName = (await nameOf(userId)) || req.session.user.username;   /* 12-13 */
      const msg = `${commenterName} válaszolt a hibajegyre (${manga_slug} Ch${chapter} #${image_index})`;
      const link = `/bug-reports.html?id=${id}`;

      // Értesítés mindenki számára aki részt vett (report owner + összes kommentelő),
      // kivéve aki most kommentelt — és mindenkit csak egyszer
      await pool.query(`
        INSERT INTO notifications (user_id, type, message, link)
        SELECT DISTINCT u_id, $1, $2, $3
        FROM (
          SELECT user_id AS u_id FROM bug_reports WHERE id = $4
          UNION
          SELECT user_id AS u_id FROM bug_report_comments WHERE bug_report_id = $4
        ) participants
        WHERE u_id != $5
      `, ['bug_comment', msg, link, id, userId]);
    }

    // User adatok lekérése a válaszhoz
    const user = await pool.query(`
      SELECT id, COALESCE(display_name, username) AS username, role FROM users WHERE id = $1
    `, [userId]);

    res.json({
      ...rows[0],
      username: user.rows[0].username,
      role: user.rows[0].role
    });

  } catch (err) {
    console.error("POST COMMENT ERROR:", err);
    res.status(500).json({ error: "Server error" });
  }
});

/* ──────────────────────────────────────────────────────────
   POST /api/bug-reports/:id/close-with-reason - Lezárás indokkal
   ────────────────────────────────────────────────────────── */
router.post("/:id/close-with-reason", manageReport, async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    if (!reason || !reason.trim()) {
      return res.status(400).json({ error: "Reason required" });
    }

    // Lezárás indokkal (nem javítva)
    await pool.query(`
      UPDATE bug_reports
      SET 
        is_closed = true,
        closed_without_fix = true,
        close_reason = $1,
        closed_at = NOW(),
        closed_by = $2
      WHERE id = $3
    `, [reason.trim(), req.session.user.id, id]);

    // Bug report adatok lekérése értesítéshez + CF purge-hoz
    const bugData = await pool.query(`
      SELECT user_id, manga_slug, chapter, image_index, image_file
      FROM bug_reports
      WHERE id = $1
    `, [id]);

    if (bugData.rows.length > 0) {
      const { user_id, manga_slug, chapter, image_index, image_file } = bugData.rows[0];

      // Értesítés a bejelentőnek
      await pool.query(`
        INSERT INTO notifications (user_id, type, message, link)
        VALUES ($1, $2, $3, $4)
      `, [
        user_id,
        'bug_closed',
        `A hibajegyed lezárásra került: ${manga_slug} Ch${chapter} #${image_index}`,
        `/bug-reports.html?id=${id}`
      ]);

      // CF cache purge
      purgeImageCF(manga_slug, chapter, image_file).catch(() => {});
    }

    res.json({ success: true });

  } catch (err) {
    console.error("CLOSE WITH REASON ERROR:", err);
    res.status(500).json({ error: "Server error" });
  }
});

/* ──────────────────────────────────────────────────────────
   DELETE /api/bug-reports/:id/comments/:commentId - Komment törlése
   ────────────────────────────────────────────────────────── */
router.delete("/:id/comments/:commentId", requireLogin, async (req, res) => {
  try {
    const { commentId } = req.params;
    const userId = req.session.user.id;
    const isAdmin = req.session.user.role === "admin";

    // Csak saját komment vagy admin törölheti
    const result = await pool.query(`
      DELETE FROM bug_report_comments
      WHERE id = $1 
        AND (user_id = $2 OR $3 = true)
      RETURNING id
    `, [commentId, userId, isAdmin]);

    if (result.rows.length === 0) {
      return res.status(403).json({ error: "Unauthorized" });
    }

    res.json({ success: true });

  } catch (err) {
    console.error("DELETE COMMENT ERROR:", err);
    res.status(500).json({ error: "Server error" });
  }
});


export default router;
