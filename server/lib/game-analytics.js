/* ── 12-06: játék-napló elemzéshez (a user kérése: „szerdáig logolnunk kell szinte mindent”) ──
   game_log: minden játékbeli művelet (POST) és a fontosabb nézegetések (bolt, kérések, napló…): ki, mit, milyen adatokkal,
             sikerült-e, pénz előtte/utána, és a válasz lényege (üzenet, eredmény: tárgy, csillag, darab, XP, bér).
   game_snapshots: 10 percenként: ki hol van (térképenként), a városi boltok készlete; óránként: a gazdaság összképe
             (pénz összesen, tárgyak a táskákban, a játékosboltok kínálata, bérföldek vetése, futó kicsi segédek).
   Kikapcsolás: GAME_ANALYTICS=0 a .env-ben. Kiértékelés: node server/scripts/game-report.mjs [napok] */
import { pool } from "../db.js";
import { allPlayers } from "./game-town.js";

const ON = process.env.GAME_ANALYTICS !== "0";
const SKIP_GET = new Set(["/state", "/explore", "/explore/all", "/herald", "/party", "/top", "/avatar/options", "/avatar/site"]);
const LOG_GET = /^\/(shop|npcstock|requests|journal|inn|mercs|profile|bounties|guildreq|player\/\d+|questlog|special|contrib)$/;   /* a /who pár másodpercenként frissül: nem naplózzuk */
const RES_KEYS = ["item", "q", "qty", "xp", "pay", "reward", "served", "perfect", "lost", "burnt", "today", "total", "fall", "capped", "lucky", "levelUp", "level", "gain", "n", "price", "id"];

const clip = (v, n = 300) => typeof v === "string" ? (v.length > n ? v.slice(0, n) + "…" : v) : v;
function cleanBody(b) {
  if (!b || typeof b !== "object") return null;
  const out = {};
  for (const [k, v] of Object.entries(b)) {
    if (k === "token") continue;
    if (Array.isArray(v)) out[k] = JSON.stringify(v).length > 1500 ? { len: v.length, head: v.slice(0, 20) } : v;
    else if (v && typeof v === "object") out[k] = JSON.stringify(v).length > 1500 ? "(nagy)" : v;
    else out[k] = clip(v);
  }
  return Object.keys(out).length ? out : null;
}
function cleanRes(j) {
  if (!j || typeof j !== "object") return null;
  const out = {};
  if (j.msg) out.msg = clip(String(j.msg), 240);
  if (j.error) out.error = clip(String(j.error), 240);
  const r = j.result;
  if (r && typeof r === "object") {
    const rr = {};
    for (const k of RES_KEYS) if (r[k] != null) rr[k] = r[k];
    if (Array.isArray(r.made)) rr.made = r.made.slice(0, 40);
    if (Array.isArray(r.shelf)) rr.shelf = r.shelf.length;
    if (Object.keys(rr).length) out.result = rr;
  }
  for (const k of ["minq", "token"]) if (j[k] != null && k !== "token") out[k] = j[k];
  return Object.keys(out).length ? out : null;
}
/* Express köztes réteg: a játék-útvonalak elé (bejelentkezés után) */
export function gameLogMiddleware(req, res, next) {
  if (!ON) return next();
  const uid = req.session?.user?.id, path = req.path;
  const isPost = req.method === "POST";
  if (!uid || (!isPost && (SKIP_GET.has(path) || !LOG_GET.test(path)))) return next();
  const t0 = Date.now();
  let body = null, coinsBefore = null;
  const origJson = res.json.bind(res);
  res.json = j => { body = j; return origJson(j); };
  res.on("finish", () => {
    const j = body || {};
    const coinsAfter = typeof j.coins === "number" ? j.coins : null;
    const map = allPlayers().find(p => p.id === uid)?.map || null;
    pool.query(`INSERT INTO game_log (user_id, kind, ok, map, coins_before, coins_after, ms, body, res) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [uid, (isPost ? "" : "GET ") + path, res.statusCode < 400, map, coinsBefore, coinsAfter, Date.now() - t0, isPost ? cleanBody(req.body) : (Object.keys(req.query || {}).length ? req.query : null), cleanRes(j)])
      .catch(e => console.error("[játék-napló]", e.message));
  });
  if (!isPost) return next();
  pool.query(`SELECT coins FROM game_players WHERE user_id = $1`, [uid]).then(r => { coinsBefore = r.rows[0]?.coins ?? null; }).catch(() => {}).finally(next);
}
/* egyedi esemény (pl. harc vége, WebSocket-ből) */
export function logEvent(uid, kind, data, map = null) {
  if (!ON) return;
  pool.query(`INSERT INTO game_log (user_id, kind, map, body) VALUES ($1, $2, $3, $4)`, [uid, kind, map, data || null]).catch(e => console.error("[játék-napló]", e.message));
}
/* pillanatképek */
async function snap10() {
  const ps = allPlayers(), byMap = {};
  for (const p of ps) byMap[p.map] = (byMap[p.map] || 0) + 1;
  await pool.query(`INSERT INTO game_snapshots (kind, data) VALUES ('online', $1)`, [{ n: ps.length, byMap, players: ps.map(p => ({ id: p.id, map: p.map })) }]);
  const { rows: stock } = await pool.query(`SELECT shop, item, q, qty FROM game_npc_stock WHERE qty > 0 ORDER BY shop, item, q`);
  await pool.query(`INSERT INTO game_snapshots (kind, data) VALUES ('npc_stock', $1)`, [JSON.stringify(stock)]);
}
async function snapHour() {
  const q = s => pool.query(s).then(r => r.rows);
  const [coins] = await q(`SELECT count(*)::int players, COALESCE(sum(coins),0)::bigint coins, COALESCE(max(coins),0)::int max FROM game_players`);
  const items = await q(`SELECT item, q, sum(qty)::int qty, count(DISTINCT user_id)::int owners FROM game_items WHERE qty > 0 GROUP BY item, q ORDER BY item, q`);
  const pshops = await q(`SELECT s.user_id, s.item, s.q, s.qty, s.price FROM game_shop_stock s WHERE s.qty > 0`);
  const crops = await q(`SELECT crop, count(*)::int beds FROM game_farm_beds GROUP BY crop`);
  const jobs = await q(`SELECT recipe, count(*)::int n, sum(total - done)::int left FROM game_jobs WHERE status = 'run' GROUP BY recipe`);
  const rich = await q(`SELECT user_id, coins FROM game_players ORDER BY coins DESC LIMIT 30`);
  await pool.query(`INSERT INTO game_snapshots (kind, data) VALUES ('economy', $1)`, [JSON.stringify({ coins, rich, items, pshops, crops, jobs })]);
}
if (ON) {
  setInterval(() => snap10().catch(e => console.error("[játék-napló] pillanatkép:", e.message)), 10 * 60e3).unref();
  setInterval(() => snapHour().catch(e => console.error("[játék-napló] óránkénti:", e.message)), 60 * 60e3).unref();
  setTimeout(() => { snap10().catch(() => {}); snapHour().catch(e => console.error("[játék-napló] óránkénti:", e.message)); }, 30e3).unref();
}
