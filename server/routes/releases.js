import express from "express";
import { pool } from "../db.js";
import { requireLogin } from "../middleware/auth.js";
import { resolveAdultMode, ADULT_GENRE_EXISTS_SQL } from "../lib/age.js";
import { createTtlCache } from "../lib/ttl-cache.js";
import { filterExcluded } from "../lib/tag-exclude.js";

// Minden kezdőlap-betöltésnél lefutott; 2 percig cache-eljük (az új
// fejezetek ennyi késéssel jelennek meg a listában)
const releasesCache = createTtlCache({ ttlMs: 2 * 60 * 1000, maxEntries: 4 });

const router = express.Router();

/* ================= NEW RELEASES ================= */

router.get("/new-releases", requireLogin, async (req, res) => {
  const adultMode = await resolveAdultMode(pool, req);
  const rows = await releasesCache.wrap(String(adultMode), async () => (await pool.query(`
    SELECT
      m.title,
      m.slug,
      m.cover_url,
      COUNT(c.id)::int AS new_count,
      MAX(c.scanned_at) AS latest_scan
    FROM chapter c
    JOIN manga m ON m.id = c.manga_id
    WHERE c.scanned_at >= NOW() - INTERVAL '7 days'
      AND ${ADULT_GENRE_EXISTS_SQL} = $1
    GROUP BY m.id
    ORDER BY latest_scan DESC
    LIMIT 50
  `, [adultMode])).rows);

  res.json(await filterExcluded(req, rows));   // kizárt műfajok/címkék (2026-12-22)
});

export default router;
