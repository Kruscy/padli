/* ── Padlizsán-város — böngészős kliens (web, később az Android-appban és a Studióban is) ──
   Mozgás: nyilak / WASD, vagy koppintás a célra (útkereséssel). Beszélgetés: koppintás a
   szereplőre, vagy szóköz/E előtte állva. Chat: Enter. */
import { TOWN } from "./town-map.js";
import { DIALOGS } from "./dialogs.js";

const T = 16, STEP_MS = 150;
const cv = document.getElementById("game");
const ctx = cv.getContext("2d");
const $ = id => document.getElementById(id);

/* ── Kinézetek (ideiglenes, rajzolt alakok) ── */
const LOOKS = [
  { shirt: "#7c3aed", hair: "#3b2416", skin: "#f1c27d" }, { shirt: "#dc2626", hair: "#111827", skin: "#e0ac69" },
  { shirt: "#059669", hair: "#a16207", skin: "#f8d5b0" }, { shirt: "#2563eb", hair: "#6b2d0f", skin: "#c68642" },
  { shirt: "#db2777", hair: "#f5d76e", skin: "#f1c27d" }, { shirt: "#ea580c", hair: "#1f2937", skin: "#8d5524" },
  { shirt: "#0891b2", hair: "#9ca3af", skin: "#f8d5b0" }, { shirt: "#65a30d", hair: "#7f1d1d", skin: "#e0ac69" },
];

/* ── Térkép előrenderelése (16 px / mező) ── */
const mapCv = document.createElement("canvas");
mapCv.width = TOWN.w * T; mapCv.height = TOWN.h * T;
(function drawMap() {
  const g = mapCv.getContext("2d");
  let s = 11;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const base = { g: "#4a8f3c", f: "#4a8f3c", p: "#9c8f7a", t: "#4a8f3c", w: "#2f6fb0", c: "#2f6fb0", h: "#c9a57a", r: "#9b3b3b",
                 d: "#c9a57a", n: "#4a8f3c", b: "#9c8f7a", l: "#9c8f7a", s: "#4a8f3c", x: "#4a8f3c" };
  for (let y = 0; y < TOWN.h; y++) for (let x = 0; x < TOWN.w; x++) {
    const c = TOWN.grid[y][x], X = x * T, Y = y * T;
    px(X, Y, T, T, base[c] || "#4a8f3c");
    if (c === "g" || c === "f" || c === "t" || c === "n" || c === "s" || c === "x")
      for (let i = 0; i < 4; i++) px(X + Math.floor(r() * 15), Y + Math.floor(r() * 14), 1, 2, "#5da34c");
    if (c === "f") for (let i = 0; i < 3; i++) {
      const fx = X + 2 + Math.floor(r() * 11), fy = Y + 2 + Math.floor(r() * 11);
      px(fx, fy, 2, 2, ["#f9a8d4", "#fde047", "#f8fafc", "#c4b5fd"][Math.floor(r() * 4)]); px(fx, fy + 2, 1, 1, "#3f7a32");
    }
    if (c === "p" || c === "b" || c === "l") {
      px(X, Y, T, 1, "#8a7d69"); px(X, Y, 1, T, "#8a7d69");
      for (let i = 0; i < 3; i++) px(X + 2 + Math.floor(r() * 12), Y + 2 + Math.floor(r() * 12), 2, 1, "#b3a68f");
    }
    if (c === "w" || c === "c") for (let i = 0; i < 3; i++) px(X + Math.floor(r() * 12), Y + 3 + Math.floor(r() * 10), 4, 1, "#5b9bd5");
    if (c === "c") { px(X + 4, Y + 4, 8, 8, "#cbd5e1"); px(X + 6, Y + 2, 4, 6, "#93c5fd"); }
    if (c === "t") {
      px(X + 6, Y + 10, 4, 6, "#6b4423");
      px(X + 2, Y + 2, 12, 9, "#2d6a2e"); px(X + 4, Y, 8, 3, "#2d6a2e"); px(X + 4, Y + 3, 4, 3, "#3f8a3f");
    }
    if (c === "r") {
      px(X, Y, T, T, "#9b3b3b");
      for (let yy = 2; yy < T; yy += 4) px(X, Y + yy, T, 1, "#7f2f2f");
    }
    if (c === "h") { px(X, Y + 7, T, 1, "#b08a5e"); px(X + 7, Y, 1, 7, "#b08a5e"); px(X + 3, Y + 9, 10, 1, "#b08a5e"); }
    if (c === "d") { px(X + 3, Y + 2, 10, 14, "#6b4423"); px(X + 10, Y + 9, 2, 2, "#fbbf24"); }
    if (c === "n") { px(X, Y + 5, T, 2, "#a0764a"); px(X, Y + 10, T, 2, "#a0764a"); px(X + 2, Y + 3, 2, 12, "#8b5e34"); px(X + 11, Y + 3, 2, 12, "#8b5e34"); }
    if (c === "b") { px(X + 1, Y + 6, 14, 4, "#8b5e34"); px(X + 2, Y + 10, 2, 4, "#5b3a1e"); px(X + 12, Y + 10, 2, 4, "#5b3a1e"); }
    if (c === "l") { px(X + 7, Y + 4, 2, 12, "#374151"); px(X + 5, Y + 1, 6, 4, "#fde68a"); }
    if (c === "s") { px(X + 7, Y + 8, 2, 8, "#6b4423"); px(X + 2, Y + 3, 12, 6, "#a0764a"); px(X + 4, Y + 5, 8, 1, "#5b3a1e"); }
    if (c === "x") { px(X + 2, Y + 5, 12, 9, "#78716c"); px(X + 4, Y + 4, 7, 3, "#a8a29e"); }
  }
  // háztáblák
  g.font = "bold 7px sans-serif"; g.textAlign = "center";
  for (const hs of TOWN.houses) {
    const cx = (hs.x + hs.w / 2) * T, cy = (hs.y + Math.ceil(hs.h / 2)) * T + 2;
    const tw = g.measureText(hs.name).width + 6;
    px(cx - tw / 2, cy, tw, 9, "#3b2416"); g.fillStyle = "#fde68a"; g.fillText(hs.name, cx, cy + 7);
  }
})();

/* ── Alak rajzolása 16×16 egységben (k = nagyítás) ── */
function drawChar(g, X, Y, k, look, dir, phase) {
  const p = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(X + x * k, Y + y * k, w * k, h * k); };
  const step = phase ? 1 : 0;
  p(4, 14, 8, 2, "rgba(0,0,0,.25)");                                  // árnyék
  p(5, 11, 2, 4 - step, "#1f2937"); p(9, 11, 2, 3 + step, "#1f2937");  // lábak
  p(4, 7, 8, 5, look.shirt);                                           // test
  p(3, 8, 1, 3, look.skin); p(12, 8, 1, 3, look.skin);                 // kezek
  p(4, 1, 8, 7, look.skin);                                            // fej
  p(4, 0, 8, 2, look.hair);
  if (dir === "up") p(4, 1, 8, 6, look.hair);
  else {
    if (dir !== "right") p(3, 1, 2, 4, look.hair);
    if (dir !== "left") p(11, 1, 2, 4, look.hair);
    const ex = dir === "left" ? -1 : dir === "right" ? 1 : 0;
    p(6 + ex, 4, 1, 1, "#111827"); p(9 + ex, 4, 1, 1, "#111827");
  }
}
const npcLook = n => ({ shirt: n.color, hair: "#2b1a10", skin: "#f1c27d" });

/* ── Állapot ── */
let me = null;                 // { id, name, x, y, dir, look }
const others = new Map();      // id → { name, x, y, dir, look, fx, fy, from, to, t0, bubble, bubbleUntil }
let myAnim = null;             // { fromX, fromY, t0 }
let path = [], talkAfter = null;
const keys = [];
let dialogOpen = false, ws = null, stopReconnect = false;
let scale = 3, camX = 0, camY = 0, myBubble = null;

/* ── Méretezés ── */
function resize() {
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.floor(innerWidth * dpr); cv.height = Math.floor(innerHeight * dpr);
  cv.style.width = innerWidth + "px"; cv.style.height = innerHeight + "px";
  scale = Math.max(2, Math.min(4, Math.round(Math.min(innerWidth, innerHeight) / 230))) * dpr;
}
addEventListener("resize", resize); resize();

/* ── Kapcsolat ── */
function connect() {
  const url = location.protocol === "https:" ? `wss://${location.hostname}/ws` : `ws://${location.hostname}:${parseInt(location.port) + 1}/`;
  ws = new WebSocket(url);
  ws.onopen = () => { status(""); ws.send(JSON.stringify({ t: "g:join" })); };
  ws.onclose = () => { if (!stopReconnect) { status("Kapcsolat megszakadt, újracsatlakozás…"); setTimeout(connect, 3000); } };
  ws.onmessage = ev => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (!m.t?.startsWith("g:")) return;
    if (m.t === "g:denied") { stopReconnect = true; status("A város még épül: egyelőre csak a csapat próbálhatja ki."); ws.close(); }
    else if (m.t === "g:full") { stopReconnect = true; status("Most tele van a város, próbáld újra kicsit később."); }
    else if (m.t === "g:kicked") { stopReconnect = true; status("Egy másik ablakban beléptél a városba."); }
    else if (m.t === "g:welcome") {
      me = { ...m.you }; myAnim = null; path = [];
      others.clear(); for (const p of m.players) addOther(p);
      updateCount();
    }
    else if (m.t === "g:join") { addOther(m.p); updateCount(); log(`${m.p.name} megérkezett a városba.`, true); }
    else if (m.t === "g:leave") { const o = others.get(m.id); if (o) log(`${o.name} elment.`, true); others.delete(m.id); updateCount(); }
    else if (m.t === "g:pos" && me) { me.x = m.x; me.y = m.y; myAnim = null; path = []; }
    else if (m.t === "g:upd") {
      for (const u of m.ups) {
        const o = others.get(u.id); if (!o) continue;
        o.from = [o.fx, o.fy]; o.to = [u.x, u.y]; o.t0 = performance.now(); o.x = u.x; o.y = u.y; o.dir = u.dir;
      }
    }
    else if (m.t === "g:say") {
      const until = performance.now() + 5000 + m.text.length * 60;
      if (me && m.id === me.id) myBubble = { text: m.text, until };
      else { const o = others.get(m.id); if (o) { o.bubble = m.text; o.bubbleUntil = until; } }
      const name = me && m.id === me.id ? me.name : others.get(m.id)?.name || "?";
      log(`<b>${esc(name)}:</b> ${esc(m.text)}`);
    }
  };
}
function addOther(p) { others.set(p.id, { ...p, fx: p.x, fy: p.y, from: [p.x, p.y], to: [p.x, p.y], t0: 0 }); }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function status(t) { $("gStatus").textContent = t; $("gStatus").hidden = !t; }
function updateCount() { $("gCount").textContent = `${others.size + (me ? 1 : 0)} fő a városban`; }
function log(html, sys) {
  const d = document.createElement("div"); d.className = sys ? "sys" : ""; d.innerHTML = html;
  const box = $("gLog"); box.appendChild(d); while (box.children.length > 6) box.firstChild.remove();
  clearTimeout(log.t); box.classList.add("show"); log.t = setTimeout(() => box.classList.remove("show"), 9000);
}

/* ── Mozgás ── */
const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const blocked = (x, y) => TOWN.blocked(x, y);
function tryStep(dir) {
  const [dx, dy] = DIRS[dir];
  me.dir = dir;
  const nx = me.x + dx, ny = me.y + dy;
  if (blocked(nx, ny)) return false;
  myAnim = { fromX: me.x, fromY: me.y, t0: performance.now() };
  me.x = nx; me.y = ny;
  ws?.readyState === 1 && ws.send(JSON.stringify({ t: "g:move", x: nx, y: ny }));
  return true;
}
function findPath(tx, ty) {   // szélességi keresés; a cél lehet foglalt is (akkor mellé megy)
  const key = (x, y) => y * TOWN.w + x;
  const prev = new Map([[key(me.x, me.y), null]]);
  const q = [[me.x, me.y]];
  while (q.length) {
    const [x, y] = q.shift();
    if (x === tx && y === ty) break;
    for (const [dx, dy] of Object.values(DIRS)) {
      const nx = x + dx, ny = y + dy, k = key(nx, ny);
      if (prev.has(k) || (blocked(nx, ny) && !(nx === tx && ny === ty))) continue;
      if (nx < 0 || ny < 0 || nx >= TOWN.w || ny >= TOWN.h) continue;
      prev.set(k, [x, y]); q.push([nx, ny]);
    }
    if (prev.size > 4000) break;
  }
  if (!prev.has(key(tx, ty))) return [];
  const out = [];
  for (let c = [tx, ty]; c && !(c[0] === me.x && c[1] === me.y); c = prev.get(key(c[0], c[1]))) out.unshift(c);
  if (out.length && blocked(tx, ty)) out.pop();   // foglalt célnál csak mellé
  return out;
}
function dirTo(x, y) { return x > me.x ? "right" : x < me.x ? "left" : y > me.y ? "down" : "up"; }
const npcAtTile = (x, y) => TOWN.npcs.find(n => n.x === x && n.y === y);

function update(now) {
  if (!me || dialogOpen) return;
  if (myAnim && now - myAnim.t0 < STEP_MS) return;
  myAnim = null;
  const k = keys[keys.length - 1];
  if (k) { path = []; talkAfter = null; tryStep(k); return; }
  if (path.length) {
    const [nx, ny] = path[0];
    if (Math.abs(nx - me.x) + Math.abs(ny - me.y) !== 1 || !tryStep(dirTo(nx, ny))) { path = []; return; }
    path.shift();
    return;
  }
  if (talkAfter) {
    const n = talkAfter; talkAfter = null;
    if (Math.abs(n.x - me.x) + Math.abs(n.y - me.y) === 1) { me.dir = dirTo(n.x, n.y); openDialog(n); }
  }
}

/* ── Bevitel ── */
const KEYMAP = { ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right" };
addEventListener("keydown", e => {
  if (document.activeElement === $("gSay")) return;
  if (dialogOpen) { if (e.code === "Space" || e.code === "Enter" || e.code === "KeyE") { e.preventDefault(); advance(); } return; }
  const d = KEYMAP[e.code];
  if (d) { e.preventDefault(); if (!keys.includes(d)) keys.push(d); return; }
  if ((e.code === "Space" || e.code === "KeyE") && me) {
    e.preventDefault();
    const [dx, dy] = DIRS[me.dir]; const n = npcAtTile(me.x + dx, me.y + dy);
    if (n) openDialog(n);
  }
  if (e.code === "Enter") { e.preventDefault(); $("gSay").focus(); }
});
addEventListener("keyup", e => { const d = KEYMAP[e.code]; if (d) keys.splice(keys.indexOf(d), 1); });
addEventListener("blur", () => { keys.length = 0; });

cv.addEventListener("pointerdown", e => {
  if (!me || dialogOpen) return;
  const dpr = window.devicePixelRatio || 1;
  const tx = Math.floor((e.clientX * dpr + camX) / (T * scale)), ty = Math.floor((e.clientY * dpr + camY) / (T * scale));
  const n = npcAtTile(tx, ty);
  if (n && Math.abs(n.x - me.x) + Math.abs(n.y - me.y) === 1) { me.dir = dirTo(n.x, n.y); openDialog(n); return; }
  path = findPath(tx, ty);
  talkAfter = n || null;
  $("gSay").blur();
});

$("gSayForm").addEventListener("submit", e => {
  e.preventDefault();
  const v = $("gSay").value.trim();
  if (v && ws?.readyState === 1) ws.send(JSON.stringify({ t: "g:say", text: v }));
  $("gSay").value = ""; $("gSay").blur();
});

/* ── Visual novel párbeszéd ── */
let dlg = null;   // { npc, tree, node, shown, full, typing }
function openDialog(npc) {
  const tree = DIALOGS[npc.talk]; if (!tree) return;
  dialogOpen = true; path = []; keys.length = 0;
  dlg = { npc, tree };
  $("vnName").textContent = npc.name;
  $("vnName").style.background = npc.color;
  $("vn").hidden = false;
  showNode(tree.start);
}
function showNode(id) {
  const node = dlg.tree.nodes[id];
  if (!node) return closeDialog();
  dlg.node = node;
  setPortrait(dlg.npc, node.mood);
  dlg.full = node.text.replace(/\{nev\}/g, me?.name || "vándor");
  dlg.shown = 0; dlg.typing = true;
  $("vnChoices").innerHTML = ""; $("vnMore").hidden = true;
  clearInterval(dlg.timer);
  dlg.timer = setInterval(() => {
    dlg.shown += 2;
    $("vnText").textContent = dlg.full.slice(0, dlg.shown);
    if (dlg.shown >= dlg.full.length) finishTyping();
  }, 30);
}
function finishTyping() {
  clearInterval(dlg.timer); dlg.typing = false;
  $("vnText").textContent = dlg.full;
  const ch = dlg.node.choices;
  if (ch) {
    for (const c of ch) {
      const b = document.createElement("button"); b.type = "button"; b.textContent = c.label;
      b.addEventListener("click", ev => { ev.stopPropagation(); showNode(c.next); });
      $("vnChoices").appendChild(b);
    }
  } else $("vnMore").hidden = false;
}
function advance() {
  if (!dlg) return;
  if (dlg.typing) return finishTyping();
  if (dlg.node.choices) return;
  dlg.node.next ? showNode(dlg.node.next) : closeDialog();
}
function closeDialog() { clearInterval(dlg?.timer); dlg = null; dialogOpen = false; $("vn").hidden = true; }
$("vn").addEventListener("click", advance);

function setPortrait(npc, mood) {
  const img = $("vnImg"), pc = $("vnPh");
  const src = `/assets/game/portraits/${npc.id}-${mood || "alap"}.png`;
  img.onload = () => { img.hidden = false; pc.hidden = true; };
  img.onerror = () => {   // helykitöltő: a pixeles alak felnagyítva
    img.hidden = true; pc.hidden = false;
    const g = pc.getContext("2d"); g.clearRect(0, 0, pc.width, pc.height); g.imageSmoothingEnabled = false;
    drawChar(g, 8, 8, 14, npcLook(npc), "down", 0);
  };
  img.hidden = true; img.src = src;
}

/* ── Rajzolás ── */
function render(now) {
  const W = cv.width, H = cv.height, S = scale;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#1e3a1e"; ctx.fillRect(0, 0, W, H);
  if (!me) return;

  const a = myAnim ? Math.min(1, (now - myAnim.t0) / STEP_MS) : 1;
  const mfx = myAnim ? myAnim.fromX + (me.x - myAnim.fromX) * a : me.x;
  const mfy = myAnim ? myAnim.fromY + (me.y - myAnim.fromY) * a : me.y;
  const mapW = TOWN.w * T * S, mapH = TOWN.h * T * S;
  camX = Math.round(Math.max(0, Math.min(mapW - W, (mfx + .5) * T * S - W / 2)));
  camY = Math.round(Math.max(0, Math.min(mapH - H, (mfy + .5) * T * S - H / 2)));
  if (mapW < W) camX = -Math.round((W - mapW) / 2);
  if (mapH < H) camY = -Math.round((H - mapH) / 2);
  ctx.drawImage(mapCv, -camX, -camY, mapW, mapH);

  // célpont jelölése
  if (path.length) {
    const [tx, ty] = path[path.length - 1];
    ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.lineWidth = S;
    ctx.strokeRect(tx * T * S - camX + S, ty * T * S - camY + S, (T - 2) * S, (T - 2) * S);
  }

  // alakok y szerint rendezve
  const list = [];
  for (const n of TOWN.npcs) list.push({ x: n.x, y: n.y, look: npcLook(n), dir: n.dir, name: n.name, npc: true, phase: 0 });
  for (const o of others.values()) {
    const t = Math.min(1, (now - o.t0) / STEP_MS);
    o.fx = o.from[0] + (o.to[0] - o.from[0]) * t; o.fy = o.from[1] + (o.to[1] - o.from[1]) * t;
    list.push({ x: o.fx, y: o.fy, look: LOOKS[o.look % 8], dir: o.dir, name: o.name, phase: t < 1 ? Math.floor(now / 90) % 2 : 0,
                bubble: o.bubbleUntil > now ? o.bubble : null });
  }
  list.push({ x: mfx, y: mfy, look: LOOKS[me.look % 8], dir: me.dir, name: me.name, mine: true,
              phase: myAnim ? Math.floor(now / 90) % 2 : 0, bubble: myBubble?.until > now ? myBubble.text : null });
  list.sort((p, q) => p.y - q.y);

  const fs = Math.round(5 * S);
  ctx.font = `600 ${fs}px system-ui, sans-serif`; ctx.textAlign = "center";
  for (const c of list) {
    const X = Math.round(c.x * T * S - camX), Y = Math.round(c.y * T * S - camY);
    drawChar(ctx, X, Y, S, c.look, c.dir, c.phase);
    const cx = X + T * S / 2;
    const label = c.npc ? `💬 ${c.name}` : c.name;
    const tw = ctx.measureText(label).width + fs;
    ctx.fillStyle = c.mine ? "rgba(124,58,237,.85)" : c.npc ? "rgba(180,83,9,.85)" : "rgba(0,0,0,.55)";
    ctx.fillRect(cx - tw / 2, Y - fs * 1.6, tw, fs * 1.4);
    ctx.fillStyle = "#fff"; ctx.fillText(label, cx, Y - fs * .5);
    if (c.bubble) drawBubble(cx, Y - fs * 2, c.bubble, fs);
  }
}
function drawBubble(cx, bottom, text, fs) {
  const maxW = fs * 18, words = text.split(" "), lines = [];
  let line = "";
  for (const w of words) { const t = line ? line + " " + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  lines.push(line);
  const lh = fs * 1.25, w = Math.min(maxW, Math.max(...lines.map(l => ctx.measureText(l).width))) + fs, h = lines.length * lh + fs * .6;
  const x = cx - w / 2, y = bottom - h - fs * .4;
  ctx.fillStyle = "rgba(255,255,255,.95)"; ctx.fillRect(x, y, w, h);
  ctx.beginPath(); ctx.moveTo(cx - fs * .4, y + h); ctx.lineTo(cx, y + h + fs * .4); ctx.lineTo(cx + fs * .4, y + h); ctx.fill();
  ctx.fillStyle = "#111"; lines.forEach((l, i) => ctx.fillText(l, cx, y + fs * .3 + lh * (i + .8)));
}

function loop(now) { update(now); render(now); requestAnimationFrame(loop); }

/* ── Indulás: belépés ellenőrzése ── */
fetch("/api/user/me", { credentials: "same-origin" }).then(r => {
  if (r.status === 401) {
    status(""); $("gStatus").hidden = false;
    $("gStatus").innerHTML = 'A városba belépve lehet bemenni.<br><a style="color:#c4b5fd" href="/login.html?redirect=/jatek.html">Belépés</a>';
    return;
  }
  connect();
}).catch(() => status("Nem sikerült kapcsolódni."));
requestAnimationFrame(loop);
