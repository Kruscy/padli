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
    if (m.t.startsWith("g:p_")) return partyMsg(ws, p, m);   // 12-06: csapat
    if (m.t.startsWith("g:b_")) { if (roomHooks.onBattle) roomHooks.onBattle(p, m).catch(e => console.error("[harc]", e)); return; }

    if (m.t === "g:move") {
      const x = m.x | 0, y = m.y | 0, now = Date.now(), map = mapOf(p.map);
      // 12-06: csapatban a tagok a vezetőt követik — maguktól nem lépnek (a „Leválok” gombbal lehet kilépni)
      const lead = leaderOf(p.id);
      if (lead && lead !== p.id && playerObj(lead)) {
        if (now - (p.followHint || 0) > 4000) { p.followHint = now; send(ws, { t: "g:toast", text: `Követed ${playerObj(lead).name}-t. Ha magad mennél, válj le a csapatról (🤝 felül).` }); }
        return send(ws, { t: "g:pos", x: p.x, y: p.y });
      }
      const px0 = p.x, py0 = p.y;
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
          if (deny?.guard) { send(ws, { t: "g:guard", missing: deny.missing }); return send(ws, { t: "g:pos", x: p.x, y: p.y }); }   // 12-06: a kazamata őrei megállítanak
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
        followTo(p);   // a csapat jön utána
        return;
      }
      if (map.blocked(x, y) || extraBlocked.get(p.map)?.has(`${x},${y}`) || roomHooks.mobBlocked?.(p.map, x, y)) return send(ws, { t: "g:pos", x: p.x, y: p.y });   // visszaigazítás (az élő szörny elállja az utat)
      p.dir = x > p.x ? "right" : x < p.x ? "left" : y > p.y ? "down" : "up";
      p.x = x; p.y = y;
      dirty.add(p);
      trail(p, px0, py0);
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
  if (leaderOf(p.id) && ![...players.entries()].some(([w, q]) => w !== ws && q.id === p.id)) leaveParty(p.id, "kilépett a játékból");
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
    followTo(p);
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

/* ══ 12-06: Csapat — a meghívott elfogadja, onnantól a vezetőt követi (lépésről lépésre, ajtón át is), és a harcaiba
   magától beszáll. Bármikor le lehet válni („g:p_leave”). Csak a memóriában él (újraindításkor feloszlik). ══ */
const MAX_TEAM = 4;
const parties = new Map();    // vezető id → [követők id-i, sorrendben]
const memberOf = new Map();   // tag id → vezető id
const invites = new Map();    // meghívott id → { from, at }
export const leaderOf = uid => parties.has(uid) ? uid : memberOf.get(uid) || null;
export function partyMembers(uid) { const L = leaderOf(uid); return L ? [L, ...parties.get(L)] : []; }
const wsOf = uid => { for (const [ws, p] of players) if (p.id === uid) return ws; return null; };
function partyView(L) {
  const ids = [L, ...(parties.get(L) || [])];
  return { leader: L, members: ids.map(id => { const q = playerObj(id); return { id, name: q?.name || "?", map: q?.map || null }; }) };
}
function sendParty(L) { const v = partyView(L); for (const id of v.members.map(m => m.id)) sendToUser(id, { t: "g:party", party: v }); }
function leaveParty(uid, why = "kilépett a csapatból") {
  const L = leaderOf(uid); if (!L) return;
  const name = playerObj(uid)?.name || "Valaki";
  let rest;
  if (L === uid) { rest = parties.get(L) || []; parties.delete(L); for (const id of rest) memberOf.delete(id); }
  else { rest = [L, ...parties.get(L).filter(id => id !== uid)]; parties.delete(L); memberOf.delete(uid); for (const id of rest) memberOf.delete(id); }
  sendToUser(uid, { t: "g:party", party: null });
  if (rest.length >= 2) {   // a maradék együtt marad; ha a vezető ment el, a következő vezet
    const [nl, ...fs] = rest; parties.set(nl, fs); for (const id of fs) memberOf.set(id, nl);
    sendParty(nl);
  } else for (const id of rest) sendToUser(id, { t: "g:party", party: null });
  for (const id of rest) sendToUser(id, { t: "g:note", text: `🤝 ${name} ${why}.${rest.length >= 2 && L === uid ? ` Most ${playerObj(rest[0])?.name || "más"} vezet.` : rest.length < 2 ? " A csapat feloszlott." : ""}` });
}
const isPrivate = mapId => String(mapId).includes(":");
/* a vezető lépett: a követők libasorban jönnek (mindegyik az előtte haladó előző helyére lép) */
function trail(p, px, py) {
  const fs = parties.get(p.id); if (!fs) return;
  for (const id of fs) {
    const q = playerObj(id); if (!q || q.inBattle || q.map !== p.map) continue;
    const ox = q.x, oy = q.y;
    if (ox === px && oy === py) { px = ox; py = oy; continue; }
    q.dir = px > ox ? "right" : px < ox ? "left" : py > oy ? "down" : "up";
    q.x = px; q.y = py; dirty.add(q);
    const ws = wsOf(id); if (ws) send(ws, { t: "g:fstep", x: q.x, y: q.y, dir: q.dir });
    px = ox; py = oy;
  }
}
/* a vezető másik helyszínre ment: a követők utána (privát házba/boltba nem — ott megvárják, és ha kijön, odaugranak hozzá) */
function followTo(p) {
  const fs = parties.get(p.id); if (!fs || isPrivate(p.map)) return;
  for (const id of fs) { const q = playerObj(id); if (q && !q.inBattle && q.map !== p.map) teleport(id, p.map, p.x, p.y, p.dir).catch(() => {}); }
}
function partyMsg(ws, p, m) {
  if (m.t === "g:p_invite") {
    const to = m.id | 0, q = playerObj(to);
    if (!q || to === p.id) return send(ws, { t: "g:toast", text: "Nem található (nincs fent?)." });
    const L = leaderOf(p.id);
    if (L && L !== p.id) return send(ws, { t: "g:toast", text: "Csak a csapat vezetője hívhat meg valakit." });
    if (leaderOf(to)) return send(ws, { t: "g:toast", text: `${q.name} már egy csapatban van.` });
    if (partyMembers(p.id).length >= MAX_TEAM) return send(ws, { t: "g:toast", text: `Egy csapatban legfeljebb ${MAX_TEAM}-en lehettek.` });
    invites.set(to, { from: p.id, at: Date.now() });
    sendToUser(to, { t: "g:p_invite", from: p.id, name: p.name });
    return send(ws, { t: "g:note", text: `🤝 Meghívtad ${q.name}-t a csapatodba.` });
  }
  if (m.t === "g:p_accept" || m.t === "g:p_decline") {
    const inv = invites.get(p.id); invites.delete(p.id);
    if (!inv || inv.from !== (m.from | 0) || Date.now() - inv.at > 60e3) return send(ws, { t: "g:toast", text: "Ez a meghívás már nem él." });
    const host = playerObj(inv.from);
    if (!host) return send(ws, { t: "g:toast", text: "Aki meghívott, már nincs fent." });
    if (m.t === "g:p_decline") return sendToUser(inv.from, { t: "g:note", text: `🤝 ${p.name} most nem jön veled.` });
    if (leaderOf(p.id)) leaveParty(p.id);
    let L = leaderOf(inv.from);
    if (L && L !== inv.from) return send(ws, { t: "g:toast", text: "Aki meghívott, már más csapatában van." });
    if (!L) { L = inv.from; parties.set(L, []); }
    if (partyMembers(L).length >= MAX_TEAM) return send(ws, { t: "g:toast", text: "Megtelt a csapat." });
    parties.get(L).push(p.id); memberOf.set(p.id, L);
    sendParty(L);
    for (const id of partyMembers(L)) if (id !== p.id) sendToUser(id, { t: "g:note", text: `🤝 ${p.name} csatlakozott a csapathoz.` });
    send(ws, { t: "g:note", text: `🤝 Csapatban vagy ${host.name}-val: követed, és a harcaiba magadtól beszállsz. Bármikor leválhatsz.` });
    if (!p.inBattle && !host.inBattle && !isPrivate(host.map) && (p.map !== host.map || Math.abs(p.x - host.x) + Math.abs(p.y - host.y) > 6)) teleport(p.id, host.map, host.x, host.y, host.dir).catch(() => {});
    return;
  }
  if (m.t === "g:p_leave") return leaveParty(p.id);
  if (m.t === "g:p_state") { const L = leaderOf(p.id); return send(ws, { t: "g:party", party: L ? partyView(L) : null }); }
}
