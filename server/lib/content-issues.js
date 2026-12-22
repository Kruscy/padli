import { pool } from "../db.js";

/* „Figyelmet igényel” lista (2026-12-22, Kavita-ötlet alapján).
   Két forrás:
   1) eseményalapú: az olvasó egy részt képek nélkül talált (routes/manga.js
      /pages → noteEmptyChapter) — így derül ki percek alatt pl. a ’ vs ' mappahiba;
   2) számított (listázáskor, 10 perces gyorsítótárral): dupla részszám, kimaradt
      rész, szám nélküli név, rész nélküli mű, duplikált mű, hiányos adatlap.
   A content_issues tábla tárolja az eseményeket és a „Rendben / nem hiba” jelöléseket
   (resolved_at). Egy eseményalapú hiba újra előfordulva újra megnyílik. */

let ready = null;
export function ensureIssuesTable() {
  ready ??= pool.query(`
    CREATE TABLE IF NOT EXISTS content_issues (
      id          serial PRIMARY KEY,
      manga_slug  text NOT NULL,
      kind        text NOT NULL,
      key         text NOT NULL DEFAULT '',
      detail      text,
      hits        integer NOT NULL DEFAULT 1,
      first_seen  timestamptz NOT NULL DEFAULT now(),
      last_seen   timestamptz NOT NULL DEFAULT now(),
      resolved_at timestamptz,
      resolved_by integer REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE (manga_slug, kind, key)
    )`).catch(err => { ready = null; throw err; });
  return ready;
}

/* Az olvasó képek nélküli részt talált. Ugyanarra a részre óránként legfeljebb egyszer ír. */
const recentEmpty = new Map();
export function noteEmptyChapter(slug, chapter) {
  const k = `${slug}\u0000${chapter}`;
  const now = Date.now();
  if (now - (recentEmpty.get(k) || 0) < 3600_000) return;
  recentEmpty.set(k, now);
  if (recentEmpty.size > 5000) recentEmpty.clear();
  ensureIssuesTable().then(() => pool.query(
    `INSERT INTO content_issues (manga_slug, kind, key, detail)
     VALUES ($1, 'empty', $2, 'Az olvasó nem talált képet ebben a részben')
     ON CONFLICT (manga_slug, kind, key) DO UPDATE
       SET hits = content_issues.hits + 1, last_seen = now(),
           resolved_at = NULL, resolved_by = NULL`, [slug, chapter]))
    .catch(e => console.error("[figyelem] üres rész napló:", e.message));
}

const firstNum = s => { const m = String(s).match(/\d+(?:[.,]\d+)?/); return m ? parseFloat(m[0].replace(",", ".")) : null; };
const normTitle = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[’'`´]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

let cache = { at: 0, data: null };

async function computeIssues() {
  const { rows: mangas } = await pool.query(
    `SELECT m.id, m.slug, m.title, m.anilist_id, m.mal_id, m.mangadex_id, m.cover_url,
            COALESCE(length(trim(m.description)), 0) AS desc_len, m.library_id
       FROM manga m`);
  const { rows: chs } = await pool.query(`SELECT manga_id, folder FROM chapter`);
  const byManga = new Map();
  for (const c of chs) {
    if (!byManga.has(c.manga_id)) byManga.set(c.manga_id, []);
    byManga.get(c.manga_id).push(c.folder);
  }
  const out = [];
  const push = (slug, kind, key, detail) => out.push({ manga_slug: slug, kind, key: String(key), detail });

  // Duplikált mű: azonos normalizált cím vagy azonos AniList-azonosító több bejegyzésnél
  const byTitle = new Map(), byAni = new Map();
  for (const m of mangas) {
    const t = normTitle(m.title);
    if (t) (byTitle.get(t) || byTitle.set(t, []).get(t)).push(m);
    if (m.anilist_id) (byAni.get(m.anilist_id) || byAni.set(m.anilist_id, []).get(m.anilist_id)).push(m);
  }
  const dupSeen = new Set();
  for (const group of [...byTitle.values(), ...byAni.values()]) {
    const slugs = [...new Set(group.map(m => m.slug))];
    if (group.length < 2) continue;
    const key = group.map(m => m.id).sort((a, b) => a - b).join(",");
    if (dupSeen.has(key)) continue;
    dupSeen.add(key);
    for (const m of group)
      push(m.slug, "dup_series", key,
        slugs.length > 1 ? `Ugyanez a mű más néven is szerepel: ${slugs.filter(s => s !== m.slug).join(", ")}`
                         : `${group.length} külön bejegyzés ugyanezzel a névvel (más könyvtárban)`);
  }

  for (const m of mangas) {
    const folders = byManga.get(m.id) || [];
    if (!folders.length) { push(m.slug, "no_chapters", "", "A műnek egy része sincs (üres mappa vagy rossz mappanév?)"); }
    if (!m.anilist_id && !m.mal_id && !m.mangadex_id && m.desc_len < 20)
      push(m.slug, "no_meta", "", "Nincs leírás és semmilyen adatbázis-azonosító (AniList/MAL/MangaDex)");
    if (!m.cover_url) push(m.slug, "no_cover", "", "Nincs borítókép");
    if (!folders.length) continue;

    const nums = new Map();
    const noNum = [];
    for (const f of folders) {
      const n = firstNum(f);
      if (n === null) { noNum.push(f); continue; }
      (nums.get(n) || nums.set(n, []).get(n)).push(f);
    }
    for (const [n, fs] of nums) if (fs.length > 1) push(m.slug, "dup_number", n, `Ugyanaz a részszám többször: ${fs.join(" | ")}`);
    if (noNum.length) push(m.slug, "no_number", noNum.slice().sort().join("|").slice(0, 300),
      `Szám nélküli részek (nem rendezhetők): ${noNum.slice(0, 6).join(", ")}${noNum.length > 6 ? ` … (+${noNum.length - 6})` : ""}`);

    // Kimaradt részek: egész számok a legkisebb és a legnagyobb között
    const ints = [...new Set([...nums.keys()].filter(n => Number.isInteger(n)))].sort((a, b) => a - b);
    if (ints.length >= 3) {
      const have = new Set(ints);
      const missing = [];
      for (let n = ints[0] + 1; n < ints[ints.length - 1]; n++) if (!have.has(n)) missing.push(n);
      // ha a fele hiányzik, az nem kimaradás, hanem más számozás (pl. évadok) — nem jelezzük
      if (missing.length && missing.length <= Math.max(3, ints.length * 0.25)) {
        const ranges = [];
        for (const n of missing) {
          const r = ranges[ranges.length - 1];
          if (r && r[1] === n - 1) r[1] = n; else ranges.push([n, n]);
        }
        const txt = ranges.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`));
        push(m.slug, "gap", missing.join(",").slice(0, 300),
          `Hiányzó rész${missing.length > 1 ? "ek" : ""}: ${txt.slice(0, 12).join(", ")}${txt.length > 12 ? " …" : ""}`);
      }
    }
  }
  // Forrásfigyelés (scripts/source-watch.mjs): a forrás előrébb jár, mint nálunk a legutolsó rész
  const hasWatch = (await pool.query(`SELECT to_regclass('manga_source_watch') AS t`)).rows[0].t;
  if (hasWatch) {
    const { rows: sw } = await pool.query(
      `SELECT manga_id, mu_id, source_latest FROM manga_source_watch WHERE source_latest IS NOT NULL`);
    const slugOf = new Map(mangas.map(m => [m.id, m.slug]));
    for (const w of sw) {
      const slug = slugOf.get(w.manga_id);
      const folders = byManga.get(w.manga_id) || [];
      const ours = Math.max(0, ...folders.map(firstNum).filter(n => n !== null));
      const src = Number(w.source_latest);
      if (!slug || src < Math.floor(ours) + 1) continue;
      const az = n => { const d = String(Math.floor(n)); return (d === "1" || d[0] === "5" || (d.length === 4 && d[0] === "1")) ? "az" : "a"; };
      push(slug, "source_ahead", src,
        `A forrásban (MangaUpdates) már ${az(src)} ${src}. rész is kint van, nálunk ${az(ours)} ${ours}. a legutolsó — https://www.mangaupdates.com/series/${BigInt(w.mu_id).toString(36)}`);
    }
  }
  return { mangas, issues: out };
}

export const KIND_LABEL = {
  empty: "🖼️ Kép nélküli rész",
  source_ahead: "📢 Új rész a forrásban",
  gap: "🕳️ Kimaradt rész",
  dup_number: "👯 Dupla részszám",
  no_number: "🔢 Szám nélküli rész",
  no_chapters: "📭 Rész nélküli mű",
  dup_series: "📚 Duplikált mű",
  no_meta: "📝 Hiányos adatlap",
  no_cover: "🖼️ Nincs borító",
};
// Fontossági sorrend a listában
const KIND_ORDER = ["empty", "source_ahead", "no_chapters", "gap", "dup_number", "dup_series", "no_number", "no_cover", "no_meta"];

/* scope: { all, slugs:Set } (lib/manga-manage.js manageScope) */
export async function listIssues(scope, { includeResolved = false } = {}) {
  await ensureIssuesTable();
  if (Date.now() - cache.at > 10 * 60_000 || !cache.data) cache = { at: Date.now(), data: await computeIssues() };
  const { mangas, issues } = cache.data;
  const { rows: stored } = await pool.query(
    `SELECT ci.*, COALESCE(u.display_name, u.username) AS resolved_by_name
       FROM content_issues ci LEFT JOIN users u ON u.id = ci.resolved_by`);
  const storedMap = new Map(stored.map(r => [`${r.manga_slug}\u0000${r.kind}\u0000${r.key}`, r]));
  const allowed = s => scope.all || scope.slugs.has(s);
  const titleOf = new Map(mangas.map(m => [m.slug, m.title]));
  const existing = new Set(mangas.map(m => m.slug));

  const list = [];
  for (const it of issues) {
    if (!allowed(it.manga_slug)) continue;
    const st = storedMap.get(`${it.manga_slug}\u0000${it.kind}\u0000${it.key}`);
    if (st?.resolved_at && !includeResolved) continue;
    list.push({ ...it, id: st?.id || null, resolved_at: st?.resolved_at || null, resolved_by: st?.resolved_by_name || null });
  }
  for (const st of stored) {
    if (st.kind !== "empty" || !allowed(st.manga_slug) || !existing.has(st.manga_slug)) continue;
    if (st.resolved_at && !includeResolved) continue;
    list.push({ manga_slug: st.manga_slug, kind: "empty", key: st.key, id: st.id,
      detail: `„${st.key}” – ${st.detail} (${st.hits}× megnyitva, utoljára ${new Date(st.last_seen).toLocaleString("hu-HU")})`,
      resolved_at: st.resolved_at, resolved_by: st.resolved_by_name });
  }
  list.forEach(x => { x.title = titleOf.get(x.manga_slug) || x.manga_slug; x.label = KIND_LABEL[x.kind] || x.kind; });
  list.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.title.localeCompare(b.title, "hu"));
  return { items: list, computedAt: new Date(cache.at).toISOString() };
}

/* „Rendben / nem hiba”: a számított hibáknál is eltároljuk, hogy ne jelenjen meg újra
   (amíg ugyanaz a kulcs: pl. ugyanazok a hiányzó részek). */
export async function resolveIssue({ manga_slug, kind, key }, userId, reopen = false) {
  await ensureIssuesTable();
  if (reopen) {
    await pool.query(`UPDATE content_issues SET resolved_at = NULL, resolved_by = NULL WHERE manga_slug = $1 AND kind = $2 AND key = $3`,
      [manga_slug, kind, String(key ?? "")]);
    return;
  }
  await pool.query(
    `INSERT INTO content_issues (manga_slug, kind, key, detail, resolved_at, resolved_by)
     VALUES ($1, $2, $3, NULL, now(), $4)
     ON CONFLICT (manga_slug, kind, key) DO UPDATE SET resolved_at = now(), resolved_by = $4`,
    [manga_slug, kind, String(key ?? ""), userId]);
}

export const invalidateIssues = () => { cache = { at: 0, data: null }; };
