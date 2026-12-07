/* ── 12-06: bedolgozás a mestereknél — három saját mini-játék (a régi „segédmunka” helyett) ──
   Szabó:     varróműhely-műszak (mint a Pék néninél): vevők a pultnál, varrógépek, elszakadó cérna, polc.
   Ékszerész: precíz kőfoglalás — forgó foglalaton a köveket pontosan a csipesz alá kell illeszteni (nagyítóval lassítható).
   Asztalos:  hátsó műhely — futkosás a faraktár, a fűrészgép és a munkaasztalok között a megadott sorrendben.
   A kész darabok fele a mester polcára kerül (onnan bárki megveheti); a tapasztalat és a bér a tiéd. */
import { toast, closePanel, loadState } from "./ui.js?v=20261210m";
import { ITEMS } from "./craft-data.js?v=20261210m";

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ico = (id, px = 28) => { const it = ITEMS[id]; return it ? `<img src="/assets/game/items/${it.icon}" width="${px}" height="${px}" style="image-rendering:pixelated;vertical-align:middle;${it.filter ? `filter:${it.filter}` : ""}" alt="">` : ""; };
const pick = a => a[Math.floor(Math.random() * a.length)];
const stars = q => q ? "★".repeat(q) : "✖";
async function api(path, body) {
  const r = await fetch("/api/game/" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Hiba történt.");
  return j;
}
/* képek előtöltése a vászonra rajzoláshoz */
const imgCache = new Map();
function itemImg(id) {
  if (imgCache.has(id)) return imgCache.get(id);
  const im = new Image(); im.src = `/assets/game/items/${ITEMS[id]?.icon}`; imgCache.set(id, im); return im;
}
const TITLES = { szabo: "🧵 Bedolgozás a Szabónál", ekszeresz: "💎 Bedolgozás az Ékszerésznél", asztalos: "🪚 Bedolgozás az Asztalosnál",
  kovacsmuhely: "⚒️ Bedolgozás a Kovácsnál", bajitalbolt: "⚗️ Bedolgozás a Bájitalosnál" };
const GAMES = { szabo: () => tailor, ekszeresz: () => jeweler, asztalos: () => carpenter, kovacsmuhely: () => smith, bajitalbolt: () => alchemist };

export async function startShift(station) {
  let st;
  try { st = await api("appr/start", { station }); } catch (e) { return toast(e.message, true); }
  $("gpTitle").innerHTML = `${TITLES[station]} · ma itt a(z) ${st.today}. műszakod · ⚡ −${st.energy?.cost ?? 0} (maradt ${st.energy?.now ?? "?"}/${st.energy?.max ?? "?"})`;
  $("gpBody").onclick = null; $("gpBody").onpointerdown = null;
  $("gpClose").hidden = true; $("gPanel").hidden = false;
  let res;
  try {
    res = await GAMES[station]()(st);
  } catch (e) { console.error(e); res = { made: [] }; }
  $("gpBody").onpointerdown = null; $("gpBody").onclick = null;
  $("gpClose").hidden = false;
  try {
    const j = await api("appr/finish", { token: st.token, made: res.made, served: res.served || 0 });
    const r = j.result;
    $("gpTitle").textContent = "Vége a műszaknak!";
    $("gpBody").innerHTML = `<div class="gresult"><h3>${r.made.length ? "Szép munka!" : "Ez most nem sikerült…"}</h3>
      ${r.made.length ? `<p>Elkészült: ${r.made.map(m => `${ico(m.item, 22)} <span class="q${m.q}">${stars(m.q)}</span>`).join(" ")}</p>` : ""}
      <p>+${r.xp} szakmai tapasztalat · +${r.payText}</p>
      ${r.shelf.length ? `<p class="gmuted">A mester polcára került (fele): ${r.shelf.map(m => `${ico(m.item, 18)} ${esc(ITEMS[m.item]?.name)} ${stars(m.q)}`).join(", ")}</p>` : ""}
      ${r.fall ? `<p class="gmuted">Ez már könnyű neked: a tapasztalat ${r.fall}%-a jár.</p>` : ""}
      <p class="gmuted">Ma itt ${r.today} műszakot dolgoztál, összesen ${r.total}-t ennél a mesternél. <a href="/jatek-top.html#appr" target="_blank">🏆 Legtöbbet bedolgozók</a></p></div>
      <div class="gbtns"><button type="button" id="wsAgain">Még egy műszak</button></div>`;
    const again = $("wsAgain"); if (again) again.onclick = () => startShift(station);
    loadState();
  } catch (e) { toast(e.message, true); closePanel(); }
}

/* közös időzítő: tick(dt, t) minden képkockán; a végén resolve */
function runLoop(duration, tick, draw, drawEvery = 100) {
  return new Promise(resolve => {
    let last = performance.now(), t = 0, drawn = 0, stop = false;
    const f = now => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now; t += dt;
      if (tick(dt, t) === "end") stop = true;
      if (now - drawn > drawEvery) { drawn = now; draw(t); }
      if (t >= duration || stop) { draw(t); return resolve(t); }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
}

/* ═══════════════ SZABÓ — varróműhely ═══════════════
   Válaszd ki, mit varrsz, tedd fel egy varrógépre. Varrás közben néha elszakad a cérna: koppints rá, hogy újrafűzd
   (ha 2 mp-nél tovább áll, hibás lesz a varrás). Ha kész, vedd le gyorsan (ha sokáig ott hagyod, kirojtosodik).
   A kész ruha a polcra kerül; a vevőre koppintva odaadod, amit kér. */
async function tailor(st) {
  const prods = st.products, L = st.level;
  const slotsN = Math.min(4, 2 + Math.floor(L / 4)), sewT = id => 6 + Math.min(5, (st.recipeLvl[id] || 1) * 0.4);
  const patience = Math.max(16, 28 - L), spawnEvery = Math.max(5, 9 - L * 0.25);
  const S = { sel: prods[0], slots: Array(slotsN).fill(null), shelf: [], queue: [], next: 1.2, served: 0, lost: 0, made: [] };
  $("gpBody").innerHTML = `<div class="bk-top"><span id="wsTime">⏱️ ${st.duration}</span><span id="wsStat"></span></div>
    <h4>Pult — koppints a vevőre, ha a polcon van, amit kér</h4><div class="bk-queue" id="wsQueue"></div>
    <h4>Varrógépek — tedd fel a szabásmintát; ha elszakad a cérna 🧵💥, koppints rá!</h4><div class="bk-oven" id="wsSlots"></div>
    <h4>Szabásminta</h4><div class="bk-prods" id="wsProds">${prods.map(id => `<button type="button" data-p="${id}">${ico(id, 22)} ${esc(ITEMS[id].name)}</button>`).join("")}</div>
    <h4>Polc</h4><div class="bk-shelf" id="wsShelf"></div>`;
  const draw = t => {
    $("wsTime").textContent = `⏱️ ${Math.max(0, Math.ceil(st.duration - t))}`;
    $("wsStat").textContent = `😊 ${S.served} · 😞 ${S.lost} · 🧵 ${S.made.length}`;
    $("wsProds").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.p === S.sel));
    $("wsShelf").innerHTML = S.shelf.map(x => `<span>${ico(x.item, 22)} <small class="q${x.q}">${stars(x.q)}</small></span>`).join("") || '<span class="dim">üres</span>';
    $("wsSlots").innerHTML = S.slots.map((s, i) => {
      if (!s) return `<button type="button" class="bk-slot empty" data-slot="${i}">➕<small>${ico(S.sel, 20)}</small></button>`;
      const pct = Math.min(100, s.p / s.need * 100);
      const cls = s.broken ? "égett" : s.p >= s.need ? "arany" : "nyers";
      const lab = s.broken ? "🧵💥 fűzd újra!" : s.p >= s.need ? "✂️ vedd le!" : `varr… ${s.flaws ? "⚠️".repeat(s.flaws) : ""}`;
      return `<button type="button" class="bk-slot ${cls}" data-slot="${i}"><span>${ico(s.item, 30)}</span><i style="width:${pct}%"></i><small>${lab}</small></button>`;
    }).join("");
    $("wsQueue").innerHTML = S.queue.map((c, i) => `<button type="button" class="bk-cust ${S.shelf.some(x => x.item === c.want) ? "ready" : ""}" data-cust="${i}">
      <span>${c.face}</span><b>${ico(c.want, 22)}</b><i style="width:${Math.max(0, c.left / c.max * 100)}%"></i></button>`).join("") || '<p class="gmuted">Most épp nincs vevő…</p>';
  };
  $("gpBody").onpointerdown = e => {
    const b = e.target.closest("button"); if (!b) return; e.preventDefault();
    if (b.dataset.p) { S.sel = b.dataset.p; return; }
    if (b.dataset.slot != null) {
      const i = +b.dataset.slot, s = S.slots[i];
      if (!s) { S.slots[i] = { item: S.sel, p: 0, need: sewT(S.sel), broken: false, brokeAt: 0, flaws: 0, doneFor: 0, nextBreak: 1.5 + Math.random() * 3 }; return; }
      if (s.broken) { s.broken = false; if (s.brokeAt > 2) s.flaws++; return; }
      if (s.p >= s.need) { const q = Math.max(1, 3 - s.flaws - (s.doneFor > 4 ? 1 : 0)); S.shelf.push({ item: s.item, q }); S.made.push({ item: s.item, q }); S.slots[i] = null; return; }
      toast("Még varr a gép…"); return;
    }
    if (b.dataset.cust != null) {
      const c = S.queue[+b.dataset.cust], k = S.shelf.findIndex(x => x.item === c.want);
      if (k < 0) return toast(`Nincs a polcon: ${ITEMS[c.want].name}`, true);
      S.shelf.splice(k, 1); S.served++; S.queue.splice(+b.dataset.cust, 1);
    }
  };
  const FACES = ["🧑", "👩", "👨‍🦰", "👵", "🧔", "👩‍🦱", "👴", "👱‍♀️", "🧕", "🤵"];
  await runLoop(st.duration, dt => {
    for (const s of S.slots) if (s) {
      if (s.broken) { s.brokeAt += dt; continue; }
      if (s.p < s.need) { s.p += dt; s.nextBreak -= dt; if (s.nextBreak <= 0 && s.p < s.need - 0.5) { s.broken = true; s.brokeAt = 0; s.nextBreak = 2 + Math.random() * 4; } }
      else s.doneFor += dt;
    }
    for (const c of S.queue) c.left -= dt;
    const gone = S.queue.filter(c => c.left <= 0).length; if (gone) { S.lost += gone; S.queue = S.queue.filter(c => c.left > 0); }
    S.next -= dt;
    if (S.next <= 0 && S.queue.length < 4) { S.queue.push({ face: pick(FACES), want: pick(prods), left: patience, max: patience }); S.next = spawnEvery * (0.7 + Math.random() * 0.6); }
  }, draw, 150);
  return { made: S.made, served: S.served };
}

/* ═══════════════ ÉKSZERÉSZ — precíz kőfoglalás ═══════════════
   A foglalat forog; a csipesz fent áll. Koppints (vagy szóköz), amikor a következő foglalat pontosan a csipesz alá ér.
   Tartsd lenyomva a 🔍 nagyítót (vagy a Shift-et): lassabban forog, de a nagyító ereje fogy, és csak lassan töltődik vissza.
   Eltérés: ≤2° tökéletes, ≤5° szép, ≤9° ferde, fölötte a kő leesik (újra kell próbálni). A darab csillaga az átlagos pontosságtól függ. */
async function jeweler(st) {
  const prods = st.products, L = st.level;
  $("gpBody").innerHTML = `<div class="bk-top"><span id="wsTime">⏱️ ${st.duration}</span><span id="wsStat"></span></div>
    <p class="gmuted" style="margin:4px 0">Koppints a vászonra (vagy szóköz), amikor a <b>fényes foglalat</b> pontosan a csipesz alá ér. A 🔍 lenyomva tartva (vagy Shift) lassít.</p>
    <div style="display:flex;justify-content:center"><canvas id="wsCv" width="340" height="340" style="max-width:100%;touch-action:none;background:#1a1420;border-radius:16px;cursor:pointer"></canvas></div>
    <div class="gbtns"><button type="button" id="wsLoupe" style="touch-action:none">🔍 Nagyító</button></div>
    <p id="wsMsg" style="text-align:center;font-weight:700;min-height:22px;color:#fde68a"></p>`;
  const cv = $("wsCv"), g = cv.getContext("2d"), CX = 170, CY = 180, R = 105;
  const S = { made: [], piece: null, ang: 0, loupe: false, power: 1, msg: "", msgT: 0, flash: [] };
  const newPiece = () => {
    const item = pick(prods), lv = st.recipeLvl[item] || 1, n = Math.min(6, 3 + Math.floor(lv / 4));
    const sockets = Array.from({ length: n }, (_, i) => ({ a: i * 360 / n + (Math.random() * 16 - 8), set: false, err: 0 }));
    S.piece = { item, sockets, errs: [], drops: 0, speed: (70 + lv * 4 + S.made.length * 6) * (Math.random() < 0.5 ? 1 : -1), gem: pick(["#ef4444", "#22c55e", "#3b82f6", "#a855f7", "#facc15", "#e5e7eb"]) };
  };
  newPiece();
  const norm = a => ((a % 360) + 540) % 360 - 180;           // -180..180
  const nextSock = () => S.piece.sockets.find(s => !s.set);
  const place = () => {
    const s = nextSock(); if (!s) return;
    const err = Math.abs(norm(s.a + S.ang + 90));               // csipesz fent: -90° → a szög + forgás = -90 akkor pontos
    if (err > 9) { S.piece.drops++; S.msg = `💎 leesett (${err.toFixed(1)}°)`; S.msgT = 1.2; return; }
    s.set = true; s.err = err; S.piece.errs.push(err);
    S.msg = err <= 2 ? `✨ tökéletes (${err.toFixed(1)}°)` : err <= 5 ? `👍 szép (${err.toFixed(1)}°)` : `😬 ferde (${err.toFixed(1)}°)`; S.msgT = 1;
    S.flash.push({ a: s.a, t: 0.4 });
    if (!nextSock()) {
      const p = S.piece, avg = (p.errs.reduce((a, b) => a + b, 0) + p.drops * 12) / (p.errs.length + p.drops);
      const q = avg <= 2.5 ? 3 : avg <= 5 ? 2 : 1;
      S.made.push({ item: p.item, q }); S.msg = `Kész: ${ITEMS[p.item].name} ${stars(q)} (átlag ${avg.toFixed(1)}°)`; S.msgT = 1.6;
      newPiece(); S.piece.wait = 0.8;
    } else S.piece.speed *= Math.random() < 0.25 ? -1.08 : 1.04;   // néha irányt vált, egyre gyorsabb
  };
  const down = e => { e.preventDefault(); if (!S.piece.wait) place(); };
  cv.onpointerdown = down;
  const lp = $("wsLoupe");
  lp.onpointerdown = e => { e.preventDefault(); S.loupe = true; }; lp.onpointerup = lp.onpointerleave = lp.onpointercancel = () => { S.loupe = false; };
  const kd = e => { if (e.code === "Space") { e.preventDefault(); if (!e.repeat && !S.piece.wait) place(); } if (e.key === "Shift") S.loupe = true; };
  const ku = e => { if (e.key === "Shift") S.loupe = false; };
  addEventListener("keydown", kd); addEventListener("keyup", ku);
  const draw = t => {
    $("wsTime").textContent = `⏱️ ${Math.max(0, Math.ceil(st.duration - t))}`;
    $("wsStat").textContent = `💍 ${S.made.length} kész`;
    $("wsMsg").textContent = S.msgT > 0 ? S.msg : "";
    lp.classList.toggle("on", S.loupe && S.power > 0);
    const p = S.piece;
    g.clearRect(0, 0, 340, 340);
    // megrendelés
    g.fillStyle = "#e9d5ff"; g.font = "bold 14px system-ui"; g.textAlign = "left";
    g.fillText(`Megrendelés: ${ITEMS[p.item].name}`, 12, 22);
    const im = itemImg(p.item); if (im.complete) { g.imageSmoothingEnabled = false; g.drawImage(im, 300, 6, 28, 28); }
    // nagyító ereje
    g.fillStyle = "#3f3f46"; g.fillRect(12, 30, 120, 6); g.fillStyle = "#38bdf8"; g.fillRect(12, 30, 120 * S.power, 6);
    // foglalat-gyűrű
    g.save(); g.translate(CX, CY);
    g.strokeStyle = "#d4af37"; g.lineWidth = 14; g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = "#8a6d1d"; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, R - 8, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(0, 0, R + 8, 0, Math.PI * 2); g.stroke();
    const nx = nextSock();
    for (const s of p.sockets) {
      const a = (s.a + S.ang) * Math.PI / 180, x = Math.cos(a) * R, y = Math.sin(a) * R;
      if (s.set) { g.fillStyle = p.gem; g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill(); g.fillStyle = "rgba(255,255,255,.7)"; g.beginPath(); g.arc(x - 3, y - 3, 3, 0, Math.PI * 2); g.fill(); }
      else { g.fillStyle = s === nx ? "#fef08a" : "#3b2f0f"; g.beginPath(); g.arc(x, y, s === nx ? 8 : 6, 0, Math.PI * 2); g.fill();
        if (s === nx) { g.strokeStyle = "#fde047"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 12, 0, Math.PI * 2); g.stroke(); } }
    }
    for (const f of S.flash) { const a = (f.a + S.ang) * Math.PI / 180; g.strokeStyle = `rgba(255,255,255,${f.t * 2})`; g.lineWidth = 3; g.beginPath(); g.arc(Math.cos(a) * R, Math.sin(a) * R, 18 - f.t * 20, 0, Math.PI * 2); g.stroke(); }
    g.restore();
    // csipesz fent, finom célzóvonalakkal (±2° és ±5°)
    const tipY = CY - R;
    for (const [deg, col] of [[5, "rgba(250,204,21,.35)"], [2, "rgba(74,222,128,.8)"]]) {
      const dx = Math.tan(deg * Math.PI / 180) * R; g.strokeStyle = col; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(CX - dx, tipY - 26); g.lineTo(CX - dx, tipY - 12); g.moveTo(CX + dx, tipY - 26); g.lineTo(CX + dx, tipY - 12); g.stroke();
    }
    g.fillStyle = "#cbd5e1"; g.beginPath(); g.moveTo(CX - 7, tipY - 60); g.lineTo(CX - 1.5, tipY - 14); g.lineTo(CX + 1.5, tipY - 14); g.lineTo(CX + 7, tipY - 60); g.fill();
    g.fillStyle = p.gem; g.beginPath(); g.arc(CX, tipY - 16, 4, 0, Math.PI * 2); g.fill();
    if (S.loupe && S.power > 0) { g.strokeStyle = "rgba(56,189,248,.6)"; g.lineWidth = 3; g.beginPath(); g.arc(CX, tipY, 30, 0, Math.PI * 2); g.stroke(); }
  };
  await runLoop(st.duration, dt => {
    const p = S.piece;
    if (S.msgT > 0) S.msgT -= dt;
    S.flash = S.flash.filter(f => (f.t -= dt) > 0);
    const slow = S.loupe && S.power > 0;
    S.power = Math.max(0, Math.min(1, S.power + (slow ? -dt / 2.5 : dt / 9)));
    if (p.wait) { p.wait = Math.max(0, p.wait - dt); return; }
    S.ang = (S.ang + p.speed * (slow ? 0.35 : 1) * dt) % 360;
  }, draw, 16);
  removeEventListener("keydown", kd); removeEventListener("keyup", ku);
  return { made: S.made };
}

/* ═══════════════ ASZTALOS — hátsó műhely ═══════════════
   A mester hátravisz a műhelybe. A megrendelés a lépések sorrendjét adja (pl. Faraktár → Fűrészgép → Gyalupad → Összeszerelő → Kiadás).
   Szaladj oda (nyilak/WASD, vagy koppints a munkahelyre), és tartsd lenyomva a munkát (szóköz / a gomb) — a fűrésznél a zöld sávban engedd el!
   Minél gyorsabb vagy, annál szebb a darab. Egyszerre egy darabot viszel; két megrendelés várhat egyszerre. */
const CS = 32, CW = 13, CH = 9;
const STATIONS = {
  fa:      { name: "Faraktár",        emoji: "🪵", x: 1,  y: 1, work: 0.8,  col: "#78350f" },
  furesz:  { name: "Fűrészgép",       emoji: "🪚", x: 6,  y: 1, work: 0,    col: "#475569", saw: true },
  gyalu:   { name: "Gyalupad",        emoji: "🛠️", x: 11, y: 1, work: 1.6,  col: "#92400e" },
  szerel:  { name: "Összeszerelő asztal", emoji: "🔨", x: 1, y: 7, work: 2.0, col: "#a16207" },
  fest:    { name: "Pácoló asztal",   emoji: "🎨", x: 6,  y: 7, work: 1.4,  col: "#7e22ce" },
  kiad:    { name: "Kiadás",          emoji: "📦", x: 11, y: 7, work: 0.4,  col: "#166534" },
};
const ROUTES = [
  ["fa", "furesz", "gyalu", "szerel", "kiad"],
  ["fa", "furesz", "szerel", "fest", "kiad"],
  ["fa", "gyalu", "furesz", "szerel", "fest", "kiad"],
  ["fa", "furesz", "gyalu", "fest", "kiad"],
  ["fa", "furesz", "furesz", "szerel", "kiad"],
];
async function carpenter(st) {
  const prods = st.products, L = st.level;
  $("gpBody").innerHTML = `<div class="bk-top"><span id="wsTime">⏱️ ${st.duration}</span><span id="wsStat"></span></div>
    <div id="wsOrders" class="ws-orders"></div>
    <div style="display:flex;justify-content:center"><canvas id="wsCv" width="${CW * CS}" height="${CH * CS}" style="max-width:100%;touch-action:none;border-radius:12px;cursor:pointer;image-rendering:pixelated"></canvas></div>
    <div class="gbtns"><button type="button" id="wsWork" style="touch-action:none;font-size:18px;padding:10px 22px">🔧 Dolgozom (tartsd lenyomva)</button></div>
    <p id="wsMsg" style="text-align:center;font-weight:700;min-height:22px;color:#fde68a"></p>
    <p class="gmuted" style="font-size:12px;text-align:center">Mozgás: nyilak / WASD, vagy koppints oda, ahová menni akarsz. Munka: szóköz vagy a gomb, lenyomva tartva.</p>`;
  const cv = $("wsCv"), g = cv.getContext("2d");
  const routeOf = id => ROUTES[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % ROUTES.length];
  const mkOrder = () => { const item = pick(prods); return { item, route: routeOf(item), step: 0, age: 0, max: 26 + routeOf(item).length * 4 - Math.min(8, L * 0.4), started: false }; };
  const S = { me: { x: 6.5, y: 4.5 }, target: null, keys: new Set(), orders: [mkOrder()], cur: 0, work: 0, working: false, sawPos: 0, sawDir: 1, made: [], miss: 0, msg: "", msgT: 0, nextOrder: 8 };
  const say = (m, t = 1.3) => { S.msg = m; S.msgT = t; };
  const near = () => Object.entries(STATIONS).find(([, s]) => Math.abs(S.me.x - (s.x + 0.5)) <= 1.25 && Math.abs(S.me.y - (s.y + 0.5 + (s.y < 4 ? 1 : -1))) <= 0.9)?.[0];
  const order = () => S.orders[S.cur];
  const blocked = (x, y) => x < 0.4 || y < 0.4 || x > CW - 0.4 || y > CH - 0.4 || Object.values(STATIONS).some(s => x > s.x - 0.35 && x < s.x + 1.35 && y > s.y - 0.35 && y < s.y + 1.35);
  const kd = e => { const k = { ArrowUp: "u", KeyW: "u", ArrowDown: "d", KeyS: "d", ArrowLeft: "l", KeyA: "l", ArrowRight: "r", KeyD: "r" }[e.code];
    if (k) { e.preventDefault(); S.keys.add(k); S.target = null; } if (e.code === "Space") { e.preventDefault(); if (!e.repeat) startWork(); } };
  const ku = e => { const k = { ArrowUp: "u", KeyW: "u", ArrowDown: "d", KeyS: "d", ArrowLeft: "l", KeyA: "l", ArrowRight: "r", KeyD: "r" }[e.code];
    if (k) S.keys.delete(k); if (e.code === "Space") stopWork(); };
  addEventListener("keydown", kd); addEventListener("keyup", ku);
  cv.onpointerdown = e => {
    e.preventDefault();
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * CW, y = (e.clientY - r.top) / r.height * CH;
    const hit = Object.values(STATIONS).find(s => x >= s.x - 0.3 && x <= s.x + 1.3 && y >= s.y - 0.3 && y <= s.y + 1.3);
    S.target = hit ? { x: hit.x + 0.5, y: hit.y + 0.5 + (hit.y < 4 ? 1.05 : -1.05) } : { x, y };
  };
  $("gpBody").querySelector("#wsOrders").onpointerdown = e => { const b = e.target.closest("[data-ord]"); if (b) { e.preventDefault(); if (!S.working) { S.cur = +b.dataset.ord; S.work = 0; } } };
  const wb = $("wsWork");
  wb.onpointerdown = e => { e.preventDefault(); startWork(); }; wb.onpointerup = wb.onpointerleave = wb.onpointercancel = () => stopWork();
  function startWork() {
    const o = order(); if (!o) return say("Nincs megrendelés.");
    const at = near(); if (!at) return say("Állj egy munkahely elé!");
    const need = o.route[o.step];
    if (at !== need) { S.miss++; return say(`Nem ez jön! Most: ${STATIONS[need].emoji} ${STATIONS[need].name}`); }
    S.working = true; S.work = 0; S.sawPos = 0; S.sawDir = 1; o.started = true;
  }
  function stepDone(o, bonus = 0) {
    o.step++; o.bonus = (o.bonus || 0) + bonus; S.working = false; S.work = 0;
    if (o.step >= o.route.length) {
      const late = o.age / o.max, q = Math.max(1, Math.min(3, (late < 0.6 ? 3 : late < 0.9 ? 2 : 1) + (o.bonus >= 2 ? 1 : 0) - (o.badCut || 0)));
      S.made.push({ item: o.item, q }); say(`Kész: ${ITEMS[o.item].name} ${stars(q)} 🎉`, 1.8);
      S.orders.splice(S.cur, 1); S.cur = 0; if (!S.orders.length) S.orders.push(mkOrder());
    } else say(`Jó! Következő: ${STATIONS[o.route[o.step]].emoji} ${STATIONS[o.route[o.step]].name}`);
  }
  function stopWork() {
    if (!S.working) return;
    const o = order(), need = o.route[o.step], s = STATIONS[need];
    if (s.saw) {                                   // fűrész: a zöld sávban kell elengedni
      const p = S.sawPos;
      if (p >= 0.62 && p <= 0.78) { say("🪚 Pontos vágás!"); return stepDone(o, 1); }
      if (p >= 0.5 && p <= 0.9) { say("🪚 Elmegy…"); return stepDone(o, 0); }
      o.badCut = Math.min(2, (o.badCut || 0) + 1); say("🪚 Ferde vágás! (gyengébb lesz)"); return stepDone(o, 0);
    }
    S.working = false; S.work = 0; say("Félbehagytad — tartsd lenyomva, amíg kész!");
  }
  const draw = t => {
    $("wsTime").textContent = `⏱️ ${Math.max(0, Math.ceil(st.duration - t))}`;
    $("wsStat").textContent = `🪑 ${S.made.length} kész`;
    $("wsMsg").textContent = S.msgT > 0 ? S.msg : "";
    $("wsOrders").innerHTML = S.orders.map((o, i) => `<div class="ws-ord ${i === S.cur ? "on" : ""}" data-ord="${i}">${ico(o.item, 26)} <b>${esc(ITEMS[o.item].name)}</b>
      <span>${o.route.map((k, j) => `<em class="${j < o.step ? "done" : j === o.step ? "now" : ""}">${STATIONS[k].emoji}</em>`).join("→")}</span>
      <i style="width:${Math.max(0, 100 - o.age / o.max * 100)}%"></i></div>`).join("");
    // padló
    g.fillStyle = "#4a3426"; g.fillRect(0, 0, CW * CS, CH * CS);
    g.strokeStyle = "rgba(0,0,0,.18)"; g.lineWidth = 1;
    for (let y = 0; y < CH; y++) { g.beginPath(); g.moveTo(0, y * CS + .5); g.lineTo(CW * CS, y * CS + .5); g.stroke(); for (let x = (y % 2) * 2; x < CW; x += 4) { g.beginPath(); g.moveTo(x * CS + .5, y * CS); g.lineTo(x * CS + .5, y * CS + CS); g.stroke(); } }
    g.fillStyle = "rgba(255,255,255,.05)"; for (let i = 0; i < 14; i++) g.fillRect((i * 97) % (CW * CS), (i * 53) % (CH * CS), 3, 2);   // forgács
    const o = order(), need = o?.route[o.step], at = near();
    for (const [k, s] of Object.entries(STATIONS)) {
      const x = s.x * CS, y = s.y * CS;
      g.fillStyle = s.col; g.fillRect(x - 6, y - 4, CS + 12, CS + 8);
      g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(x - 6, y + CS + 2, CS + 12, 3);
      if (k === need) { g.strokeStyle = `rgba(253,224,71,${0.55 + 0.45 * Math.sin(t * 6)})`; g.lineWidth = 3; g.strokeRect(x - 8, y - 6, CS + 16, CS + 12); }
      g.font = "22px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(s.emoji, x + CS / 2, y + CS / 2);
      g.font = "bold 10px system-ui"; g.fillStyle = "#fef3c7"; g.fillText(s.name.split(" ")[0], x + CS / 2, s.y < 4 ? y - 10 : y + CS + 12);
    }
    // munka-csík
    if (S.working && need) {
      const s = STATIONS[need], x = s.x * CS - 8, y = (s.y < 4 ? s.y + 1.7 : s.y - 0.55) * CS;
      g.fillStyle = "#111"; g.fillRect(x, y, CS + 16, 8);
      if (s.saw) { g.fillStyle = "rgba(74,222,128,.75)"; g.fillRect(x + (CS + 16) * 0.62, y, (CS + 16) * 0.16, 8); g.fillStyle = "#fbbf24"; g.fillRect(x + (CS + 16) * S.sawPos - 1.5, y - 2, 3, 12); }
      else { g.fillStyle = "#fbbf24"; g.fillRect(x, y, (CS + 16) * Math.min(1, S.work / s.work), 8); }
    }
    // a játékos (kis asztalos, köténnyel); ha visz valamit, a darab ikonja a feje fölött
    const px = S.me.x * CS, py = S.me.y * CS;
    g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(px, py + 12, 9, 4, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#1e3a8a"; g.fillRect(px - 6, py - 2, 12, 13);
    g.fillStyle = "#a16207"; g.fillRect(px - 4, py, 8, 10);
    g.fillStyle = "#fcd9b6"; g.beginPath(); g.arc(px, py - 8, 6, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#7c2d12"; g.fillRect(px - 6, py - 15, 12, 4);
    if (o?.started) { const im = itemImg(o.item); if (im.complete) { g.imageSmoothingEnabled = false; g.drawImage(im, px - 9, py - 36, 18, 18); } }
    if (at && !S.working) { g.font = "bold 11px system-ui"; g.fillStyle = at === need ? "#4ade80" : "#fca5a5"; g.textAlign = "center"; g.fillText(at === need ? "szóköz / 🔧" : "nem ez jön", px, py + 26); }
  };
  await runLoop(st.duration, dt => {
    if (S.msgT > 0) S.msgT -= dt;
    for (const o of S.orders) o.age += dt;
    S.nextOrder -= dt;
    if (S.nextOrder <= 0) { if (S.orders.length < 2) S.orders.push(mkOrder()); S.nextOrder = 14 + Math.random() * 6; }
    if (S.working) {
      const o = order(), s = STATIONS[o.route[o.step]];
      if (s.saw) { S.sawPos += S.sawDir * dt * 0.9; if (S.sawPos >= 1) { S.sawPos = 1; S.sawDir = -1; } if (S.sawPos <= 0) { S.sawPos = 0; S.sawDir = 1; } }
      else { S.work += dt; if (S.work >= s.work) stepDone(o, 0); }
      return;
    }
    // mozgás
    let dx = 0, dy = 0;
    if (S.keys.has("u")) dy--; if (S.keys.has("d")) dy++; if (S.keys.has("l")) dx--; if (S.keys.has("r")) dx++;
    if (!dx && !dy && S.target) { const tx = S.target.x - S.me.x, ty = S.target.y - S.me.y, d = Math.hypot(tx, ty); if (d < 0.12) S.target = null; else { dx = tx / d; dy = ty / d; } }
    if (dx || dy) {
      const d = Math.hypot(dx, dy), sp = 5.2 * dt, nx = S.me.x + dx / d * sp, ny = S.me.y + dy / d * sp;
      if (!blocked(nx, S.me.y)) S.me.x = nx; else if (S.target) S.target = null;
      if (!blocked(S.me.x, ny)) S.me.y = ny; else if (S.target) S.target = null;
    }
  }, draw, 33);
  removeEventListener("keydown", kd); removeEventListener("keyup", ku);
  return { made: S.made };
}

/* ═══════════════ KOVÁCS — kohó, üllő, edzés ═══════════════
   Válassz megrendelést, és tedd a vasat a kohóba. Akkor vedd ki, amikor SÁRGÁN izzik (sötéten kemény, fehéren túlhevül, aztán megég).
   Az üllőn üss, amikor a jelző a középső sávban jár — de siess, a vas hűl! Ha a darabot edzeni kell, tartsd lenyomva a vízben, és a zöldben engedd el. */
const STEP_ICON = { heat: "🔥", hammer: "🔨", quench: "💧", grind: "🪨", dry: "☀️", distill: "⚗️", mix: "🥄" };
async function smith(st) {
  const prods = st.products, L = st.level;
  const heatT = id => 4.5 + Math.min(4, (st.recipeLvl[id] || 1) * 0.18);
  const S = { orders: [], sel: 0, slots: [null, null], anvil: null, made: [], lost: 0, next: 0.5, msg: "", msgT: 0 };
  const mkOrder = () => { const item = pick(prods), stg = st.stages[item] || ["heat", "hammer"]; return { item, stg, hits: Math.max(2, stg.filter(x => x === "hammer").length * 2), quench: stg.includes("quench"), age: 0, max: 40, busy: false }; };
  const say = (m, t = 1.3) => { S.msg = m; S.msgT = t; };
  const heatState = d => d < 0.7 ? ["nyers", "sötét"] : d < 0.88 ? ["sápadt", "vörös"] : d <= 1.15 ? ["arany", "sárga ✨"] : d <= 1.35 ? ["barna", "fehér!"] : ["égett", "megégett"];
  $("gpBody").innerHTML = `<div class="bk-top"><span id="wsTime">⏱️ ${st.duration}</span><span id="wsStat"></span></div>
    <h4>Megrendelések — válassz egyet, aztán koppints egy üres kohóhelyre</h4><div class="ws-orders" id="wsOrd"></div>
    <h4>Kohó — sárgán izzva vedd ki!</h4><div class="bk-oven" id="wsForge"></div>
    <h4>Üllő</h4><div id="wsAnvil" class="ws-anvil"></div>
    <p id="wsMsg" style="text-align:center;font-weight:700;min-height:22px;color:#fde68a"></p>`;
  const draw = t => {
    $("wsTime").textContent = `⏱️ ${Math.max(0, Math.ceil(st.duration - t))}`;
    $("wsStat").textContent = `⚒️ ${S.made.length} kész · 😞 ${S.lost}`;
    $("wsMsg").textContent = S.msgT > 0 ? S.msg : "";
    $("wsOrd").innerHTML = S.orders.map((o, i) => `<div class="ws-ord ${i === S.sel ? "on" : ""}" data-ord="${i}">${ico(o.item, 26)} <b>${esc(ITEMS[o.item].name)}</b>
      <span>${o.stg.map(x => `<em class="now">${STEP_ICON[x] || "•"}</em>`).join("")}</span>${o.busy ? " <small>⏳ készül</small>" : ""}<i style="width:${o.busy ? 100 : Math.max(0, 100 - o.age / o.max * 100)}%"></i></div>`).join("") || '<p class="gmuted">Most épp nincs megrendelés…</p>';
    $("wsForge").innerHTML = S.slots.map((s, i) => {
      if (!s) return `<button type="button" class="bk-slot empty" data-slot="${i}">➕<small>vas be</small></button>`;
      const d = s.t / s.need, [cls, lab] = heatState(d);
      return `<button type="button" class="bk-slot ${cls}" data-slot="${i}"><span>${ico(s.o.item, 30)}</span><i style="width:${Math.min(100, d / 1.35 * 100)}%"></i><b class="gold" style="left:${0.88 / 1.35 * 100}%;width:${(1.15 - 0.88) / 1.35 * 100}%"></b><small>${lab}</small></button>`;
    }).join("");
    const a = S.anvil;
    $("wsAnvil").innerHTML = !a ? '<p class="gmuted">Üres — vegyél ki egy izzó vasat a kohóból.</p>'
      : `<div class="ws-anv-row">${ico(a.o.item, 34)} <b>${esc(ITEMS[a.o.item].name)}</b> <small>${a.phase === "hammer" ? `ütés ${a.hits}/${a.o.hits}` : "edzés"} ${a.flaws ? "⚠️".repeat(Math.ceil(a.flaws)) : ""}</small></div>
        ${a.phase === "hammer" ? `<div class="ws-meter" title="a vas hője"><i class="heat" style="width:${a.temp * 100}%"></i></div>
          <div class="ws-meter big"><b class="zone" style="left:38%;width:24%"></b><b class="zone2" style="left:45%;width:10%"></b><i class="ptr" style="left:${a.pos * 100}%"></i></div>
          <div class="gbtns"><button type="button" id="wsHit" class="ws-big">🔨 Üss!</button></div>`
        : `<div class="ws-meter big"><b class="zone" style="left:55%;width:25%"></b><i class="ptr" style="left:${a.q * 100}%"></i></div>
          <div class="gbtns"><button type="button" id="wsQ" class="ws-big">💧 Edzés (tartsd lenyomva)</button></div>`}`;
  };
  const finish = a => {
    const q = Math.max(1, Math.min(3, Math.round(3 - a.flaws)));
    S.made.push({ item: a.o.item, q }); S.orders.splice(S.orders.indexOf(a.o), 1); S.sel = 0; S.anvil = null;
    say(`Kész: ${ITEMS[a.o.item].name} ${stars(q)} 🎉`, 1.6);
  };
  const hit = () => {
    const a = S.anvil; if (!a || a.phase !== "hammer") return;
    const p = a.pos, d = Math.abs(p - 0.5);
    if (d <= 0.05) say("💥 Telitalálat!", 0.7); else if (d <= 0.12) say("🔨 Jó ütés", 0.7); else { a.flaws += 0.5; say("😬 Mellé!", 0.8); }
    a.hits++;
    if (a.hits >= a.o.hits) { if (a.o.quench) { a.phase = "quench"; a.q = 0; a.holding = false; } else finish(a); }
  };
  $("gpBody").onpointerdown = e => {
    const b = e.target.closest("button, .ws-ord"); if (!b) return; e.preventDefault();
    if (b.dataset.ord != null) { S.sel = +b.dataset.ord; return; }
    if (b.id === "wsHit") return hit();
    if (b.id === "wsQ") { if (S.anvil?.phase === "quench") { S.anvil.holding = true; S.anvil.q = 0; } return; }
    if (b.dataset.slot != null) {
      const i = +b.dataset.slot, s = S.slots[i];
      if (!s) {
        const o = S.orders[S.sel] && !S.orders[S.sel].busy ? S.orders[S.sel] : S.orders.find(x => !x.busy);
        if (!o) return say("Nincs szabad megrendelés.");
        o.busy = true; S.slots[i] = { o, t: 0, need: heatT(o.item) }; return;
      }
      if (S.anvil) return say("Foglalt az üllő — közben izzik tovább!");
      const d = s.t / s.need, flaws = d < 0.7 ? 1.5 : d < 0.88 ? 0.5 : d <= 1.15 ? 0 : d <= 1.35 ? 1 : 2;
      if (d < 0.7) say("Még nem izzik — nehéz lesz kovácsolni…", 1);
      S.anvil = { o: s.o, flaws, hits: 0, temp: 1, pos: 0, dir: 1, phase: "hammer" }; S.slots[i] = null;
    }
  };
  const up = () => {
    const a = S.anvil; if (!a || a.phase !== "quench" || !a.holding) return;
    a.holding = false;
    if (a.q >= 0.55 && a.q <= 0.8) say("💧 Szép edzés!", 0.8); else { a.flaws += 1; say(a.q < 0.55 ? "💧 Túl rövid…" : "💧 Túl sokáig volt bent…", 0.9); }
    finish(a);
  };
  $("gpBody").onpointerup = up; $("gpBody").onpointercancel = up;
  const kd = e => { if (e.code === "Space") { e.preventDefault(); if (e.repeat) return; if (S.anvil?.phase === "hammer") hit(); else if (S.anvil?.phase === "quench") { S.anvil.holding = true; S.anvil.q = 0; } } };
  const ku = e => { if (e.code === "Space") up(); };
  addEventListener("keydown", kd); addEventListener("keyup", ku);
  await runLoop(st.duration, dt => {
    if (S.msgT > 0) S.msgT -= dt;
    for (const s of S.slots) if (s) s.t += dt;
    for (const o of S.orders) if (!o.busy) o.age += dt;
    const gone = S.orders.filter(o => !o.busy && o.age > o.max);
    if (gone.length) { S.lost += gone.length; S.orders = S.orders.filter(o => !gone.includes(o)); S.sel = 0; }
    S.next -= dt;
    if (S.next <= 0 && S.orders.length < 3) { S.orders.push(mkOrder()); S.next = 9 + Math.random() * 5; }
    const a = S.anvil;
    if (a?.phase === "hammer") {
      a.pos += a.dir * dt * (1.1 + Math.min(0.8, L * 0.03)); if (a.pos >= 1) { a.pos = 1; a.dir = -1; } if (a.pos <= 0) { a.pos = 0; a.dir = 1; }
      a.temp -= dt / 7;
      if (a.temp <= 0) { a.flaws += 1; a.temp = 1; say("❄️ Kihűlt — újra kellett melegíteni (gyengébb lesz)", 1.2); }
    } else if (a?.phase === "quench" && a.holding) { a.q += dt / 1.6; if (a.q >= 1.15) up(); }
  }, draw, 33);
  removeEventListener("keydown", kd); removeEventListener("keyup", ku); $("gpBody").onpointerup = null; $("gpBody").onpointercancel = null;
  return { made: S.made };
}

/* ═══════════════ BÁJITALOS — a recept lépései egymás után ═══════════════
   🪨 Őrlés: koppints gyorsan a mozsárra (10 koppintás). ☀️ Szárítás: a zöld sávban vedd le a tálcáról.
   ⚗️ Lepárlás: a 🔥-t nyomva tartva melegszik, elengedve hűl — tartsd a hőt a zöld sávban, amíg megtelik a lombik.
   🥄 Keverés: kövesd a nyilakat sorrendben (a nyílgombokkal is megy). Minden hiba egy kicsit gyengíti az italt. */
async function alchemist(st) {
  const prods = st.products, L = st.level;
  const S = { orders: [], cur: null, made: [], lost: 0, next: 0.3, msg: "", msgT: 0, keyHeat: false };
  const say = (m, t = 1.2) => { S.msg = m; S.msgT = t; };
  const ARW = ["⬅️", "⬆️", "➡️", "⬇️"], KEYS = { ArrowLeft: 0, KeyA: 0, ArrowUp: 1, KeyW: 1, ArrowRight: 2, KeyD: 2, ArrowDown: 3, KeyS: 3 };
  const newStep = kind => ({ kind, t: 0, n: 0, v: 0.2, ok: 0, seq: kind === "mix" ? Array.from({ length: 4 + Math.min(2, Math.floor(L / 6)) }, () => Math.floor(Math.random() * 4)) : null, done: false });
  const start = () => { if (S.cur || !S.orders.length) return; const o = S.orders.shift(); S.cur = { o, i: 0, flaws: 0, step: newStep(o.stg[0]) }; };
  $("gpBody").innerHTML = `<div class="bk-top"><span id="wsTime">⏱️ ${st.duration}</span><span id="wsStat"></span></div>
    <h4>Megrendelések</h4><div class="ws-orders" id="wsOrd"></div>
    <div id="wsWork" class="ws-anvil"></div>
    <p id="wsMsg" style="text-align:center;font-weight:700;min-height:22px;color:#fde68a"></p>`;
  const stepDone = (flaw, m) => {
    const c = S.cur; c.flaws += flaw; if (m) say(m, 0.9);
    c.i++;
    if (c.i >= c.o.stg.length) {
      const q = Math.max(1, Math.min(3, Math.round(3 - c.flaws)));
      S.made.push({ item: c.o.item, q }); say(`Kész: ${ITEMS[c.o.item].name} ${stars(q)} 🎉`, 1.5); S.cur = null; start();
    } else c.step = newStep(c.o.stg[c.i]);
  };
  const act = k => {   // gombnyomás a munkaterületen
    const c = S.cur; if (!c) return; const s = c.step;
    if (s.kind === "grind" && k === "grind") { s.n++; if (s.n >= 10) stepDone(0, "🪨 Szép finomra őrölted!"); }
    if (s.kind === "dry" && k === "dry") { const d = s.t / 3; stepDone(d >= 0.8 && d <= 1.05 ? 0 : d < 0.8 ? 0.7 : 0.8, d >= 0.8 && d <= 1.05 ? "☀️ Épp jókor!" : d < 0.8 ? "☀️ Még nedves volt…" : "☀️ Kicsit kiszáradt…"); }
    if (s.kind === "mix" && k.startsWith("m")) { const a = +k.slice(1); if (a === s.seq[s.n]) { s.n++; if (s.n >= s.seq.length) stepDone(0, "🥄 Tökéletesen elkeverve!"); } else { c.flaws += 0.3; say("🥄 Rossz irány!", 0.6); } }
  };
  const draw = t => {
    $("wsTime").textContent = `⏱️ ${Math.max(0, Math.ceil(st.duration - t))}`;
    $("wsStat").textContent = `🧪 ${S.made.length} kész · 😞 ${S.lost}`;
    $("wsMsg").textContent = S.msgT > 0 ? S.msg : "";
    $("wsOrd").innerHTML = [S.cur?.o, ...S.orders].filter(Boolean).map((o, i) => `<div class="ws-ord ${i === 0 && S.cur ? "on" : ""}">${ico(o.item, 26)} <b>${esc(ITEMS[o.item].name)}</b>
      <span>${o.stg.map((x, j) => `<em class="${S.cur?.o === o ? (j < S.cur.i ? "done" : j === S.cur.i ? "now" : "") : ""}">${STEP_ICON[x]}</em>`).join("→")}</span>
      <i style="width:${S.cur?.o === o ? 100 : Math.max(0, 100 - o.age / o.max * 100)}%"></i></div>`).join("") || '<p class="gmuted">Most épp nincs megrendelés…</p>';
    const c = S.cur;
    if (!c) { $("wsWork").innerHTML = '<p class="gmuted">Várod a következő megrendelést…</p>'; return; }
    const s = c.step;
    let h = `<div class="ws-anv-row">${ico(c.o.item, 34)} <b>${esc(ITEMS[c.o.item].name)}</b> <small>${c.i + 1}/${c.o.stg.length}. lépés ${c.flaws ? "⚠️".repeat(Math.ceil(c.flaws)) : ""}</small></div>`;
    if (s.kind === "grind") h += `<p>🪨 <b>Őrlés:</b> koppints gyorsan a mozsárra! (${s.n}/10)</p><div class="ws-meter big"><i class="heat" style="width:${Math.max(0, 100 - s.t / 4.5 * 100)}%"></i></div><div class="gbtns"><button type="button" class="ws-big" data-a="grind">🪨 Őröl!</button></div>`;
    if (s.kind === "dry") h += `<p>☀️ <b>Szárítás:</b> a zöld sávban vedd le a tálcáról!</p><div class="ws-meter big"><b class="zone" style="left:${0.8 / 1.4 * 100}%;width:${0.25 / 1.4 * 100}%"></b><i class="ptr" style="left:${Math.min(100, s.t / 3 / 1.4 * 100)}%"></i></div><div class="gbtns"><button type="button" class="ws-big" data-a="dry">🧺 Leveszem</button></div>`;
    if (s.kind === "distill") h += `<p>⚗️ <b>Lepárlás:</b> tartsd a hőt a zöld sávban (🔥 nyomva tartva melegszik, vagy szóköz)! Lombik: ${Math.round(s.ok / 2.5 * 100)}%</p>
      <div class="ws-meter big"><b class="zone" style="left:55%;width:20%"></b><i class="ptr" style="left:${s.v * 100}%"></i></div><div class="ws-meter"><i class="fill" style="width:${Math.min(100, s.ok / 2.5 * 100)}%"></i></div>
      <div class="gbtns"><button type="button" class="ws-big" data-a="heat" style="touch-action:none">🔥 Melegítés</button></div>`;
    if (s.kind === "mix") h += `<p>🥄 <b>Keverés:</b> ${s.seq.map((a, j) => `<span style="font-size:22px;opacity:${j < s.n ? 0.25 : 1}">${ARW[a]}</span>`).join(" ")}</p>
      <div class="gbtns">${ARW.map((a, j) => `<button type="button" class="ws-big" data-a="m${j}">${a}</button>`).join("")}</div>`;
    $("wsWork").innerHTML = h;
  };
  $("gpBody").onpointerdown = e => { const b = e.target.closest("button[data-a]"); if (!b) return; e.preventDefault(); if (b.dataset.a === "heat") S.heat = true; else act(b.dataset.a); };
  const up = () => { S.heat = false; };
  $("gpBody").onpointerup = up; $("gpBody").onpointercancel = up;
  const kd = e => { if (e.code === "Space") { e.preventDefault(); S.keyHeat = true; const k = S.cur?.step.kind; if (!e.repeat && (k === "grind" || k === "dry")) act(k); }
    if (KEYS[e.code] != null && S.cur?.step.kind === "mix") { e.preventDefault(); if (!e.repeat) act("m" + KEYS[e.code]); } };
  const ku = e => { if (e.code === "Space") S.keyHeat = false; };
  addEventListener("keydown", kd); addEventListener("keyup", ku);
  await runLoop(st.duration, dt => {
    if (S.msgT > 0) S.msgT -= dt;
    for (const o of S.orders) o.age += dt;
    const gone = S.orders.filter(o => o.age > o.max); if (gone.length) { S.lost += gone.length; S.orders = S.orders.filter(o => !gone.includes(o)); }
    S.next -= dt;
    if (S.next <= 0 && S.orders.length < 3) { const item = pick(prods); S.orders.push({ item, stg: st.stages[item] || ["mix"], age: 0, max: 35 }); S.next = 8 + Math.random() * 4; }
    start();
    const c = S.cur; if (!c) return; const s = c.step; s.t += dt;
    if (s.kind === "grind" && s.t > 4.5) stepDone(1, "🪨 Durva maradt…");
    if (s.kind === "dry" && s.t / 3 > 1.4) stepDone(1.5, "☀️ Odaégett a tálcán!");
    if (s.kind === "distill") {
      s.v = Math.max(0, Math.min(1, s.v + ((S.heat || S.keyHeat) ? 0.55 : -0.4) * dt));
      if (s.v >= 0.55 && s.v <= 0.75) s.ok += dt; else if (s.v > 0.9) s.bad = (s.bad || 0) + dt;
      if (s.ok >= 2.5) stepDone(Math.min(1, (s.bad || 0) / 2), s.bad ? "⚗️ Kicsit felforrt…" : "⚗️ Tiszta párlat!");
      else if (s.t > 9) stepDone(1, "⚗️ Nem lett elég párlat…");
    }
    if (s.kind === "mix" && s.t > 6) stepDone(0.8, "🥄 Nem keverted el időben…");
  }, draw, 50);
  removeEventListener("keydown", kd); removeEventListener("keyup", ku); $("gpBody").onpointerup = null; $("gpBody").onpointercancel = null;
  return { made: S.made };
}
