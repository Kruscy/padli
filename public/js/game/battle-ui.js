/* ── Townia harcképernyő (a szerver vezeti a harcot: server/lib/battle.js) ──
   Felül az ellenségek, alul a csapat; minden körben választasz (csapás időzítve / képesség / tárgy / védekezés / menekülés),
   aztán a szerver eseményeit sorban lejátsszuk (effekt, felugró szám, csíkok). */
import { ITEMS } from "./craft-data.js?v=20261208b";
import { ELEMENTS, SKILLS, STATUS, ENEMIES, FX, BATTLE_ITEMS } from "./combat-data.js?v=20261208b";
import { toast, gameState, loadState } from "./ui.js?v=20261208b";

const $ = id => document.getElementById(id);
const A = "/assets/game/";
let send = () => {}, myId = null, B = null, playing = false, queue = [], pendingSent = false, menuRound = 0;
export const battleOpen = () => !!B;
export function initBattle(sender, uid) { send = sender; myId = uid; }
const img = {};
const loadImg = src => img[src] || (img[src] = new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }));
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const me = () => B?.party.find(f => f.uid === myId && !f.comp);
const statusIcons = st => Object.keys(st || {}).map(k => STATUS[k]?.emoji || "").join("");

/* ── üzenetek ── */
export function handleBattleMsg(m) {
  if (m.t === "g:b_invite") return invite(m);
  if (m.t !== "g:b_state") return;
  if (!B) open();
  queue.push(m);
  if (!playing) playQueue();
}
function invite(m) {
  const el = $("btInvite");
  el.innerHTML = `⚔️ <b>${esc(m.by)}</b> harcba keveredett: ${esc(m.foes)}! <button type="button" id="btJoin">Csatlakozom</button>`;
  el.hidden = false;
  $("btJoin").onclick = () => { send({ t: "g:b_join", id: m.id }); el.hidden = true; };
  clearTimeout(invite.t); invite.t = setTimeout(() => { el.hidden = true; }, 15000);
}

/* ── képernyő ── */
function open() {
  $("gBattle").hidden = false;
  $("btCmd").innerHTML = ""; $("btLog").textContent = "";
}
function close() { B = null; menuRound = 0; pendingSent = false; $("gBattle").hidden = true; queue = []; playing = false; loadState(); }

async function playQueue() {
  playing = true;
  while (queue.length) {
    const m = queue.shift();
    const first = !B;
    if (first || !m.events?.length) { B = m; render(); }
    for (const ev of m.events || []) await playEvent(ev, m);
    B = m; render();
  }
  playing = false;
  if (B?.result) return showEnd();
  // a menü csak új körnél áll vissza (egy csapattárs választása ne írja felül a nyitott almenüt)
  if (B.round !== menuRound) { menuRound = B.round; pendingSent = false; showMenu(); }
}

function render() {
  if (!B) return;
  $("btRound").textContent = `${B.boss ? "👹 Főellenség · " : ""}${B.round}. kör`;
  $("btEnemies").innerHTML = B.enemies.map(e => `<div class="bt-foe ${e.hp <= 0 ? "dead" : ""}" data-id="${e.id}">
    ${e.hp > 0 && e.intent && B.phase === "choose" ? `<div class="bt-intent ${e.special ? "sp" : ""} ${e.intent === "❓❓❓" ? "unk" : ""}" title="Erre készül ebben a körben">${esc(e.intent)}</div>` : ""}
    <canvas width="96" height="96" data-kind="${e.kind}"></canvas><b>${esc(e.name)} ${ELEMENTS[e.el]?.emoji || ""}</b>
    <div class="bt-bar hp"><i style="width:${e.hp / e.maxhp * 100}%"></i></div><small>${statusIcons(e.status)}</small></div>`).join("");
  $("btParty").innerHTML = B.party.map(f => `<div class="bt-ally ${f.hp <= 0 ? "dead" : ""} ${f.fled ? "fled" : ""} ${f.uid === myId ? "me" : ""}" data-id="${f.id}">
    ${f.art ? `<img src="${A}${f.art}${f.comp ? `?h=${Math.floor(Date.now() / 3.6e6)}` : ""}" alt="">` : `<img src="${A}faces/Villager.png" alt="" class="pixel">`}
    ${f.comp && f.order && B.phase === "choose" ? `<div class="bt-intent ally">${{ defend: "🛡️ Védekezik", attack: "⚔️ Támad" }[f.order] || `✨ ${esc(f.order)}`}</div>` : ""}
    <div class="bt-info"><b>${f.comp ? "🤝 " : ""}${esc(f.name)}</b> <small>${f.lvl}. szint ${statusIcons(f.status)} ${f.ready ? "✅" : ""}</small>
    <div class="bt-bar hp"><i style="width:${f.hp / f.maxhp * 100}%"></i><span>${f.hp}/${f.maxhp}</span></div>
    <div class="bt-bar mp"><i style="width:${(f.mp || 0) / (f.maxmp || 1) * 100}%"></i><span>${f.mp}/${f.maxmp}</span></div></div></div>`).join("");
  drawFoes();
}
// az ellenségek kis animációja (alap-képkocka, lassan váltva)
let foeAnim = null;
function drawFoes() {
  cancelAnimationFrame(foeAnim);
  const tick = async now => {
    if (!B) return;
    for (const c of document.querySelectorAll("#btEnemies canvas")) {
      const e = ENEMIES[c.dataset.kind], g = c.getContext("2d"); g.imageSmoothingEnabled = false; g.clearRect(0, 0, 96, 96);
      if (e.boss) { const im = await loadImg(`${A}mobs/${e.boss.file}`); if (im) { const fr = Math.floor(now / 160) % e.boss.frames; g.drawImage(im, fr * e.boss.size, 0, e.boss.size, e.boss.size, 0, 0, 96, 96); } }
      else { const im = await loadImg(`${A}mobs/${e.sheet}`); if (im) { const fr = Math.floor(now / 220) % 4; g.filter = e.tint || "none"; e.bigSprite ? g.drawImage(im, 0, fr * 16, 16, 16, 0, 0, 96, 96) : g.drawImage(im, 0, fr * 16, 16, 16, 8, 8, 80, 80); g.filter = "none"; } }
    }
    foeAnim = requestAnimationFrame(tick);
  };
  foeAnim = requestAnimationFrame(tick);
}

/* ── események lejátszása ── */
const wait = ms => new Promise(r => setTimeout(r, ms));
const elOf = id => id === "party" ? $("btParty") : document.querySelector(`[data-id="${id}"]`);
async function playEvent(ev, next) {
  if (ev.text) { $("btLog").textContent = ev.text; }
  // szörnyképesség: új ellenfél pattan elő (pl. a Mocsárkirály osztódása) — rögtön megjelenik
  if (ev.kind === "spawn" && ev.foe && B && !B.enemies.some(x => x.id === ev.foe.id)) { B = { ...B, enemies: [...B.enemies, ev.foe] }; render(); }
  if (ev.kind === "ability" || ev.kind === "warn") { $("btLog").classList.remove("bt-ability"); void $("btLog").offsetWidth; $("btLog").classList.add("bt-ability"); }
  const actor = ev.actor && elOf(ev.actor);
  if (actor) { actor.classList.add("acting"); setTimeout(() => actor.classList.remove("acting"), 450); }
  const target = ev.target && elOf(ev.target);
  if (ev.fx && target) playFx(ev.fx, target);
  if (target && ev.kind === "miss") {   // vadász kitérés
    const t = document.createElement("div"); t.className = "bt-float mana"; t.textContent = "Kitért!";
    target.appendChild(t); setTimeout(() => t.remove(), 1100);
  }
  if (target && (ev.dmg || ev.heal || ev.mana)) {
    const t = document.createElement("div");
    t.className = "bt-float " + (ev.heal ? "heal" : ev.mana ? "mana" : ev.crit ? "crit" : "");
    t.textContent = ev.heal ? `+${ev.heal}` : ev.mana ? `+${ev.mana} MP` : `${ev.dmg}${ev.crit ? "!" : ""}`;
    target.appendChild(t); setTimeout(() => t.remove(), 1100);
    if (ev.dmg) { target.classList.add("hurt"); setTimeout(() => target.classList.remove("hurt"), 350); }
  }
  if (target && (ev.dmg || ev.heal)) liveHp(ev.target, (ev.heal || 0) - (ev.dmg || 0), target);
  if (target && ev.kill) target.classList.add("dead");   // elnyelt kis slime
  await wait(ev.kind === "start" || ev.kind === "join" ? 1500 : ev.kind === "ability" || ev.kind === "warn" ? 1900 : ev.kind === "end" ? 400 : 1200);   // 12-05: lassabb, követhetőbb harc
}
// az életerő-csík azonnal kövesse a sebzést/gyógyítást (a kör végén a szerver állapota úgyis felülírja)
function liveHp(id, delta, el) {
  const f = B && [...B.enemies, ...B.party].find(x => x.id === id);
  if (!f) return;
  f.hp = Math.max(0, Math.min(f.maxhp, f.hp + delta));
  const bar = el.querySelector(".bt-bar.hp");
  if (bar) { bar.querySelector("i").style.width = `${f.hp / f.maxhp * 100}%`; const sp = bar.querySelector("span"); if (sp) sp.textContent = `${f.hp}/${f.maxhp}`; }
  el.classList.toggle("dead", f.hp <= 0);
}
async function playFx(name, el) {
  const [file, fw, n] = FX[name] || FX.claw;
  const im = await loadImg(`${A}fx/${file}`); if (!im) return;
  const c = document.createElement("canvas"); c.className = "bt-fx"; c.width = fw * 3; c.height = im.height * 3;
  el.appendChild(c);
  const g = c.getContext("2d"); g.imageSmoothingEnabled = false;
  for (let i = 0; i < n; i++) { g.clearRect(0, 0, c.width, c.height); g.drawImage(im, i * fw, 0, fw, im.height, 0, 0, c.width, c.height); await wait(55); }
  c.remove();
}

/* ── parancsmenü ── */
function showMenu() {
  const m = me(), cmd = $("btCmd");
  $("btTimer").textContent = "";
  if (!B || B.phase !== "choose") { cmd.innerHTML = ""; return; }
  if (!m || m.hp <= 0 || m.fled) { cmd.innerHTML = `<p class="gmuted">${m?.fled ? "Elmenekültél." : "Elájultál… a csapat harcol tovább."}</p>`; return; }
  if (m.ready || pendingSent) { cmd.innerHTML = `<p class="gmuted">Várakozás a többiekre…</p>`; tickTimer(); return; }
  const warn = B.warn?.length ? `<div class="bt-warn">${B.warn.map(esc).join("<br>")}</div>` : "";
  cmd.innerHTML = `${warn}<div class="bt-menu">
    <button type="button" data-c="attack">⚔️ Csapás</button><button type="button" data-c="skills">✨ Képesség</button>
    <button type="button" data-c="items">🧪 Tárgy</button><button type="button" data-c="defend">🛡️ Védekezés</button>
    ${B.boss ? "" : `<button type="button" data-c="flee">🏃 Menekülés</button>`}</div>${companionOrders()}`;
  tickTimer();
}
/* a társaid parancsai erre a körre (előbb add ki, aztán válaszd a saját lépésedet) */
const myComps = () => (B?.party || []).filter(f => f.comp && f.owner === myId && f.hp > 0 && !f.fled);
const ORDER_LABEL = { defend: "🛡️ Védekezik", attack: "⚔️ Támad" };
function companionOrders() {
  const comps = myComps(); if (!comps.length) return "";
  return `<div class="bt-orders"><div class="bt-orders-h">🤝 Társaid ebben a körben <small>(előbb ezt állítsd be, utána a saját lépésedet)</small></div>
    ${comps.map(f => `<label class="bt-order"><b>${esc(f.name)}</b> <small>${f.mp}/${f.maxmp} MP</small>
      <select data-merc="${f.merc}"><option value="auto">🤖 Magától dönt</option><option value="defend" ${f.order === "defend" ? "selected" : ""}>🛡️ Védekezzen</option><option value="attack" ${f.order === "attack" ? "selected" : ""}>⚔️ Támadjon</option>
      ${(f.skills || []).map(id => { const s = SKILLS[id]; return `<option value="skill:${id}" ${f.mp < s.mp ? "disabled" : ""} ${f.order === s.name ? "selected" : ""}>✨ ${esc(s.name)} (${s.mp} MP)</option>`; }).join("")}</select></label>`).join("")}
    <button type="button" class="bt-alldef" data-c="alldefend">🛡️ Mindenki védekezzen!</button></div>`;
}
document.addEventListener("change", e => {
  const sel = e.target.closest?.("select[data-merc]"); if (!sel || !B) return;
  const v = sel.value, [type, skill] = v.split(":");
  send({ t: "g:b_act", id: B.id, act: { order: true, merc: sel.dataset.merc, type, skill } });
});
function tickTimer() {
  clearInterval(tickTimer.i);
  tickTimer.i = setInterval(() => { if (!B || B.phase !== "choose") return clearInterval(tickTimer.i); $("btTimer").textContent = `⏱️ ${Math.max(0, Math.ceil((B.deadline - Date.now()) / 1000))}`; }, 300);
}
function sendAct(a) { pendingSent = true; send({ t: "g:b_act", id: B.id, act: a }); $("btCmd").innerHTML = `<p class="gmuted">${B.party.length > 1 ? "Várakozás a többiekre…" : "…"}</p>`; }
function chooseTarget(kind, cb) {
  const list = kind === "ally" ? B.party.filter(f => !f.fled) : B.enemies.filter(e => e.hp > 0);
  if (list.length === 1) return cb(list[0].id);
  $("btCmd").innerHTML = `<p class="gmuted">Válassz célpontot!</p><div class="bt-menu">${list.map(t => `<button type="button" data-t="${t.id}">${esc(t.name)} (${t.hp}/${t.maxhp})</button>`).join("")}<button type="button" data-c="back">↩ Vissza</button></div>`;
  chooseTarget.cb = cb;
}
// időzített csapás: a mozgó jelet a középen kell elkapni
function swingTiming(cb) {
  $("btCmd").innerHTML = `<p class="gmuted">Üss, amikor a jel a közepén van!</p><div class="mg-bar"><div class="mg-zone" style="left:42%;width:16%"></div><div class="mg-mark" id="btMark"></div></div>
    <button type="button" class="mg-big" id="btSwing">⚔️ Most!</button>`;
  const t0 = performance.now(); let pos = 0, done = false;
  const step = now => { if (done) return; const t = ((now - t0) / 900) % 2; pos = t < 1 ? t * 100 : 200 - t * 100; const mk = $("btMark"); if (mk) mk.style.left = pos + "%"; if (now - t0 > 3500) return fin(); requestAnimationFrame(step); };
  const fin = () => { if (done) return; done = true; cb(Math.max(0, Math.round(100 - Math.abs(pos - 50) * 3))); };
  $("btSwing").onpointerdown = e => { e.preventDefault(); fin(); };
  requestAnimationFrame(step);
}
document.addEventListener("click", e => {
  const box = $("btCmd"); if (!box || !box.contains(e.target)) return;
  const b = e.target.closest("button"); if (!b || !B) return;
  const m = me();
  if (b.dataset.t && chooseTarget.cb) { const cb = chooseTarget.cb; chooseTarget.cb = null; return cb(b.dataset.t); }
  const c = b.dataset.c;
  if (c === "back") return showMenu();
  if (c === "attack") return chooseTarget("enemy", t => swingTiming(score => sendAct({ type: "attack", target: t, score })));
  if (c === "defend") return sendAct({ type: "defend" });
  if (c === "alldefend") { for (const f of myComps()) send({ t: "g:b_act", id: B.id, act: { order: true, merc: f.merc, type: "defend" } }); return sendAct({ type: "defend" }); }
  if (c === "flee") return sendAct({ type: "flee" });
  if (c === "skills") {
    box.innerHTML = `<div class="bt-menu">${m.skills.map(id => { const s = SKILLS[id], el = s.el === "race" ? m.el : s.el;
      return `<button type="button" data-skill="${id}" ${m.mp < s.mp ? "disabled" : ""}>${ELEMENTS[el]?.emoji || "✨"} ${esc(s.name)} <small>${s.mp} MP</small></button>`; }).join("")}
      <button type="button" data-c="back">↩ Vissza</button></div>`;
    return;
  }
  if (b.dataset.skill) {
    const id = b.dataset.skill, s = SKILLS[id];
    if (s.kind === "dmg") return chooseTarget("enemy", t => sendAct({ type: "skill", skill: id, target: t }));
    if (s.kind === "heal" || s.kind === "revive") return chooseTarget("ally", t => sendAct({ type: "skill", skill: id, target: t }));
    return sendAct({ type: "skill", skill: id });
  }
  if (c === "items") {
    const have = (gameState()?.items || []).filter(r => BATTLE_ITEMS[r.item]);
    const by = {}; for (const r of have) by[r.item] = (by[r.item] || 0) + r.qty;
    box.innerHTML = `<div class="bt-menu">${Object.entries(by).map(([it, n]) => `<button type="button" data-item="${it}">${esc(ITEMS[it].name)} ×${n}</button>`).join("") || '<p class="gmuted">Nincs nálad harcban használható tárgy (bájital, étel).</p>'}
      <button type="button" data-c="back">↩ Vissza</button></div>`;
    return;
  }
  if (b.dataset.item) return chooseTarget("ally", t => sendAct({ type: "item", item: b.dataset.item, target: t }));
});

/* ── vége ── */
function showEnd() {
  const r = B.result, mine = r.rewards?.[myId];
  clearInterval(tickTimer.i);
  let html;
  if (r.outcome === "win") html = `<h3>🏆 Győzelem!</h3>${mine ? `<p>+${mine.xp} harci tapasztalat · +${mine.gold} bronz${mine.items?.length ? " · zsákmány: " + mine.items.map(i => esc(ITEMS[i]?.name || i)).join(", ") : ""}</p>${mine.trophy ? `<p>🏆 Trófea: ${esc(ITEMS[mine.trophy]?.name || mine.trophy)} (★★★)</p>` : ""}${mine.levelUp ? `<p>🎉 Szintet léptél! Most ${mine.levelUp}. szintű vagy, és teljesen meggyógyultál.</p>` : ""}` : ""}`;
  else if (r.outcome === "fled") html = `<h3>🏃 Elmenekültél</h3><p>Legközelebb jobban felkészülsz.</p>`;
  else html = `<h3>💫 Elájultál…</h3><p>Valaki kicipelt a kazamatából, és ellátta a sebeidet.${mine?.lost ? ` Közben elveszett ${mine.lost} bronz.` : ""}</p>`;
  $("btCmd").innerHTML = `<div class="gresult">${html}<button type="button" class="gbig" id="btClose">Tovább</button></div>`;
  $("btClose").onclick = () => close();
  pendingSent = false;
}
