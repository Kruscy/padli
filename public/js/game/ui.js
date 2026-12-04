/* ── Padlizsán-város felület: pénz/táska, bolt, készítés (receptek + mini-játékok), céhes megbízások, gyűjtés ── */
import { ITEMS, RECIPES, SHOPS, GIVERS, buyPrice, sellPrice, levelOf, xpForLevel, skillOf, STAGE_NAMES } from "./craft-data.js?v=20261205a";
import { runStages } from "./minigames.js?v=20261205a";

const $ = id => document.getElementById(id);
const A = "/assets/game/";
let S = null;                 // a szerver állapota (/api/game/state)
let busy = false;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const stars = q => q ? "★".repeat(q) + `<span class="dim">${"★".repeat(3 - q)}</span>` : "";
export const icon = (item, size = 32) => {
  const it = ITEMS[item]; if (!it) return "";
  return `<img class="gi" src="${A}items/${it.icon}" alt="" style="width:${size}px;height:${size}px;${it.filter ? `filter:${it.filter}` : ""}">`;
};
const have = (item, minQ = 0) => (S?.items || []).filter(r => r.item === item && r.q >= minQ).reduce((a, r) => a + r.qty, 0);

async function api(path, body) {
  const r = await fetch("/api/game/" + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Hiba történt.");
  if (j.coins != null) { S = j; hud(); }
  return j;
}
export function toast(text, bad) {
  const t = $("gToast"); t.textContent = text; t.className = bad ? "bad show" : "show";
  clearTimeout(toast.t); toast.t = setTimeout(() => t.className = "", 2600);
}
function hud() {
  if (!S) return;
  $("gCoins").textContent = S.coins;
}
export async function loadState() { try { await api("state"); } catch (e) { /* nem engedélyezett vagy nincs kapcsolat */ } }

/* ── Panel ── */
function panel(title, body) {
  $("gpTitle").innerHTML = title;
  $("gpBody").innerHTML = ""; $("gpBody").onclick = null;
  if (typeof body === "string") $("gpBody").innerHTML = body; else if (body) $("gpBody").appendChild(body);
  $("gPanel").hidden = false;
  return $("gpBody");
}
export const panelOpen = () => !$("gPanel").hidden;
export function closePanel() { if (busy) return; $("gPanel").hidden = true; }
$("gpClose").addEventListener("click", closePanel);
$("gBagBtn").addEventListener("click", () => openBag());

/* ── Táska ── */
function skillBar(label, sk) {
  const lo = xpForLevel(sk.lvl), hi = xpForLevel(sk.lvl + 1);
  return `<div class="gskill"><b>${label}</b> ${sk.lvl}. szint <div class="gxp"><span style="width:${Math.round((sk.xp - lo) / (hi - lo) * 100)}%"></span></div><small>${sk.xp - lo} / ${hi - lo} XP</small></div>`;
}
export async function openBag() {
  await loadState();
  if (!S) return toast("A táska még nem elérhető.", true);
  const items = S.items.map(r => `<div class="gitem" title="${esc(ITEMS[r.item]?.name || r.item)}">${icon(r.item)}<span class="n">${r.qty}</span><span class="q">${stars(r.q)}</span><small>${esc(ITEMS[r.item]?.name || r.item)}</small></div>`).join("");
  panel("🎒 Táska", `${skillBar("⚒️ Kovácsolás", S.smith)}${skillBar("⚗️ Alkímia", S.alch)}
    <p class="gmuted">🪙 ${S.coins} tallér · Teljesített megbízások: ${S.ordersDone}</p>
    <div class="ggrid">${items || '<p class="gmuted">Üres a táskád.</p>'}</div>`);
}

/* ── Bolt ── */
export async function openShop(shopId) {
  await loadState();
  const shop = SHOPS[shopId]; if (!shop || !S) return;
  const body = panel(shopId === "kovacsmuhely" ? "🛒 Kovács boltja" : "🛒 Bájitalbolt", "");
  const tabs = document.createElement("div"); tabs.className = "gtabs";
  tabs.innerHTML = `<button type="button" data-t="buy" class="on">Vásárlás</button><button type="button" data-t="sell">Eladás</button>`;
  const list = document.createElement("div");
  body.append(tabs, list);
  const show = t => {
    tabs.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.t === t));
    if (t === "buy") {
      list.innerHTML = shop.buy.map(it => `<div class="grow">${icon(it)}<div class="gname">${esc(ITEMS[it].name)}<small>Nálad: ${have(it)}</small></div>
        <span class="gprice">🪙 ${buyPrice(shopId, it)}</span>
        <button type="button" data-buy="${it}" data-n="1">+1</button><button type="button" data-buy="${it}" data-n="5">+5</button></div>`).join("");
    } else {
      const takes = it => shopId === "kovacsmuhely" ? (SHOPS.kovacsmuhely.buy.includes(it) || RECIPES[it]?.station === "kovacsmuhely")
                                                    : !(SHOPS.kovacsmuhely.buy.includes(it) || RECIPES[it]?.station === "kovacsmuhely");
      const rows = S.items.filter(r => takes(r.item));
      list.innerHTML = rows.map(r => `<div class="grow">${icon(r.item)}<div class="gname">${esc(ITEMS[r.item].name)} ${stars(r.q)}<small>Nálad: ${r.qty}</small></div>
        <span class="gprice">🪙 ${sellPrice(r.item, r.q)}</span>
        <button type="button" data-sell="${r.item}" data-q="${r.q}" data-n="1">Elad 1</button>${r.qty > 1 ? `<button type="button" data-sell="${r.item}" data-q="${r.q}" data-n="${r.qty}">Mind</button>` : ""}</div>`).join("")
        || '<p class="gmuted">Nincs nálad olyan, amit itt megvennének.</p>';
    }
  };
  tabs.addEventListener("click", e => { const t = e.target.dataset.t; if (t) show(t); });
  list.addEventListener("click", async e => {
    const b = e.target.closest("button"); if (!b) return;
    try {
      if (b.dataset.buy) { await api("buy", { item: b.dataset.buy, qty: +b.dataset.n }); toast(`Megvetted: ${ITEMS[b.dataset.buy].name} ×${b.dataset.n}`); show("buy"); }
      else if (b.dataset.sell) { const j = await api("sell", { item: b.dataset.sell, q: +b.dataset.q, qty: +b.dataset.n }); toast(j.msg || "Eladva"); show("sell"); }
    } catch (err) { toast(err.message, true); }
  });
  show("buy");
}

/* ── Készítés ── */
export async function openCraft(station) {
  await loadState(); if (!S) return;
  const skill = station === "bajitalbolt" ? "alch" : "smith", L = S[skill].lvl;
  const ids = Object.keys(RECIPES).filter(id => RECIPES[id].station === station).sort((a, b) => RECIPES[a].lvl - RECIPES[b].lvl);
  const body = panel(station === "bajitalbolt" ? "⚗️ Főzés" : "⚒️ Kovácsolás", `<p class="gmuted">${skill === "alch" ? "Alkímia" : "Kovácsolás"}: ${L}. szint · 🪙 ${S.coins}</p>`);
  const list = document.createElement("div"); body.appendChild(list);
  list.innerHTML = ids.map(id => {
    const r = RECIPES[id], locked = r.lvl > L;
    const ok = Object.entries(r.in).every(([it, n]) => have(it) >= n);
    const ins = Object.entries(r.in).map(([it, n]) => `<span class="${have(it) >= n ? "" : "miss"}">${icon(it, 20)}${have(it)}/${n}</span>`).join(" ");
    return `<div class="grow ${locked ? "locked" : ""}">${icon(id)}<div class="gname">${esc(r.title || ITEMS[id].name)}${r.out > 1 ? ` ×${r.out}` : ""}
      <small>${ins}</small><small class="gstages">${r.stages.map(s => STAGE_NAMES[s]).join(" → ")}</small></div>
      ${locked ? `<span class="gprice">🔒 ${r.lvl}. szint</span>` : `<button type="button" data-craft="${id}" ${ok ? "" : "disabled"}>Elkészítem</button>`}</div>`;
  }).join("");
  list.addEventListener("click", async e => {
    const b = e.target.closest("button[data-craft]"); if (!b) return;
    const id = b.dataset.craft;
    try {
      const { token, stages } = await api("craft/start", { recipe: id });
      busy = true; $("gpClose").hidden = true;
      const box = panel(`${icon(id, 24)} ${esc(RECIPES[id].title || ITEMS[id].name)}`, "");
      box.classList.add("mg");
      const scores = await runStages(box, RECIPES[id], stages);
      const j = await api("craft/finish", { token, scores });
      busy = false; $("gpClose").hidden = false; box.classList.remove("mg");
      const r = j.result;
      panel("Eredmény", r.q
        ? `<div class="gresult">${icon(r.item, 64)}<h3>${esc(ITEMS[r.item].name)}${r.qty > 1 ? ` ×${r.qty}` : ""}</h3><div class="gstars">${stars(r.q)}</div><p>Átlag: ${r.avg} pont · +${r.xp} XP</p></div>`
        : `<div class="gresult"><h3>Elrontottad... 😅</h3><p>Az alapanyag elfogyott, de tanultál belőle: +${r.xp} XP</p></div>`);
      const again = document.createElement("div"); again.className = "gbtns";
      again.innerHTML = `<button type="button" id="gAgain">Még egyet</button><button type="button" id="gBack">Receptek</button>`;
      $("gpBody").appendChild(again);
      $("gAgain").onclick = () => openCraftOne(station, id);
      $("gBack").onclick = () => openCraft(station);
    } catch (err) {
      busy = false; $("gpClose").hidden = false;
      toast(err.message, true);
      openCraft(station);
    }
  });
}
function openCraftOne(station, id) {   // „Még egyet”: rögtön indul ugyanaz
  openCraft(station).then(() => $("gpBody").querySelector(`button[data-craft="${id}"]`)?.click());
}

/* ── Céhes megbízások ── */
export async function openOrders() {
  await loadState(); if (!S) return;
  // festett portré (ha van), különben a pixeles arckép
  const face = g => `<img class="gface" src="${A}portraits/${g}-alap.webp" data-fb="${A}faces/${GIVERS[g]?.sprite || "Villager"}.png" alt="">`;
  const card = o => {
    const it = ITEMS[o.item], got = have(o.item, o.min_q), ok = got >= o.qty;
    const left = Math.max(0, Math.round((new Date(o.expires_at) - Date.now()) / 3600e3));
    return `<div class="gorder ${o.status}">${face(o.giver)}<div class="gname"><b>${esc(GIVERS[o.giver]?.name || o.giver)}</b>
      <small>${icon(o.item, 20)} ${o.qty}× ${esc(it?.name || o.item)}, legalább ${"★".repeat(o.min_q)}</small>
      <small>🪙 ${o.reward} · +${o.xp} XP · még ${left} óra</small>
      ${o.status === "accepted" ? `<small class="${ok ? "okc" : "miss"}">Nálad megfelelő: ${got}/${o.qty}</small>` : ""}</div>
      ${o.status === "offer" ? `<button type="button" data-acc="${o.id}">Elvállalom</button>`
        : `<button type="button" data-del="${o.id}" ${ok ? "" : "disabled"}>Leadom</button><button type="button" class="ghost" data-drop="${o.id}">✕</button>`}</div>`;
  };
  const acc = S.orders.filter(o => o.status === "accepted"), off = S.orders.filter(o => o.status === "offer");
  const body = panel("📜 Céhes megbízások", `<h4>Elvállalt (${acc.length}/3)</h4>${acc.map(card).join("") || '<p class="gmuted">Még nem vállaltál semmit.</p>'}
    <h4>A tábla ajánlatai</h4>${off.map(card).join("") || '<p class="gmuted">Most nincs új ajánlat, nézz vissza később.</p>'}
    <p class="gmuted">Tipp: a tárgyakat a Kovácsműhelyben és a Bájitalboltban készítheted el. Ami nincs meg, azt nem lehet leadni.</p>`);
  // (a CSP nem enged HTML-be írt onerror-t)
  body.querySelectorAll("img.gface").forEach(img => img.addEventListener("error", () => { if (img.dataset.fb) { img.src = img.dataset.fb; img.dataset.fb = ""; img.classList.add("pixel"); } }));
  body.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    try {
      if (b.dataset.acc) { await api("orders/accept", { id: +b.dataset.acc }); toast("Elvállaltad!"); }
      else if (b.dataset.del) { const j = await api("orders/deliver", { id: +b.dataset.del }); toast(j.msg || "Leadva!"); }
      else if (b.dataset.drop) { if (!confirm("Biztosan visszaadod ezt a megbízást?")) return; await api("orders/drop", { id: +b.dataset.drop }); }
      openOrders();
    } catch (err) { toast(err.message, true); }
  };
}

/* ── Gyűjtés (virág, bokor a városban) ── */
export async function gather(x, y) {
  try { const j = await api("gather", { x, y }); toast(j.msg || "Begyűjtve"); }
  catch (err) { toast(err.message, true); }
}

/* A párbeszéd-választások műveletei */
export function runAction(action) {
  const [kind, arg] = action.split(":");
  if (kind === "shop") openShop(arg);
  else if (kind === "craft") openCraft(arg);
  else if (kind === "orders") openOrders();
  else if (kind === "bag") openBag();
}
addEventListener("keydown", e => { if (e.code === "Escape") closePanel(); if (e.code === "KeyI" && document.activeElement?.id !== "gSay" && $("gPanel").hidden) openBag(); });
