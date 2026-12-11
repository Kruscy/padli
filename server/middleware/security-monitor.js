import { getClientIp } from "../lib/client-ip.js";
import { logSecurityEvent, isIpBlocked } from "../lib/security-log.js";

/* ── Biztonsági figyelő (a kérések legelején fut) ─────────────
   1. IP-tiltólista (ip_blocks tábla, admin felületről kezelhető)
   2. Sebezhetőség-kereső kérések (.env, wp-admin, .git, ../ stb.) →
      napló + azonnali 404 (a weboldalon ilyen útvonal nincs)
   3. Válasz után: 429 (korlátba futás), 403 admin útvonalon (admin-
      próbálgatás), tömeges írás (spam), kérés-áradat (DoS).
   A tömeges írás és a kérés-áradat alapból CSAK NAPLÓZ — a
   SECURITY_ENFORCE_FLOOD=1 környezeti változóval lehet élesíteni
   (akkor a küszöb fölött 429-et ad), hogy előbb lássuk a normál
   forgalom mintáját, és ne zárjunk ki valódi olvasókat. ── */

const PROBE_RE = /(^|\/)(\.env|\.git\/|\.aws\/|\.ssh\/|\.DS_Store|wp-(admin|login|content|includes|config)|xmlrpc\.php|phpmyadmin|cgi-bin\/|server-status|actuator\/|vendor\/phpunit|etc\/passwd|boaform|HNAP1|\.well-known\/security\.txt\.bak)|\.(php|asp|aspx|jsp|cgi|sql|bak|old|swp)(\?|$)|\.\.\/|%2e%2e|\$\{jndi:/i;

// Írási kérések, amik normál használatban is sűrűk lehetnek → nem számoljuk
// (az anilist/queue az olvasási állással együtt megy minden lapozáskor)
// app/download: a napi letöltési keret és az oldalszintű terheléskorlát már szabályozza (2026-11-16: téves „tömeges írás” riasztás egy támogató 190 fejezetes letöltésére)
const WRITE_EXCLUDE = /^\/api\/(game\/|app\/download|uploader|progress|anilist\/queue|chat\/send|padlicrome|translate|ocr|inpaint|gemini|discord\/sync|csp-report)/;
// Kérés-áradat számlálásnál kihagyott: képbetöltés (egy fejezet 60+ kép is
// lehet) és az olvasási állás (olvasás közben sűrűn mentődik; a régi
// listaoldalak — régi böngésző-cache-ből — mangánként kértek le állást).
// 2026-11-12: a fejléc ártalmatlan számlálói (online-szám, olvasatlan
// értesítések) sem: felébredő gépen a böngésző egyszerre pótolhatja az
// elmaradt lekéréseket (11-11 03:26: téves „kérés-áradat” riasztás).
const FLOOD_EXCLUDE = /^\/api\/(image\/|pages\/|progress(\/|$)|online-count$|bug-reports\/notifications\/unread-count$)/;
// A feltöltő kéréseit csak a válasz után számoljuk (ott már látszik a
// munkamenet): bejelentkezett feltöltő sikeres kérése nem számít — egy
// nagy feltöltés 4 párhuzamos szállal könnyen 600+ kérés/perc (2026-10-14
// és -16: téves „kérés-áradat” riasztás Ascyra feltöltésére). Belépés
// nélküli vagy elutasított kérés továbbra is számít.
const FLOOD_DEFERRED = /^\/api\/uploader\//;

const WRITE_WINDOW_MS = 5 * 60e3;
const WRITE_LIMIT_USER = 120;   // írás / 5 perc / bejelentkezett user
const WRITE_LIMIT_IP = 300;     // írás / 5 perc / IP (több fiók egy gépről)
const FLOOD_LIMIT = 600;        // /api kérés / perc / IP
const ENFORCE_FLOOD = process.env.SECURITY_ENFORCE_FLOOD === "1";

const writeCounts = new Map();  // actor → { start, n, reported }
const floodCounts = new Map();  // ip → { start, n, reported }

function bump(map, key, windowMs) {
  const now = Date.now();
  let c = map.get(key);
  if (!c || now - c.start > windowMs) { c = { start: now, n: 0, reported: false }; map.set(key, c); }
  c.n++;
  return c;
}

function countFlood(req, ip) {
  const c = bump(floodCounts, ip, 60e3);
  if (c.n > FLOOD_LIMIT && !c.reported) {
    c.reported = true;
    logSecurityEvent({ req, type: "request_flood", severity: "high", details: { count: c.n, enforced: ENFORCE_FLOOD } });
  }
  return c;
}

setInterval(() => {
  const now = Date.now();
  for (const [k, c] of writeCounts) if (now - c.start > WRITE_WINDOW_MS) writeCounts.delete(k);
  for (const [k, c] of floodCounts) if (now - c.start > 60e3) floodCounts.delete(k);
}, 60e3).unref();

export function securityMonitor(req, res, next) {
  const ip = getClientIp(req);

  // 1. Tiltólista
  if (isIpBlocked(ip)) {
    logSecurityEvent({ req, type: "blocked_request", severity: "info" });
    return res.status(403).type("text").send("Forbidden");
  }

  // 2. Scanner-próbálkozás
  let decodedPath = req.path;
  try { decodedPath = decodeURIComponent(req.originalUrl || req.url); } catch {}
  if (PROBE_RE.test(req.originalUrl || "") || PROBE_RE.test(decodedPath)) {
    logSecurityEvent({ req, type: "scanner_probe", severity: "warn" });
    return res.status(404).type("text").send("Not found");
  }

  // 3a. Kérés-áradat (/api, képek nélkül)
  const deferFlood = FLOOD_DEFERRED.test(req.path);
  if (req.path.startsWith("/api/") && !FLOOD_EXCLUDE.test(req.path) && !deferFlood) {
    const c = countFlood(req, ip);
    if (c.n > FLOOD_LIMIT && ENFORCE_FLOOD) return res.status(429).json({ error: "Túl sok kérés, próbáld újra később." });
  }

  // 3b. Válasz utáni ellenőrzések
  res.on("finish", () => {
    const status = res.statusCode;
    const p = req.originalUrl || "";
    if (deferFlood && !(req.session?.user && status < 400)) countFlood(req, ip);
    // a napi letöltési keret elfogyása várt helyzet (pl. az Android-app sorban álló letöltései), nem biztonsági esemény
    if (status === 429 && !res.locals?.quotaLimit) {
      logSecurityEvent({ req, type: "rate_limited", severity: "warn" });
    } else if (status === 403 && /^\/api\/admin(\/|$)/.test(p) && req.session?.user?.role !== "admin") {
      logSecurityEvent({ req, type: "admin_probe", severity: "warn" });
    }

    const isWrite = req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS";
    // Admin a saját admin felületén: sok egymás utáni művelet is normális
    // (pl. fejezetek feloldási idejének állítása) — ezeket az admin-műveleti
    // napló rögzíti, a tömeges-írás figyelés téves riasztást adna rájuk.
    const adminOnAdminApi = req.session?.user?.role === "admin" && /^\/api\/admin(\/|$)/.test(p);
    if (isWrite && p.startsWith("/api/") && !WRITE_EXCLUDE.test(p) && !adminOnAdminApi) {
      const uid = req.session?.user?.id;
      const checks = [[`ip:${ip}`, WRITE_LIMIT_IP]];
      if (uid) checks.push([`user:${uid}`, WRITE_LIMIT_USER]);
      for (const [actor, limit] of checks) {
        const c = bump(writeCounts, actor, WRITE_WINDOW_MS);
        if (c.n > limit && !c.reported) {
          c.reported = true;
          logSecurityEvent({ req, type: "write_burst", severity: "high", dedupeKey: actor,
                             details: { actor: uid && actor.startsWith("user:") ? `${req.session.user.username} (#${uid})` : actor, count: c.n, lastPath: p } });
        }
      }
    }
  });

  next();
}
