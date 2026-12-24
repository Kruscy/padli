/* ── Programjaink (Feltöltéseim → Programjaink fül, 2026-12-24) ──────
   Az általunk használt programok (letöltők, képösszefűzők, színező, fordítók) letöltése + használati útmutató.
   • GET  /api/programs                 – lista (feltöltési joggal: fordító / feltöltő / admin)
   • GET  /api/programs/:slug/download  – a program legújabb telepítője (vagy a külső oldala)
   • POST /api/programs                 – (admin) új program
   • PUT  /api/programs/:slug           – (admin) adatok, útmutató-lépések
   • POST /api/programs/:slug/file      – (admin) telepítő feltöltése (a Cloudflare 100 MB fölött nem engedi át:
                                           a nagyobbat kézzel a /srv/padli-programok/<slug>/ mappába kell tenni)
   • DELETE /api/programs/:slug         – (admin) program törlése (a fájlok maradnak)
   A mappában mindig a legújabb (módosítási idő szerinti) fájl a letölthető. ── */
import express from "express";
import fs from "fs";
import path from "path";
import multer from "multer";
import { pool } from "../db.js";
import { requireLogin } from "../middleware/auth.js";

const router = express.Router();
const DIR = process.env.PROGRAMS_DIR || "/srv/padli-programok";
const CATS = new Set(["letolto", "osszefuzo", "szinezo", "fordito"]);
const FILE_RE = /\.(exe|msi|zip|7z|rar)$/i;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;

const isAdmin = req => req.session?.user?.role === "admin";

/* ugyanaz a kör, mint a Feltöltőnél: admin / Uploader szint / feltöltési jog */
async function requireProgramAccess(req, res, next) {
  if (isAdmin(req)) return next();
  try {
    const { rows } = await pool.query(
      `SELECT ps.tier, u.can_upload FROM users u LEFT JOIN patreon_status ps ON ps.user_id = u.id WHERE u.id = $1 LIMIT 1`,
      [req.session.user.id]);
    const { tier, can_upload } = rows[0] || {};
    if (tier === "Admin" || tier === "Uploader" || can_upload) return next();
    return res.status(403).json({ error: "A programokat a fordítók és a feltöltők érhetik el." });
  } catch { return res.status(500).json({ error: "Jogosultság-ellenőrzési hiba" }); }
}
const adminOnly = (req, res, next) => isAdmin(req) ? next() : res.status(403).json({ error: "Csak admin." });

function latestFile(slug) {
  try {
    const d = path.join(DIR, slug);
    return fs.readdirSync(d).filter(f => FILE_RE.test(f) && !f.startsWith("."))
      .map(f => ({ name: f, stat: fs.statSync(path.join(d, f)) }))
      .filter(x => x.stat.isFile())
      .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs)[0] || null;
  } catch { return null; }
}

const view = (p, admin) => {
  const f = latestFile(p.slug);
  return {
    slug: p.slug, category: p.category, name: p.name, description: p.description, version: p.version,
    external_url: p.external_url, steps: p.steps || [], sort: p.sort,
    file: f ? { name: f.name, size: f.stat.size, date: f.stat.mtime } : null,
    downloadable: !!(f || p.external_url),
    ...(admin ? { downloads: p.downloads } : {}),
  };
};

router.get("/", requireLogin, requireProgramAccess, async (req, res) => {
  const { rows } = await pool.query(`SELECT * FROM programs ORDER BY category, sort, name`);
  res.json({ admin: isAdmin(req), programs: rows.map(p => view(p, isAdmin(req))) });
});

router.get("/:slug/download", requireLogin, requireProgramAccess, async (req, res) => {
  const { rows } = await pool.query(`SELECT * FROM programs WHERE slug = $1`, [req.params.slug]);
  const p = rows[0];
  if (!p) return res.status(404).send("Nincs ilyen program.");
  const f = latestFile(p.slug);
  if (!f && !p.external_url) return res.status(404).send("Ennek a programnak még nincs feltöltve a telepítője.");
  pool.query(`UPDATE programs SET downloads = downloads + 1 WHERE id = $1`, [p.id]).catch(() => {});
  if (!f) return res.redirect(p.external_url);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  res.download(path.join(DIR, p.slug, f.name), f.name);
});

/* ── admin ── */
function cleanProgram(b, partial = false) {
  const out = {};
  const str = (k, max) => { if (b[k] !== undefined) out[k] = String(b[k] ?? "").trim().slice(0, max); };
  str("name", 80); str("description", 600); str("version", 30);
  if (b.category !== undefined) { if (!CATS.has(b.category)) throw new Error("Ismeretlen kategória."); out.category = b.category; }
  if (b.external_url !== undefined) {
    const u = String(b.external_url || "").trim();
    if (u && !/^https:\/\/[^\s<>"]+$/i.test(u) && !/^\/api\/[a-z0-9/_-]+$/i.test(u)) throw new Error("A külső link https:// kezdetű legyen.");
    out.external_url = u || null;
  }
  if (b.sort !== undefined) out.sort = parseInt(b.sort, 10) || 0;
  if (b.steps !== undefined) {
    if (!Array.isArray(b.steps) || b.steps.length > 20) throw new Error("Legfeljebb 20 lépés lehet.");
    out.steps = JSON.stringify(b.steps.map(s => ({ t: String(s?.t || "").trim().slice(0, 80), d: String(s?.d || "").trim().slice(0, 600) })).filter(s => s.t || s.d));
  }
  if (!partial && !out.name) throw new Error("A név kötelező.");
  return out;
}

router.post("/", requireLogin, adminOnly, async (req, res) => {
  try {
    const slug = String(req.body?.slug || "").trim().toLowerCase();
    if (!SLUG_RE.test(slug)) return res.status(400).json({ error: "Az azonosító csak kisbetű, szám és kötőjel lehet (2–41 karakter)." });
    const p = cleanProgram(req.body || {});
    if (!p.category) return res.status(400).json({ error: "Válassz kategóriát." });
    const { rows } = await pool.query(
      `INSERT INTO programs (slug, category, name, description, version, external_url, steps, sort)
       VALUES ($1,$2,$3,$4,$5,$6,COALESCE($7::jsonb,'[]'),COALESCE($8,0)) ON CONFLICT (slug) DO NOTHING RETURNING *`,
      [slug, p.category, p.name, p.description || "", p.version || "", p.external_url ?? null, p.steps ?? null, p.sort ?? null]);
    if (!rows[0]) return res.status(409).json({ error: "Ilyen azonosítójú program már van." });
    res.json({ ok: true, program: view(rows[0], true) });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.put("/:slug", requireLogin, adminOnly, async (req, res) => {
  try {
    const p = cleanProgram(req.body || {}, true);
    const keys = Object.keys(p);
    if (!keys.length) return res.status(400).json({ error: "Nincs mit menteni." });
    const sets = keys.map((k, i) => `${k} = $${i + 2}${k === "steps" ? "::jsonb" : ""}`).join(", ");
    const { rows } = await pool.query(`UPDATE programs SET ${sets}, updated_at = now() WHERE slug = $1 RETURNING *`,
      [req.params.slug, ...keys.map(k => p[k])]);
    if (!rows[0]) return res.status(404).json({ error: "Nincs ilyen program." });
    res.json({ ok: true, program: view(rows[0], true) });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.delete("/:slug", requireLogin, adminOnly, async (req, res) => {
  const { rowCount } = await pool.query(`DELETE FROM programs WHERE slug = $1`, [req.params.slug]);
  res.json({ ok: rowCount > 0 });
});

const TMP = path.join(DIR, ".tmp");
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => { fs.mkdirSync(TMP, { recursive: true }); cb(null, TMP); },
    filename: (req, file, cb) => cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}.part`),
  }),
  limits: { fileSize: 2 * 1024 * 1024 * 1024, files: 1 },
});

router.post("/:slug/file", requireLogin, adminOnly, upload.single("file"), async (req, res) => {
  const tmp = req.file?.path;
  try {
    if (!req.file) return res.status(400).json({ error: "Nincs fájl." });
    const { rows } = await pool.query(`SELECT slug FROM programs WHERE slug = $1`, [req.params.slug]);
    if (!rows[0]) throw Object.assign(new Error("Nincs ilyen program."), { code: 404 });
    // a böngésző latin1-ként küldi a fájlnevet → UTF-8-ra; csak biztonságos karakterek
    const conv = Buffer.from(req.file.originalname, "latin1").toString("utf8");
    const orig = conv.includes("\uFFFD") ? req.file.originalname : conv;
    const name = path.basename(orig).normalize("NFD").replace(/[\u0300-\u036f]/g, "")   // ékezet nélkül: Összefűző → Osszefuzo
      .replace(/[^A-Za-z0-9._ -]+/g, "_").replace(/\s+/g, "-").slice(0, 120);
    if (!FILE_RE.test(name)) throw new Error("Csak .exe, .msi, .zip, .7z vagy .rar tölthető fel.");
    const d = path.join(DIR, rows[0].slug);
    fs.mkdirSync(d, { recursive: true });
    // a régi telepítők a .regi mappába (nem törlünk véglegesen)
    for (const f of fs.readdirSync(d)) if (FILE_RE.test(f)) { fs.mkdirSync(path.join(d, ".regi"), { recursive: true }); fs.renameSync(path.join(d, f), path.join(d, ".regi", f)); }
    fs.renameSync(tmp, path.join(d, name));
    const version = String(req.body?.version || "").trim().slice(0, 30);
    await pool.query(`UPDATE programs SET updated_at = now()${version ? ", version = $2" : ""} WHERE slug = $1`, version ? [rows[0].slug, version] : [rows[0].slug]);
    res.json({ ok: true, file: { name, size: req.file.size } });
  } catch (e) {
    if (tmp) fs.rm(tmp, { force: true }, () => {});
    res.status(e.code === 404 ? 404 : 400).json({ error: e.message });
  }
});

export default router;
