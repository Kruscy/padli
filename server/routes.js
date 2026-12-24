import express from "express";
import fs from "fs";
import path from "path";
import { pool } from "./db.js";
import { requireLogin } from "./middleware/auth.js";
import adminRoutes from "./routes/admin.js";
import { SCAN_OWNER_USER_ID } from "./lib/scan-runner.js";
import { logSecurityEvent } from "./lib/security-log.js";
import { validatePassword, comparePasswordSafe, hashToken, destroyUserSessions,
         findUserByLogin, resolveStoredEmail, loginLockRemaining,
         registerLoginFailure, clearLoginFailures } from "./lib/auth-security.js";
import { randomBytes, createHash } from "crypto";
import { sendMail } from "./mail.js";
import wishlistRoutes from "./routes/wishlist.js";
import anilistRoutes from "./routes/anilist.js";
import settingsRoutes from "./routes/settings.js";
import patreonRoutes from "./routes/patreon.js";
import discordLinkRoutes from "./routes/discord-link.js";
import securityAdminRoutes from "./routes/security-admin.js";
import openaiCostsRoutes, { userRouter as gptUsageRoutes } from "./routes/openai-costs.js";
import { getNewReleasesCache, setNewReleasesCache, clearNewReleasesCache} from "./cache/new-releases.js";
import { getNewMangaCache } from "./cache/new-manga.js";
import { resolveAdultMode, ADULT_GENRE_EXISTS_SQL } from "./lib/age.js";
import mangaRoutes from "./routes/manga.js";
import mangaCommentsRoutes from "./routes/manga-comments.js";
import releasesRoutes from "./routes/releases.js";
import pollRoutes from "./routes/polls.js";
import statsRoutes from "./routes/stats.js";
import announcementRoutes from "./routes/announcements.js";
import giveawayRoutes from "./routes/giveaway.js";
import mangaAdminRoutes from "./routes/manga-admin.js";
import shopRoutes from "./routes/shop.js";
import progressRoutes from "./routes/progress.js";
import ratingRoutes from "./routes/rating.js";
import chatRoutes from "./routes/chat.js";
import supportersRouter from "./routes/supporters.js";
import blogRoutes from "./routes/blog.js";
import padliAdminRoutes from "./routes/padli-admin.js";
import bugReportsRoutes from "./routes/bug-reports.js";
import chapterBugRoutes from "./routes/chapter-bug-reports.js";
import uploaderRoutes from "./routes/uploader.js";
import inpaintRoutes from "./routes/inpaint.js";
import translateRoutes from "./routes/translate.js";
import ocrRoutes from "./routes/ocr.js";
import geminiProxyRoutes from "./routes/gemini-proxy.js";
import pointsRoutes from "./routes/points.js";
import padlicromeRoutes from "./routes/padlicrome.js";
import attentionRoutes from "./routes/attention.js";
import recInfoRoutes from "./routes/rec-info.js";
import sourceAheadRoutes from "./routes/source-ahead.js";
import crypto from "crypto";
import { filterExcluded, getExcludePrefs, saveExcludePrefs } from "./lib/tag-exclude.js";
import studioRoutes from "./routes/studio.js";
import programsRoutes from "./routes/programs.js";   // Feltöltéseim → Programjaink (2026-12-24)
import { sessionFromAppToken } from "./lib/flex-auth.js";
import appApiRoutes from "./routes/app-api.js";
import gdprRoutes from "./routes/gdpr.js";
import patreonInvoiceRoutes from "./routes/patreon-invoice.js";
import animeSubtitlesRoutes from "./routes/anime-subtitles.js";
import { rateLimit } from "express-rate-limit";
import { SESSION_MAX_AGE } from "./session.js";

const router = express.Router();
// Android-app / Studio (app-tokennel) a mű-oldal funkcióihoz — 2026-11-15
router.use(["/manga/:slug/comments", "/manga-comments", "/manga/:slug/recommendations", "/rating", "/progress"], sessionFromAppToken);

/* ── AI-/OCR-/inpaint-proxyk korlátja ─────────────────────────
   Ezek fizetős API-kvótát (DeepL/Gemini) és a belső hálózat gépeit
   (OCR, IOPaint) használják — korábban bejelentkezés nélkül is hívhatók
   voltak. Bejelentkezés kell hozzájuk, és felhasználónként korlátozzuk a
   kérésszámot (a bug-fix editor buborékonként 1-1 kérést küld). */
function aiLimiter(name, max) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => `${name}:${req.session.user.id}`,
    handler: (req, res, _next, options) => {
      logSecurityEvent({ req, type: "ai_rate_limited", severity: "warn", userId: req.session.user.id,
                         username: req.session.user.username, details: { endpoint: name } });
      res.status(options.statusCode).json({ error: "Túl sok kérés, próbáld újra később." });
    },
  });
}

/* ── Email verifikációs sablon ────────────────────────────── */
function verificationEmailHtml(username, link) {
  return `
  <div style="font-family:sans-serif;max-width:520px;margin:0 auto;background:#1a1a2e;color:#e0e0e0;border-radius:12px;padding:32px 28px">
    <img src="https://padlizsanfansub.hu/assets/logo.png" style="height:48px;margin-bottom:20px" alt="PadlizsanFanSub">
    <h2 style="color:#a78bfa;margin:0 0 12px">Erősítsd meg az email címed!</h2>
    <p style="color:#bbb;line-height:1.7">Szia <strong style="color:#fff">${username || "Felhasználó"}</strong>! Köszönjük a regisztrációt a PadlizsanFanSub oldalon.</p>
    <p style="color:#bbb;line-height:1.7">Kattints az alábbi gombra az email cím megerősítéséhez:</p>
    <a href="${link}" style="display:inline-block;background:linear-gradient(135deg,#7c3aed,#5b21b6);color:#fff;padding:14px 32px;border-radius:10px;font-weight:700;text-decoration:none;margin:16px 0">
      ✉️ Email megerősítése
    </a>
    <p style="color:#888;font-size:0.82rem;margin-top:20px">A link 24 óráig érvényes. Ha nem te regisztráltál, hagyd figyelmen kívül ezt az emailt.</p>
    <hr style="border-color:#2a2a3a;margin:20px 0">
    <p style="color:#555;font-size:0.78rem">PadlizsanFanSub · padlizsanfansub.hu</p>
  </div>`;
}

/* ===== HEALTH (Docker healthcheck / monitoring) ===== */
// Nem ad ki belső adatot: csak azt jelzi, hogy a szerver és a DB elérhető.
router.get("/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.set("Cache-Control", "no-store").json({ ok: true });
  } catch {
    res.status(503).set("Cache-Control", "no-store").json({ ok: false });
  }
});

/* ===== CSP-JELENTÉSEK (Report-Only fejléc, lásd index.js) ===== */
// A böngésző küldi, ha egy oldalon még inline eseménykezelő (onclick= stb.)
// fut. Csak naplózzuk (security_events, "csp_violation"), oldalanként és
// kódrészletenként deduplikálva — ebből látszik, hol van még átírnivaló.
// Minden oldal+kódrészlet páros folyamatonként CSAK EGYSZER kerül a naplóba,
// és legfeljebb CSP_REPORT_MAX különböző: minden látogató böngészője jelent,
// és a végpont belépés nélkül hívható — különben a valódi forgalom zaja vagy
// kitalált jelentések elárasztanák a security_events-et (és kiszorítanák a
// valódi eseményeket az írási plafonból).
const CSP_REPORT_MAX = 300;
const cspReportSeen = new Set();
router.post("/csp-report", express.json({ type: ["application/csp-report", "application/json"], limit: "16kb" }), (req, res) => {
  const r = req.body?.["csp-report"] || {};
  let page = "";
  try { page = new URL(String(r["document-uri"] || "")).pathname; } catch {}
  const directive = String(r["effective-directive"] || r["violated-directive"] || "").slice(0, 60);
  const sample = String(r["script-sample"] || "").slice(0, 120);
  // Csak az inline eseménykezelők jelentései érdekesek (a többi irányelvet
  // az éles CSP ugyanígy kikényszeríti, azok csak zajt adnának)
  const key = `${page}|${directive}|${sample}`;
  if (directive.startsWith("script-src-attr") && !cspReportSeen.has(key) && cspReportSeen.size < CSP_REPORT_MAX) {
    cspReportSeen.add(key);
    logSecurityEvent({ req, type: "csp_violation", severity: "info",
                       dedupeKey: key,
                       details: { page, directive, sample,
                                  line: r["line-number"] || null, source: String(r["source-file"] || "").slice(0, 200) } });
  }
  res.status(204).end();
});

/* ===== READING PROGRESS → lásd routes/progress.js ===== */
/* ===== online ===== */
// 15 mp-es gyorsítótár (2026-11-12): minden nyitott lap 30 mp-enként kérdezi,
// felébredő gépről egyszerre több száz is jöhet — ne menjen mind az adatbázisra.
let onlineCache = { at: 0, value: 0 };
router.get("/online-count", async (req, res) => {
  try {
    if (Date.now() - onlineCache.at > 15_000) {
      const { rows } = await pool.query(
        `SELECT COUNT(*) FROM users WHERE last_seen > now() - interval '5 minutes'`);
      onlineCache = { at: Date.now(), value: Number(rows[0].count) };
    }
    res.json({ online: onlineCache.value });
  } catch (err) {
    res.status(500).json({ error: "Szerver hiba" });
  }
});



import bcrypt from "bcrypt";

/* ================= REGISTER ================= */

router.post("/auth/register", async (req, res) => {
  try {
    const { username, email, password, birthDate } = req.body;

    if (!username || !email || !password || !birthDate) {
      return res.status(400).json({ error: "Minden mező kötelező" });
    }

    if (username.length < 3) {
      return res.status(400).json({ error: "A felhasználónév túl rövid" });
    }

    const pwError = validatePassword(password);
    if (pwError) return res.status(400).json({ error: pwError });

    const birthDateObj = new Date(birthDate);
    const ageInYears = (Date.now() - birthDateObj.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
    if (isNaN(birthDateObj.getTime()) || birthDateObj > new Date() || ageInYears > 120) {
      return res.status(400).json({ error: "Érvénytelen születési dátum" });
    }

    // Kis-/nagybetűben eltérő név se legyen (Zoli/zoli) — a belépés ilyenkor
    // nem tudná eldönteni, melyik fiókról van szó.
    const uCheck = await pool.query("SELECT 1 FROM users WHERE lower(username) = lower($1) OR lower(display_name) = lower($1)", [username]);   /* 12-13: más megjelenő neve sem */
    if (uCheck.rowCount > 0) {
      return res.status(400).json({ error: "Ez a felhasználónév foglalt" });
    }

    const eCheck = await pool.query("SELECT 1 FROM users WHERE lower(email) = lower($1)", [email]);
    if (eCheck.rowCount > 0) {
      return res.status(400).json({ error: "Ez az email már regisztrálva van" });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const rawToken     = randomBytes(32).toString("hex");
    const hashedToken  = createHash("sha256").update(rawToken).digest("hex");

    const ins = await pool.query(
      `INSERT INTO users (username, email, password_hash, birth_date, email_verified, email_verification_token, email_verification_expires)
       VALUES ($1, $2, $3, $4, false, $5, NOW() + INTERVAL '24 hours') RETURNING id`,
      [username, email, passwordHash, birthDate, hashedToken]
    );
    logSecurityEvent({ req, type: "register", userId: ins.rows[0]?.id, username,
                       details: { emailDomain: String(email).split("@")[1]?.toLowerCase() || null } });

    const verifyLink = `${process.env.BASE_URL || "https://padlizsanfansub.hu"}/verify-email.html?token=${rawToken}`;
    await sendMail({
      to: email,
      subject: "✉️ Erősítsd meg az email címed – PadlizsanFanSub",
      html: verificationEmailHtml(username, verifyLink),
    }).catch(e => console.error("[mail] verify send error:", e.message));

    res.json({ ok: true, needsVerification: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});
/* ================= PASSWORD RESET ================= */

/* ===== FORGOT PASSWORD ===== */
router.post("/auth/forgot-password", async (req, res) => {
  try {
    const { email: emailInput } = req.body;
    // A tárolt (pontos) e-mail-cím — kis-/nagybetű eltérés esetén is megtalálja
    const email = (await resolveStoredEmail(emailInput)) ?? emailInput;
    logSecurityEvent({ req, type: "password_reset_request",
                       details: { emailDomain: String(email || "").split("@")[1]?.toLowerCase() || null } });

    const token = randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + 1000 * 60 * 30); // 30 perc

    const result = await pool.query(
      `
      UPDATE users
      SET reset_token = $1,
          reset_expires = $2
      WHERE email = $3
      RETURNING email
      `,
      [hashToken(token), expires, email]
    );

    // Biztonság: mindig OK
    if (!result.rowCount) {
      return res.json({ ok: true });
    }

    const resetLink =
      `https://padlizsanfansub.hu/reset-password.html?token=${token}`;

    // Nem várjuk meg és nem adjuk vissza a levélküldés eredményét: létező
    // fióknál korábban SMTP-hiba esetén 500 jött (nem létezőnél 200), és a
    // küldés ideje is elárulta, hogy a cím regisztrált-e
    sendMail({
      to: email,
      subject: "🔐 Jelszó visszaállítás - PadlizsanFanSub",
      html: `
        <p>Jelszó visszaállítást kértél.</p>
        <p>
          <a href="${resetLink}">
            Új jelszó beállítása
          </a>
        </p>
        <p>Ez a link 30 percig érvényes.</p>
      `
    }).catch(e => console.error("[mail] reset send error:", e.message));

    res.json({ ok: true });
  } catch (err) {
    console.error("FORGOT PASSWORD ERROR:", err);
    res.status(500).json({ error: "Server error" });
  }
});

/* ===== RESET PASSWORD ===== */
router.post("/auth/reset-password", async (req, res) => {
  try {
    const { token, password } = req.body;
    if (!token || typeof token !== "string") {
      return res.status(400).json({ error: "Hibás vagy lejárt link." });
    }
    const pwError = validatePassword(password);
    if (pwError) return res.status(400).json({ error: pwError });

    const hash = await bcrypt.hash(password, 12);

    // A token hash-elve van tárolva. Átmenetileg (az élesítés előtt kiküldött,
    // max. 30 percig érvényes linkek miatt) a régi, nyers formát is elfogadjuk.
    const result = await pool.query(
      `
      UPDATE users
      SET password_hash = $1,
          reset_token = NULL,
          reset_expires = NULL
      WHERE (reset_token = $2 OR reset_token = $3)
        AND reset_expires > NOW()
      RETURNING id, username
      `,
      [hash, hashToken(token), token]
    );

    if (!result.rowCount) {
      return res.status(400).json({ error: "Hibás vagy lejárt link." });
    }

    // Minden korábbi bejelentkezés érvénytelen (ha valaki ellopta, kiesik)
    const { id, username } = result.rows[0];
    const killed = await destroyUserSessions(id);
    logSecurityEvent({ req, type: "password_reset_done", severity: "info", userId: id, username,
                       details: { sessionsRevoked: killed } });

    res.json({ ok: true });
  } catch (err) {
    console.error("RESET PASSWORD ERROR:", err);
    res.status(500).json({ error: "Server error" });
  }
});

/* ================= LOGIN ================= */
router.post("/auth/login", async (req, res) => {
  const { login, password, remember } = req.body;
  if (!login || !password) {
    return res.status(400).json({ error: "Missing credentials" });
  }

  try {
    const found = await findUserByLogin(login,
      `id, username, email, password_hash, role, avatar, email_verified, verified_deadline`);
    const rows = found ? [found] : [];

    const loginKey = String(login).slice(0, 120);
    // Fiókszintű zárolás: létező fióknál a fiókra (név és e-mail is ugyanaz),
    // különben a beírt névre
    const throttleKey = rows.length ? `user:${rows[0].id}` : `name:${loginKey}`;
    const lockedFor = loginLockRemaining(throttleKey);
    if (lockedFor) {
      res.setHeader("Retry-After", String(lockedFor));
      return res.status(429).json({ error: "Túl sok sikertelen próbálkozás ezzel a fiókkal, próbáld újra később." });
    }
    // Nem létező fióknál is lefut egy bcrypt-összehasonlítás (időzítés-kiegyenlítés)
    const ok = await comparePasswordSafe(password, rows[0]?.password_hash);
    if (!rows.length) {
      registerLoginFailure(throttleKey);
      logSecurityEvent({ req, type: "login_failed", severity: "info", dedupeKey: `${loginKey}|nouser`,
                         details: { login: loginKey, reason: "no_such_user" } });
      return res.status(401).json({ error: "Invalid login" });
    }

    const user = rows[0];
    if (!ok) {
      const nowLocked = registerLoginFailure(throttleKey);
      logSecurityEvent({ req, type: nowLocked ? "login_account_locked" : "login_failed",
                         severity: nowLocked ? "warn" : "info", dedupeKey: `${loginKey}|badpw`,
                         userId: user.id, username: user.username,
                         details: { login: loginKey, reason: "bad_password", admin: user.role === "admin" } });
      return res.status(401).json({ error: "Invalid login" });
    }
    clearLoginFailures(throttleKey);
    logSecurityEvent({ req, type: "login_success", userId: user.id, username: user.username,
                       dedupeKey: `ok|${user.id}`, details: { admin: user.role === "admin" } });

    // Új munkamenet-azonosító belépéskor (session fixation ellen): a
    // belépés előtti esetleges munkamenet azonosítója nem marad érvényes.
    await new Promise((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
    req.session.user = { id: user.id, username: user.username, avatar: user.avatar, role: user.role };
    if (remember) req.session.cookie.maxAge = SESSION_MAX_AGE; // 1 hét, használatkor hosszabbodik (session.js)
    await new Promise((resolve, reject) => req.session.save(err => err ? reject(err) : resolve()));

    if (!user.email_verified) {
      return res.json({ ok: true, emailPending: true, email: user.email });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

/* ── GET /auth/verify-email?token=... ────────────────────── */
router.get("/auth/verify-email", async (req, res) => {
  const { token } = req.query;
  if (!token) return res.redirect("/verify-email.html?status=invalid");

  try {
    const hashed = createHash("sha256").update(token).digest("hex");
    const { rows } = await pool.query(
      `SELECT id FROM users
       WHERE email_verification_token = $1
         AND email_verification_expires > NOW()`,
      [hashed]
    );

    if (!rows.length) return res.redirect("/verify-email.html?status=expired");

    await pool.query(
      `UPDATE users SET email_verified = true,
         email_verification_token = NULL,
         email_verification_expires = NULL,
         verified_deadline = NULL
       WHERE id = $1`,
      [rows[0].id]
    );

    res.redirect("/verify-email.html?status=success");
  } catch (err) {
    console.error("[verify-email]", err);
    res.redirect("/verify-email.html?status=error");
  }
});

/* ── POST /auth/resend-verification ─────────────────────── */
router.post("/auth/resend-verification", async (req, res) => {
  const { email: emailInput } = req.body;
  if (!emailInput) return res.status(400).json({ error: "Email megadása kötelező" });

  try {
    const email = (await resolveStoredEmail(emailInput)) ?? emailInput;
    const { rows } = await pool.query(
      `SELECT id, username, email_verified FROM users WHERE email = $1`, [email]
    );

    // Mindig OK-t küldünk (ne lehessen enumerálni)
    if (!rows.length || rows[0].email_verified) {
      return res.json({ ok: true });
    }

    const rawToken    = randomBytes(32).toString("hex");
    const hashedToken = createHash("sha256").update(rawToken).digest("hex");

    await pool.query(
      `UPDATE users SET
         email_verification_token = $1,
         email_verification_expires = NOW() + INTERVAL '24 hours'
       WHERE id = $2`,
      [hashedToken, rows[0].id]
    );

    const verifyLink = `${process.env.BASE_URL || "https://padlizsanfansub.hu"}/verify-email.html?token=${rawToken}`;
    await sendMail({
      to: email,
      subject: "✉️ Email megerősítése – PadlizsanFanSub",
      html: verificationEmailHtml(rows[0].username, verifyLink),
    }).catch(e => console.error("[mail] resend error:", e.message));

    res.json({ ok: true });
  } catch (err) {
    console.error("[resend-verify]", err);
    res.status(500).json({ error: "Server error" });
  }
});

// Ki van-e jelentkezve?
router.get("/auth/me", async (req, res) => {
  if (!req.session.user) return res.status(401).end();
  try {
    const [tierRes, userRes] = await Promise.all([
      pool.query(`SELECT tier, active FROM patreon_status WHERE user_id = $1 LIMIT 1`, [req.session.user.id]),
      pool.query(`SELECT email, email_verified, can_upload, discord_id FROM users WHERE id = $1`, [req.session.user.id]),
    ]);
    const tier = tierRes.rows[0]?.tier || null;
    res.json({
      ...req.session.user,
      tier: tierRes.rows[0]?.tier || null,
      email: userRes.rows[0]?.email || null,
      email_verified: userRes.rows[0]?.email_verified ?? true,
      can_upload: userRes.rows[0]?.can_upload || false,
      // Discord-rang ajánló sáv (layout-loader): aktív támogató, aki még nem kapcsolta össze
      discord_prompt_role: (tierRes.rows[0]?.active && ["Támogató", "Booster", "Szuper Támogató"].includes(tier)
        && userRes.rows[0] && !userRes.rows[0].discord_id
        && process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET) ? tier : null,
      can_scan: req.session.user.id === SCAN_OWNER_USER_ID,
      can_security: req.session.user.id === SCAN_OWNER_USER_ID,
    });
  } catch {
    res.json({ ...req.session.user, can_scan: req.session.user.id === SCAN_OWNER_USER_ID, can_security: req.session.user.id === SCAN_OWNER_USER_ID });
  }
});

// Logout
router.post("/auth/logout", (req, res) => {
  req.session.destroy(() => {
    res.json({ ok: true });
  });
});
// ===== WANT TO READ - LIST =====
router.get("/want", async (req, res) => {
  if (!req.session?.user?.id) {
    return res.status(401).json({ error: "Not logged in" });
  }

  try {
    const { rows } = await pool.query(
      `
      SELECT
        m.id,
        m.title,
        m.slug,
        m.cover_url,
        rp.chapter,
        rp.page
      FROM want_to_read w
      JOIN manga m ON m.id = w.manga_id
      LEFT JOIN reading_progress rp
        ON rp.manga_id = m.id
       AND rp.user_id = w.user_id
      WHERE w.user_id = $1
      ORDER BY w.created_at DESC
      `,
      [req.session.user.id]
    );

    res.json(rows);
  } catch (err) {
    console.error("GET /api/want error", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ===== WANT TO READ - EGY MANGA ÁLLAPOTA =====
router.get("/want/:slug", async (req, res) => {
  if (!req.session?.user?.id) {
    return res.status(401).json({ error: "Not logged in" });
  }

  const { slug } = req.params;

  try {
    const { rows } = await pool.query(
      `
      SELECT 1
      FROM want_to_read w
      JOIN manga m ON m.id = w.manga_id
      WHERE m.slug = $1 AND w.user_id = $2
      `,
      [slug, req.session.user.id]
    );

    res.json({ wanted: rows.length > 0 });
  } catch (err) {
    console.error("GET /api/want/:slug error", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ===== WANT TO READ - TOGGLE =====
router.post("/want/:slug", requireLogin, async (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ error: "Not logged in" });
  }

  const { slug } = req.params;

  const mangaRes = await pool.query(
    "SELECT id FROM manga WHERE slug = $1",
    [slug]
  );

  if (mangaRes.rowCount === 0) {
    return res.status(404).json({ error: "Manga not found" });
  }

  const mangaId = mangaRes.rows[0].id;

  const exists = await pool.query(
    `
    SELECT 1
    FROM want_to_read
    WHERE user_id = $1 AND manga_id = $2
    `,
    [req.session.user.id, mangaId]
  );

  if (exists.rowCount > 0) {
    // törlés
    await pool.query(
      `
      DELETE FROM want_to_read
      WHERE user_id = $1 AND manga_id = $2
      `,
      [req.session.user.id, mangaId]
    );
    return res.json({ wanted: false });
  } else {
    // beszúrás
    await pool.query(
      `
      INSERT INTO want_to_read (user_id, manga_id)
      VALUES ($1, $2)
      ON CONFLICT DO NOTHING
      `,
      [req.session.user.id, mangaId]
    );
    return res.json({ wanted: true });
  }
});

/* ================= ADMIN ================= */

router.use("/", mangaCommentsRoutes);  // /manga/:slug/comments, /manga-comments/:id (2026-11-12)
router.use("/", mangaRoutes);          // /manga, /chapters stb
router.use("/", animeSubtitlesRoutes); // /anime, /admin/anime stb
router.use(releasesRoutes);       // /new-releases
router.get("/new-manga", async (req, res) => {
  // A cache alapból NEM tartalmaz felnőtt (Hentai/Ecchi) mangát (lásd
  // server/scan.js buildNewMangaCache). 18+ módban (?adult=1, csak
  // igazoltan 18+ usernek) élő lekérdezéssel adjuk vissza CSAK a felnőtt
  // legújabb mangákat, nem a cache-t.
  const adultMode = await resolveAdultMode(pool, req);
  if (adultMode) {
    const { rows } = await pool.query(`
      SELECT m.slug, m.title, m.cover_url
      FROM manga m
      WHERE ${ADULT_GENRE_EXISTS_SQL}
      ORDER BY m.id DESC
      LIMIT 30
    `);
    return res.json(await filterExcluded(req, rows));
  }
  const data = getNewMangaCache();
  if (!Array.isArray(data) || !data.length) return res.json([]);
  // A cache-t csak a scan építi újra, a borító viszont gyakran a scan UTÁN
  // kerül fel (feltöltő/admin szerkesztés, metaadat-letöltés) — ezért a
  // borítót mindig élőben vesszük a DB-ből (2026-11-14).
  try {
    const { rows } = await pool.query(`
      SELECT DISTINCT ON (slug) slug, cover_url
      FROM manga
      WHERE slug = ANY($1) AND cover_url IS NOT NULL AND cover_url <> ''
      ORDER BY slug, id DESC
    `, [data.map(m => m.slug)]);
    const covers = new Map(rows.map(r => [r.slug, r.cover_url]));
    return res.json(await filterExcluded(req, data.map(m => covers.has(m.slug) ? { ...m, cover_url: covers.get(m.slug) } : m)));
  } catch (err) {
    console.error("[new-manga] borító-frissítés:", err.message);
    return res.json(data);
  }
});
router.use("/admin", adminRoutes);
router.use("/wishlist", wishlistRoutes);
router.use("/anilist", anilistRoutes);
router.use("/settings", settingsRoutes);
router.use("/patreon", patreonRoutes);
router.use("/discord", discordLinkRoutes);
router.use("/admin/security", securityAdminRoutes);
// OpenAI-költségek kulcsonként (admin → GPT-API fül, csak tulajdonos)
router.use("/admin/openai-costs", openaiCostsRoutes);
// a feltöltő a profilján a saját OpenAI-kulcsainak költését látja
router.use("/user/gpt-usage", gptUsageRoutes);
router.use("/polls", pollRoutes);
router.use("/stats", statsRoutes);
router.use("/announcements", announcementRoutes);
router.use("/giveaway", giveawayRoutes);
router.use("/admin", mangaAdminRoutes);
router.use("/shop", shopRoutes);
router.use("/progress", progressRoutes);
router.use("/rating", ratingRoutes);
router.use("/chat", chatRoutes);
router.use("/supporters", supportersRouter);
router.use("/blog", blogRoutes);
router.use("/admin/padli", padliAdminRoutes);
router.use("/bug-reports", bugReportsRoutes);
router.use("/chapter-bugs", chapterBugRoutes);
router.use("/uploader", uploaderRoutes);
router.use("/inpaint", requireLogin, aiLimiter("inpaint", 100), inpaintRoutes);
router.use("/translate", requireLogin, aiLimiter("translate", 200), translateRoutes);
router.use("/ocr", requireLogin, aiLimiter("ocr", 200), ocrRoutes);
router.use("/gemini-proxy", geminiProxyRoutes);
router.use("/points", pointsRoutes);
router.use("/attention", attentionRoutes);
router.use("/rec-info", recInfoRoutes);
router.use("/source-ahead", sourceAheadRoutes);   // fordítói összesítő: új részek a forrásban (2026-12-22)   // hasonló művek adatlapja (2026-12-22)
/* Bejelentkezések (2026-12-22): a saját munkamenetek listája, egyenkénti / tömeges kiléptetés.
   A munkamenet-azonosítót (sid) nem adjuk ki: helyette annak rövid kivonata az azonosító. */
const sidKey = sid => crypto.createHash("sha256").update(String(sid)).digest("hex").slice(0, 16);
router.get("/sessions", async (req, res) => {
  const uid = req.session?.user?.id;
  if (!uid) return res.status(401).json({ error: "Bejelentkezés szükséges" });
  try {
    const { rows } = await pool.query(
      `SELECT sid, sess->'meta' AS meta, (sess->>'renewedAt')::bigint AS renewed, expire
         FROM session WHERE (sess->'user'->>'id') = $1::text AND expire > now()`, [String(uid)]);
    const list = rows.map(r => ({
      id: sidKey(r.sid), current: r.sid === req.sessionID,
      ua: r.meta?.ua || null, ip: r.meta?.ip || null,
      seen: r.meta?.seen || r.renewed || null, since: r.meta?.since || null, expire: r.expire,
    })).sort((a, b) => (b.current - a.current) || ((b.seen || 0) - (a.seen || 0)));
    res.json(list);
  } catch (err) { console.error("[bejelentkezések] lista:", err.message); res.status(500).json({ error: "Szerver hiba" }); }
});
router.delete("/sessions/:id", async (req, res) => {
  const uid = req.session?.user?.id;
  if (!uid) return res.status(401).json({ error: "Bejelentkezés szükséges" });
  try {
    const { rows } = await pool.query(`SELECT sid FROM session WHERE (sess->'user'->>'id') = $1::text`, [String(uid)]);
    const hit = rows.find(r => sidKey(r.sid) === req.params.id);
    if (!hit) return res.status(404).json({ error: "Nincs ilyen bejelentkezés" });
    if (hit.sid === req.sessionID) return res.status(400).json({ error: "Ezt az eszközt a Kijelentkezés gombbal tudod kiléptetni" });
    await pool.query(`DELETE FROM session WHERE sid = $1 AND (sess->'user'->>'id') = $2::text`, [hit.sid, String(uid)]);
    res.json({ ok: true });
  } catch (err) { console.error("[bejelentkezések] törlés:", err.message); res.status(500).json({ error: "Szerver hiba" }); }
});
router.post("/sessions/others", async (req, res) => {
  const uid = req.session?.user?.id;
  if (!uid) return res.status(401).json({ error: "Bejelentkezés szükséges" });
  try { res.json({ ok: true, removed: await destroyUserSessions(uid, req.sessionID) }); }
  catch (err) { console.error("[bejelentkezések] többi:", err.message); res.status(500).json({ error: "Szerver hiba" }); }
});
/* Kizárt műfajok / címkék (2026-12-22): a felhasználó beállítása; a listákból szűrünk (lib/tag-exclude.js) */
router.get("/prefs/excluded-tags", async (req, res) => {
  if (!req.session?.user?.id) return res.status(401).json({ error: "Bejelentkezés szükséges" });
  try {
    const [prefs, g, t] = await Promise.all([
      getExcludePrefs(req.session.user.id),
      pool.query(`SELECT g.name, COUNT(*)::int n FROM genre g JOIN manga_genre mg ON mg.genre_id = g.id GROUP BY g.name ORDER BY n DESC`),
      pool.query(`SELECT t.name, COUNT(*)::int n FROM tag t JOIN manga_tag mt ON mt.tag_id = t.id GROUP BY t.name HAVING COUNT(*) >= 3 ORDER BY n DESC`),
    ]);
    res.json({ ...prefs, allGenres: g.rows, allTags: t.rows });
  } catch (err) { console.error("[kizárás] get:", err.message); res.status(500).json({ error: "Szerver hiba" }); }
});
router.put("/prefs/excluded-tags", async (req, res) => {
  if (!req.session?.user?.id) return res.status(401).json({ error: "Bejelentkezés szükséges" });
  try { res.json({ ok: true, ...(await saveExcludePrefs(req.session.user.id, req.body || {})) }); }
  catch (err) { console.error("[kizárás] put:", err.message); res.status(500).json({ error: "Szerver hiba" }); }
});   // „Figyelmet igényel” lista (2026-12-22)
router.use("/padlicrome", padlicromeRoutes);
// Külső PadliCrome: ugyanaz a router, de itt CSAK API-kulccsal (lásd requireAuth)
router.use("/pc/v1", padlicromeRoutes);
// Padlizsan Studio letöltés (tesztfázis: csak STUDIO_TESTERS)
router.use("/studio", studioRoutes);
router.use("/programs", programsRoutes);
router.use("/app", appApiRoutes);   // Android-app (2026-11-15)
router.use("/gdpr", gdprRoutes);
router.use("/patreon-invoice", patreonInvoiceRoutes);

export default router;
