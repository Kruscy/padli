/* ── Padlizsán-város: közös, valós idejű városi tér (2026-12-04) ──
   A chat WebSocket-kapcsolatán fut, „g:” kezdetű üzenetekkel. Csak a játékba belépett kapcsolatok
   kapják a játék-üzeneteket, a chat-kliensek semmit nem vesznek észre belőle.
   Helyszínek: a város és a házak belseje (MAPS). Mindenki csak az egy helyszínen lévőket látja.
   Rácsalapú mozgás: a kliens a célmezőt küldi, a szerver ellenőrzi (szomszédos, járható, nem túl gyors);
   ajtóra (átjáróra) lépve másik helyszínre kerül. 10-szer másodpercenként küldi szét a változásokat.
   Amíg készül: csak adminok (GAME_OPEN=1 a .env-ben → minden belépett felhasználó). */
import { MAPS, mapOf, LOCKED } from "../../public/js/game/town-map.js";
import { pool } from "../db.js";

const players = new Map();
/* Privát szobák bútorai (mapId → foglalt mezők) — a game.js tölti be belépéskor és frissíti elhelyezéskor */
export const extraBlocked = new Map();
export const roomHooks = { onEnter: null, onLeave: null, canEnter: null, roomInfo: null, onBattle: null, mobBlocked: null, onMove: null };          // ws → { id, name, role, map, x, y, dir, look, lastSay, moves }
const dirty = new Set();
const MAX_PLAYERS = 60;

const pub = p => ({ id: p.id, name: p.name, x: p.x, y: p.y, dir: p.dir, look: p.look, sprite: p.sprite || null });
const send = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
function toMap(mapId, o, except) {
  const msg = JSON.stringify(o);
  for (const [ws, p] of players) if (p.map === mapId && ws !== except && ws.readyState === 1) ws.send(msg);
}
const inMap = (mapId, except) => [...players.values()].filter(p => p.map === mapId && p !== except).map(pub);

export function gameAllowed(user) {
  return !!user && (process.env.GAME_OPEN === "1" || user.role === "admin");
}

/* A wss 'connection' eseményéből: getUser = a kapcsolat felhasználója (session vagy app-token) */
export function attachGame(ws, getUser) {
  ws.on("message", async raw => {
    let m;
    try { m = JSON.parse(String(raw)); } catch { return; }
    if (typeof m?.t !== "string" || !m.t.startsWith("g:")) return;
    if (m.t === "g:ping") return;   // életjel: a Cloudflare kb. 100 mp csend után bontja a kapcsolatot

    if (m.t === "g:join") {
      if (players.has(ws)) return;
      const user = await getUser().catch(() => null);
      if (!gameAllowed(user)) return send(ws, { t: "g:denied" });
      if (players.size >= MAX_PLAYERS) return send(ws, { t: "g:full" });
      // ugyanaz a felhasználó másik lapon: a régit kiléptetjük
      for (const [ows, op] of players) if (op.id === user.id) { leave(ows); send(ows, { t: "g:kicked" }); }
      const [sx, sy] = MAPS.town.spawn;
      const p = { id: user.id, name: String(user.username || "?").slice(0, 24), role: user.role, map: "town",
                  x: sx, y: sy, dir: "down", look: user.id % 8, lastSay: 0, moves: [] };
      // a karakterkészítőben választott pixeles figura (ha van), és ahol legutóbb volt (újracsatlakozás, újraindítás után is)
      const row = (await pool.query(`SELECT sprite_file, last_map, last_x, last_y, last_dir FROM game_players WHERE user_id = $1`, [user.id]).catch(() => ({ rows: [] }))).rows[0];
      p.sprite = row?.sprite_file || null;
      const back = row?.last_map && restorable(row.last_map, user.id) ? mapOf(row.last_map) : null;
      if (back && !back.blocked(row.last_x, row.last_y) && !back.portal(row.last_x, row.last_y)) {
        if (row.last_map !== "town" && roomHooks.onEnter) await roomHooks.onEnter(row.last_map, user.id).catch(() => {});
        Object.assign(p, { map: row.last_map, x: row.last_x, y: row.last_y, dir: row.last_dir || "down" });
      }
      p.savedKey = `${p.map}|${p.x}|${p.y}`;
      if (players.has(ws)) return;
      players.set(ws, p);
      send(ws, { t: "g:welcome", map: p.map, you: pub(p), players: inMap(p.map, p), online: players.size, ...(p.map !== "town" ? roomHooks.roomInfo?.(p.map) || {} : {}) });
      toMap(p.map, { t: "g:join", p: pub(p) }, ws);
      ws.once("close", () => leave(ws));
      return;
    }

    const p = players.get(ws);
    if (!p) return;
    if (m.t.startsWith("g:b_")) { if (roomHooks.onBattle) roomHooks.onBattle(p, m).catch(e => console.error("[harc]", e)); return; }

    if (m.t === "g:move") {
      const x = m.x | 0, y = m.y | 0, now = Date.now(), map = mapOf(p.map);
      // legfeljebb 8 lépés / mp (a kliens ~6,6-ot tesz), csak szomszédos mező
      p.moves = p.moves.filter(t => now - t < 1000);
      if (p.inBattle || p.moves.length >= 8 || Math.abs(x - p.x) + Math.abs(y - p.y) !== 1) return send(ws, { t: "g:pos", x: p.x, y: p.y });
      p.moves.push(now);
      const portal = map.portal(x, y);
      if (portal && MAPS[portal.map]) {           // ajtó: át a másik helyszínre
        // privát ház/bolt: mindenkinek a saját példánya („home:<id>”)
        const target = portal.private ? `${portal.map}:${p.id}` : portal.map;
        // zárt ajtó (pl. titkos bolt jelszó nélkül)
        if (roomHooks.canEnter) {
          const deny = await roomHooks.canEnter(target, p.id).catch(() => "Zárva.");
          if (deny) { send(ws, { t: "g:toast", text: deny }); return send(ws, { t: "g:pos", x: p.x, y: p.y }); }
        }
        if (roomHooks.onEnter) await roomHooks.onEnter(target, p.id).catch(e => console.error("[város] szoba betöltése:", e.message));
        toMap(p.map, { t: "g:leave", id: p.id }, ws);
        dirty.delete(p);
        const fromMap = p.map;
        Object.assign(p, { map: target, x: portal.x, y: portal.y, dir: portal.dir });
        send(ws, { t: "g:room", map: p.map, you: pub(p), players: inMap(p.map, p), online: players.size, ...(roomHooks.roomInfo?.(p.map) || {}) });
        toMap(p.map, { t: "g:join", p: pub(p) }, ws);
        // kilépés egy helyről (pl. a fogadóból műszak közben → a Fogadós utánad dobja az erszényt)
        if (roomHooks.onLeave) {
          const r = await roomHooks.onLeave(fromMap, target, p.id).catch(e => { console.error("[város] kilépés:", e.message); return null; });
          if (r?.purse) send(ws, { t: "g:purse", amount: r.purse, x: portal.x, y: portal.y - 1 });
        }
        return;
      }
      if (map.blocked(x, y) || extraBlocked.get(p.map)?.has(`${x},${y}`) || roomHooks.mobBlocked?.(p.map, x, y)) return send(ws, { t: "g:pos", x: p.x, y: p.y });   // visszaigazítás (az élő szörny elállja az utat)
      p.dir = x > p.x ? "right" : x < p.x ? "left" : y > p.y ? "down" : "up";
      p.x = x; p.y = y;
      dirty.add(p);
      if (roomHooks.onMove) Promise.resolve(roomHooks.onMove(p)).catch(e => console.error("[város] lépés-hook:", e.message));
      return;
    }

    if (m.t === "g:say") {
      const text = String(m.text || "").replace(/\s+/g, " ").trim().slice(0, 120);
      const now = Date.now();
      if (!text || now - p.lastSay < 1200) return;
      p.lastSay = now;
      toMap(p.map, { t: "g:say", id: p.id, text });
    }
  });
}

/* hova lehet visszatenni: létező helyszín; privát (home:/shop:) csak a sajátja; zárt ajtó mögé nem */
function restorable(mapId, uid) {
  if (!mapOf(mapId)) return false;
  const [base, owner] = String(mapId).split(":");
  if (owner && +owner !== uid) return false;
  return !LOCKED[base];
}
async function savePos(p) {
  const key = `${p.map}|${p.x}|${p.y}`;
  if (p.savedKey === key) return;
  p.savedKey = key;
  await pool.query(`UPDATE game_players SET last_map = $2, last_x = $3, last_y = $4, last_dir = $5 WHERE user_id = $1`, [p.id, p.map, p.x, p.y, p.dir]).catch(() => {});
}
setInterval(() => { for (const p of players.values()) savePos(p); }, 15000).unref();   // 15 mp-enként (újraindításkor is megmarad)
function leave(ws) {
  const p = players.get(ws);
  if (!p) return;
  savePos(p);
  players.delete(ws);
  dirty.delete(p);
  toMap(p.map, { t: "g:leave", id: p.id });
}

setInterval(() => {
  if (!dirty.size) return;
  const byMap = new Map();
  for (const p of dirty) {
    if (!byMap.has(p.map)) byMap.set(p.map, []);
    byMap.get(p.map).push({ id: p.id, x: p.x, y: p.y, dir: p.dir });
  }
  dirty.clear();
  for (const [mapId, ups] of byMap) toMap(mapId, { t: "g:upd", ups });
}, 100).unref();

export const gameStats = () => ({ players: players.size });
/* Új megjelenés (karakterkészítő, Borbély): a figura azonnal frissül mindenkinél, aki ugyanott van */
export function setLook(userId, sprite) {
  for (const [ws, p] of players) if (p.id === userId) { p.sprite = sprite; toMap(p.map, { t: "g:look", id: p.id, sprite }); }
}
/* A REST-műveletek (bolt, készítés, gyűjtés) ehhez ellenőrzik, hol áll a játékos */
/* a harcmotornak: üzenet egy játékosnak / egy helyszínen állóknak, harci állapot */
/* Átvitel egy másik helyszínre (pl. visszatérés-tekercs): ugyanúgy, mintha ajtón lépett volna át */
export async function teleport(userId, map, x, y, dir = "down") {
  for (const [ws, p] of players) {
    if (p.id !== userId) continue;
    if (p.inBattle) return false;
    const fromMap = p.map;
    toMap(p.map, { t: "g:leave", id: p.id }, ws);
    dirty.delete(p);
    Object.assign(p, { map, x, y, dir });
    send(ws, { t: "g:room", map: p.map, you: pub(p), players: inMap(p.map, p), online: players.size, ...(roomHooks.roomInfo?.(p.map) || {}) });
    toMap(p.map, { t: "g:join", p: pub(p) }, ws);
    if (roomHooks.onLeave) await roomHooks.onLeave(fromMap, map, p.id).catch(() => null);
    return true;
  }
  return false;
}
export function sendToUser(userId, o) { for (const [ws, p] of players) if (p.id === userId) send(ws, o); }
export function sendToMap(mapId, o) { toMap(mapId, o); }
export function playerObj(userId) { for (const p of players.values()) if (p.id === userId) return p; return null; }
export const allPlayers = () => [...players.values()];
export function playersInMap(mapId) { return [...players.values()].filter(p => p.map === mapId); }
export function wherePlayer(userId) {
  for (const p of players.values()) if (p.id === userId) return { map: p.map, x: p.x, y: p.y };
  return null;
}
