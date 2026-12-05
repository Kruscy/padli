import "./lib/ws-error-guard.js";
import express from "express";
import { errorHandler } from "./lib/async-errors.js";
import path from "path";
import { fileURLToPath } from "url";
import { sessionMiddleware, sessionRenewal } from "./session.js";
import helmet from "helmet";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import routes from "./routes.js";
import { pipeFetchBody, r2Fetch } from "./r2.js";
import { securityMonitor } from "./middleware/security-monitor.js";
import { getClientIp, isInternalIp } from "./lib/client-ip.js";
import { logSecurityEvent } from "./lib/security-log.js";
import userRoutes from "./routes/user.js";
import gameRoutes from "./routes/game.js";
import { activityTracker } from "./middleware/activity.js";
import { sessionRefresh } from "./middleware/session-refresh.js";
import { billingAddressGate } from "./middleware/billingAddressGate.js";
import "./discord-bot.js";
import cron from "node-cron";
import { generateBlogPost } from "./scripts/blog-auto-generator.js";
import { generateSitemap } from "./sitemap-generator.js";
import { mangaSeoMiddleware } from "./lib/manga-seo.js";

const app = express();
const PORT = process.env.PORT || 3000;
const isProd = process.env.NODE_ENV === "production";
// Az X-Forwarded-* fejléceket csak akkor fogadjuk el, ha a közvetlen
// kapcsolat belső hálózatról (a fordított proxytól / Docker-hálózatból)
// jön. A korábbi "1" bárkinek elhitte: egy proxy nélkül, közvetlenül
// csatlakozó kliens tetszőleges IP-t adhatott meg magának, és ezzel
// kijátszhatta a belépési kéréskorlátot.
app.set("trust proxy", (addr, hop) => hop === 0 && isInternalIp(addr));
/* ===== ES MODULE __dirname FIX ===== */
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/* ===== HTTP → HTTPS redirect (közvetlen, nem Cloudflare-en átmenő kérések) ===== */
if (isProd) {
  app.use((req, res, next) => {
    if (req.headers["x-forwarded-proto"] === "http") {
      return res.redirect(301, "https://" + req.headers.host + req.url);
    }
    next();
  });
}

/* ===== BIZTONSÁGI FIGYELŐ (tiltólista, scanner, áradat, spam) ===== */
app.use(securityMonitor);

/* ===== SECURITY HEADERS ===== */
const cspDirectives = {
  defaultSrc:      ["'self'"],
  scriptSrc:       ["'self'",
                    "'sha256-KbDJwwq2mVzpJQquothLjsd2EGAi2C42lhXRTSlCHJ8='",
                    "'sha256-uWTbFw+oMWAOmFt0aWbGK/DHjclUg7piNA/N+aXguMg='",
                    "'sha256-SN6gRQ39qgoFcepC8OZB+rrT0j5FXFctW1bmQUQqC/I='",
                    "https://mamato.csimota.duckdns.org",
                    ...(process.env.PADLI_API_ORIGIN ? [process.env.PADLI_API_ORIGIN] : [])],
  scriptSrcAttr:   ["'unsafe-inline'"],
  styleSrc:        ["'self'", "'unsafe-inline'",
                    "https://fonts.googleapis.com",
                    "https://cdn.jsdelivr.net"],
  fontSrc:         ["'self'", "https://fonts.gstatic.com"],
  imgSrc:          ["'self'", "data:", "blob:", "https:"],
  connectSrc:      ["'self'",
                    (process.env.SITE_URL || "").replace(/^https?/, "wss"),
                    process.env.SITE_URL || "",
                    ...(process.env.PADLI_API_ORIGIN ? [process.env.PADLI_API_ORIGIN] : [])].filter(Boolean),
  mediaSrc:        ["'self'", "https:"],
  frameSrc:        ["'none'"],
  objectSrc:       ["'none'"],
  upgradeInsecureRequests: [],
};

app.use(helmet({
  contentSecurityPolicy: {
    directives: cspDirectives,
  },
  crossOriginEmbedderPolicy: false,
  hsts: false, // Cloudflare kezeli, kettős header elkerülése
  crossOriginOpenerPolicy: isProd ? { policy: "same-origin" } : false,
  originAgentCluster: isProd,
}));

/* ── CSP Report-Only: az inline eseménykezelők (onclick= stb.) felmérése ──
   Az éles CSP még engedi őket (script-src-attr 'unsafe-inline'), mert a
   szerkesztő- és adminfelületeken sok van. Ez a második, csak jelentő
   fejléc ugyanazzal a szabályzattal, de inline kezelők nélkül: a böngésző
   minden még meglévő inline kezelőt jelent a /api/csp-report-ra (semmit
   nem tilt le). Ha a jelentések elfogynak, az éles szabályban is
   'none'-ra állítható. */
app.use(helmet.contentSecurityPolicy({
  directives: { ...cspDirectives, scriptSrcAttr: ["'none'"], reportUri: ["/api/csp-report"],
                // Report-Only fejlécben nem értelmezett → kihagyjuk
                upgradeInsecureRequests: null },
  reportOnly: true,
}));

app.use((_req, res, next) => {
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=(), display-capture=()"
  );
  next();
});

/* ===== RATE LIMITING ===== */
// A kulcs a valódi kliens-IP (Cloudflare CF-Connecting-IP, lásd
// lib/client-ip.js) — a req.ip a proxy mögött a proxy/Cloudflare címét
// adhatta, így a korlát sok felhasználó között oszlott meg.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(getClientIp(req)),
  handler: (req, res, _next, options) => {
    logSecurityEvent({ req, type: "auth_rate_limited", severity: "warn" });
    res.status(options.statusCode).json({ error: "Túl sok próbálkozás, kérjük várj 15 percet." });
  },
});
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);
app.use("/api/auth/forgot-password", authLimiter);
// A PadliCrome-bővítmény jelszavas belépése 2026-11-08 óta megszűnt (410),
// a korlát marad, ha valaki mégis próbálkozna vele.
app.use("/api/padlicrome/login", authLimiter);

// Külső PadliCrome (API-kulcsos bejárat, /api/pc/v1):
// • általános korlát kulcsonként (kulcs nélkül IP-nként): 300 kérés/perc;
// • hibás kulccsal 30 próbálkozás / 15 perc IP-nként, utána tiltás.
const pcKeyOf = req => {
  const k = req.headers["x-api-key"] || (req.headers.authorization || "").replace(/^Bearer /, "");
  return typeof k === "string" && k.startsWith("pdl_") ? "k:" + k.slice(0, 24) : null;
};
const pcLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => pcKeyOf(req) || ipKeyGenerator(getClientIp(req)),
  handler: (req, res, _next, options) => {
    logSecurityEvent({ req, type: "rate_limited", severity: "warn", details: { endpoint: "pc-api" } });
    res.status(options.statusCode).json({ error: "Túl sok kérés, lassíts egy kicsit." });
  },
});
const pcBadKeyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  requestWasSuccessful: (req, res) => res.statusCode !== 401,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => ipKeyGenerator(getClientIp(req)),
  handler: (req, res, _next, options) => {
    logSecurityEvent({ req, type: "auth_rate_limited", severity: "warn", details: { endpoint: "pc-api" } });
    res.status(options.statusCode).json({ error: "Túl sok hibás API-kulcs, próbáld újra 15 perc múlva." });
  },
});
app.use("/api/pc/v1", pcBadKeyLimiter, pcLimiter);

// Megerősítő e-mail újraküldése: tetszőleges címre küld levelet, ezért
// szigorúbb korlát (e-mail-bombázás és a levélküldő hírnevének védelme).
const resendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(getClientIp(req)),
  handler: (req, res, _next, options) => {
    logSecurityEvent({ req, type: "auth_rate_limited", severity: "warn", details: { endpoint: "resend-verification" } });
    res.status(options.statusCode).json({ error: "Túl sok kérés, próbáld újra később." });
  },
});
app.use("/api/auth/resend-verification", resendLimiter);

/* ===== WEBHOOK ENDPOINTOK - raw body kell, ezért json() ELÉ ===== */
app.use("/api/shop/webhook", express.raw({ type: "application/json" }));
app.use("/api/patreon/webhook", express.raw({ type: "application/json" }));
/* ===== BODY PARSER ===== */
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: false }));
/* ===== SESSION (AUTH) — lásd server/session.js ===== */
app.use(sessionMiddleware);
app.use(sessionRenewal);

/* ===== BUILD VERSION (cache busting) ===== */
import { readFileSync, statSync } from "fs";
import { deviceOf } from "./lib/device.js";
import { resolveInside } from "./lib/safe-path.js";
const BUILD_VER = Date.now().toString(36);
const PUBLIC_DIR = path.join(__dirname, "../public");

function injectVersion(html) {
  return html.replace(/(href|src)="(\/(?:css|js)\/[^"]+)"/g, (_, attr, url) =>
    `${attr}="${url}${url.includes("?") ? "&" : "?"}v=${BUILD_VER}"`
  );
}

/* ===== STATIC FRONTEND ===== */
app.use('/downloads', express.static(path.join(PUBLIC_DIR, 'downloads')));

/* Oldalsáv készülék szerint (2026-11-15; a .html-kiszolgáló ELŐTT kell lennie): telefonon nincs Windows-os
   Studio-letöltés, gépen és iPhone-on nincs Android-app link */
app.get("/partials/sidebar.html", (req, res, next) => {
  let html;
  try { html = readFileSync(path.join(PUBLIC_DIR, "partials", "sidebar.html"), "utf8"); } catch { return next(); }
  const dev = deviceOf(req);
  if (dev !== "desktop") html = html.replace(/\s*<a href="\/api\/studio\/download"[^>]*>[^<]*<\/a>/, "");
  if (dev !== "android") html = html.replace(/\s*<a href="\/app\.html"[^>]*>[^<]*<\/a>/, "");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Vary", "User-Agent");
  res.type("html").send(html);
});



// chapters.html?slug= → a mű saját címe/leírása a Google-nek (a verziózó réteg ELŐTT)
app.use(mangaSeoMiddleware(PUBLIC_DIR, html => injectVersion(html)));

// Minden .html kérést verzióval szolgálunk ki. A verziózott HTML-t
// memóriában tartjuk (a fájl módosítási ideje alapján frissül), nem
// olvassuk és alakítjuk át minden oldalbetöltésnél.
const htmlCache = new Map(); // fájl → { mtimeMs, html }
app.use((req, res, next) => {
  if (!req.path.endsWith(".html")) return next();
  let rel;
  try { rel = decodeURIComponent(req.path); } catch { return next(); }
  const filePath = resolveInside(PUBLIC_DIR, "." + rel);
  if (!filePath) return next();
  try {
    const { mtimeMs } = statSync(filePath);
    let hit = htmlCache.get(filePath);
    if (!hit || hit.mtimeMs !== mtimeMs) {
      hit = { mtimeMs, html: injectVersion(readFileSync(filePath, "utf8")) };
      htmlCache.set(filePath, hit);
    }
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(hit.html);
  } catch { next(); }
});

// Verziózott CSS/JS: a tartalom egy verzión belül nem változik, a
// böngésző és a Cloudflare egy évig tárolhatja (eddig max-age=0 → minden
// oldalbetöltésnél újraellenőrzés). CSAK az injectVersion által beírt,
// újraindításonként változó BUILD_VER-re: a JS-fájlokba kézzel írt ?v=
// értékek (pl. layout-loader.js → chat.js?v=…) nem változnak a tartalommal
// együtt, azokra egy éves tárolás a régi fájlt ragasztaná a böngészőkbe.
// Verzió nélkül / kézi verzióval marad az ETag-alapú újraellenőrzés.
app.use((req, res, next) => {
  if ([].concat(req.query.v || []).includes(BUILD_VER) && /^\/(css|js)\//.test(req.path)) {
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  } else if (req.path.startsWith("/assets/")) {
    res.setHeader("Cache-Control", "public, max-age=86400");
  }
  next();
});

// Rövid link a Discord-rang összekapcsoláshoz (Discord-üzenet, sáv)
app.get(["/discord-rang", "/discord-rang/"], (req, res) => res.redirect(302, "/api/discord/connect"));
app.use(express.static(PUBLIC_DIR));
app.use(activityTracker);

/* ===== API ROUTES ===== */
app.use("/api", sessionRefresh);
app.use("/api", billingAddressGate);
app.use("/api/game", gameRoutes);   // Padlizsán-város (2026-12-04)
app.use("/api", routes);
app.use("/api/user", userRoutes);
app.use("/uploads", express.static("uploads"));
// R2-fallback: ha a fájl nincs meg helyben (pl. a migrate-to-r2.js már
// feltöltötte és törölte a helyi másolatát), az express.static next()-tel
// idáig enged — ilyenkor R2-ről proxyzzuk ugyanazt a relatív útvonalat
// (uploads/<path> kulcs alatt, lásd server/r2.js localPathToR2Key).
app.get("/uploads/*", async (req, res) => {
  // req.params[0] a "*" által elfogott RELATÍV rész (pl. "avatars/1.png"),
  // NEM req.path — az a teljes "/uploads/avatars/1.png"-t adná vissza,
  // ami duplázott "uploads/uploads/..." R2-kulcsot eredményezne.
  const rel = req.params[0] || "";
  if (rel.includes("..")) return res.status(400).end();
  const R2_PUBLIC = process.env.R2_PUBLIC_URL;
  const key = `uploads/${rel}`;
  try {
    const r2Res = await r2Fetch(key); // hitelesítve, nem a publikus címen
    if (!r2Res.ok) return res.status(404).end();
    res.setHeader("Content-Type", r2Res.headers.get("content-type") || "application/octet-stream");
    res.setHeader("Cache-Control", "public, max-age=86400");
    pipeFetchBody(r2Res.body, res, key);
  } catch {
    res.status(404).end();
  }
});

/* ===== SPA FALLBACK ===== */
// Blog statikus oldalak – NE irányítsa át az index.html-re
app.get("/blog", (req, res) => {
  res.redirect(301, "/blog/");
});
app.get("/blog/", (req, res) => {
  res.sendFile(path.join(__dirname, "../public/blog/index.html"));
});
app.get("/blog/:slug", (req, res, next) => {
  // Csak egyszerű slug ("../" és egyéb útvonalrész nem kerülhet a fájlnévbe)
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(req.params.slug)) return next();
  const file = path.join(__dirname, "../public/blog", req.params.slug + ".html");
  res.sendFile(file, err => {
    if (err) res.status(404).sendFile(path.join(__dirname, "../public/index.html"));
  });
});
// Hiányzó fájl (kép, szkript, stílus…) → valódi 404, gyorsítótár nélkül. Korábban a főoldal HTML-je ment ki 200-zal,
// és a Cloudflare ezt tárolta el pl. egy később elkészült portré helyett (2026-12-05).
app.get(/\.(?:webp|png|jpe?g|gif|svg|ico|js|mjs|css|json|map|woff2?|ttf|ogg|mp3|wav|txt|xml|apk|zip)$/i, (req, res) => {
  res.status(404).set("Cache-Control", "no-store").end();
});
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "../public/index.html"));
});

/* ===== HIBAKEZELŐ (mindig a route-ok után) ===== */
app.use(errorHandler);

/* ===== BLOG AUTO-GENERÁTOR CRON (H/Sze/P 10:00) ===== */
// Heti 3 poszt: hétfő, szerda, péntek reggel 10-kor
cron.schedule("0 10 * * 1,3,5", async () => {
  console.log("[BlogCron] Automatikus blog poszt generálás indítása...");
  try {
    const post = await generateBlogPost();
    if (post) {
      console.log(`[BlogCron] Létrehozva: ${post.slug}`);
      await generateSitemap();
    } else console.log("[BlogCron] Nincs új téma a listában.");
  } catch (err) {
    console.error("[BlogCron] Hiba:", err.message);
  }
}, { timezone: "Europe/Budapest" });

/* ===== HETI MANGA-POSZTER A FACEBOOKRA ===== */
// Heti 2x (2026-11-15): hétfő + péntek 19:00 előnézet a #riasztás csatornába
// (gombok: Mehet / Újra / Másik / Kihagyás), kedd + szombat 11:00 kiposztolás.
// Nem a blog napjain (H/Sze/P).
const posterPreview = import("./lib/manga-poster-preview.js")
  .catch(err => { console.error("[PosterCron] modul betöltési hiba:", err.message); return null; });
cron.schedule("0 19 * * 1,5", async () => {
  if (/^(1|true|yes|igen)$/i.test(String(process.env.SOCIAL_MEDIA_DISABLED || "").trim())) return; // médiás főkapcsoló
  if (!process.env.FB_PAGE_ID || !process.env.FB_PAGE_TOKEN) return;
  try { await (await posterPreview)?.createPreview(); }
  catch (err) { console.error("[PosterCron] előnézet hiba:", err.message); }
}, { timezone: "Europe/Budapest" });
cron.schedule("0 11 * * 2,6", async () => {
  if (/^(1|true|yes|igen)$/i.test(String(process.env.SOCIAL_MEDIA_DISABLED || "").trim())) return; // médiás főkapcsoló
  if (!process.env.FB_PAGE_ID || !process.env.FB_PAGE_TOKEN) return;
  try { await (await posterPreview)?.publishWeekly(); }
  catch (err) { console.error("[PosterCron] posztolás hiba:", err.message); }
}, { timezone: "Europe/Budapest" });

/* ===== INSTAGRAM LAPOZÓS RÉSZLET (2026-11-15) ===== */
// Minden nap 16:00 előnézet a #media csatornába (este munka után el lehet dönteni),
// másnap 10:00 kimegy a TikTokra (Publer), K/Cs/Szo az Instagramra is.
const snippetPreview = import("./lib/ig-snippet-preview.js")
  .catch(err => { console.error("[SnippetCron] modul betöltési hiba:", err.message); return null; });
cron.schedule("0 16 * * *", async () => {
  if (/^(1|true|yes|igen)$/i.test(String(process.env.SOCIAL_MEDIA_DISABLED || "").trim())) return; // médiás főkapcsoló
  if (!process.env.PUBLER_API_KEY && !process.env.IG_USER_ID) return;
  try { await (await snippetPreview)?.createSnippetPreview(); }
  catch (err) { console.error("[SnippetCron] előnézet hiba:", err.message); }
}, { timezone: "Europe/Budapest" });
cron.schedule("0 10 * * *", async () => {
  if (/^(1|true|yes|igen)$/i.test(String(process.env.SOCIAL_MEDIA_DISABLED || "").trim())) return; // médiás főkapcsoló
  if (!process.env.PUBLER_API_KEY && !process.env.IG_USER_ID) return;
  try { await (await snippetPreview)?.publishSnippet(); }
  catch (err) { console.error("[SnippetCron] posztolás hiba:", err.message); }
}, { timezone: "Europe/Budapest" });

/* #media: szöveges admin-visszajelzés az előnézetekre (2026-11-15) */
import("./lib/social-feedback.js").catch(err => console.error("[feedback] modul betöltési hiba:", err.message));

/* ===== SITEMAP NAPI FRISSÍTÉS (új mangák/fejezetek) ===== */
cron.schedule("30 4 * * *", () => {
  generateSitemap().catch(e => console.error("[Sitemap] Napi frissítés hiba:", e.message));
}, { timezone: "Europe/Budapest" });

/* ===== START SERVER ===== */
app.listen(PORT, "0.0.0.0", async () => {
  console.log(`🍆 PadlizsanFanSub running on port ${PORT}`);
  try { await generateSitemap(); } catch (e) { console.error("[Sitemap] Indulási hiba:", e.message); }
});
