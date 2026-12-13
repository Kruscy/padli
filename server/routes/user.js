import express from "express";
import multer from "multer";
import { pool } from "../db.js";
import { DN_MIN, DN_MAX, DN_COOLDOWN_DAYS, cleanDisplayName, forgetName } from "../lib/display-name.js";
import path from "path";
import sharp from "sharp";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { requireLogin } from "../middleware/auth.js";
import { validateHungarianAddress, validateRealName } from "../lib/address-validate.js";
import { isAdultVerified } from "../lib/age.js";
import { createApiKey, listApiKeys, revokeApiKey } from "../lib/api-keys.js";
import { logSecurityEvent } from "../lib/security-log.js";

const router = express.Router();

const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(png|jpeg|jpg|webp|gif)$/.test(file.mimetype)) cb(null, true);
    else cb(new Error("Csak képfájl tölthető fel"));
  },
});

router.post("/avatar", (req, res, next) => {
  // Explicit hibakezelés a multerhez — enélkül egy fileFilter-elutasítás
  // (rossz fájltípus) vagy méretlimit-túllépés a beépített Express
  // HTML hibaoldalt küldte volna, amit a kliens res.json()-je nem tud
  // feldolgozni (JSON parse hiba, néma/érthetetlen hiba a felhasználónak).
  upload.single("avatar")(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message || "Feltöltési hiba" });
    next();
  });
}, async (req, res) => {
  try {
    if (!req.session.user) return res.sendStatus(401);
    if (!req.file) return res.status(400).json({ error: "Nincs fájl" });

    const userId = req.session.user.id;

    const webp = await sharp(req.file.buffer)
      .resize(256, 256, { fit: "cover" })
      .webp({ quality: 85 })
      .toBuffer();

    const key = `avatars/${userId}.webp`;
    await r2.send(new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: key,
      Body: webp,
      ContentType: "image/webp",
      CacheControl: "public, max-age=86400",
    }));

    const avatarUrl = `${process.env.R2_PUBLIC_URL}/${key}`;
    await pool.query(`UPDATE users SET avatar = $1 WHERE id = $2`, [avatarUrl, userId]);

    res.json({ success: true, avatar: avatarUrl });
  } catch (err) {
    // Korábban itt nem volt try/catch: egy sérült kép (sharp hiba), R2
    // átmeneti hiba vagy DB hiba esetén a kérés sosem válaszolt (Express 4
    // nem kapja el automatikusan az async handlerből dobott hibát) — a
    // felhasználó a feltöltő modallal ragadt, végtelen "töltés" közben,
    // konkrét hibaüzenet nélkül.
    console.error("Avatar upload error:", err);
    res.status(500).json({ error: "Nem sikerült feltölteni a profilképet, próbáld újra." });
  }
});
router.get("/me", async (req, res) => {
  try {
    if (!req.session.user) {
      return res.status(401).json({ error: "Not logged in" });
    }

    const userId = req.session.user.id;

    const result = await pool.query(`
      SELECT u.username, u.display_name, u.avatar, u.email, u.email_verified, p.tier
      FROM users u
      LEFT JOIN patreon_status p ON p.user_id = u.id
      WHERE u.id = $1
    `, [userId]);

    const user = result.rows[0];

    res.json({
      id: userId,
      username: user.username,
      display_name: user.display_name || null,
      name: user.display_name || user.username,   /* 12-13: ami a fejlécben látszik */
      avatar: user.avatar || "https://padlizsanfansub.hu/assets/logo.png",
      tier: user.tier || null,
      role: req.session.user.role || "user",
      email: user.email,
      email_verified: user.email_verified,
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});
/* ── 12-13: megjelenő név (Profil) — lásd lib/display-name.js ── */
const BARE_SQL = c => `regexp_replace(lower(translate(${c}, 'ÁÉÍÓÖŐÚÜŰáéíóöőúüű', 'AEIOOOUUUaeiooouuu')), '[^a-z0-9]', '', 'g')`;
const bareOf = v => v.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
router.get("/display-name", requireLogin, async (req, res) => {
  const { rows: [u] } = await pool.query(`SELECT username, display_name, display_name_at FROM users WHERE id = $1`, [req.session.user.id]);
  const next = u.display_name_at ? new Date(new Date(u.display_name_at).getTime() + DN_COOLDOWN_DAYS * 864e5) : null;
  res.json({ username: u.username, display_name: u.display_name, can_change_at: next && next > new Date() ? next : null, min: DN_MIN, max: DN_MAX, cooldown_days: DN_COOLDOWN_DAYS });
});
router.post("/display-name", requireLogin, async (req, res) => {
  try {
    const uid = req.session.user.id;
    const { rows: [u] } = await pool.query(`SELECT username, display_name, display_name_at FROM users WHERE id = $1`, [uid]);
    const raw = String(req.body?.display_name ?? "").trim();
    /* üresen vagy a saját felhasználónévvel: visszaállítás (bármikor) */
    if (!raw || raw.toLowerCase() === u.username.toLowerCase()) {
      await pool.query(`UPDATE users SET display_name = NULL WHERE id = $1`, [uid]);
      forgetName(uid);
      return res.json({ ok: true, display_name: null, name: u.username, msg: "Visszaállítva: a felhasználóneved látszik." });
    }
    const c = cleanDisplayName(raw);
    if (!c.ok) return res.status(400).json({ error: c.error });
    if (u.display_name === c.value) return res.json({ ok: true, display_name: c.value, name: c.value, msg: "Nem változott." });
    if (u.display_name_at && Date.now() - new Date(u.display_name_at).getTime() < DN_COOLDOWN_DAYS * 864e5) {
      const at = new Date(new Date(u.display_name_at).getTime() + DN_COOLDOWN_DAYS * 864e5);
      return res.status(429).json({ error: `A megjelenő nevet ${DN_COOLDOWN_DAYS} naponta egyszer módosíthatod — legközelebb ${at.toLocaleDateString("hu-HU")}-tól.` });
    }
    /* ne egyezzen (kis/nagybetű, ékezet és elválasztók nélkül sem) más felhasználónevével vagy megjelenő nevével */
    const bare = bareOf(c.value);
    const { rows: clash } = await pool.query(
      `SELECT 1 FROM users WHERE id <> $1 AND (${BARE_SQL("username")} = $2 OR (display_name IS NOT NULL AND ${BARE_SQL("display_name")} = $2)) LIMIT 1`, [uid, bare]);
    if (clash.length) return res.status(409).json({ error: "Ez a név (vagy egy nagyon hasonló) már másé. Válassz másikat!" });
    await pool.query(`UPDATE users SET display_name = $2, display_name_at = now() WHERE id = $1`, [uid, c.value]);
    forgetName(uid);
    res.json({ ok: true, display_name: c.value, name: c.value, msg: `Mentve! Mostantól „${c.value}” néven látszol. (Belépni továbbra is a felhasználóneveddel kell.)` });
  } catch (e) {
    if (e.code === "23505") return res.status(409).json({ error: "Ez a név már másé. Válassz másikat!" });
    console.error("[megjelenő név]", e);
    res.status(500).json({ error: "Nem sikerült menteni, próbáld újra." });
  }
});

// Születési dátum lekérése
// FONTOS: TO_CHAR-ral kérjük le szövegként, nem a nyers DATE oszlopot —
// a pg driver a DATE-et helyi időzóna szerinti éjfélként JS Date objektummá
// alakítja, amit a res.json() UTC ISO stringgé szerializál (.toISOString()),
// ez pedig +1-2 órás UTC-eltolódás miatt egy nappal korábbi dátumot adna
// vissza (pl. "1998-11-11" → "1998-11-10T23:00:00.000Z").
router.get("/birth-date", requireLogin, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT birth_date, TO_CHAR(birth_date, 'YYYY-MM-DD') AS birth_date_str FROM users WHERE id = $1`,
    [req.session.user.id]
  );
  res.json({
    birth_date: rows[0]?.birth_date_str || null,
    adult_eligible: isAdultVerified(rows[0]?.birth_date || null),
  });
});

// Születési dátum mentése
router.post("/birth-date", requireLogin, async (req, res) => {
  const { birth_date } = req.body;
  if (!birth_date) return res.status(400).json({ error: "Hiányzó dátum" });

  const b = new Date(birth_date);
  const ageInYears = (Date.now() - b.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
  if (isNaN(b.getTime()) || b > new Date() || ageInYears > 120) {
    return res.status(400).json({ error: "Érvénytelen születési dátum" });
  }

  await pool.query(
    `UPDATE users SET birth_date = $1 WHERE id = $2`,
    [birth_date, req.session.user.id]
  );
  res.json({ ok: true });
});

/* ── Számlázási cím ───────────────────────────────────────────
   Csak azoknál a felhasználóknál kötelező, akiknek aktív (vagy
   szüneteltetett) Stripe-előfizetésük van, és még nincs rögzítve
   a címük — a javított/helyes számla kiállításához kell. ── */
router.get("/billing-address", requireLogin, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT u.billing_address, u.billing_name, u.force_billing_address,
            EXISTS (
              SELECT 1 FROM patreon_status ps
              WHERE ps.user_id = u.id AND ps.payment_source = 'stripe'
            ) AS is_stripe_payer
     FROM users u WHERE u.id = $1`,
    [req.session.user.id]
  );
  const row = rows[0];
  const missing = !row?.billing_address || !row?.billing_name;
  res.json({
    billing_address: row?.billing_address || null,
    billing_name: row?.billing_name || null,
    required: (!!row?.is_stripe_payer || !!row?.force_billing_address) && missing,
  });
});

router.post("/billing-address", requireLogin, async (req, res) => {
  const { post_code, city, street, house_number, full_name } = req.body;
  if (!/^\d{4}$/.test(post_code || "") || !city?.trim() || !street?.trim() || !house_number?.trim()) {
    return res.status(400).json({ error: "Érvénytelen cím — minden mező kitöltése kötelező" });
  }

  const nameCheck = await validateRealName(full_name, req.session.user.username);
  if (!nameCheck.valid) {
    return res.status(400).json({ error: nameCheck.reason });
  }

  const addressCheck = await validateHungarianAddress({
    post_code: post_code.trim(), city: city.trim(), street: street.trim(), house_number: house_number.trim(),
  });
  if (!addressCheck.valid) {
    return res.status(400).json({ error: addressCheck.reason });
  }

  const billing_address = `${post_code.trim()} ${city.trim()}, ${street.trim()} ${house_number.trim()}`;
  await pool.query(
    `UPDATE users SET billing_address = $1, billing_name = $2 WHERE id = $3`,
    [billing_address, full_name.trim(), req.session.user.id]
  );

  // Köszönő értesítés a felhasználónak, amiért kitöltötte
  try {
    await pool.query(
      `INSERT INTO notifications (user_id, type, message, link) VALUES ($1, 'billing_address_thanks', $2, '/settings.html')`,
      [req.session.user.id, "🙏 Köszönjük, hogy megadtad a valódi számlázási neved és címed! Ezzel nem kerülünk bajba a könyvelőnknél — a jogszabályok szerint helyes adatokkal tudjuk kiállítani a számládat."]
    );
  } catch (err) {
    console.error("[billing-address] köszönő értesítés hiba:", err);
  }

  // Értesítés Ascyra-nak (user_id=5), ha most adta meg a címét egy Stripe-fizető
  try {
    const { rows: stripeCheck } = await pool.query(
      `SELECT 1 FROM patreon_status WHERE user_id = $1 AND payment_source = 'stripe' LIMIT 1`,
      [req.session.user.id]
    );
    if (stripeCheck.length) {
      const { rows: remainingRows } = await pool.query(`
        SELECT COUNT(DISTINCT u.id) AS cnt
        FROM users u
        JOIN patreon_status ps ON ps.user_id = u.id AND ps.payment_source = 'stripe'
        WHERE u.billing_address IS NULL OR u.billing_name IS NULL
      `);
      const remaining = parseInt(remainingRows[0]?.cnt || 0);
      await pool.query(`
        INSERT INTO notifications (user_id, type, message, link)
        VALUES (5, 'billing_address', $1, '/admin.html')
      `, [`📮 ${req.session.user.username} megadta a számlázási nevét/címét. Még ${remaining} Stripe-fizetőnél hiányzik.`]);
    }
  } catch (err) {
    console.error("[billing-address] értesítés hiba:", err);
  }

  res.json({ ok: true });
});

/* ── API-kulcsok a külső PadliCrome-hoz (2026-11-08) ──────────
   A kulcs teljes értékét csak a létrehozáskor adjuk vissza. ── */
router.get("/api-keys", requireLogin, async (req, res) => {
  try { res.json({ keys: await listApiKeys(req.session.user.id) }); }
  catch (err) { console.error("[api-keys] list:", err.message); res.status(500).json({ error: "Szerver hiba" }); }
});

router.post("/api-keys", requireLogin, async (req, res) => {
  try {
    const k = await createApiKey(req.session.user.id, req.body?.label);
    logSecurityEvent({ req, type: "api_key_created", userId: req.session.user.id,
                       username: req.session.user.username, details: { keyId: k.id, prefix: k.prefix } });
    res.json(k);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error("[api-keys] create:", err.message);
    res.status(500).json({ error: "Szerver hiba" });
  }
});

router.delete("/api-keys/:id", requireLogin, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id) return res.status(400).json({ error: "Hibás azonosító" });
  try {
    if (!await revokeApiKey(req.session.user.id, id)) return res.status(404).json({ error: "Nincs ilyen kulcs" });
    logSecurityEvent({ req, type: "api_key_revoked", userId: req.session.user.id,
                       username: req.session.user.username, details: { keyId: id } });
    res.json({ ok: true });
  } catch (err) {
    console.error("[api-keys] revoke:", err.message);
    res.status(500).json({ error: "Szerver hiba" });
  }
});


/* ══ 2026-12-09: felugró kérdések (user_prompts) és a 2026-os év-értékelő ══
   game: „Kipróbálnád a PadliQuestet?” — 2026-12-10 12:00-tól (Budapest) mindenkinek, aki még nem játszik; „Érdekel” → a játék oldala;
         „Nem” → egy nap múlva még egyszer megkérdezzük; ha akkor sem, többet nem.
   wrapped2026: az év-értékelő — egyelőre csak adminoknak; bármelyik válasz után nem jön fel újra (a bal oldali menüből elérhető). */
const GAME_PROMPT_FROM = new Date("2026-12-10T11:00:00Z");   // 12:00 Budapest (téli idő)
const WRAPPED_ADMIN_ONLY = false;   /* 2026-12-10: mindenkinek kiadva */
const isAdminUser = u => u?.role === "admin";
router.get("/prompts", requireLogin, async (req, res) => {
  try {
    const uid = req.session.user.id, out = [];
    const { rows } = await pool.query(`SELECT key, shown, last_shown, answer FROM user_prompts WHERE user_id = $1`, [uid]);
    const P = Object.fromEntries(rows.map(r => [r.key, r]));
    if (!WRAPPED_ADMIN_ONLY || isAdminUser(req.session.user)) { if (!P.wrapped2026?.answer) out.push("wrapped2026"); }
    if (Date.now() >= GAME_PROMPT_FROM) {
      const g = P.game, { rows: [pl] } = await pool.query(`SELECT 1 FROM game_players WHERE user_id = $1`, [uid]);
      const due = !g || (g.answer === "no" && g.shown < 2 && Date.now() - new Date(g.last_shown) >= 864e5);
      if (!pl && due && g?.answer !== "yes") out.push("game");
    }
    res.json({ prompts: out });
  } catch (e) { console.error("[felugró]", e.message); res.json({ prompts: [] }); }
});
router.post("/prompts/answer", requireLogin, async (req, res) => {
  const key = String(req.body?.key || ""), answer = req.body?.answer === "yes" ? "yes" : "no";
  if (!["game", "wrapped2026"].includes(key)) return res.status(400).json({ error: "Ismeretlen kérdés." });
  await pool.query(`INSERT INTO user_prompts (user_id, key, shown, last_shown, answer) VALUES ($1, $2, 1, now(), $3)
    ON CONFLICT (user_id, key) DO UPDATE SET shown = user_prompts.shown + 1, last_shown = now(), answer = $3`, [req.session.user.id, key, answer]);
  res.json({ ok: true });
});
/* az év-értékelő adatai — mindig CSAK a kérő saját adatai */
router.get("/wrapped/2026", requireLogin, async (req, res) => {
  if (WRAPPED_ADMIN_ONLY && !isAdminUser(req.session.user)) return res.status(403).json({ error: "Az év-értékelő még készül — hamarosan mindenki megkapja!" });
  const uid = req.session.user.id, Y0 = "2026-01-01", Y1 = "2027-01-01";
  const one = async (sql, p = [uid]) => (await pool.query(sql, p)).rows[0] || {};
  const all = async (sql, p = [uid]) => (await pool.query(sql, p)).rows;
  try {
    const u = await one(`SELECT username, avatar, created_at, (now()::date - created_at::date) AS days FROM users WHERE id = $1`);
    const reads = await one(`SELECT count(*)::int n, count(DISTINCT manga_id)::int manga, min(read_at) first FROM chapter_reads WHERE user_id = $1 AND read_at >= $2 AND read_at < $3`, [uid, Y0, Y1]);
    const topManga = await all(`SELECT m.title, m.slug, m.cover_url, count(*)::int n FROM chapter_reads r JOIN manga m ON m.id = r.manga_id
      WHERE r.user_id = $1 AND r.read_at >= $2 AND r.read_at < $3 GROUP BY m.id ORDER BY n DESC LIMIT 5`, [uid, Y0, Y1]);
    const series = await one(`SELECT count(*)::int n FROM reading_progress WHERE user_id = $1 AND updated_at >= $2`, [uid, Y0]);
    const furthest = await one(`SELECT m.title, rp.highest_chapter ch FROM reading_progress rp JOIN manga m ON m.id = rp.manga_id
      WHERE rp.user_id = $1 AND rp.highest_chapter ~ '[0-9]' ORDER BY NULLIF(substring(rp.highest_chapter from '([0-9]+(\\.[0-9]+)?)'), '')::numeric DESC NULLS LAST LIMIT 1`);
    const genres = await all(`SELECT g.name, count(*)::int n FROM reading_progress rp JOIN manga_genre mg ON mg.manga_id = rp.manga_id JOIN genre g ON g.id = mg.genre_id
      WHERE rp.user_id = $1 AND rp.updated_at >= $2 GROUP BY g.name ORDER BY n DESC LIMIT 3`, [uid, Y0]);
    const hour = await one(`SELECT extract(hour FROM read_at)::int h, count(*)::int n FROM chapter_reads WHERE user_id = $1 AND read_at >= $2 GROUP BY 1 ORDER BY 2 DESC LIMIT 1`, [uid, Y0]);
    const wday = await one(`SELECT extract(isodow FROM read_at)::int d, count(*)::int n FROM chapter_reads WHERE user_id = $1 AND read_at >= $2 GROUP BY 1 ORDER BY 2 DESC LIMIT 1`, [uid, Y0]);
    const bestDay = await one(`SELECT (read_at)::date d, count(*)::int n FROM chapter_reads WHERE user_id = $1 AND read_at >= $2 GROUP BY 1 ORDER BY 2 DESC LIMIT 1`, [uid, Y0]);
    const rank = await one(`WITH t AS (SELECT user_id, count(*) n FROM chapter_reads WHERE read_at >= $2 GROUP BY user_id)
      SELECT (SELECT count(*) FROM t)::int readers, (SELECT count(*) FROM t WHERE n > COALESCE((SELECT n FROM t WHERE user_id = $1), 0))::int ahead`, [uid, Y0]);
    const ratings = await one(`SELECT count(*)::int n, round(avg(rating)::numeric, 1)::float avg FROM manga_rating WHERE user_id = $1 AND created_at >= $2`, [uid, Y0]);
    const shelf = await one(`SELECT count(*)::int n FROM want_to_read WHERE user_id = $1`);
    const bugs = await one(`SELECT (SELECT count(*) FROM bug_reports WHERE user_id = $1 AND created_at >= $2)::int + (SELECT count(*) FROM chapter_bug_reports WHERE reported_by = $1 AND created_at >= $2)::int AS reports,
      (SELECT count(*) FROM bug_fixes WHERE fixed_by = $1 AND created_at >= $2)::int AS fixes, (SELECT COALESCE(sum(points), 0) FROM user_points WHERE user_id = $1 AND earned_at >= $2)::int AS points`, [uid, Y0]);
    const social = await one(`SELECT (SELECT count(*) FROM poll_votes WHERE user_id = $1 AND voted_at >= $2)::int votes, (SELECT count(*) FROM wishlist_likes WHERE user_id = $1 AND created_at >= $2)::int likes,
      (SELECT count(*) FROM wishlist WHERE user_id = $1 AND created_at >= $2)::int wishes, (SELECT count(*) FROM chat_messages WHERE author_id = $1 AND created_at >= $2)::int chat,
      (SELECT count(*) FROM manga_comments WHERE user_id = $1 AND deleted_at IS NULL AND created_at >= $2)::int comments`, [uid, Y0]);
    const sup = await one(`SELECT tier, active FROM patreon_status WHERE user_id = $1`);
    const game = await one(`SELECT p.combat_xp, p.coins, p.class, p.created_at, (SELECT count(*) FROM game_battle_log b WHERE b.at >= $2 AND b.result = 'win' AND b.party @> jsonb_build_array(jsonb_build_object('uid', $1::int)))::int wins
      FROM game_players p WHERE p.user_id = $1`, [uid, Y0]);
    const site = await one(`SELECT (SELECT COALESCE(sum(read_count), 0) FROM daily_stats WHERE stat_date >= $1)::bigint reads, (SELECT count(*) FROM users)::int users, (SELECT count(*) FROM manga)::int manga`, [Y0]);
    res.json({ year: 2026, user: { name: u.username, avatar: u.avatar, since: u.created_at, days: u.days },
      reads: { ...reads, since: "2026-11-09", top: topManga, series: series.n, furthest: furthest.title ? furthest : null, genres, hour: hour.h ?? null, wday: wday.d ?? null, bestDay: bestDay.d ? bestDay : null,
        rank: reads.n ? { readers: rank.readers, top: Math.max(1, Math.ceil((rank.ahead + 1) / Math.max(1, rank.readers) * 100)) } : null },
      ratings, shelf: shelf.n, bugs, social, supporter: sup.tier && sup.tier !== "Free" ? { tier: sup.tier, active: !!sup.active } : null,
      game: game.class ? { cls: game.class, xp: game.combat_xp, coins: game.coins, wins: game.wins, since: game.created_at } : null,
      site: { reads: Number(site.reads), users: site.users, manga: site.manga } });
  } catch (e) { console.error("[év-értékelő]", e.message); res.status(500).json({ error: "Nem sikerült összeállítani az év-értékelőt." }); }
});

export default router;
