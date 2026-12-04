/* ── Padlizsán-város: közös, valós idejű városi tér (2026-12-04) ──
   A chat WebSocket-kapcsolatán fut, „g:” kezdetű üzenetekkel. Csak a játékba belépett kapcsolatok
   kapják a játék-üzeneteket, a chat-kliensek semmit nem vesznek észre belőle.
   Rácsalapú mozgás: a kliens a célmezőt küldi, a szerver ellenőrzi (pályán belül, szomszédos,
   járható, nem túl gyors), és 10-szer másodpercenként szétküldi a változásokat.
   Amíg készül: csak adminok (GAME_OPEN=1 a .env-ben → minden belépett felhasználó). */
import { TOWN } from "../../public/js/game/town-map.js";

const players = new Map();          // ws → { id, name, role, x, y, dir, lastMove, lastSay, moves }
const dirty = new Set();
const MAX_PLAYERS = 60;

const solid = (x, y) => x < 0 || y < 0 || x >= TOWN.w || y >= TOWN.h || TOWN.blocked(x, y);
const pub = p => ({ id: p.id, name: p.name, x: p.x, y: p.y, dir: p.dir, look: p.look });
const send = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
function toAll(o, except) {
  const msg = JSON.stringify(o);
  for (const ws of players.keys()) if (ws !== except && ws.readyState === 1) ws.send(msg);
}

export function gameAllowed(user) {
  return !!user && (process.env.GAME_OPEN === "1" || user.role === "admin");
}

/* A wss 'connection' eseményéből: user = a kapcsolat felhasználója (session vagy app-token) */
export function attachGame(ws, getUser) {
  ws.on("message", async raw => {
    let m;
    try { m = JSON.parse(String(raw)); } catch { return; }
    if (typeof m?.t !== "string" || !m.t.startsWith("g:")) return;

    if (m.t === "g:join") {
      if (players.has(ws)) return;
      const user = await getUser().catch(() => null);
      if (!gameAllowed(user)) return send(ws, { t: "g:denied" });
      if (players.size >= MAX_PLAYERS) return send(ws, { t: "g:full" });
      // ugyanaz a felhasználó másik lapon: a régit kiléptetjük
      for (const [ows, op] of players) if (op.id === user.id) { leave(ows); send(ows, { t: "g:kicked" }); }
      const [sx, sy] = TOWN.spawn;
      const p = { id: user.id, name: String(user.username || "?").slice(0, 24), role: user.role,
                  x: sx, y: sy, dir: "down", look: user.id % 8, lastMove: 0, lastSay: 0, moves: [] };
      players.set(ws, p);
      send(ws, { t: "g:welcome", you: pub(p), players: [...players.values()].filter(o => o !== p).map(pub) });
      toAll({ t: "g:join", p: pub(p) }, ws);
      ws.once("close", () => leave(ws));
      return;
    }

    const p = players.get(ws);
    if (!p) return;

    if (m.t === "g:move") {
      const x = m.x | 0, y = m.y | 0, now = Date.now();
      // legfeljebb 8 lépés / mp (a kliens ~6,6-ot tesz), csak szomszédos, járható mező
      p.moves = p.moves.filter(t => now - t < 1000);
      const ok = p.moves.length < 8 && Math.abs(x - p.x) + Math.abs(y - p.y) === 1 && !solid(x, y);
      if (!ok) return send(ws, { t: "g:pos", x: p.x, y: p.y });   // visszaigazítás
      p.moves.push(now);
      p.dir = x > p.x ? "right" : x < p.x ? "left" : y > p.y ? "down" : "up";
      p.x = x; p.y = y;
      dirty.add(p);
      return;
    }

    if (m.t === "g:say") {
      const text = String(m.text || "").replace(/\s+/g, " ").trim().slice(0, 120);
      const now = Date.now();
      if (!text || now - p.lastSay < 1200) return;
      p.lastSay = now;
      toAll({ t: "g:say", id: p.id, text });
    }
  });
}

function leave(ws) {
  const p = players.get(ws);
  if (!p) return;
  players.delete(ws);
  dirty.delete(p);
  toAll({ t: "g:leave", id: p.id });
}

setInterval(() => {
  if (!dirty.size) return;
  const ups = [...dirty].map(p => ({ id: p.id, x: p.x, y: p.y, dir: p.dir }));
  dirty.clear();
  toAll({ t: "g:upd", ups });
}, 100).unref();

export const gameStats = () => ({ players: players.size });
