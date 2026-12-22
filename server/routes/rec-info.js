import express from "express";
import fetch from "node-fetch";
import { pool } from "../db.js";
import { tryTranslateToHungarian } from "../lib/translate.js";

/* Hasonló művek adatlapja (2026-12-22): a nálunk nem szereplő ajánlott műről
   AniList-adatlap magyar leírással (egyszer fordítjuk, utána a tárolt változat),
   műfajokkal, címkékkel, és hogy fent van-e már a kívánságlistán.
   GET /api/rec-info/:anilistId */
const router = express.Router();

let ready = null;
const ensure = () => (ready ??= pool.query(`
  CREATE TABLE IF NOT EXISTS anilist_info_cache (
    anilist_id integer PRIMARY KEY,
    data       jsonb NOT NULL,
    desc_hu    text,
    fetched_at timestamptz NOT NULL DEFAULT now()
  )`).catch(e => { ready = null; throw e; }));

const QUERY = `query ($id: Int) { Media(id: $id, type: MANGA) {
  id title { english romaji native } description(asHtml: false) coverImage { extraLarge large }
  genres tags { name rank isMediaSpoiler isAdult } status chapters volumes format countryOfOrigin
  averageScore startDate { year } isAdult siteUrl } }`;

const STATUS_HU = { RELEASING: "Folyamatban", FINISHED: "Befejezett", HIATUS: "Szünetel", CANCELLED: "Megszakadt", NOT_YET_RELEASED: "Hamarosan" };
const KIND_HU = { KR: "Manhwa", CN: "Manhua", TW: "Manhua", JP: "Manga" };
const inflight = new Map();   // ugyanarra a műre egyszerre csak egy lekérés/fordítás
const cleanDesc = s => String(s || "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")
  .replace(/\(Source:[^)]*\)/gi, "").replace(/\n{3,}/g, "\n\n").trim();

async function load(id) {
  await ensure();
  const { rows } = await pool.query(`SELECT data, desc_hu, fetched_at FROM anilist_info_cache WHERE anilist_id = $1`, [id]);
  const fresh = rows[0] && Date.now() - new Date(rows[0].fetched_at) < 30 * 86400_000;
  if (fresh && rows[0].desc_hu) return rows[0];
  const r = await fetch("https://graphql.anilist.co", {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: QUERY, variables: { id } }), timeout: 12000,
  });
  const j = await r.json().catch(() => ({}));
  const m = j?.data?.Media;
  if (!m) { if (rows[0]) return rows[0]; return null; }
  const desc = cleanDesc(m.description);
  // A fordítást megtartjuk, ha a leírás nem változott (frissítéskor ne fordítsunk újra)
  let descHu = rows[0]?.desc_hu && rows[0]?.data?.description === desc ? rows[0].desc_hu : null;
  if (!descHu && desc) descHu = await tryTranslateToHungarian(desc).catch(() => null);
  const data = {
    id: m.id, title: m.title.english || m.title.romaji || m.title.native, romaji: m.title.romaji, native: m.title.native,
    description: desc, cover: m.coverImage?.extraLarge || m.coverImage?.large || null,
    genres: m.genres || [], tags: (m.tags || []).filter(t => !t.isMediaSpoiler && t.rank >= 40).slice(0, 15).map(t => t.name),
    status: m.status, chapters: m.chapters, volumes: m.volumes, kind: KIND_HU[m.countryOfOrigin] || m.format,
    score: m.averageScore, year: m.startDate?.year, isAdult: !!m.isAdult, siteUrl: m.siteUrl,
  };
  await pool.query(
    `INSERT INTO anilist_info_cache (anilist_id, data, desc_hu, fetched_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (anilist_id) DO UPDATE SET data = EXCLUDED.data, desc_hu = COALESCE(EXCLUDED.desc_hu, anilist_info_cache.desc_hu), fetched_at = now()`,
    [id, data, descHu]);
  return { data, desc_hu: descHu };
}

router.get("/:id", async (req, res) => {
  const uid = req.session?.user?.id;
  if (!uid) return res.status(401).json({ error: "Bejelentkezés szükséges" });
  const id = parseInt(req.params.id, 10);
  if (!(id > 0 && id < 1e9)) return res.status(400).json({ error: "Hibás azonosító" });
  try {
    if (!inflight.has(id)) inflight.set(id, load(id).finally(() => inflight.delete(id)));
    const info = await inflight.get(id);
    if (!info) return res.status(404).json({ error: "Az AniList nem ismeri ezt a művet" });
    const d = info.data;
    // 18+ mű adatlapja csak igazolt felnőttnek
    if (d.isAdult) {
      const { rows } = await pool.query(`SELECT birth_date FROM users WHERE id = $1`, [uid]);
      const { isAdultVerified } = await import("../lib/age.js");
      if (!isAdultVerified(rows[0]?.birth_date)) return res.status(403).json({ error: "18+ mű — az adatlaphoz igazolt nagykorúság kell" });
    }
    const { rows: w } = await pool.query(
      `SELECT w.id, (SELECT COUNT(*)::int FROM wishlist_likes l WHERE l.wishlist_id = w.id) AS likes,
              EXISTS (SELECT 1 FROM wishlist_likes l WHERE l.wishlist_id = w.id AND l.user_id = $2) AS liked,
              EXISTS (SELECT 1 FROM wishlist_claims c WHERE c.wishlist_id = w.id) AS claimed
         FROM wishlist w WHERE w.anilist_id = $1 LIMIT 1`, [id, uid]);
    res.json({ ...d, descriptionHu: info.desc_hu || null, statusHu: STATUS_HU[d.status] || d.status || null, wishlist: w[0] || null });
  } catch (err) {
    console.error("[rec-info]", id, err.message);
    res.status(500).json({ error: "Nem sikerült betölteni az adatlapot" });
  }
});

export default router;
