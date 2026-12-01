/* ── Művek, részek, mappák törlése kukába + áthelyezés (2026-12-01) ──
   Törlés sorrendje (bármelyik lépés hibájánál minden visszaáll):
     1) az R2-képek másolata a kukába (manga/_kuka/<id>/…; a /manga/ útvonal kívülről tiltott), méret- és ETag-ellenőrzéssel;
     2) adatbázis-sorok mentése fájlba; 3) a helyi mappa átmozgatása a kukába;
     4) az R2-eredetik törlése — KIZÁRÓLAG az 1)-ben listázott és ellenőrzött kulcsok; 5) adatbázis-sorok törlése.
   14 napig visszaállítható (scripts/purge-content-trash.js ürít). Egyszerre egy művelet fut, és közben a
   migrate-to-r2.js zárját is tartjuk, hogy a kettő ne dolgozzon ugyanazokon a fájlokon. */
import fs from "fs";
import path from "path";
import zlib from "zlib";
import crypto from "crypto";
import { CopyObjectCommand, DeleteObjectsCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { pool } from "../db.js";
import { r2, BUCKET, localPathToR2Key } from "../r2.js";
import { purgeChapterImages } from "./cf-purge.js";
import { chapterNumberKey } from "./chapter-fix.js";
import { isScanRunning } from "./scan-runner.js";

export const TRASH_DAYS = 14;
const KAVITA = "/mnt/manga/Kavita";
const TRASH_DIR = process.env.CONTENT_TRASH_DIR || "/mnt/manga/_kuka"; // ugyanaz a kötet → a rename atomi
const TRASH_R2 = "manga/_kuka/";
const MIGRATE_LOCK = process.env.CONTENT_TRASH_LOCK || "/tmp/padlizsanfansub.r2migrate.lock";
const IMAGE_RE = /\.(jpe?g|png|webp|gif|avif)$/i;
const slugify = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const sleep = ms => new Promise(r => setTimeout(r, ms));
export const inside = (base, p) => p === base || p.startsWith(base + path.sep);

/* ── R2 ── */
async function listKeys(prefix) {
  const out = []; let token;
  do {
    const r = await r2.send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: prefix, ContinuationToken: token }));
    for (const o of r.Contents ?? []) out.push({ key: o.Key, size: o.Size, etag: o.ETag });
    token = r.NextContinuationToken;
  } while (token);
  return out;
}
async function parallel(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}
async function copyVerified(pairs, destPrefix, onProgress) {
  let done = 0;
  await parallel(pairs, 8, async p => {
    await r2.send(new CopyObjectCommand({ Bucket: BUCKET, Key: p.to, MetadataDirective: "COPY",
      CopySource: encodeURIComponent(BUCKET) + "/" + p.from.split("/").map(encodeURIComponent).join("/") }));
    onProgress?.(++done, pairs.length);
  });
  const have = new Map((await listKeys(destPrefix)).map(o => [o.key, o]));
  for (const p of pairs) {
    const o = have.get(p.to);
    if (!o || o.size !== p.size || o.etag !== p.etag) throw new Error(`A másolat ellenőrzése sikertelen: ${path.basename(p.to)}`);
  }
}
async function deleteKeys(keys) {
  for (let i = 0; i < keys.length; i += 1000) {
    const r = await r2.send(new DeleteObjectsCommand({ Bucket: BUCKET, Delete: { Objects: keys.slice(i, i + 1000).map(Key => ({ Key })) } }));
    if (r.Errors?.length) throw new Error(`R2-törlési hiba: ${r.Errors[0].Key} ${r.Errors[0].Message}`);
  }
}

/* ── Feladatok: egymás után, háttérben ── */
let chain = Promise.resolve();
const jobs = new Map();
let idleCheck = () => true;                       // a feltöltő R2-sora üres-e (routes/uploader.js adja meg)
export const registerIdleCheck = fn => { idleCheck = fn; };

async function withLock(fn) {
  for (let i = 0; ; i++) {
    if (!isScanRunning()) {
      try { fs.writeFileSync(MIGRATE_LOCK, String(process.pid), { flag: "wx" }); break; } catch (e) { if (e.code !== "EEXIST") throw e; }
    }
    if (i >= 600) throw fail(423, "Most scan vagy R2-áthelyezés fut. Próbáld újra pár perc múlva.");
    await sleep(1000);
  }
  try {
    for (let i = 0; i < 60 && !idleCheck(); i++) await sleep(1000);
    if (!idleCheck()) throw fail(423, "Épp feltöltés megy az R2-re. Próbáld újra pár perc múlva.");
    return await fn();
  } finally {
    try { if (fs.readFileSync(MIGRATE_LOCK, "utf8") === String(process.pid)) fs.unlinkSync(MIGRATE_LOCK); } catch {}
  }
}
export function runExclusive(fn) {
  const p = chain.then(() => withLock(fn));
  chain = p.catch(() => {});
  return p;
}
export function startJob(userId, fn) {
  const id = crypto.randomBytes(8).toString("hex");
  const job = { userId, state: "running", done: 0, total: 0, error: null, result: null };
  jobs.set(id, job);
  runExclusive(() => fn((done, total) => { job.done = done; job.total = total; }))
    .then(r => { job.state = "done"; job.result = r; }, e => {
      job.state = "error"; job.error = e.message;
      console.error("[kuka]", e.status ? e.message : e);
    })
    .finally(() => setTimeout(() => jobs.delete(id), 3600e3).unref());
  return id;
}
export function getJob(id, userId) {
  const j = jobs.get(id);
  return j && j.userId === userId ? { state: j.state, done: j.done, total: j.total, error: j.error, result: j.result } : null;
}

/* ── Adatbázis ── */
const CHAPTER_SQL = `SELECT c.id, c.folder, c.manga_id, c.library_id, m.title, m.slug, m.folder AS manga_folder, m.r2_migrated,
  l.path AS library_path, l.name AS library_name FROM chapter c JOIN manga m ON m.id = c.manga_id JOIN library l ON l.id = c.library_id`;
const owned = (c, base) => base === null || inside(base, path.resolve(c.library_path));   // base null = admin
const prefixOf = (...parts) => localPathToR2Key(parts.join("/").replace(/\/+/g, "/") + "/");
// A mű mappái egy könyvtárban: a nyilvántartott név + ugyanarra a slugra képződő helyi mappák (a scan is slug szerint köt)
function mangaDirs(libPath, slug, folder) {
  const names = new Set(folder ? [folder] : []);
  try { for (const e of fs.readdirSync(libPath, { withFileTypes: true })) if (e.isDirectory() && slugify(e.name) === slug) names.add(e.name); } catch {}
  return [...names].filter(n => n && n !== "." && n !== ".." && !n.includes("/"));
}
const safeFolder = f => { if (!f || f === "." || f === ".." || f.includes("/")) throw fail(400, "Érvénytelen mappanév"); return f; };

async function cascadeTables(db) {
  const { rows } = await db.query(`SELECT c.conrelid::regclass::text t, a.attname col FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = 'manga'::regclass AND c.conrelid <> 'chapter'::regclass`);
  return rows;
}
async function snapshot(db, chapterIds, mangaIds) {
  const grab = async (t, col, ids) => {
    const { rows: [r] } = await db.query(`SELECT json_agg(x)::text j FROM ${t} x WHERE x.${col} = ANY($1)`, [ids]);
    return r.j ? [{ t, rows: r.j }] : [];
  };
  const out = [];
  if (mangaIds.length) out.push(...await grab("manga", "id", mangaIds));
  if (chapterIds.length) out.push(...await grab("chapter", "id", chapterIds));
  if (mangaIds.length) for (const { t, col } of await cascadeTables(db)) out.push(...await grab(t, col, mangaIds));
  return out;
}

/* ── A közös törlés ──
   spec: { kind, title, prefixes[], keys[], locals[], chapterIds[], mangaIds[], purge[], details } */
async function trash(spec, actor, onProgress) {
  const id = crypto.randomBytes(8).toString("hex");
  const dir = path.join(TRASH_DIR, id), r2Base = `${TRASH_R2}${id}/`;
  const seen = new Map();
  for (const p of spec.prefixes || []) for (const o of await listKeys(p)) seen.set(o.key, o);
  for (const k of spec.keys || []) for (const o of await listKeys(k)) if (o.key === k) seen.set(k, o);
  const objects = [...seen.values()];
  if (objects.some(o => !o.key.startsWith("manga/kavita/"))) throw new Error("Váratlan R2-kulcs");
  const locals = [...new Set(spec.locals || [])].filter(p => fs.existsSync(p)).map((from, i) => ({ from, to: path.join(dir, "local", String(i)) }));
  const pairs = objects.map(o => ({ from: o.key, to: r2Base + o.key.slice("manga/kavita/".length), size: o.size, etag: o.etag }));
  fs.mkdirSync(path.join(dir, "local"), { recursive: true });

  const manifest = { pairs, locals, chapterIds: spec.chapterIds || [], mangaIds: spec.mangaIds || [], purge: spec.purge || [] };
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest));
  await pool.query(
    `INSERT INTO content_trash (id, user_id, username, kind, title, status, files, bytes, expires_at)
     VALUES ($1,$2,$3,$4,$5,'working',$6,$7, now() + interval '${TRASH_DAYS} days')`,
    [id, actor.id, actor.username, spec.kind, spec.title, pairs.length, pairs.reduce((n, p) => n + p.size, 0)]);

  const moved = [];
  let r2Touched = false;
  const db = await pool.connect();
  try {
    await copyVerified(pairs, r2Base, onProgress);
    await db.query("BEGIN");
    if (manifest.mangaIds.length) await db.query(`SELECT 1 FROM manga WHERE id = ANY($1) FOR UPDATE`, [manifest.mangaIds]);
    const { rows: lockedRows } = await db.query(`SELECT id FROM chapter WHERE id = ANY($1) FOR UPDATE`, [manifest.chapterIds]);
    if (lockedRows.length !== manifest.chapterIds.length) throw fail(409, "A rész időközben megváltozott, frissítsd az oldalt.");
    if (manifest.mangaIds.length) {
      const { rowCount } = await db.query(`SELECT 1 FROM chapter WHERE manga_id = ANY($1) AND id <> ALL($2) LIMIT 1`, [manifest.mangaIds, manifest.chapterIds]);
      if (rowCount) throw fail(409, "A műhöz időközben új rész került, frissítsd az oldalt.");
    }
    fs.writeFileSync(path.join(dir, "db.json.gz"), zlib.gzipSync(JSON.stringify(await snapshot(db, manifest.chapterIds, manifest.mangaIds))));
    for (const l of locals) { fs.renameSync(l.from, l.to); moved.push(l); }
    r2Touched = true;
    await deleteKeys(pairs.map(p => p.from));
    if (manifest.chapterIds.length) await db.query(`DELETE FROM chapter WHERE id = ANY($1)`, [manifest.chapterIds]);
    if (manifest.mangaIds.length) await db.query(`DELETE FROM manga WHERE id = ANY($1)`, [manifest.mangaIds]);
    await db.query(
      `INSERT INTO admin_delete_log (admin_id, admin_username, target_type, target_id, target_title, details) VALUES ($1,$2,$3,$4,$5,$6)`,
      [actor.id, actor.username, spec.kind === "manga" ? "manga" : spec.kind === "path" ? "path" : "chapter",
        manifest.chapterIds[0] ?? manifest.mangaIds[0] ?? null, spec.title,
        JSON.stringify({ ...spec.details, trashId: id, r2Files: pairs.length, chapters: manifest.chapterIds.length })]);
    await db.query(`UPDATE content_trash SET status = 'trashed' WHERE id = $1`, [id]);
    await db.query("COMMIT");
  } catch (err) {
    await db.query("ROLLBACK").catch(() => {});
    // Ha a COMMIT válasza veszett el, de valójában megtörtént, nem szabad visszapakolni a fájlokat
    const { rows } = await pool.query(`SELECT status FROM content_trash WHERE id = $1`, [id]).catch(() => ({ rows: [] }));
    if (rows[0]?.status !== "trashed") {
      const undoErr = await undo({ id, r2Base, pairs, moved, r2Touched }).then(() => null, e => e);
      if (undoErr) {
        console.error(`[kuka] ${id}: a visszaállítás is hibázott, a másolat megmarad:`, undoErr);
        await pool.query(`UPDATE content_trash SET status = 'failed', expires_at = 'infinity' WHERE id = $1`, [id]).catch(() => {});
        throw new Error(`A törlés hibázott, és a visszaállítás sem sikerült. A másolat megvan (${id}), szólj Ascyrának.`);
      }
      throw err;
    }
  } finally { db.release(); }

  for (const p of manifest.purge) purgeChapterImages({ ...p, files: filesOf(pairs, p) }).catch(() => {});
  console.log(`[kuka] ${actor.username} törölte: ${spec.title} (${id}, ${pairs.length} kép)`);
  return { id, title: spec.title, files: pairs.length };
}
const filesOf = (pairs, p) => {
  const pre = prefixOf(p.libraryPath, p.mangaFolder, p.chapterFolder);
  return pairs.filter(x => x.from.startsWith(pre) && IMAGE_RE.test(x.from)).map(x => x.from.slice(pre.length));
};
async function undo({ id, r2Base, pairs, moved, r2Touched }) {
  if (r2Touched && pairs.length) {
    // Csak azt másoljuk vissza, ami tényleg hiányzik; a helyére közben került fájlt nem írjuk felül
    const missing = [];
    await parallel(pairs, 8, async p => { if (!(await listKeys(p.from)).some(o => o.key === p.from)) missing.push(p); });
    await parallel(missing, 8, p => copyVerified([{ from: p.to, to: p.from, size: p.size, etag: p.etag }], p.from));
  }
  for (const l of [...moved].reverse()) { fs.mkdirSync(path.dirname(l.from), { recursive: true }); fs.renameSync(l.to, l.from); }
  await deleteKeys((await listKeys(r2Base)).map(o => o.key));
  fs.rmSync(path.join(TRASH_DIR, id), { recursive: true, force: true });
  await pool.query(`DELETE FROM content_trash WHERE id = $1`, [id]);
}

/* ── Törlések ── */
export async function deleteChapter(chapterId, base, actor, onProgress) {
  const { rows: [c] } = await pool.query(`${CHAPTER_SQL} WHERE c.id = $1`, [chapterId]);
  if (!c) throw fail(404, "A rész nem található");
  if (!owned(c, base)) throw fail(403, "Csak a saját feltöltésedet törölheted");
  safeFolder(c.folder); safeFolder(c.manga_folder);
  const dirs = mangaDirs(c.library_path, c.slug, c.manga_folder);
  return trash({
    kind: "chapter", title: `${c.title} – ${c.folder}`, chapterIds: [c.id],
    prefixes: dirs.map(d => prefixOf(c.library_path, d, c.folder)),
    locals: dirs.map(d => path.join(c.library_path, d, c.folder)),
    purge: [{ libraryName: c.library_name, libraryPath: c.library_path, mangaSlug: c.slug, mangaFolder: c.manga_folder, chapterFolder: c.folder }],
    details: { mangaSlug: c.slug, mangaTitle: c.title, folder: c.folder },
  }, actor, onProgress);
}

/* Mű törlése: a feltöltő ÖSSZES saját része; a mű sora csak akkor, ha más feltöltőnek nincs benne része. */
export async function deleteManga(mangaId, base, actor, onProgress) {
  const { rows: [m] } = await pool.query(`SELECT id, slug, title FROM manga WHERE id = $1`, [mangaId]);
  if (!m) throw fail(404, "A mű nem található");
  const { rows: same } = await pool.query(
    `SELECT m.id, m.folder, l.path AS library_path, l.name AS library_name FROM manga m LEFT JOIN library l ON l.id = m.library_id WHERE m.slug = $1`, [m.slug]);
  const { rows: chapters } = await pool.query(`${CHAPTER_SQL} WHERE m.slug = $1`, [m.slug]);
  const mine = chapters.filter(c => owned(c, base)), others = chapters.length - mine.length;
  const ownRow = same.some(s => s.library_path && owned(s, base));
  if (!mine.length && !(ownRow && !others)) throw fail(403, "Ebben a műben nincs saját feltöltésed");
  const places = new Map();                       // könyvtár → mappanevek
  const add = (lib, f) => { if (lib && f) { if (!places.has(lib)) places.set(lib, new Set()); places.get(lib).add(safeFolder(f)); } };
  for (const c of mine) add(c.library_path, c.manga_folder);
  for (const s of same) if (s.library_path && owned(s, base)) add(s.library_path, s.folder);
  for (const [lib, set] of places) for (const d of mangaDirs(lib, m.slug, null)) set.add(d);
  const prefixes = [], locals = [];
  for (const [lib, set] of places) for (const d of set) {
    const { rowCount } = await pool.query(
      `SELECT 1 FROM chapter c JOIN manga x ON x.id = c.manga_id JOIN library l ON l.id = c.library_id WHERE l.path = $1 AND x.folder = $2 AND x.slug <> $3 LIMIT 1`,
      [lib, d, m.slug]);
    if (rowCount) throw fail(409, `A „${d}” mappát másik mű is használja, szólj Ascyrának.`);
    prefixes.push(prefixOf(lib, d)); locals.push(path.join(lib, d));
  }
  return trash({
    kind: "manga", title: others ? `${m.title} (saját ${mine.length} rész)` : m.title,
    chapterIds: mine.map(c => c.id), mangaIds: others ? [] : same.map(s => s.id), prefixes, locals,
    purge: mine.map(c => ({ libraryName: c.library_name, libraryPath: c.library_path, mangaSlug: c.slug, mangaFolder: c.manga_folder, chapterFolder: c.folder })),
    details: { slug: m.slug, othersChapters: others },
  }, actor, onProgress);
}

/* A fájlböngésző kukája: mű- vagy részmappa → a fenti teljes törlés; más mappa/kép → fájlok helyben és az R2-n. */
export async function deletePath(full, base, actor, onProgress) {
  full = path.resolve(full);
  if (!inside(base, full) || full === base) throw fail(400, "A saját gyökérmappád nem törölhető");
  const { rows: libs } = await pool.query(`SELECT id, path FROM library ORDER BY length(path) DESC`);
  if (libs.some(l => inside(full, path.resolve(l.path)))) throw fail(400, "Könyvtár-mappa nem törölhető");
  const isDir = fs.statSync(full).isDirectory();
  const lib = libs.find(l => inside(path.resolve(l.path), full));
  if (lib && isDir) {
    const parts = path.relative(path.resolve(lib.path), full).split(path.sep);
    if (parts.length <= 2) {
      const { rows } = await pool.query(`SELECT c.id, c.manga_id, c.folder FROM chapter c JOIN manga m ON m.id = c.manga_id WHERE c.library_id = $1 AND m.slug = $2`, [lib.id, slugify(parts[0])]);
      if (parts.length === 1 && rows.length) return deleteManga(rows[0].manga_id, base, actor, onProgress);
      const ch = rows.find(r => r.folder === parts[1]);
      if (ch) return deleteChapter(ch.id, base, actor, onProgress);
    }
  }
  return trash({
    kind: "path", title: path.relative(base, full), locals: [full],
    prefixes: isDir ? [localPathToR2Key(full) + "/"] : [], keys: isDir ? [] : [localPathToR2Key(full)],
    details: { path: full },
  }, actor, onProgress);
}

/* ── Áthelyezés saját másik műbe ── */
export async function moveChapter(chapterId, targetMangaId, base, actor, onProgress) {
  const { rows: [c] } = await pool.query(`${CHAPTER_SQL} WHERE c.id = $1`, [chapterId]);
  if (!c) throw fail(404, "A rész nem található");
  if (!owned(c, base)) throw fail(403, "Csak a saját feltöltésedet helyezheted át");
  const { rows: [t] } = await pool.query(
    `SELECT m.*, l.path AS library_path FROM manga m LEFT JOIN library l ON l.id = m.library_id WHERE m.id = $1`, [targetMangaId]);
  if (!t) throw fail(404, "A célmű nem található");
  if (t.slug === c.slug) throw fail(400, "A rész már ebben a műben van");
  const { rows: tch } = await pool.query(`${CHAPTER_SQL} WHERE m.slug = $1`, [t.slug]);
  if (!tch.some(x => owned(x, base)) && !(t.library_path && owned(t, base))) throw fail(403, "A célműben nincs saját feltöltésed");
  const key = chapterNumberKey(c.folder);
  const clash = tch.find(x => x.folder === c.folder || (key && chapterNumberKey(x.folder) === key));
  if (clash) throw fail(409, `A célműben már van ilyen rész: ${clash.folder}`);
  if (t.r2_migrated !== c.r2_migrated) throw fail(409, "Az egyik mű képei még nem kerültek fel az R2-re. Próbáld újra egy óra múlva.");
  safeFolder(c.folder); safeFolder(c.manga_folder); safeFolder(t.folder);
  const from = prefixOf(c.library_path, c.manga_folder, c.folder), to = prefixOf(c.library_path, t.folder, c.folder);
  const lFrom = mangaDirs(c.library_path, c.slug, c.manga_folder).map(d => path.join(c.library_path, d, c.folder)).find(p => fs.existsSync(p));
  const lTo = path.join(c.library_path, t.folder, c.folder);
  if (fs.existsSync(lTo) || (await listKeys(to)).length) throw fail(409, "A célhelyen már vannak fájlok");
  const pairs = (await listKeys(from)).map(o => ({ from: o.key, to: to + o.key.slice(from.length), size: o.size, etag: o.etag }));
  if (!pairs.length && !lFrom) throw fail(409, "A résznek nincs képe");
  const db = await pool.connect();
  let moved = false, committed = false;
  try {
    await copyVerified(pairs, to, onProgress);
    if (lFrom) { fs.mkdirSync(path.dirname(lTo), { recursive: true }); fs.renameSync(lFrom, lTo); moved = true; }
    await db.query("BEGIN");
    const u = await db.query(`UPDATE chapter SET manga_id = $1, updated_at = now() WHERE id = $2 AND manga_id = $3`, [t.id, c.id, c.manga_id]);
    if (u.rowCount !== 1) throw fail(409, "A rész időközben megváltozott");
    await db.query(`INSERT INTO admin_action_log (admin_id, admin_username, action, target_type, target_id, target_title, details) VALUES ($1,$2,'chapter_move','chapter',$3,$4,$5)`,
      [actor.id, actor.username, c.id, `${c.title} – ${c.folder}`, JSON.stringify({ from: c.slug, to: t.slug, files: pairs.length })]);
    await db.query("COMMIT"); committed = true;
  } catch (err) {
    await db.query("ROLLBACK").catch(() => {});
    const { rows: [now] } = await pool.query(`SELECT manga_id FROM chapter WHERE id = $1`, [c.id]).catch(() => ({ rows: [{ manga_id: t.id }] }));
    if (now?.manga_id !== t.id) {
      if (moved) fs.renameSync(lTo, lFrom);
      await deleteKeys(pairs.map(p => p.to)).catch(() => {});
      throw err;
    }
    committed = true;
  } finally { db.release(); }
  // Az új helyen már minden megvan; a régi példány törlésének hibája nem bukás
  if (committed) await deleteKeys(pairs.map(p => p.from)).catch(e => console.error("[áthelyezés] régi példány törlése:", e.message));
  purgeChapterImages({ libraryName: c.library_name, libraryPath: c.library_path, mangaSlug: c.slug, mangaFolder: c.manga_folder, chapterFolder: c.folder,
    files: pairs.map(p => p.from.slice(from.length)) }).catch(() => {});
  console.log(`[áthelyezés] ${actor.username}: ${c.title} – ${c.folder} → ${t.title}`);
  return { title: `${c.folder} → ${t.title}`, files: pairs.length };
}

/* ── Saját tartalom + kuka ── */
export async function listOwnManga(base) {
  const { rows } = await pool.query(
    `SELECT m.id, m.slug, m.title, l.path AS library_path, count(c.id)::int n FROM manga m
       LEFT JOIN chapter c ON c.manga_id = m.id LEFT JOIN library l ON l.id = COALESCE(c.library_id, m.library_id)
      GROUP BY m.id, l.path ORDER BY m.title`);
  const out = new Map();
  for (const r of rows) {
    if (!r.library_path || !owned(r, base)) continue;
    if (!out.has(r.slug)) out.set(r.slug, { id: r.id, slug: r.slug, title: r.title, own: 0, others: 0 });
    out.get(r.slug).own += r.n;
  }
  for (const r of rows) if (r.library_path && !owned(r, base) && out.has(r.slug)) out.get(r.slug).others += r.n;
  return [...out.values()];
}
export async function listOwnChapters(mangaId, base) {
  const { rows } = await pool.query(
    `SELECT c.id, c.folder, c.scanned_at, c.unlocks_at, l.path AS library_path FROM chapter c JOIN manga m ON m.id = c.manga_id
       JOIN library l ON l.id = c.library_id WHERE m.slug = (SELECT slug FROM manga WHERE id = $1)`, [mangaId]);
  return rows.filter(c => owned(c, base)).map(({ library_path, ...c }) => c)
    .sort((a, b) => a.folder.localeCompare(b.folder, "hu", { numeric: true }));
}
export async function listTrash(userId) {
  const { rows } = await pool.query(
    `SELECT id, username, kind, title, files, bytes, created_at, expires_at FROM content_trash
      WHERE status = 'trashed' AND expires_at > now() AND ($1::int IS NULL OR user_id = $1) ORDER BY created_at DESC LIMIT 200`, [userId]);
  return rows;
}

/* Visszaállítás: userId null = admin (bárkiét). Meglévő fájlt vagy részt nem ír felül. */
export async function restoreTrash(id, userId, actor, onProgress) {
  const { rows: [t] } = await pool.query(
    `SELECT * FROM content_trash WHERE id = $1 AND status = 'trashed' AND expires_at > now() AND ($2::int IS NULL OR user_id = $2)`, [id, userId]);
  if (!t) throw fail(404, "Ez az elem már nincs a kukában");
  const dir = path.join(TRASH_DIR, t.id);
  const { pairs, locals, mangaIds } = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
  const tables = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, "db.json.gz"))));
  const rowsOf = n => JSON.parse(tables.find(x => x.t === n)?.rows || "[]");
  for (const l of locals) {
    if (!fs.existsSync(l.from)) continue;
    // a scan/migráció által hagyott üres mappa nem akadály
    try { fs.rmdirSync(l.from); } catch { throw fail(409, `A helyén már van: ${path.basename(l.from)}`); }
  }
  const prefixes = new Set(pairs.map(p => p.from.slice(0, p.from.lastIndexOf("/") + 1)));
  const want = new Set(pairs.map(p => p.from));
  for (const p of prefixes) if ((await listKeys(p)).some(o => want.has(o.key) || t.kind === "chapter")) throw fail(409, "A képek helyén már vannak fájlok (időközben újra feltöltötték?)");
  for (const m of rowsOf("manga")) {
    const { rowCount } = await pool.query(`SELECT 1 FROM manga WHERE slug = $1`, [m.slug]);
    if (rowCount) throw fail(409, "A mű időközben újra létrejött, szólj Ascyrának.");
  }
  for (const c of rowsOf("chapter")) {
    if (mangaIds.includes(c.manga_id)) continue;
    const { rows: [m] } = await pool.query(`SELECT EXISTS(SELECT 1 FROM manga WHERE id = $1) van, EXISTS(SELECT 1 FROM chapter WHERE manga_id = $1 AND folder = $2) foglalt`, [c.manga_id, c.folder]);
    if (!m.van) throw fail(409, "A rész műve már nincs meg. Előbb a művet állítsd vissza.");
    if (m.foglalt) throw fail(409, `A „${c.folder}” rész időközben újra felkerült`);
  }
  const back = pairs.map(p => ({ from: p.to, to: p.from, size: p.size, etag: p.etag }));
  const movedBack = [];
  const db = await pool.connect();
  try {
    let done = 0;
    for (const p of prefixes) {
      const part = back.filter(b => b.to.slice(0, b.to.lastIndexOf("/") + 1) === p);
      await copyVerified(part, p); done += part.length; onProgress?.(done, back.length);
    }
    for (const l of locals) { fs.mkdirSync(path.dirname(l.from), { recursive: true }); fs.renameSync(l.to, l.from); movedBack.push(l); }
    await db.query("BEGIN");
    for (const { t: name, rows } of tables) {
      if (!/^[a-z_]+$/.test(name)) throw new Error("Érvénytelen táblanév");
      await db.query(`INSERT INTO ${name} SELECT * FROM json_populate_recordset(null::${name}, $1::json)`, [rows]);
    }
    const u = await db.query(`UPDATE content_trash SET status = 'restored', restored_at = now(), restored_by = $2 WHERE id = $1 AND status = 'trashed'`, [id, actor.username]);
    if (u.rowCount !== 1) throw fail(409, "Ezt már visszaállították");
    await db.query("COMMIT");
  } catch (err) {
    await db.query("ROLLBACK").catch(() => {});
    const { rows: [s] } = await pool.query(`SELECT status FROM content_trash WHERE id = $1`, [id]).catch(() => ({ rows: [{ status: "restored" }] }));
    if (s?.status !== "restored") {
      for (const l of movedBack.reverse()) fs.renameSync(l.from, l.to);
      await deleteKeys(back.map(b => b.to)).catch(() => {});   // csak amit most másoltunk oda (előtte üres volt a hely)
      throw err;
    }
  } finally { db.release(); }
  // A kukás másolat a lejáratig megmarad (a purge-content-trash.js üríti)
  console.log(`[kuka] ${actor.username} visszaállította: ${t.title} (${id})`);
  return { title: t.title, files: pairs.length };
}

/* Lejárt elemek végleges ürítése — kizárólag a saját, azonosító szerinti kukamappából. */
export async function purgeExpired() {
  const { rows } = await pool.query(`SELECT id, title FROM content_trash WHERE status IN ('trashed','restored') AND expires_at < now()`);
  for (const t of rows) {
    if (!/^[a-f0-9]{16}$/.test(t.id)) continue;
    await deleteKeys((await listKeys(`${TRASH_R2}${t.id}/`)).map(o => o.key));
    fs.rmSync(path.join(TRASH_DIR, t.id), { recursive: true, force: true });
    await pool.query(`UPDATE content_trash SET status = 'purged' WHERE id = $1`, [t.id]);
    console.log(`[kuka] végleg ürítve: ${t.title} (${t.id})`);
  }
  // Félbemaradt (pl. újraindítás közben megszakadt) műveletek jelzése
  const { rows: stuck } = await pool.query(`SELECT id, title FROM content_trash WHERE status = 'failed' OR (status = 'working' AND created_at < now() - interval '2 hours')`);
  return stuck;
}
