/* ── Padlizsán-város felület: pénz/táska, bolt, készítés (receptek + mini-játékok), céhes megbízások, gyűjtés ── */
import { ITEMS, RECIPES, SHOPS, GIVERS, buyPrice, sellPrice, levelOf, xpForLevel, skillOf, STAGE_NAMES } from "./craft-data.js?v=20261205a";
import { runStages } from "./minigames.js?v=20261205a";
import { GENDERS, RACES, CLASSES } from "./avatar-data.js?v=20261205d";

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
export const myAvatar = () => S?.avatar || null;
/* Első belépéskor: karakterkészítő */
export async function ensureCharacter() {
  await loadState();
  if (S && !S.avatar) openCreator({ first: true });
}

/* ── Panel ── */
function panel(title, body) {
  $("gpTitle").innerHTML = title;
  $("gpBody").innerHTML = ""; $("gpBody").onclick = null; $("gpClose").hidden = false;
  if (typeof body === "string") $("gpBody").innerHTML = body; else if (body) $("gpBody").appendChild(body);
  $("gPanel").hidden = false;
  return $("gpBody");
}
export const panelOpen = () => !$("gPanel").hidden;
export function closePanel() { if (busy || $("gpClose").hidden) return; $("gPanel").hidden = true; }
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
      busy = true;
      const box = panel(`${icon(id, 24)} ${esc(RECIPES[id].title || ITEMS[id].name)}`, "");
      $("gpClose").hidden = true;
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

/* ── Karakterkészítő és Borbély ──
   Lépések: nem → faj → kaszt → portré. Az első választás ingyenes, később a Borbélynál 25 tallér. */
export async function openCreator({ first = false, barber = false } = {}) {
  await loadState(); if (!S) return;
  const cur = S.avatar || {};
  const sel = { gender: cur.gender || null, race: cur.race || null, cls: cur.class || null };
  let step = barber && cur.gender ? "pick" : "gender";
  const cards = (obj, key) => Object.entries(obj).map(([k, v]) => `<button type="button" class="gcard ${sel[key] === k ? "on" : ""}" data-k="${k}"><b>${esc(v.name)}</b>${v.desc ? `<small>${esc(v.desc)}</small>` : ""}</button>`).join("");
  const crumbs = () => `<div class="gcrumbs">${[["gender", GENDERS[sel.gender]?.name || "Nem"], ["race", RACES[sel.race]?.name || "Faj"], ["cls", CLASSES[sel.cls]?.name || "Kaszt"], ["pick", "Megjelenés"]]
    .map(([k, l]) => `<button type="button" data-step="${k}" class="${k === step ? "on" : ""}" ${k !== "gender" && !sel[k === "pick" ? "cls" : k === "cls" ? "race" : "gender"] ? "disabled" : ""}>${esc(l)}</button>`).join("<span>›</span>")}</div>`;
  const render = async () => {
    const title = first ? "✨ Ki vagy te, vándor?" : barber ? "💇 Borbély" : "✨ Karakter";
    let html = crumbs();
    if (step === "gender") html += `<p class="gmuted">Válaszd ki a karaktered nemét.</p><div class="gcards">${cards(GENDERS, "gender")}</div>`;
    else if (step === "race") html += `<p class="gmuted">Melyik népből származol?</p><div class="gcards">${cards(RACES, "race")}</div>`;
    else if (step === "cls") html += `<p class="gmuted">Mihez értesz a legjobban?</p><div class="gcards">${cards(CLASSES, "cls")}</div>`;
    else html += `<div id="gPick"><p class="gmuted">Képek betöltése…</p></div>`;
    if (barber && !first) html += `<p class="gmuted">A megjelenés váltása 25 tallér. 🪙 ${S.coins}</p>`;
    panel(title, html);
    const body = $("gpBody");
    if (first) $("gpClose").hidden = true;
    body.onclick = async e => {
      const st = e.target.closest("[data-step]"); if (st && !st.disabled) { step = st.dataset.step; return render(); }
      const c = e.target.closest(".gcard"); if (c) {
        const key = step === "cls" ? "cls" : step;
        sel[key] = c.dataset.k;
        if (step === "gender") step = "race"; else if (step === "race") step = "cls"; else step = "pick";
        return render();
      }
      const p = e.target.closest("[data-art]"); if (p) {
        try {
          const j = await api("avatar/choose", { art_id: +p.dataset.art });
          $("gpClose").hidden = false;
          toast(j.msg || "Kész!");
          closePanel(); onAvatarChange?.();
        } catch (err) { toast(err.message, true); }
      }
    };
    if (step === "pick") {
      try {
        const r = await fetch(`/api/game/avatar/options?race=${sel.race}&class=${sel.cls}&gender=${sel.gender}`).then(x => x.json());
        const box = $("gPick"); if (!box) return;
        box.innerHTML = r.options.length
          ? `<p class="gmuted">Válassz megjelenést! ${r.done < r.total ? `(Még készülnek újak: ${r.done}/${r.total})` : ""}</p>
             <div class="gportraits">${r.options.map(o => `<button type="button" class="gport ${o.id === cur.art_id ? "on" : ""}" data-art="${o.id}"><img src="/assets/game/${o.file}" alt="" loading="lazy">${o.kind === "custom" ? "<span>saját</span>" : ""}</button>`).join("")}</div>`
          : `<p class="gmuted">Ehhez a párosításhoz még készülnek a képek (${r.done}/${r.total}). Válassz egy másikat, vagy nézz vissza kicsit később!</p>`;
      } catch { $("gPick").innerHTML = '<p class="gmuted">Nem sikerült betölteni.</p>'; }
    }
  };
  render();
}
let onAvatarChange = null;
export const setAvatarChangeHandler = fn => { onAvatarChange = fn; };

/* Saját fotóból avatar: feltöltés → a képkészítő gépen készül el, Ascyra értesítést kap */
export async function openPhotoRequest() {
  await loadState(); if (!S) return;
  if (S.avatarRequestPending) return panel("📷 Saját avatar", `<p>Már készül egy avatarod a feltöltött képedből. Ha elkészül, értesítést kapsz, és itt a Borbélynál választhatsz közülük.</p>`);
  const opt = o => Object.entries(o).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join("");
  const a = S.avatar || {};
  panel("📷 Saját avatar fotóból", `<p class="gmuted">Tölts fel egy képet magadról (vagy egy figuráról), és rajzolunk belőle egy anime-portrét a választott fajjal és kaszttal. Nem azonnal készül el: amint lehet, megcsináljuk, és értesítünk.</p>
    <form id="gPhotoForm" class="gform">
      <label>Kép <input type="file" name="photo" accept="image/*" required></label>
      <label>Nem <select name="gender">${opt(GENDERS)}</select></label>
      <label>Faj <select name="race">${opt(RACES)}</select></label>
      <label>Kaszt <select name="class">${opt(CLASSES)}</select></label>
      <label>Megjegyzés (nem kötelező) <input type="text" name="note" maxlength="200" placeholder="pl. legyen hosszú a hajam"></label>
      <label class="gcheck"><input type="checkbox" name="consent" value="1" required> A kép rólam készült, vagy van engedélyem a használatára, és elmúltam 18 éves.</label>
      <button type="submit">Feltöltöm</button>
    </form>`);
  const f = $("gPhotoForm");
  for (const k of ["gender", "race", "class"]) if (a[k]) f.elements[k].value = a[k];
  f.onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(f);
    const btn = f.querySelector("button"); btn.disabled = true; btn.textContent = "Feltöltés…";
    try {
      const r = await fetch("/api/game/avatar/request", { method: "POST", body: fd });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || "Hiba történt.");
      S = j; hud(); toast(j.msg || "Elküldve!"); closePanel();
    } catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = "Feltöltöm"; }
  };
}

/* A párbeszéd-választások műveletei */
export function runAction(action) {
  const [kind, arg] = action.split(":");
  if (kind === "shop") openShop(arg);
  else if (kind === "craft") openCraft(arg);
  else if (kind === "orders") openOrders();
  else if (kind === "bag") openBag();
  else if (kind === "look") openCreator({ barber: true });
  else if (kind === "photo") openPhotoRequest();
}
addEventListener("keydown", e => { if (e.code === "Escape") closePanel(); if (e.code === "KeyI" && document.activeElement?.id !== "gSay" && $("gPanel").hidden) openBag(); });
