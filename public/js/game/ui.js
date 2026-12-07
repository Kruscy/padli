/* ── Townia (Padlizsán-város) felület: pénz/táska, bolt, készítés (receptek + mini-játékok), céhes megbízások, gyűjtés ── */
import { ITEMS, RECIPES, SHOPS, GIVERS, buyPrice, sellPrice, levelOf, xpForLevel, skillOf, catOf, STAGE_NAMES, SKILLS, FURNITURE, SHOP_TYPES, SHOP_RENT, HELPER_WAGE, moneyParts, moneyText, QUEST_FENEVAD, SCROLL_RECIPE, STOCKED, WORKSHOPS, shopItems, commissionFee, commissionNeed, guildPay,
  CROPS, FARM_BEDS, FARM_RENT, FARM_WORKER_WAGE, FARM_WORKER_LVL, FARM_TOWER, farmBeds, cropMinutes, cropYield, HOME_PRICE, INN_ROOM_PRICE,
  JOB_MIN_LVL, jobMax, jobMinutes, sellShopFor, WORKS, workYield, ENERGY_GIVE, DURABILITY, maxDur, repairCost, UPGRADE, MAX_Q, FARM_SPOTS, hasQ, buyPriceQ, bestInputQ, buffOf, BUFF_MINUTES, LUCKY_LVL, luckMinutes,
  GEAR, SLOTS, PIECE_NAMES, TOOL_KINDS, COMBAT_SLOTS, LIFE_SLOTS, STAT_NAMES, TIERS, fitsSlot, gearStats, setBonus, toolOf, reservedOf, wearLevel, gearCat, CLASS_HU, MATERIAL_SOURCE, STATION_TOOL, TOOL_FX,
  SNACK_MINUTES, snackOf, SNACK_TEXT, xpFalloff, sellFactor, stockCap, WORKER_DAILY, maxTargetQ, starUnits, WORKSHOP_STATIONS, workshopFee, WORKSHOP_FX, workshopActive, knowsRecipe, EXAM_MASTER, recipeShop, RECIPE_SHOP_LVL } from "./craft-data.js?v=20261210w";
import { runStages } from "./minigames.js?v=20261210w";
import { PLACE_INFO, NPC_INFO, VIEW_INFO, VIEW_V, ACH_INFO } from "./journal-data.js?v=20261210w";
import { MOBS, MAPS as GMAPS, PORTRAIT_V } from "./town-map.js?v=20261210w";
import { ELEMENTS, SKILLS as CSKILLS, STATUS, ATTRS, MAX_SKILL_RANK, CLASS_STATS, ENEMIES, rankMult, MERCS, RACE_ELEMENT, WEAPONS, ARMOR, BATTLE_ITEMS, HUNTS, healOf, manaOf, SPECIAL } from "./combat-data.js?v=20261210w";
import { GENDERS, RACES, CLASSES, PIXEL_TEMPLATES, PIXEL_EXTRAS, PIXEL_SWATCHES, recolorSprite, defaultPixelOpts } from "./avatar-data.js?v=20261210w";

const $ = id => document.getElementById(id);
const A = "/assets/game/";
let S = null;                 // a szerver állapota (/api/game/state)
let busy = false;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/* Fokozat a csillagok szerint (12-05): ★ zöld (jó), ★★ kék (ritka), ★★★ lila (epikus), ★★★+1…+3 narancs (legendás) */
export const TIER_NAME = ["Alap", "Jó", "Ritka", "Epikus", "Legendás", "Legendás", "Legendás"];
export const tierCls = q => `t${Math.max(0, Math.min(4, q || 0))}`;
const stars = q => !q ? "" : `<span class="gst ${tierCls(q)}" title="${TIER_NAME[q] || ""}">${q > 3 ? `★★★<b class="gplus">+${q - 3}</b>` : "★".repeat(q) + `<span class="dim">${"★".repeat(3 - q)}</span>`}</span>`;
const iname = (item, q) => `<span class="gin ${tierCls(q)}">${esc(ITEMS[item]?.name || item)}</span>`;
export const icon = (item, size = 32) => {
  const it = ITEMS[item]; if (!it) return "";
  return `<img class="gi" src="${A}items/${it.icon}" alt="" style="width:${size}px;height:${size}px;${it.filter ? `filter:${it.filter}` : ""}">`;
};
/* pénz érmékkel: arany, ezüst, bronz (100-as váltás) */
const COIN = { g: ["coin-gold.png", ""], s: ["coin-silver.png", ""], b: ["coin-gold.png", "sepia(1) hue-rotate(-18deg) saturate(2.6) brightness(.78)"] };
export function money(n) {
  const p = moneyParts(n), out = [];
  for (const k of ["g", "s", "b"]) if (p[k] || (k === "b" && !p.g && !p.s)) out.push(`<span class="gm">${p[k]}<img src="${A}items/${COIN[k][0]}" alt="" style="${COIN[k][1] ? `filter:${COIN[k][1]}` : ""}"></span>`);
  return `<span class="gmoney">${out.join("")}</span>`;
}
const have = (item, minQ = 0) => (S?.items || []).filter(r => r.item === item && r.q >= minQ).reduce((a, r) => a + r.qty, 0);

async function api(path, body) {
  const r = await fetch("/api/game/" + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Hiba történt.");
  if (j.coins != null) { S = j; hud(); }
  return j;
}
export function toast(text, bad) {
  try { window.__gSys?.(String(text)); } catch {}   // 12-06: a Rendszer chat-fülön visszaolvasható
  const t = $("gToast"); t.textContent = text; t.className = bad ? "bad show" : "show";
  clearTimeout(toast.t); toast.t = setTimeout(() => t.className = "", 2600);
}
function hud() {
  if (!S) return;
  refreshProfileButton();
  $("gCoins").innerHTML = money(S.coins);
  const tu = $("gTut");   // 12-06: Első lépések — a következő lépés mindig látszik
  if (tu) { const t = S.tutorial; tu.hidden = !t; if (t) tu.innerHTML = `📘 <b>Első lépések ${t.i + 1}/${t.total}</b><br>${esc(t.text)}`; }
  const en = $("gEnergy"); if (en && S.energy) { en.hidden = false; en.textContent = `⚡ ${S.energy.now}/${S.energy.max}`; en.title = "Energia a munkákhoz: tanya, bedolgozás, pékség, fogadó (percenként 2 pont töltődik)"; }
}
export async function loadState() { try { await api("state"); } catch (e) { /* nem engedélyezett vagy nincs kapcsolat */ } }
export const myAvatar = () => S?.avatar || null;
export const gameState = () => S;
/* Első belépéskor: karakterkészítő */
export async function ensureCharacter() {
  await loadState();
  if (S && !S.avatar) openCreator({ first: true });
}

/* ── Panel ── */
export function panel(title, body) {
  $("gpTitle").innerHTML = title;
  $("gpBody").innerHTML = ""; $("gpBody").onclick = null; $("gpBody").onpointerdown = null; $("gpClose").hidden = false;
  if (typeof body === "string") $("gpBody").innerHTML = body; else if (body) $("gpBody").appendChild(body);
  $("gPanel").hidden = false;
  return $("gpBody");
}
export const panelOpen = () => !$("gPanel").hidden;
let pendingEv = null;   // 12-07: a vadon-esemény megvárja, amíg bezárod az ablakot / végzel a mini-játékkal
export function closePanel() { if (busy || $("gpClose").hidden) return; if (pendingEv && pendingEv.exp > Date.now()) { const e = pendingEv; pendingEv = null; setTimeout(() => openWildEvent(e), 250); } $("gPanel").hidden = true; }
$("gpClose").addEventListener("click", closePanel);
/* Összesítő menü: egy gomb, ami kinyílik (táska, profil, küldetések, térkép) */
let mapHandler = null;
export const setMapHandler = fn => { mapHandler = fn; };
const openMapPanel = () => mapHandler?.();
const menuOpen = on => { $("gMenuList").hidden = !on; $("gMenuBtn").classList.toggle("on", on); };
$("gMenuBtn").addEventListener("click", e => { e.stopPropagation(); menuOpen($("gMenuList").hidden); });
document.addEventListener("pointerdown", e => { if (!e.target.closest?.("#gMenu")) menuOpen(false); });
document.getElementById("gTut")?.addEventListener("click", () => openQuestLog());
const MENU = { gBagBtn: () => openBag(), gProfBtn: () => openProfile("felszereles"), gReqBtn: () => openRequestsWall(), gQuestBtn: () => openQuestLog(), gMapBtn: openMapPanel, gPartyBtn: () => openParty(), gJournalBtn: () => openJournal() };
for (const [id, fn] of Object.entries(MENU)) $(id).addEventListener("click", () => { menuOpen(false); fn(); });

/* ── Táska ── */
function skillBar(label, sk) {
  const lo = xpForLevel(sk.lvl), hi = xpForLevel(sk.lvl + 1);
  return `<div class="gskill"><b>${label}</b> ${sk.lvl}. szint <div class="gxp"><span style="width:${Math.round((sk.xp - lo) / (hi - lo) * 100)}%"></span></div><small>${sk.xp - lo} / ${hi - lo} XP</small></div>`;
}
/* Tárgyleírás: mire jó (fegyver, páncél, ital, étel, szerszám, hozzávaló) */
const STATUS_DESC = { erositett: "30%-kal nagyobbat ütsz", aldott: "20%-kal kisebbet kapsz, és körönként 4% életerőt töltesz" };
export function itemInfo(id) {
  const it = ITEMS[id]; if (!it) return [];
  const out = [], b = BATTLE_ITEMS[id];
  const g = GEAR[id];   // 12-06: felszerelés — hely, kaszt, fokozat, értékek
  if (g && g.slot !== "eszkoz") {
    const where = PIECE_NAMES[g.slot] || g.slot;
    out.push(`${g.set === "combat" ? "⚔️ Harci" : "🛠️ Szakmai"} felszerelés — ${where}, ${TIERS[g.tier].name} fokozat${g.cls ? ` · csak ${g.cls.map(k => CLASS_HU[k]).join(" / ")}` : ""}${g.set === "combat" && TIERS[g.tier].wl > 1 ? ` · ${TIERS[g.tier].wl}. harci szinttől` : ""}.`);
    out.push(`📈 ${gearText(id, 1)} (★★: ${gearText(id, 2)} · ★★★: ${gearText(id, 3)}). A Profil → Felszerelés fülön veheted fel; felvéve nem adható el.`);
  }
  if (g?.tool) out.push(`🛠️ Szakmai eszköz (${TIERS[g.tier].name} fokozat) — ${TOOL_KINDS[g.tool].use}. Csak felvéve hat (Profil → Felszerelés → Szakmai): ${STATION_TOOL && Object.values(STATION_TOOL).includes(g.tool) ? `készítéskor +${TOOL_FX.pts[g.tier]} pont minden mini-játékra` : g.tool === "locsolo" ? `−${Math.round(TOOL_FX.grow[g.tier] * 100)}% növekedési idő a bérföldön` : `+${TOOL_FX.yield[g.tier]} termés gyűjtésnél`}${g.tool === "kapa" ? `, +${TOOL_FX.yield[g.tier]} termés ágyásonként` : ""}${g.tool === "kes" ? `, gyűjtésnél +${TOOL_FX.yield[g.tier]} termés` : ""}.`);
  if (MATERIAL_SOURCE[id]) out.push(`📍 Lelőhely: ${MATERIAL_SOURCE[id]}.`);
  if (it.recipe) { const rr = RECIPES[it.recipe], sk = Object.keys(SKILLS).find(k => SKILLS[k].station === rr.station);   // 12-07
    out.push(`📜 Recept-lap: a táskában „Megtanulom” — utána el tudod készíteni: ${esc(rr.title || ITEMS[it.recipe]?.name)} (${SKILLS[sk]?.name || ""} ${rr.lvl}. szint). ${knowsRecipe(S?.recipes, it.recipe) ? "✅ Ezt már ismered — eladhatod a boltosnak vagy a Kérések falán." : ""}`);
    out.push(rr.lvl <= RECIPE_SHOP_LVL ? `🛒 Megveheted: ${esc(SHOP_LABEL[recipeShop(it.recipe)] || recipeShop(it.recipe))}.` : "🧰 Ritka: a Mélykazamata ládáiban található, a szörnyek is ejthetik (nagyon ritkán). Kérést is leadhatsz rá."); }
  if (b?.heal) out.push(`❤️ Gyógyít: +${b.heal} életerő${it.food ? "" : ` (csillagonként +15%: ★★ ${healOf(id, 2)}, ★★★ ${healOf(id, 3)})`} — harcban és harcon kívül is.`);
  if (b?.mana) out.push(`🔷 Mana: +${b.mana} mana (★★ ${manaOf(id, 2)}, ★★★ ${manaOf(id, 3)}) — harcban és harcon kívül is.`);
  if (b?.status) out.push(`${STATUS[b.status].emoji} Harcban: ${STATUS[b.status].name} ${b.turns} körig — ${STATUS_DESC[b.status] || ""}.`);
  if (it.food) out.push(`🍽️ Étel: ${it.food} percig jóllakott leszel, addig +20% tapasztalatot kapsz (csillagonként +25% idő).`);
  const sn = snackOf(id, 1);
  if (sn) out.push(`🥪 Kis falat ${SNACK_MINUTES} percig: ${Object.entries(sn).map(([k, v]) => SNACK_TEXT[k](v)).join(", ")} (egyszerre egy kis falat hat, a lakomák mellé is).`);
  if (it.buff) { const b2 = buffOf(id, 2), b3 = buffOf(id, 3);
    out.push(it.buff.kind === "combat" ? `⚔️ Harci erősítés ${BUFF_MINUTES} percig: +${it.buff.pct}% támadás és védelem${it.buff.mpRegen ? `, ${it.buff.mpRegen}%-kal gyorsabban töltődő mana` : ""} (★★ ${b2.pct}%, ★★★ ${b3.pct}%).`
      : `🎓 Szakmai erősítés ${BUFF_MINUTES} percig: +${it.buff.pct}% tapasztalat minden szakmában${it.buff.pts ? `, +${it.buff.pts} pont minden mini-játékra (jobb csillag)` : ""}${it.buff.eregen ? `, ${it.buff.eregen}%-kal gyorsabban töltődő energia` : ""} (★★ ${b2.pct}%, ★★★ ${b3.pct}%).`); }
  if (hasQ(id) && !RECIPES[id]) out.push("⭐ Csillagos alapanyag: jobb csillagú tárgyhoz a gyengébb csillagúból több kell (csillagonként háromszor annyi). Gyűjtésnél a szinttel és a jó mini-játékkal nő a jobb csillag esélye.");
  if (it.luck) out.push(`🍀 Megiszod, és ${luckMinutes(1)} percig (csillagonként +15 perc) szerencsés vagy: a harcokban kétszer akkora eséllyel esik zsákmány (és hozzád kerül), +10% kritikus találat; gyűjtésnél, aratásnál jobb csillagú alapanyagot találsz; készítéskor bármilyen szinten 5% esély, hogy egy csillaggal jobb sikerül.`);
  if (it.energy) out.push(`⚡ +${it.energy} energia Gyuri gazda tanyáján a munkákhoz (nem mana!)${id === "gazdaero" ? " — a kalandozók felesleges erejéből főzik" : ""}.`);
  const tk = g?.tool || id;
  const toolFor = [...new Set(Object.entries(WORKS).filter(([, w]) => w.tool === tk && !w.need).map(([k, w]) => ITEMS[w.item || k].name))];
  const needFor = [...new Set(Object.entries(WORKS).filter(([, w]) => w.tool === tk && w.need).map(([k, w]) => ITEMS[w.item || k].name))];
  if (toolFor.length) out.push(`🔧 Gyűjtőszerszám a tanyán (felvéve) — ${toolFor.join(", ")}.`);
  if (needFor.length) out.push(`⛏️ Kell hozzá a kőfejtőben (Gyuri birtokának délkeleti szélén, dupla hozam): ${needFor.join(", ")}.`);
  if (DURABILITY[id]) out.push(`🛠️ Kopik: harconként / munkánként 1 pont. A Kovács anyagért megjavítja; 0-nál végleg eltörik.`);
  if (id === "erositoko") out.push("✨ A Kovácsnál a fegyvert és a szerszámot fejleszti vele (★★★ fölé is). A kőfejtőben és a kazamata mélyén (4. szinttől) lehet rá bukkanni.");
  if (it.recall) out.push("📜 A Mélykazamatában, harcon kívül felolvasva egy pillanat alatt a bejárat elé visz.");
  if (FURNITURE[id]) out.push("🛋️ Bútor: a saját házadban elhelyezhető (Berendezés).");

  if (CROPS[id]) out.push(`🌱 Gyuri gazda bérföldjén termeszthető (Gazdálkodás ${CROPS[id].lvl}. szinttől, ${CROPS[id].grow} perc).`);
  const uses = Object.entries(RECIPES).filter(([, r]) => r.in[id]).map(([k, r]) => r.title || ITEMS[k].name);
  if (uses.length) out.push(`🔧 Hozzávaló: ${uses.slice(0, 5).join(", ")}${uses.length > 5 ? "…" : ""}`);
  if (it.trophy) out.push("🏆 Trófea: az Árnyárus jól megfizeti.");
  out.push(`💰 Érték: ${moneyText(it.value)}`);
  return out;
}
/* Honnan szerezhető: recept (hol, szint, hozzávalók), gyűjtés (város, tanya, kőfejtő, bérföld, kazamata), boltok, zsákmány */
const STATION_HU = { kovacsmuhely: "a Kovácsműhelyben", bajitalbolt: "a Bájitalboltban", konyha: "a lakásod tűzhelyén (vagy a kazamata tábortüzénél)", asztalos: "az Asztalosműhelyben", ekszeresz: "az Ékszerésznél (a Céhház mellett)", szabo: "a Szabónál (a Fordítóműhely és a Fogadó között)", tanya: "Gyuri munkapadján a tanyán" };
const SHOP_HU = { kovacsmuhely: "Kovács", bajitalbolt: "Bájitalos", piac: "Piac", asztalos: "Asztalos", titkosbolt: "Titkos bolt", ekszeresz: "Ékszerész", szabo: "Szabó", pekseg: "Pék néni" };
const DEEP_SRC = { vaserc: "Vasérc-ér", rezerc: "Rézérc-ér", szen: "Széntelep", gomba: "Gombatelep", csalan: "Csalán", levendula: "Levendula", fa: "Fagyökér", ametiszt: "Kristálycsokor" };
export function howToGet(id) {
  const out = [], r = RECIPES[id];
  if (r) {
    const sk = Object.values(SKILLS).find(k => k.station === r.station);
    out.push(`🛠️ <b>Elkészítés</b> ${STATION_HU[r.station] || r.station} — ${sk ? `${sk.icon} ${sk.name}` : ""} ${r.lvl}. szinttől${r.out > 1 ? `, egyszerre ${r.out} db` : ""}:`);
    out.push(Object.entries(r.in).map(([it, n]) => `<span class="${have(it) >= n ? "okc" : "miss"}">${icon(it, 16)} ${n}× ${esc(ITEMS[it].name)} (nálad ${have(it)})</span>`).join(" · "));
    out.push(`🎮 Mini-játékok: ${r.stages.map(st => STAGE_NAMES[st]).join(" → ")}`);
    for (const [it] of Object.entries(r.in)) if (RECIPES[it]) out.push(`↳ ${esc(ITEMS[it].name)}: ${STATION_HU[RECIPES[it].station]} készül (${Object.entries(RECIPES[it].in).map(([k, n]) => `${n} ${esc(ITEMS[k].name)}`).join(", ")})`);
  }
  const src = [];
  if (id === "kamilla") src.push("a város virágairól (koppints rájuk)");
  if (id === "csipkebogyo") src.push("a város bokrairól (koppints rájuk)");
  for (const [k, f] of Object.entries(FARM_SPOTS)) if ((f.item || k) === id) { const w = WORKS[k]; src.push(`Gyuri tanyáján: ${f.label}${w?.need ? ` (kell: ${esc(ITEMS[w.tool].name.toLowerCase())}, dupla hozam)` : w?.tool ? ` (${esc(ITEMS[w.tool].name.toLowerCase())}: +1)` : ""}`); }
  if (CROPS[id]) src.push(`a bérföldön vetve (Gazdálkodás ${CROPS[id].lvl}. szinttől, ${CROPS[id].grow} perc)`);
  if (DEEP_SRC[id]) src.push(`a Mélykazamatában (${DEEP_SRC[id]})`);
  if (id === "erositoko") src.push("a kőfejtő ércsziklái közt, és a Mélykazamatában a 4. szinttől győzelemkor");
  if (id === "gazdaero") src.push("Gyuri gazda a kalandozók leadott energiájából főzeti");
  const drops = Object.values(ENEMIES).filter(e => e.drops?.[id]).map(e => e.name);
  if (drops.length) src.push(`zsákmány: ${drops.slice(0, 4).join(", ")}`);
  if (src.length) out.push(`🧺 <b>Gyűjtés / szerzés:</b> ${src.join("; ")}`);
  const shops = Object.entries(SHOPS).filter(([k, sh]) => sh.buy.includes(id) || (STOCKED.includes(k) && shopItems(k).includes(id))).map(([k]) => SHOP_HU[k]);
  if (shops.length) out.push(`🛒 <b>Kapható:</b> ${shops.join(", ")} (amíg van készleten)`);
  if (!out.length) out.push("Ezt nem lehet elkészíteni — csak megvenni vagy találni.");
  return out;
}
function infoBox(id) {
  return `<div class="ginfo-drop">${itemInfo(id).filter(t => !t.startsWith("💰")).map(t => `<small>${esc(t)}</small>`).join("")}${howToGet(id).map(t => `<small>${t}</small>`).join("")}</div>`;
}
const minsLeft = t => Math.max(0, Math.round((new Date(t) - Date.now()) / 60000));
export function buffLine() {
  const b = S?.buffs || {}, o = [];
  if (b.combat) o.push(`⚔️ <b>+${b.combat.pct}%</b> támadás és védelem${b.combat.mpRegen ? `, ${b.combat.mpRegen}%-kal gyorsabb mana` : ""} (${esc(ITEMS[b.combat.item]?.name || "lakoma")}, még ${minsLeft(b.combat.until)} perc)`);
  if (b.life) o.push(`🎓 <b>+${b.life.pct}%</b> szakmai tapasztalat${b.life.pts ? `, +${b.life.pts} pont a mini-játékokra` : ""}${b.life.eregen ? `, ${b.life.eregen}%-kal gyorsabb energia` : ""} (${esc(ITEMS[b.life.item]?.name || "lakoma")}, még ${minsLeft(b.life.until)} perc)`);
  if (b.luck) o.push(`🍀 <b>Szerencse</b>: dupla zsákmány, +10% kritikus, jobb csillagú gyűjtés, 5% esély jobb csillagra készítéskor (még ${minsLeft(b.luck.until)} perc)`);
  if (b.snack) o.push(`🥪 ${Object.entries(b.snack.eff || {}).map(([k, v]) => SNACK_TEXT[k]?.(v)).filter(Boolean).join(", ")} (${esc(ITEMS[b.snack.item]?.name || "kis falat")}, még ${minsLeft(b.snack.until)} perc)`);
  return o.length ? `<p class="gbuffs">${o.join("<br>")}</p>` : "";
}
const usable = id => { const b = BATTLE_ITEMS[id]; return !!ITEMS[id]?.energy || !!ITEMS[id]?.luck || (!!b && !ITEMS[id]?.food && !!(b.heal || b.mana)); };
const BAG_CATS = [["felszereles", "🧥 Felszerelés"], ["hasznalati", "🧪 Használati tárgyak"], ["etel", "🍲 Ételek"], ["alapanyag", "🪨 Alapanyagok"], ["recept", "📜 Receptek"], ["egyeb", "📦 Egyéb"]];
const BAG_CAT = id => { const c = itemCat(id);
  if (c === "recept") return "recept";
  return ["fegyver", "pancel", "ekszer", "szakmai", "eszkoz"].includes(c) ? "felszereles" : c === "ital" || ITEMS[id]?.recall ? "hasznalati" : c === "etel" ? "etel"
    : c === "anyag" || c === "ritka" ? (ITEMS[id]?.trophy || ["aranykehely", "szobor"].includes(id) ? "egyeb" : "alapanyag") : "egyeb"; };
let bagTab = "";
export async function openBag(sel = null) {
  await loadState();
  if (!S) return toast("A táska még nem elérhető.", true);
  const res = reservedOf(S.equip || {});
  const btn = (r, i) => `<button type="button" class="gitem ${tierCls(r.q)} ${sel === i ? "on" : ""}" data-i="${i}" title="${esc(ITEMS[r.item]?.name || r.item)}${r.q ? ` · ${TIER_NAME[r.q]}` : ""}${res.get(`${r.item}|${r.q}`) ? " · felszerelve" : ""}">${icon(r.item)}<span class="n">${r.qty}</span>${res.get(`${r.item}|${r.q}`) ? `<span class="geqd" title="felszerelve">🧥</span>` : ""}<span class="q">${stars(r.q)}</span><small>${iname(r.item, r.q)}</small></button>`;
  // 12-06: fülek — felszerelés, használati tárgyak (italok, tekercsek), ételek, alapanyagok, egyéb
  const groups = {}; S.items.forEach((r, i) => (groups[BAG_CAT(r.item)] ||= []).push(btn(r, i)));
  const present = BAG_CATS.filter(([k]) => groups[k]);
  if (!bagTab || !groups[bagTab]) bagTab = present[0]?.[0] || "";   // 12-07: nincs „Mind” nézet — alapból az első fül (ha egy fül kiürül, pl. megtanultad az utolsó receptet, eltűnik)
  const tabs = `<div class="gcats">${present.map(([k, n]) => [k, n, groups[k].length]).map(([k, n, c]) => `<button type="button" data-bt="${k}" class="${bagTab === k ? "on" : ""}">${n} <small>${c}</small></button>`).join("")}</div>`;
  const items = tabs + (bagTab ? `<div class="ggrid">${groups[bagTab].join("")}</div>`
    : present.map(([k, n]) => `<h4 class="gcat-h">${n}</h4><div class="ggrid">${groups[k].join("")}</div>`).join(""));
  const fed = S.fedUntil && new Date(S.fedUntil) > new Date() ? Math.round((new Date(S.fedUntil) - Date.now()) / 60000) : 0;
  const v = S.vit;
  const vit = v ? `<div class="gvit"><span>❤️ ${v.hp}/${v.maxhp}</span><div class="gxp hp"><span style="width:${Math.round(v.hp / v.maxhp * 100)}%"></span></div>
    <span>🔷 ${v.mp}/${v.maxmp}</span><div class="gxp mp"><span style="width:${Math.round(v.mp / Math.max(1, v.maxmp) * 100)}%"></span></div></div>` : "";
  let info = '<p class="gmuted">Koppints egy tárgyra: megmutatom, mire jó.</p>';
  const r = sel != null ? S.items[sel] : null;
  if (r && ITEMS[r.item]) {
    const it = ITEMS[r.item], btns = [];
    if (usable(r.item)) btns.push(`<button type="button" data-use="${r.item}">🧪 Megiszom</button>`);
    if (it.food) btns.push(`<button type="button" data-eat="${r.item}">🍽️ Megeszem</button>`);
    if (it.recall) btns.push(`<button type="button" data-recall="1">📜 Felolvasom</button>`);
    if (it.recipe) btns.push(knowsRecipe(S.recipes, it.recipe) ? `<span class="gprice">✅ Már ismered</span>` : `<button type="button" data-learn="${r.item}">📜 Megtanulom</button>`);
    if (GEAR[r.item]) btns.push(`<button type="button" data-equipgo="${GEAR[r.item].set}">🧥 Felszerelés${res.get(`${r.item}|${r.q}`) ? " (rajtad van)" : ""}</button>`);
    const md = maxDur(r.item, r.q), wr = (S.gear || []).find(g => g.item === r.item && g.q === r.q)?.wear || 0;
    const dur = md ? `<small>🛠️ Tartósság (a használt darabé): <b>${md - wr}/${md}</b></small><div class="gxp"><span style="width:${Math.round((md - wr) / md * 100)}%"></span></div>` : "";
    info = `<div class="ginfo ${tierCls(r.q)}">${icon(r.item, 40)}<div><b>${iname(r.item, r.q)}</b> ${stars(r.q)} <small>× ${r.qty}${r.q ? ` · ${TIER_NAME[r.q]} fokozat` : ""}</small>${dur}${itemInfo(r.item).map(t => `<small>${esc(t)}</small>`).join("")}${howToGet(r.item).map(t => `<small>${t}</small>`).join("")}
      ${btns.length ? `<div class="gbtns" style="justify-content:flex-start">${btns.join("")}</div>` : ""}</div></div>`;
  }
  const body = panel(`<img class="gi" src="${A}items/handbag.png" alt="" style="width:26px;height:26px"> Táska`, `${vit}
    <p class="gmuted">${money(S.coins)} · Teljesített megbízások: ${S.ordersDone}${fed ? ` · 😋 Jóllakott még ${fed} percig (+20% tapasztalat)` : ""}</p>${buffLine()}
    ${info}${S.items.length ? items : '<p class="gmuted">Üres a táskád.</p>'}`);
  body.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    try {
      if (b.dataset.bt != null) { bagTab = b.dataset.bt; return openBag(sel); }
      if (b.dataset.i != null) return openBag(+b.dataset.i === sel ? null : +b.dataset.i);
      if (b.dataset.use) { const j = await api("use", { item: b.dataset.use }); toast(j.msg); }
      if (b.dataset.learn) { const j = await api("recipe/learn", { item: b.dataset.learn }); toast(j.msg); return openBag(); }
      if (b.dataset.eat) { const j = await api("eat", { item: b.dataset.eat }); toast(j.msg); }
      if (b.dataset.recall) { const j = await api("recall", {}); toast(j.msg); return closePanel(); }
      if (b.dataset.equipgo) return openProfile("felszereles", { set: b.dataset.equipgo });
      const left = S.items.findIndex(x => x.item === r?.item && x.q === r?.q);
      openBag(left >= 0 ? left : null);
    } catch (er) { toast(er.message, true); }
  };
}

/* ── Bolt ── */
/* 12-06: sok lett az áru → kategóriák */
const SHOP_LABEL = { kovacsmuhely: "a Kovácsnál", bajitalbolt: "a Bájitalosnál", piac: "a Piacon", asztalos: "az Asztalosnál", szabo: "a Szabónál", ekszeresz: "az Ékszerésznél" };
const SHOP_CATS = [["fegyver", "⚔️ Fegyverek"], ["pancel", "🛡️ Páncélok"], ["ekszer", "💍 Ékszerek"], ["szakmai", "🧥 Szakmai felszerelés"], ["eszkoz", "🛠️ Eszközök"],
  ["ital", "🧪 Italok"], ["etel", "🍲 Ételek"], ["anyag", "🪨 Alapanyagok"], ["butor", "🛋️ Bútorok"], ["ritka", "💎 Ritkaságok"], ["recept", "📜 Receptek"], ["egyeb", "📦 Egyéb"]];
export function itemCat(id) {
  const it = ITEMS[id]; if (!it) return "egyeb";
  if (it.recipe) return "recept";   // 12-07
  const g = gearCat(id); if (g) return g;
  if (it.food) return "etel";
  if (BATTLE_ITEMS[id] || it.energy || it.luck || it.recall || /ital|főzet|elixír/i.test(it.name)) return "ital";
  if (FURNITURE[id]) return "butor";
  if (it.trophy || ["rubin", "ametiszt", "tuztekercs", "aranykehely", "szobor", "smaragd", "topaz", "lelekkristaly", "selyem", "erositoko"].includes(id)) return "ritka";
  if (["patko", "kulcs"].includes(id)) return "egyeb";
  return "anyag";
}
/* sorok csoportosítva: chip-szűrő + fejlécek; rows: [{ id, html }] */
function catView(rows, sel, noAll = false) {   // noAll (12-07, boltok): nincs „Mind” nézet, alapból az első kategória
  const by = {}; for (const r of rows) (by[itemCat(r.id)] ||= []).push(r.html);
  const cats = SHOP_CATS.filter(([k]) => by[k]);
  if (cats.length < 2) return rows.map(r => r.html).join("");
  if (noAll && (!sel || !by[sel])) sel = cats[0][0];
  const chips = `<div class="gcats">${noAll ? "" : `<button type="button" data-cat="" class="${!sel ? "on" : ""}">Mind</button>`}${cats.map(([k, n]) => `<button type="button" data-cat="${k}" class="${sel === k ? "on" : ""}">${n} <small>${by[k].length}</small></button>`).join("")}</div>`;
  return chips + cats.filter(([k]) => !sel || sel === k).map(([k, n]) => `<h4 class="gcat-h">${n}</h4>${by[k].join("")}`).join("");
}
export async function openShop(shopId) {
  await loadState();
  const shop = SHOPS[shopId]; if (!shop || !S) return;
  const TITLES = { kovacsmuhely: "🛒 Kovács boltja", bajitalbolt: "🛒 Bájitalbolt", piac: "🧺 Piac", asztalos: "🛒 Asztalos boltja", titkosbolt: "🕯️ Titkos bolt", ekszeresz: "💎 Ékszerész boltja", szabo: "🧵 Szabó boltja", pekseg: "🥖 Pék néni pultja" };
  const body = panel(TITLES[shopId] || "🛒 Bolt", "");
  const tabs = document.createElement("div"); tabs.className = "gtabs";
  tabs.innerHTML = `<button type="button" data-t="buy" class="on">Vásárlás</button><button type="button" data-t="sell">Eladás</button>${STOCKED.includes(shopId) ? `<button type="button" data-t="contrib">🤝 Beszállítók</button>` : ""}`;
  const list = document.createElement("div");
  body.append(tabs, list);
  let stock = null, byq = {}, cat = "", cur = "buy", unitPrice = sellPrice;
  const selQ = {};   // tárgyanként a kiválasztott csillag
  const loadStock = async () => { if (STOCKED.includes(shopId)) { const j = await fetch(`/api/game/npcstock?shop=${shopId}`).then(x => x.json()).catch(() => ({})); stock = j.stock || null; byq = j.byq || {}; } };
  const show = async t => {
    if (t !== cur) cat = ""; cur = t;
    tabs.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.t === t));
    if (t === "buy") {
      await loadStock();
      // 12-06: amit eladtak nekik, az is a polcra kerül, csillagonként külön sorban (★★★ páncél is, nem csak ★)
      const items = stock ? [...new Set([...shopItems(shopId), ...Object.keys(stock)])].filter(it => ITEMS[it] && (shop.buy.includes(it) || stock[it] > 0)) : shop.buy;
      // 12-06: tárgyanként egy sor; ha több csillagos is van, a sorban választható (★ / ★★ / ★★★, mellette a készlet)
      const rows = [];
      for (const it of items) {
        const qs = stock ? Object.entries(byq[it] || {}).map(([q, n]) => [+q, n]).filter(([, n]) => n > 0).sort((a, b) => a[0] - b[0]) : [];
        if (!stock) rows.push([it, null, null, []]);
        else if (!qs.length) { if (!GEAR[it] || shop.buy.includes(it)) rows.push([it, hasQ(it) ? 1 : 0, 0, []]); }   // 12-06: az el nem adott felszerelés nem tölti tele a listát
        else { const q = qs.some(([x]) => x === selQ[it]) ? selQ[it] : qs[0][0]; rows.push([it, q, qs.find(([x]) => x === q)[1], qs]); }
      }
      list.innerHTML = (stock ? `<p class="gmuted">A bolt a készletéből árul. Amit eladsz nekik, az a csillagával együtt a polcukra kerül; a jobb csillagos drágább. Ha valami nincs, adj le rá kérést — kikerül a Kalandor céh falára.</p>
        <div class="gbtns" style="justify-content:flex-start"><button type="button" data-req="1">📜 Kérést adok le</button></div>` : "") +
        catView(rows.map(([it, q, n, qs]) => ({ id: it, html: `<div class="grow gclick ${n === 0 ? "locked" : ""} ${q ? tierCls(q) : ""}" data-info="${it}">${icon(it)}<div class="gname">${q ? iname(it, q) + " " + stars(q) : esc(ITEMS[it].name)} <span class="gmore">ⓘ</span><small>Nálad: ${have(it)}${n != null ? ` · készleten: <b>${n}</b>` : ""}</small>
          ${qs.length > 1 ? `<span class="gqchips">${qs.map(([x, k]) => `<button type="button" class="${x === q ? "on" : ""} ${tierCls(x)}" data-selq="${it}|${x}" title="${k} db · ${moneyText(buyPriceQ(shopId, it, x))}">${x > 3 ? `★★★+${x - 3}` : "★".repeat(x)} <small>${k}</small></button>`).join("")}</span>` : ""}</div>
        <span class="gprice">${money(q != null ? buyPriceQ(shopId, it, q) : buyPrice(shopId, it))}</span>
        <button type="button" data-buy="${it}" data-q="${q ?? ""}" data-n="1" ${n === 0 ? "disabled" : ""}>+1</button><button type="button" data-buy="${it}" data-q="${q ?? ""}" data-n="5" ${n != null && n < 5 ? "disabled" : ""}>+5</button></div>` })), cat, true);
    } else if (t === "contrib") {
      const r = await fetch(`/api/game/contrib?shop=${shopId}`).then(x => x.json()).catch(() => ({ list: [] }));
      list.innerHTML = `<p class="gmuted">Akik az elmúlt 7 napban áruval töltötték a bolt készletét (eladás, céhes kérés, gyártási rend). 🟢 = most is szállít.</p>` +
        ((r.list || []).map((c, i) => `<div class="grow ${c.id === r.me ? "me" : ""}"><span class="grank">${i + 1}.</span><div class="gname">${c.active ? "🟢 " : ""}<b>${esc(c.name)}</b>${c.active ? ` <span class="gtag">Aktívan szállít</span>` : c.today ? ` <span class="gtag dim">ma is hozott</span>` : ""}
          <small>${c.qty} db · ${money(c.value)} értékben${c.active ? ` · most: ${c.active.map(a => `${icon(a.recipe, 16)} ${esc(ITEMS[a.recipe]?.name || a.recipe)} (még ${a.left} adag)`).join(", ")}` : ""}</small></div></div>`).join("")
          || '<p class="gmuted">Még senki sem hozott ide árut. Legyél te az első!</p>');
    } else if (t === "work") {
      const ids = Object.keys(RECIPES).filter(id => RECIPES[id].station === shopId).sort((a, b) => RECIPES[a].lvl - RECIPES[b].lvl);
      list.innerHTML = `<p class="gmuted">${esc(WORKSHOPS[shopId])} elkészíti a nálad lévő anyagból (★1), darabonként munkadíjért. Az anyag 15%-át adóként megtartja.</p>` + ids.map(id => {
        const r = RECIPES[id], N = Math.min(...Object.entries(r.in).map(([it, n]) => Math.floor(have(it) / n)));
        let B = 0; while (commissionNeed(B + 1) <= N) B++;
        const ins = Object.entries(r.in).map(([it, n]) => `${icon(it, 20)}${n}`).join(" ");
        return `<div class="grow ${B ? "" : "locked"}">${icon(id)}<div class="gname">${esc(r.title || ITEMS[id].name)}${r.out > 1 ? ` ×${r.out}` : ""}<small>${ins} / adag · díj: ${money(commissionFee(id))}/db</small></div>
          ${B ? `<button type="button" data-work="${id}" data-b="1">1 adag</button>${B > 1 ? `<button type="button" data-work="${id}" data-b="${B}">Mind (${B})</button>` : ""}` : `<span class="gprice">nincs elég anyag</span>`}</div>`;
      }).join("");
    } else {
      const takes = it => SHOPS[shopId].takes.includes(catOf(it));
      const res = reservedOf(S.equip || {});   // 12-06: a felszerelt darab nem eladó
      // 12-06 (e): telített bolt — a polcon lévő készlettől függ, mennyit fizet, és meddig veszi át
      if (STOCKED.includes(shopId)) await loadStock();
      const stk = it => STOCKED.includes(shopId) ? (stock?.[it] || 0) : 0, fac = it => STOCKED.includes(shopId) ? sellFactor(it, stk(it)) : 1;
      const unit = (it, q) => Math.max(1, Math.round(sellPrice(it, q) * fac(it)));
      const rows = S.items.map(r => ({ ...r, qty: r.qty - (res.get(`${r.item}|${r.q}`) || 0) })).filter(r => r.qty > 0 && takes(r.item))
        .map(r => ({ ...r, room: STOCKED.includes(shopId) ? Math.max(0, stockCap(r.item) - stk(r.item)) : r.qty })).map(r => ({ ...r, max: Math.min(r.qty, r.room) }));
      unitPrice = unit;
      list.innerHTML = `<p class="gmuted">Amiből már sok van a polcon, azért kevesebbet fizetnek; ha tele a polc, nem veszik át.</p>` + catView(rows.map(r => ({ id: r.item, html: `<div class="grow gclick ${r.max ? "" : "locked"}" data-info="${r.item}">${icon(r.item)}<div class="gname">${iname(r.item, r.q)} ${stars(r.q)} <span class="gmore">ⓘ</span><small>Nálad: ${r.qty}${STOCKED.includes(shopId) ? ` · polcon: ${stk(r.item)}${fac(r.item) < 1 && fac(r.item) > 0 ? ` · túl sok van belőle: ${Math.round(fac(r.item) * 100)}% ár` : ""}` : ""}</small></div>
        ${r.max ? `<span class="gprice">${money(unit(r.item, r.q))}/db</span>
        ${r.max > 1 ? `<input type="number" class="gnum" min="1" max="${r.max}" value="${r.max}" data-sq="${r.item}|${r.q}" title="Hány darabot adsz el?">` : ""}
        <button type="button" data-sellx="${r.item}|${r.q}|${r.max}">Eladom${r.max > 1 ? ` <small data-sum="${r.item}|${r.q}">(${moneyText(unit(r.item, r.q) * r.max)})</small>` : ""}</button>` : `<span class="gprice">tele a polc</span>`}</div>` })), cat, true)
        || '<p class="gmuted">Nincs nálad olyan, amit itt megvennének (a felszerelt darabot nem adhatod el).</p>';
    }
  };
  tabs.addEventListener("click", e => { const t = e.target.dataset.t; if (t) show(t); });
  // eladás: a darabszám változásával az összeg is frissül
  list.addEventListener("input", e => {
    const inp = e.target.closest?.("input[data-sq]"); if (!inp) return;
    const [item, q] = inp.dataset.sq.split("|"), n = Math.max(1, Math.min(+inp.max, Math.floor(+inp.value) || 1));
    const sum = list.querySelector(`[data-sum="${item}|${q}"]`); if (sum) sum.textContent = `(${moneyText(unitPrice(item, +q) * n)})`;
  });
  list.addEventListener("click", async e => {
    const b = e.target.closest("button");
    if (!b) {                                   // a sorra koppintva: mire jó, hogyan készül, honnan szerezhető
      if (e.target.closest("input, select")) return;   // a darabszám-mezőre koppintva ne nyíljon le a leírás
      const row = e.target.closest("[data-info]"); if (!row) return;
      const open = row.nextElementSibling?.classList.contains("ginfo-drop");
      list.querySelectorAll(".ginfo-drop").forEach(x => x.remove());
      if (!open) row.insertAdjacentHTML("afterend", infoBox(row.dataset.info));
      return;
    }
    if (b.dataset.cat != null) { cat = b.dataset.cat; return show(cur); }
    if (b.dataset.selq) { const [it, q] = b.dataset.selq.split("|"); selQ[it] = +q; return show(cur); }
    if (b.dataset.req) return openRequestForm(shopId);
    try {
      if (b.dataset.buy) { await api("buy", { item: b.dataset.buy, qty: +b.dataset.n, ...(b.dataset.q !== "" && b.dataset.q != null ? { q: +b.dataset.q } : {}) }); toast(`Megvetted: ${ITEMS[b.dataset.buy].name}${+b.dataset.q > 0 ? " " + "★".repeat(Math.min(3, +b.dataset.q)) : ""} ×${b.dataset.n}`); await loadState(); show("buy"); }
      else if (b.dataset.work) { const j = await api("commission", { recipe: b.dataset.work, batches: +b.dataset.b }); toast(j.msg); await loadState(); show("work"); }
      else if (b.dataset.sellx) {
        const [item, q, max] = b.dataset.sellx.split("|"), inp = list.querySelector(`input[data-sq="${item}|${q}"]`);
        const qty = Math.max(1, Math.min(+max, Math.floor(+(inp?.value || 1)) || 1));
        const j = await api("sell", { item, q: +q, qty }); toast(j.msg || "Eladva"); show("sell");
      }
    } catch (err) { toast(err.message, true); }
  });
  show("buy");
}

/* ── Készítés ── */
let craftMinQ = 0;   // 0 = a legjobb elérhető alapanyagból
let craftCat = "", craftCatSt = "";
export async function openCraft(station, field = false, appr = false) {   // appr: segédmunka a mesternél (12-06)
  if (craftCatSt !== station) { craftCat = ""; craftCatSt = station; }   // field: a kazamata pihenőhelyén (ott nincs kicsi segéd)
  await loadState(); if (!S) return;
  const skill = Object.keys(SKILLS).find(k => SKILLS[k].station === station) || "smith", L = S.skills?.[skill]?.lvl || 1;
  // 12-07: csak az ismert receptek látszanak (a segédmunkánál a mester receptjei)
  const allIds = Object.keys(RECIPES).filter(id => RECIPES[id].station === station);
  const ids = allIds.filter(id => appr || knowsRecipe(S.recipes, id)).sort((a, b) => RECIPES[a].lvl - RECIPES[b].lvl);
  const ex = S.skills?.[skill]?.exam;
  const T = { kovacsmuhely: "⚒️ Kovácsolás", bajitalbolt: "⚗️ Bájitalfőzés", konyha: "🍳 Főzés", asztalos: "🪚 Asztalosmunka", tanya: "🌾 Gazdálkodás", ekszeresz: "💎 Ékszerkészítés", szabo: "🧵 Szabómunka" };
  const body = panel(T[station] || "Készítés", `${ex?.capped ? `<div class="greq-card"><div>🎓 <b>Szakmavizsga kell!</b> A tapasztalatod megállt: hozd el ${esc(EXAM_MASTER[skill]?.who || "a mesternek")} a vizsgadarabot — ${icon(ex.item, 18)} <b>${esc(ITEMS[ex.item]?.name)}</b> (bármilyen csillaggal).</div></div>` : ""}
    <p class="gmuted">${SKILLS[skill].name}: ${L}. szint${ex ? ` · 🎓 következő vizsga: ${ex.gate}. szint` : ""} · 📜 ${ids.length}/${allIds.length} recept · ${money(S.coins)}${S.fedUntil && new Date(S.fedUntil) > new Date() ? " · 😋 +20% XP" : ""}</p>${buffLine()}
    ${appr ? `<div class="greq-card"><div><b>🧑‍🔧 Segédmunka a mesternél</b><p class="gmuted">A mester adja az anyagot, te dolgozol: szakmai tapasztalatot (a szokásos 60%-át) és egy kis bért kapsz, a kész áru az ő polcára kerül. Ma még <b>${S.apprLeft?.[station] ?? 0}</b> munkát vállalhatsz.</p></div></div>` : ""}
    <div class="gqsel" ${appr ? "hidden" : ""}>Célcsillag: ${[0, 1, 2, 3].map(q => `<button type="button" data-mq="${q}" class="${craftMinQ === q ? "on" : ""}">${q ? "★".repeat(q) : "a legjobb, ami kijön"}</button>`).join("")}</div>
    <p class="gmuted" style="font-size:12px">Válaszd ki, hány csillagos legyen: a célcsillagú (vagy jobb) alapanyagból annyi kell, amennyit a recept ír, eggyel gyengébből háromszor annyi, kettővel gyengébből kilencszer annyi (pl. ★★★-hoz 2 helyett 6 db ★★ vagy 18 db ★). A mini-játékon is múlik.${L >= LUCKY_LVL ? " Mesterként 1% eséllyel egy csillaggal jobb sikerül!" : ` ${LUCKY_LVL}. szinttől 1% eséllyel egy csillaggal jobb sikerül.`}</p>`);
  const list = document.createElement("div"); body.appendChild(list);
  const resQ = reservedOf(S.equip || {});
  const byQ = it => { const o = {}; for (const x of S.items || []) if (x.item === it) { const k = x.qty - (resQ.get(`${x.item}|${x.q}`) || 0); if (k > 0) o[x.q] = (o[x.q] || 0) + k; } return o; };
  if (!field && !appr && WORKSHOP_STATIONS.includes(station)) {   // 12-06 (g): saját műhelysarok
    const on = workshopActive(S.workshops, station), fee = workshopFee(L), hrs = on ? Math.round((new Date(S.workshops[station]) - Date.now()) / 3.6e6) : 0;
    list.insertAdjacentHTML("beforebegin", `<div class="greq-card"><div><b>🔧 Saját műhelysarok</b> ${on ? `<span class="gprice">✅ még ${hrs >= 24 ? `${Math.floor(hrs / 24)} nap ${hrs % 24} óra` : `${hrs} óra`}</span>` : ""}
      <p class="gmuted" style="margin:2px 0">Saját munkahely itt: +${WORKSHOP_FX.pts} pont minden mini-játékra, a kicsi segéd ${Math.round((1 - WORKSHOP_FX.speed) * 100)}%-kal gyorsabb, és kétszeres helyett csak másfélszeres anyagot használ. Napidíj: ${money(fee)} (a szinteddel nő).</p>
      <div class="gbtns" style="justify-content:flex-start">${[1, 3, 7].map(d => `<button type="button" class="gsecondary" data-wsrent="${d}">${on ? "+" : ""}${d} nap (${moneyText(fee * d)})</button>`).join("")}</div></div></div>`);
    list.previousElementSibling.addEventListener("click", async e => { const b = e.target.closest("button[data-wsrent]"); if (!b) return;
      try { const j = await api("workshop/rent", { station, days: +b.dataset.wsrent }); toast(j.msg); openCraft(station, field); } catch (er) { toast(er.message, true); } });
  }
  const stTool = STATION_TOOL[station] && toolOf(S.equip, STATION_TOOL[station]);   // 12-06: a munkahely eszköze
  if (STATION_TOOL[station]) list.insertAdjacentHTML("beforebegin", `<p class="gmuted" style="font-size:12px">${stTool ? `🔧 Felszerelt eszköz: ${esc(ITEMS[stTool.item].name)} — +${TOOL_FX.pts[stTool.tier]} pont minden lépésre.` : `💡 Egy felszerelt ${esc(TOOL_KINDS[STATION_TOOL[station]].name.toLowerCase())} (Profil → Felszerelés → Szakmai) minden lépésre pontot ad.`}</p>`);
  list.innerHTML = catView(ids.map(id => ({ id, html: (() => {
    // 12-06 (c): célcsillag — a gyengébb csillagú alapanyagból háromszor annyi kell csillagonként
    const r = RECIPES[id], locked = r.lvl > L, best = maxTargetQ(id, byQ), mq = craftMinQ || best || 1;
    const ok = best >= 1 && mq <= best;
    const ins = Object.entries(r.in).map(([it, n]) => { const h = hasQ(it) ? starUnits(byQ(it), mq) : have(it);
      return `<span class="${h >= n ? "" : "miss"}" title="${hasQ(it) ? `${"★".repeat(mq)} minőséghez: ${"★".repeat(mq)} vagy jobb 1:1, eggyel gyengébb ×3, kettővel gyengébb ×9` : ""}">${icon(it, 20)}${h}/${n}</span>`; }).join(" ");
    const gi = GEAR[id] && GEAR[id].slot !== "eszkoz" ? ` <small style="display:inline" class="gmuted">· ${TIERS[GEAR[id].tier].name} ${GEAR[id].cls ? GEAR[id].cls.map(k => CLASS_HU[k]).join("/") : GEAR[id].set === "life" ? "szakmai" : "bárki"}</small>` : "";
    return `<div class="grow gclick ${locked ? "locked" : ""}" data-info="${id}">${icon(id)}<div class="gname">${esc(r.title || ITEMS[id].name)}${r.out > 1 ? ` ×${r.out}` : ""} <span class="gmore">ⓘ</span>${gi}${best ? ` <small style="display:inline">· legfeljebb ${stars(mq <= best ? mq : best)}</small>` : ""}
      <small>${ins}</small><small class="gstages">${r.stages.map(s => STAGE_NAMES[s]).join(" → ")}</small></div>
      ${locked ? `<span class="gprice">🔒 ${r.lvl}. szint</span>` : appr ? `<button type="button" data-craft="${id}" ${(S.apprLeft?.[station] ?? 0) > 0 ? "" : "disabled"}>Megcsinálom</button>`
        : `<button type="button" data-craft="${id}" ${ok ? "" : "disabled"}>Elkészítem</button>${field ? "" : `<button type="button" class="gsec" data-helper="${id}" title="A kicsi segéd elkészíti helyetted (dupla anyagból)">🧒 Segéd</button>`}`}</div>`;
  })() })), craftCat);
  if (!appr) list.insertAdjacentHTML("beforeend", `<p class="gmuted" style="font-size:12px">📜 Új receptet ${station === "konyha" || station === "tanya" ? "a Piacon" : "ennek a műhelynek a boltjában"} vehetsz (${RECIPE_SHOP_LVL}. szintig); a jobbakat a Mélykazamata ládáiban találhatod, a szörnyek is ejthetik — vagy adj le rá kérést a Kérések falán.</p>`);   // 12-07
  body.querySelector(".gqsel").addEventListener("click", e => { const b = e.target.closest("button[data-mq]"); if (b) { craftMinQ = +b.dataset.mq; openCraft(station, field); } });
  const running = (S.jobs || []).find(j => j.status === "run");
  if (running) {
    const st = document.createElement("div");
    st.innerHTML = `<div class="ghelper-bar">🧒 A kicsi segéd most ezen dolgozik: ${icon(running.recipe, 18)} <b>${esc(ITEMS[running.recipe]?.name || running.recipe)}</b> · ${running.done}/${running.total} adag
      <div class="gxp"><span style="width:${Math.round(running.done / running.total * 100)}%"></span></div>${RECIPES[running.recipe]?.station === station ? "" : `<small class="gmuted">(${esc(STATION_HU[RECIPES[running.recipe]?.station] || "máshol")})</small>`}</div>`;
    body.insertBefore(st, list);
  }
  list.addEventListener("click", async e => {
    const cb = e.target.closest("button[data-cat]"); if (cb) { craftCat = cb.dataset.cat; return openCraft(station, field); }
    if (!e.target.closest("button, input, select")) {   // 12-06: a sorra koppintva a tárgy leírása (mire jó, mi kell hozzá)
      const row = e.target.closest("[data-info]");
      if (row) { const open = row.nextElementSibling?.classList.contains("ginfo-drop"); list.querySelectorAll(".ginfo-drop").forEach(x => x.remove()); if (!open) row.insertAdjacentHTML("afterend", infoBox(row.dataset.info)); }
      return;
    }
    const hb = e.target.closest("button[data-helper]"); if (hb) return openHelperJob(station, hb.dataset.helper);
    const b = e.target.closest("button[data-craft]"); if (!b) return;
    const id = b.dataset.craft;
    try {
      const { token, stages } = await api("craft/start", { recipe: id, ...(appr ? { appr: true } : craftMinQ ? { minq: craftMinQ } : {}) });
      busy = true;
      const box = panel(`${icon(id, 24)} ${esc(RECIPES[id].title || ITEMS[id].name)}`, "");
      $("gpClose").hidden = true;
      box.classList.add("mg");
      const scores = await runStages(box, RECIPES[id], stages);
      const j = await api("craft/finish", { token, scores });
      busy = false; $("gpClose").hidden = false; box.classList.remove("mg");
      const r = j.result;
      if (r.appr) {   // 12-06: segédmunka eredménye
        panel("Segédmunka", r.q ? `<div class="gresult">${icon(r.item, 64)}<h3>${esc(ITEMS[r.item].name)}${r.qty > 1 ? ` ×${r.qty}` : ""}</h3><div class="gstars">${stars(r.q)}</div>
          <p>A mester elégedett: a polcára került. +${r.xp} XP · +${money(r.pay)}${r.fall ? ` <small class="gmuted">(a szintedhez túl könnyű: ${r.fall}%)</small>` : ""}</p><p class="gmuted">Ma még ${r.left} munkát vállalhatsz.</p></div>`
          : `<div class="gresult"><h3>Elrontottad... 😅</h3><p>A mester csak legyint: +${r.xp} XP. Ma még ${r.left} munka.</p></div>`);
        const again = document.createElement("div"); again.className = "gbtns";
        again.innerHTML = `<button type="button">↩ Vissza a mesterhez</button>`; again.firstChild.onclick = () => openCraft(station, field, true);
        document.getElementById("gpBody")?.appendChild(again);
        return;
      }
      panel("Eredmény", r.q
        ? `<div class="gresult">${icon(r.item, 64)}<h3>${esc(ITEMS[r.item].name)}${r.qty > 1 ? ` ×${r.qty}` : ""}</h3><div class="gstars">${stars(r.q)}</div><p>Átlag: ${r.avg} pont${r.bonus ? ` (+${r.bonus} bónusz minden lépésre${r.tool ? ` — benne a ${esc(ITEMS[r.tool.item]?.name.toLowerCase() || "eszköz")} +${r.tool.pts}` : ""})` : ""} · +${r.xp} XP${r.fall ? ` <small class="gmuted">(a szintedhez túl könnyű: ${r.fall}% tapasztalat)</small>` : ""}</p>${r.tool?.broke ? `<p class="bad">💥 Eltört a(z) ${esc(ITEMS[r.tool.item]?.name.toLowerCase() || "eszköz")}!</p>` : ""}${r.lucky ? `<p class="okc">✨ Szerencse! Mesteri munka: egy csillaggal jobb lett!</p>` : r.capped ? `<p class="gmuted">Jobb is lehetett volna, de ${stars(r.cap)} alapanyagból legfeljebb ${stars(r.cap)} készülhet.</p>` : ""}</div>`
        : `<div class="gresult"><h3>Elrontottad... 😅</h3><p>Az alapanyag elfogyott, de tanultál belőle: +${r.xp} XP</p></div>`);
      const again = document.createElement("div"); again.className = "gbtns";
      again.innerHTML = `<button type="button" id="gAgain">Még egyet</button><button type="button" id="gBack">Receptek</button>`;
      $("gpBody").appendChild(again);
      $("gAgain").onclick = () => openCraftOne(station, id, field);
      $("gBack").onclick = () => openCraft(station, field);
    } catch (err) {
      busy = false; $("gpClose").hidden = false;
      toast(err.message, true);
      openCraft(station, field);
    }
  });
}
/* ── Gyártási rend: „estére készíts 30 gyógyitalt, és vidd a Bájitaloshoz” ── */
const hhmm = d => new Date(d).toLocaleTimeString("hu-HU", { hour: "2-digit", minute: "2-digit" });
const SHOP_NAME = { kovacsmuhely: "a Kovácsnak", bajitalbolt: "a Bájitalosnak", piac: "a Piacra", asztalos: "az Asztalosnak", titkosbolt: "az Árnyárusnak", ekszeresz: "az Ékszerésznek", szabo: "a Szabónak" };
function nextAt(hm) {                       // „20:00” → a legközelebbi ilyen időpont (ma vagy holnap)
  const [h, m] = hm.split(":").map(Number), d = new Date(); d.setHours(h, m || 0, 0, 0);
  if (d < Date.now() - 60e3) d.setDate(d.getDate() + 1);
  return d;
}
/* ── A kicsi segéd: egyszerre egy dolgot készít el helyetted, akár sokat is — de kétszer annyi anyagból (ügyetlenke) ── */
async function openHelperJob(station, id) {
  await loadState(); if (!S) return;
  const r = RECIPES[id], skill = skillOf(id), L = S.skills?.[skill]?.lvl || 1, M = 2;
  const running = (S.jobs || []).find(j => j.status === "run");
  const maxN = Math.min(jobMax(L), ...Object.entries(r.in).map(([it, n]) => Math.floor(have(it) / (n * M))));
  const recent = (S.jobs || []).filter(j => j.status !== "run").slice(0, 3);
  const madeTxt = j => Object.entries(j.made || {}).filter(([k]) => k !== "fail").map(([q, n]) => `${n}× ${"★".repeat(+q)}`).join(", ") || "semmi";
  let html = `<div class="ghelper"><img src="${A}faces/Child.png" alt="" class="pixel"><p>„Szia! Én vagyok a kicsi segéd. Szívesen megcsinálom helyetted, csak... hát, kétszer annyi anyagot kérek, mint amennyi kell. Ami megmarad, azt felteszem a műhely polcára, hogy másnak is jusson!” 😅</p></div>`;
  if (running) {
    html += `<div class="ghelper-bar">🧒 Most ezen dolgozom: ${icon(running.recipe, 18)} <b>${esc(ITEMS[running.recipe]?.name || running.recipe)}</b> · ${running.done}/${running.total} adag
      <div class="gxp"><span style="width:${Math.round(running.done / running.total * 100)}%"></span></div>
      <small>${running.next_at ? `Következő adag: ${hhmm(running.next_at)}` : ""}${Object.keys(running.made || {}).length ? ` · eddig: ${madeTxt(running)}` : ""}</small>
      <div class="gbtns" style="justify-content:flex-start"><button type="button" class="ghost" data-jcancel="${running.id}">Abbahagyatom</button></div></div>
      <p class="gmuted">Egyszerre csak egy dologra kérhetsz meg: ha kész vagyok, szólj újra!</p>`;
  } else {
    const per = Object.entries(r.in).map(([it, n]) => `${icon(it, 16)} ${n * M}× ${esc(ITEMS[it].name)}`).join(" · ");
    html += `<div class="grow">${icon(id)}<div class="gname"><b>${esc(r.title || ITEMS[id].name)}</b>${r.out > 1 ? ` ×${r.out}` : ""}<small>Adagonként (dupla): ${per}</small>
        <small>Egy adag kb. ${Math.round(jobMinutes(id, L))} perc · legfeljebb ${jobMax(L)} adag</small></div></div>
      ${maxN >= 1 ? `<form class="gform" id="gHelpForm"><label>Hány adagot készítsen? <input type="number" name="n" class="gnum" min="1" max="${maxN}" value="${Math.min(5, maxN)}"></label>
        <p class="gmuted" id="gHelpInfo"></p><button type="submit">🧒 Munkára, kicsi segéd!</button></form>`
        : `<p class="miss">Ehhez nincs elég anyagod: egy adaghoz is kétszer annyi kell (${per}).</p>`}`;
  }
  if (recent.length) html += `<h4>Legutóbb</h4>${recent.map(j => `<div class="glog">${icon(j.recipe, 16)} ${esc(ITEMS[j.recipe]?.name || j.recipe)}: ${j.done}/${j.total} adag → ${madeTxt(j)}${j.status === "stopped" && j.note ? ` (${esc(j.note)})` : ""}</div>`).join("")}`;
  const body = panel("🧒 Kicsi segéd", html + `<div class="gbtns"><button type="button" class="ghost" id="gHelpBack">← Vissza a receptekhez</button></div>`);
  const f = body.querySelector("#gHelpForm");
  if (f) {
    const info = () => { const n = Math.max(1, Math.min(maxN, +f.n.value || 1)), mins = Math.round(jobMinutes(id, L) * n);
      body.querySelector("#gHelpInfo").innerHTML = `Elhasznál: ${Object.entries(r.in).map(([it, k]) => `${icon(it, 16)} ${k * M * n}/${have(it)}`).join(" · ")} · kész lesz kb. ${mins >= 60 ? `${Math.floor(mins / 60)} óra ${mins % 60} perc` : `${mins} perc`} múlva → ${n * r.out} db`; };
    f.addEventListener("input", info); info();
    f.onsubmit = async e => { e.preventDefault(); try { const j = await api("jobs/add", { recipe: id, count: +f.n.value, dest: "bag" }); toast(j.msg); openHelperJob(station, id); } catch (er) { toast(er.message, true); } };
  }
  body.addEventListener("click", async e => {
    if (e.target.id === "gHelpBack") return openCraft(station);
    const b = e.target.closest("button[data-jcancel]"); if (!b) return;
    if (!confirm("Abbahagyatod a kicsi segéddel? A félkész adag anyagát visszakapod.")) return;
    try { const j = await api("jobs/cancel", { id: +b.dataset.jcancel }); toast(j.msg); openHelperJob(station, id); } catch (er) { toast(er.message, true); }
  });
}
function openCraftOne(station, id, field = false) {   // „Még egyet”: rögtön indul ugyanaz
  openCraft(station, field).then(() => $("gpBody").querySelector(`button[data-craft="${id}"]`)?.click());
}

/* ── Céhes megbízások ── */
export async function openOrders() {
  await loadState(); if (!S) return;
  // festett portré (ha van), különben a pixeles arckép
  const face = g => `<img class="gface" src="${A}portraits/${g}-alap.webp?h=${Math.floor(Date.now() / 3.6e6)}&p=${PORTRAIT_V}" data-fb="${A}faces/${GIVERS[g]?.sprite || "Villager"}.png" alt="">`;
  const card = o => {
    const it = ITEMS[o.item], got = have(o.item, o.min_q), ok = got >= o.qty;
    const left = Math.max(0, Math.round((new Date(o.expires_at) - Date.now()) / 3600e3));
    return `<div class="gorder ${o.status}">${face(o.giver)}<div class="gname"><b>${esc(GIVERS[o.giver]?.name || o.giver)}</b>
      <small>${icon(o.item, 20)} ${o.qty}× ${esc(it?.name || o.item)}, legalább ${"★".repeat(o.min_q)}</small>
      <small>${money(o.reward)} · +${o.xp} XP · még ${left} óra</small>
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
/* virág, bokor a városban, érc/növény a kazamatában: azonnali gyűjtés (a mini-játék csak a tanyán van) */
export async function gather(x, y) {
  try { const j = await api("gather", { x, y }); toast(j.msg || "Begyűjtve"); }
  catch (err) { toast(err.message, true); }
}
/* Gyűjtőmunka: indítás (energia / visszanövés a szerveren) → mini-játék → hozam; „Még egyszer” ugyanott */
const WORK_TITLE = { dig: "⛏️ Ásás", pick: "🧺 Szedés", reap: "🌾 Aratás", milk: "🐄 Fejés", eggs: "🥚 Tojásszedés", smoke: "🐝 Mézszüret", draw: "🪣 Vízhúzás", chopwood: "🪓 Favágás", mine: "⛏️ Bányászás", sneak: "🐺 Farkasvadászat", tap: "🍯 Nedvcsapolás" };
async function startWork(ctx) {
  if (busy) return;
  let w;
  try { w = await api("work/start", ctx); } catch (e) { return toast(e.message, true); }
  busy = true;
  const tq = w.tool ? toolOf(S?.equip, w.tool) : null;   // 12-06: a felszerelt eszköz számít
  const toolTxt = w.tool ? (tq ? `🔧 ${ITEMS[tq.item].name} (+${TOOL_FX.yield[tq.tier]} termés)` : `💡 Egy felszerelt ${(TOOL_KINDS[w.tool]?.name || ITEMS[w.tool]?.name || "eszköz").toLowerCase()} több termést adna (Profil → Felszerelés → Szakmai)`) : "";
  const box = panel(`${WORK_TITLE[w.item === "fanedv" ? "tap" : w.stage] || "Gyűjtés"} · ${icon(w.item, 22)} ${esc(ITEMS[w.item].name)}`,
    `<p class="gmuted">${w.energy ? `⚡ ${w.energy.now}/${w.energy.max} (−${w.cost}) · ` : ""}${SKILLS[w.skill]?.icon || ""} ${w.level}. szint${toolTxt ? ` · ${toolTxt}` : ""}</p><div id="gWorkMg"></div>`);
  $("gpClose").hidden = true;
  const mg = box.querySelector("#gWorkMg") || box; mg.classList?.add("mg");
  let j;
  try {
    const sc = await runStages(mg, {}, w.stages || [w.stage]);   // 12-07: a farkasvadászat több lépés (lopakodás, csapás)
    const score = Math.round(sc.reduce((a, b) => a + b, 0) / sc.length);
    j = await api("work/finish", { token: w.token, score });
  } catch (e) { busy = false; $("gpClose").hidden = false; toast(e.message, true); return closePanel(); }
  busy = false; $("gpClose").hidden = false;
  const r = j.result, en = S.energy;
  const body = panel("Eredmény", `<div class="gresult">${r.n ? icon(r.item, 64) : ""}<h3>${r.n ? `${esc(ITEMS[r.item].name)} × ${r.n}` : "Most nem jött össze… 😅"}</h3>
    <p>${r.score} pont · ${SKILLS[r.skill]?.icon || ""} +${r.xp} XP${r.tool ? ` · 🔧 ${esc(ITEMS[r.tool].name)}` : ""}${ctx.spot && en ? ` · ⚡ ${en.now}/${en.max}` : ""}</p>
    ${r.gem ? `<p>💎 Találtál egy <b>Erősítőkövet</b>!</p>` : ""}${(r.extra || []).map(it => `<p>${icon(it, 24)} + ${esc(ITEMS[it]?.name || it)}</p>`).join("")}${r.wear?.broke ? `<p class="miss">💥 Eltört a(z) ${esc(ITEMS[r.tool].name.toLowerCase())}!</p>` : r.wear ? `<p class="gmuted">🛠️ ${esc(ITEMS[r.tool].name)}: ${r.wear.left}/${r.wear.max}${r.wear.left <= 5 ? " — vidd a Kovácshoz javítani!" : ""}</p>` : ""}</div>
    <div class="gbtns">${ctx.spot ? `<button type="button" id="gWorkAgain">🔁 Még egyszer${w.cost ? ` (⚡ ${w.cost})` : ""}</button>` : ""}<button type="button" id="gWorkClose">Kész</button></div>`);
  body.querySelector("#gWorkAgain")?.addEventListener("click", () => startWork(ctx));
  body.querySelector("#gWorkClose")?.addEventListener("click", closePanel);
}
/* Gyuri gazda: a felesleges energia leadása (Gazdaerő-főzet lesz belőle a Bájitalosnál) */
async function openEnergyGive() {
  await loadState(); if (!S) return;
  const e = S.energy || { now: 0, max: 0 }, can = Math.floor(e.now / ENERGY_GIVE.per);
  const body = panel("⚡ Energia Gyuri gazdának", `<p>„Ha ma már nem bírsz többet, add ide az erődet! Marika ${ENERGY_GIVE.per} pontból egy Gazdaerő-főzetet főz, a Bájitalos árulja — aki sokat dolgozik, megveszi. Egy főzet ${ITEMS.gazdaero.energy} pontot ad vissza.”</p>
    <p class="gmuted">Most: ⚡ ${e.now}/${e.max} · főzetenként ${money(ENERGY_GIVE.pay)} jár neked, és a Bájitalos beszállítói között is ott leszel.</p>
    <div class="gbtns">${[1, 2, 5].filter(n => n <= can).map(n => `<button type="button" data-give="${n}">${n} főzet (−${n * ENERGY_GIVE.per} ⚡)</button>`).join("")}${can > 5 ? `<button type="button" data-give="${can}">Mind: ${can} (−${can * ENERGY_GIVE.per} ⚡)</button>` : ""}</div>
    ${can ? "" : `<p class="gmuted">Ehhez legalább ${ENERGY_GIVE.per} energia kell.</p>`}`);
  body.onclick = async ev => { const b = ev.target.closest("button[data-give]"); if (!b) return; try { const j = await api("energy/give", { n: +b.dataset.give }); toast(j.msg); openEnergyGive(); } catch (er) { toast(er.message, true); } };
}

/* ── Karakterkészítő és Borbély ──
   Lépések: nem → faj → kaszt → portré. Az első választás ingyenes, később a Borbélynál 25 bronz. */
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
    if (barber && !first) html += `<p class="gmuted">A megjelenés váltása ${money(25)}. Nálad: ${money(S.coins)}</p>`;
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
          if (!S.avatar?.pixel) openPixelEditor({ first: true });   // utána a pixelfigura alakítása (először ingyen)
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

/* ── Pixelfigura-szerkesztő: alap, színek (haj, bőr, ruha), kiegészítő — élő előnézettel ── */
const tplImg = {};
const loadTpl = file => tplImg[file] || (tplImg[file] = new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = `/assets/game/chars/${file}`; }));
async function renderSheet(opts) {           // átszínezett karakterlap (64×112) vászonként
  const img = await loadTpl(PIXEL_TEMPLATES[opts.tpl].file); if (!img) return null;
  const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
  const g = c.getContext("2d"); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  recolorSprite(d.data, c.width, c.height, opts);
  g.putImageData(d, 0, 0);
  return c;
}
let pxAnim = null;
export async function openPixelEditor({ first = false } = {}) {
  await loadState(); if (!S?.avatar) return toast("Előbb válassz karaktert.", true);
  const A0 = S.avatar;
  let o = { ...(A0.pixel || defaultPixelOpts(A0.gender, A0.class, A0.race, A0.attrs || {})) };
  const sw = (key, list) => `<div class="gsw" data-key="${key}">${list.map(c => `<button type="button" style="background:${c}" data-c="${c}" title="${c}"></button>`).join("")}<input type="color" value="${o[key]}" data-key="${key}"></div>`;
  const body = panel(first ? "🧍 A pixeles figurád" : "🧍 Pixelfigura alakítása", `
    <canvas id="gPxPrev" width="352" height="96" class="gpxprev"></canvas>
    <h4>Alap</h4><div class="gtpls" id="gTpls">${Object.entries(PIXEL_TEMPLATES).map(([k, t]) => `<button type="button" data-tpl="${k}" class="${o.tpl === k ? "on" : ""}"><canvas width="48" height="48"></canvas><small>${esc(t.name)}</small></button>`).join("")}</div>
    <h4>Haj</h4>${sw("hair", PIXEL_SWATCHES.hair)}<h4>Bőr</h4>${sw("skin", PIXEL_SWATCHES.skin)}
    <h4>Ruha</h4>${sw("o1", PIXEL_SWATCHES.cloth)}<h4>Ruha 2. színe</h4>${sw("o2", PIXEL_SWATCHES.cloth)}
    <h4>Kiegészítő</h4><div class="gtabs" id="gExtra">${Object.entries(PIXEL_EXTRAS).map(([k, n]) => `<button type="button" data-extra="${k}" class="${o.extra === k ? "on" : ""}">${esc(n)}</button>`).join("")}</div>
    <p class="gmuted">${first || !A0.pixel ? "Az első alakítás ingyenes." : `Az alakítás ${money(10)}. Nálad: ${money(S.coins)}`}</p>
    <div class="gbtns"><button type="button" id="gPxSave">${first ? "Kész, ez vagyok én!" : "Mentés"}</button></div>`);
  if (first) $("gpClose").hidden = true;
  let sheet = null;
  const refresh = async () => {
    sheet = await renderSheet(o);
    // alap-gombok kis képe a mostani színekkel
    for (const b of body.querySelectorAll("#gTpls button")) {
      const sh = await renderSheet({ ...o, tpl: b.dataset.tpl }); const g = b.querySelector("canvas").getContext("2d");
      g.imageSmoothingEnabled = false; g.clearRect(0, 0, 48, 48); if (sh) g.drawImage(sh, 0, 0, 16, 16, 0, 0, 48, 48);
      b.classList.toggle("on", b.dataset.tpl === o.tpl);
    }
    body.querySelectorAll("#gExtra button").forEach(b => b.classList.toggle("on", b.dataset.extra === o.extra));
    body.querySelectorAll('input[type=color]').forEach(i => { i.value = o[i.dataset.key]; });
  };
  cancelAnimationFrame(pxAnim);
  const cv = body.querySelector("#gPxPrev"), g = cv.getContext("2d");
  const tick = now => {
    if (!document.body.contains(cv)) return;
    g.imageSmoothingEnabled = false; g.clearRect(0, 0, cv.width, cv.height);
    if (sheet) { const fr = Math.floor(now / 160) % 4; for (let d = 0; d < 4; d++) g.drawImage(sheet, d * 16, fr * 16, 16, 16, d * 88 + 4, 8, 80, 80); }
    pxAnim = requestAnimationFrame(tick);
  };
  pxAnim = requestAnimationFrame(tick);
  body.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.tpl) { o.tpl = b.dataset.tpl; return refresh(); }
    if (b.dataset.extra) { o.extra = b.dataset.extra; return refresh(); }
    if (b.dataset.c) { o[b.parentElement.dataset.key] = b.dataset.c; return refresh(); }
    if (b.id === "gPxSave") {
      try { const j = await api("avatar/pixel", { opts: o }); toast(j.msg || "Kész!"); $("gpClose").hidden = false; closePanel(); }
      catch (er) { toast(er.message, true); }
    }
  };
  body.querySelectorAll('input[type=color]').forEach(i => i.addEventListener("input", () => { o[i.dataset.key] = i.value.toLowerCase(); refresh(); }));
  refresh();
}

/* Saját avatar a honlapi profilképből (fotófeltöltés nincs): a képkészítő gépen készül el, Ascyra értesítést kap */
export async function openPhotoRequest() {
  await loadState(); if (!S) return;
  if (S.avatarRequestPending) return panel("✨ Saját avatar", `<p>Már készül a saját avatarod a profilképedből. Ha elkészül, értesítést kapsz, és itt a Borbélynál választhatsz közülük.</p>`);
  const site = (await fetch("/api/game/avatar/site").then(x => x.json()).catch(() => ({}))).avatar;
  if (!site) return panel("✨ Saját avatar", `<p>A saját avatar a honlapi profilképedből készül, de még nincs profilképed. Állíts be egyet a <a href="/settings.html" target="_blank">profilodban</a>, és utána gyere vissza!</p>`);
  const opt = o => Object.entries(o).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join("");
  const a = S.avatar || {};
  panel("✨ Saját avatar a profilképedből", `<div style="display:flex;gap:12px;align-items:center"><img src="${esc(site)}" alt="" style="width:84px;height:84px;object-fit:cover;border-radius:12px">
    <p class="gmuted">A honlapi profilképedről leolvassuk a jellegzetességeket (haj, szem, szemüveg…), és rajzolunk belőle egy, a többi karakterhez illő, derékig érő portrét a választott fajjal és kaszttal. Nem azonnal készül el: ha kész, értesítünk, és választhatsz a változatok közül.</p></div>
    <form id="gPhotoForm" class="gform">
      <label>Nem <select name="gender">${opt(GENDERS)}</select></label>
      <label>Faj <select name="race">${opt(RACES)}</select></label>
      <label>Kaszt <select name="class">${opt(CLASSES)}</select></label>
      <label>Megjegyzés (nem kötelező) <input type="text" name="note" maxlength="200" placeholder="pl. legyen hosszú a hajam"></label>
      <button type="submit">Elkészíttetem</button>
    </form>`);
  const f = $("gPhotoForm");
  for (const k of ["gender", "race", "class"]) if (a[k]) f.elements[k].value = a[k];
  f.onsubmit = async e => {
    e.preventDefault();
    const btn = f.querySelector("button"); btn.disabled = true; btn.textContent = "Küldés…";
    try {
      const j = await api("avatar/request", Object.fromEntries(new FormData(f)));
      S = j; hud(); toast(j.msg || "Elküldve!"); closePanel();
    } catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = "Elkészíttetem"; }
  };
}

/* ── Saját bolt (a pultnál) ── */
let shopLastId = 0;
const segedId = name => String(name).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");   // „Gergő” → „gergo”
export const shopEventsSince = () => shopLastId;
export async function pollShop() {          // a boltban állva 4 mp-enként: új vevők (a town.js animálja)
  const r = await fetch(`/api/game/shop?after=${shopLastId}`).then(x => x.ok ? x.json() : null).catch(() => null);
  if (!r) return [];
  if (r.state) { S = r.state; hud(); }
  const evs = r.events || [];
  const fresh = shopLastId ? evs : [];       // belépéskor a régieket nem animáljuk
  if (evs.length) shopLastId = Math.max(shopLastId, ...evs.map(e => +e.id));
  return fresh;
}
export function resetShopEvents() { shopLastId = 0; }
const kindText = { vett: "💰 megvette", nincs: "😞 nem találta", draga: "💸 drágállta" };
export async function openShopManager(tab = "polc") {
  const r = await fetch("/api/game/shop").then(x => x.json()).catch(() => null);
  if (!r) return toast("Nem sikerült betölteni.", true);
  if (r.state) { S = r.state; hud(); }
  const sh = r.shop, active = sh && new Date(sh.rented_until) > new Date();
  const typeOpts = Object.entries(SHOP_TYPES).map(([k, t]) => `<option value="${k}" ${sh?.type === k ? "selected" : ""}>${esc(t.name)}</option>`).join("");
  if (!active) {
    const body = panel("🏪 Saját bolt", `<p>${sh ? "Lejárt a bérleted. " : ""}Itt a saját boltod lehet! Válaszd ki, mit árulsz, és bérelj ki napokra. A vevők akkor is jönnek, amikor nem vagy itt.</p>
      <form class="gform" id="gRent"><label>Bolt típusa <select name="type">${typeOpts}</select></label>
      <label>Időtartam <select name="days"><option value="1">1 nap – ${moneyText(SHOP_RENT)}</option><option value="3">3 nap – ${moneyText(SHOP_RENT * 3)}</option><option value="7">7 nap – ${moneyText(SHOP_RENT * 7)}</option></select></label>
      <button type="submit">Kibérelem</button></form><p class="gmuted">Nálad: ${money(S.coins)}</p>`);
    body.querySelector("#gRent").onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target);
      try { const j = await api("shop/rent", { type: f.get("type"), days: +f.get("days") }); toast(j.msg); openShopManager(); } catch (er) { toast(er.message, true); } };
    return;
  }
  const t = SHOP_TYPES[sh.type], left = Math.max(0, Math.round((new Date(sh.rented_until) - Date.now()) / 3600e3));
  const tabs = `<div class="gtabs">${[["polc", "📦 Polc"], ["kassza", "💰 Kassza"], ["naplo", "📒 Napló"], ["seged", "🧑‍🔧 Segéd"]].map(([k, l]) => `<button type="button" data-tab="${k}" class="${k === tab ? "on" : ""}">${l}</button>`).join("")}</div>`;
  let html = `<p class="gmuted">${esc(t.name)} · a bérlet még ${left} óráig tart · kasszában: ${money(sh.cash)}</p>${tabs}`;
  if (tab === "polc") {
    const mine = S.items.filter(x => RECIPES[x.item]).sort((a, b) => (catOf(b.item) === t.skill) - (catOf(a.item) === t.skill));
    html += `<h4>A polcon</h4>${r.stock.map(x => `<div class="grow">${icon(x.item)}<div class="gname">${iname(x.item, x.q)} ${stars(x.q)}<small>${x.qty} db</small></div>
        <input type="number" class="gnum" min="1" value="${x.price}" data-price="${x.item}|${x.q}"> <span class="gprice">bronz</span>
        <button type="button" data-unstock="${x.item}|${x.q}">Le</button></div>`).join("") || '<p class="gmuted">Üres a polc. Minél több és változatosabb az áru, annál több vevő jön!</p>'}
      <h4>Kirakható a táskádból</h4>${mine.map(x => `<div class="grow">${icon(x.item)}<div class="gname">${iname(x.item, x.q)} ${stars(x.q)}<small>Nálad: ${x.qty} · ajánlott ár: ${money(Math.round(ITEMS[x.item].value * (1.3 + 0.2 * x.q)))}</small></div>
        ${x.qty > 1 ? `<input type="number" class="gnum" min="1" max="${x.qty}" value="${x.qty}" data-stq="${x.item}|${x.q}" title="Hány darabot raksz ki?">` : ""}<button type="button" data-stockx="${x.item}|${x.q}|${x.qty}">Kirakom</button></div>`).join("") || `<p class="gmuted">Nincs nálad ${esc(t.name.toLowerCase())}-áru. Készíts valamit!</p>`}
      <h4>Bolt típusa</h4><div class="grow"><select id="gType">${typeOpts}</select><button type="button" id="gTypeBtn">Átállítom</button></div>
      <h4>Bérlet hosszabbítása</h4><div class="grow"><button type="button" data-rent="1">+1 nap (${moneyText(SHOP_RENT)})</button><button type="button" data-rent="3">+3 nap (${moneyText(SHOP_RENT * 3)})</button><button type="button" data-rent="7">+7 nap (${moneyText(SHOP_RENT * 7)})</button></div>`;
  } else if (tab === "kassza") {
    html += `<div class="gresult"><div class="gstars">${money(sh.cash)}</div><p>Eddig eladva: ${sh.sold_total} db</p><button type="button" id="gCollect" class="gbig">Kiveszem a kasszából</button></div>`;
  } else if (tab === "naplo") {
    const evs = [...r.events].reverse();
    html += evs.map(e => `<div class="glog">${new Date(e.at).toLocaleTimeString("hu-HU", { hour: "2-digit", minute: "2-digit" })} · egy vevő ${kindText[e.kind] || e.kind}: ${icon(e.item, 18)} ${esc(ITEMS[e.item]?.name || e.item)}${e.price ? ` (${money(e.price)})` : ""}</div>`).join("") || '<p class="gmuted">Még nem járt itt vevő.</p>';
  } else {
    const hp = S.helper, hired = hp && new Date(hp.hired_until) > new Date();
    if (!hired) html += `<p>Egy segéd fele olyan ügyes, mint te, és a szinted feléig tud dolgozni. A megadott sort lekészíti a táskádban lévő hozzávalókból, akkor is, ha nem vagy itt.</p>
      <div class="grow"><button type="button" data-hire="1">1 nap (${moneyText(HELPER_WAGE)})</button><button type="button" data-hire="3">3 nap (${moneyText(HELPER_WAGE * 3)})</button><button type="button" data-hire="7">7 nap (${moneyText(HELPER_WAGE * 7)})</button></div>`;
    else {
      const hl = sk => Math.max(1, Math.floor((S.skills?.[sk]?.lvl || 1) / 2));
      const allowed = Object.keys(RECIPES).filter(id => RECIPES[id].lvl <= hl(skillOf(id)));
      html += `<div class="grow"><img class="gface" src="${A}portraits/seged-${segedId(hp.name)}-alap.webp?h=${Math.floor(Date.now() / 3.6e6)}&p=${PORTRAIT_V}" data-fb="/assets/game/faces/${hp.sprite}.png" alt=""><div class="gname">${esc(hp.name)}<small>Még ${Math.round((new Date(hp.hired_until) - Date.now()) / 3600e3)} óráig dolgozik · ${hp.busy_recipe ? `épp: ${esc(ITEMS[hp.busy_recipe].name)}` : "ráér"}</small>
        <small>Szintje: ${Object.entries(SKILLS).map(([k, v]) => `${v.icon} ${hl(k)}`).join(" ")}</small></div></div>
        <h4>Munkasor</h4>${(hp.queue || []).map(q => `<div class="glog">${icon(q.recipe, 18)} ${esc(ITEMS[q.recipe].name)} × ${q.count}</div>`).join("") || '<p class="gmuted">Üres a sor.</p>'}
        <div class="grow"><select id="gHRecipe">${allowed.map(id => `<option value="${id}">${esc(RECIPES[id].title || ITEMS[id].name)}</option>`).join("")}</select>
        <input type="number" id="gHCount" class="gnum" min="1" max="50" value="3"><button type="button" id="gHAdd">Sorba</button><button type="button" class="ghost" id="gHClear">Sor törlése</button></div>
        <p class="gmuted">Eddig készített: ${Object.entries(hp.made || {}).map(([k, v]) => `${esc(ITEMS[k]?.name || k)} ${v}`).join(", ") || "még semmit"}</p>
        <label class="gcheck"><input type="checkbox" id="gHShelf" ${hp.autoshelf !== false ? "checked" : ""}> A kész árut ${esc(hp.name)} egyből a polcra teszi (ajánlott áron) — így rögtön eladható</label>
        <div class="grow"><button type="button" data-hire="1">+1 nap (${moneyText(HELPER_WAGE)})</button><button type="button" data-hire="7">+7 nap (${moneyText(HELPER_WAGE * 7)})</button></div>`;
    }
  }
  const body = panel("🏪 Saját bolt", html);
  body.querySelectorAll("img.gface[data-fb]").forEach(img => img.addEventListener("error", () => { if (img.dataset.fb) { img.src = img.dataset.fb; img.dataset.fb = ""; img.classList.add("pixel"); } }));
  const go = async (path, data, msgOk) => { try { const j = await api(path, data); if (j.msg || msgOk) toast(j.msg || msgOk); openShopManager(tab); } catch (e) { toast(e.message, true); } };
  body.onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.tab) return openShopManager(b.dataset.tab);
    if (b.dataset.stockx) {
      const [item, q, max] = b.dataset.stockx.split("|"), inp = body.querySelector(`input[data-stq="${item}|${q}"]`);
      return go("shop/stock", { item, q: +q, qty: Math.max(1, Math.min(+max, Math.floor(+(inp?.value || 1)) || 1)) }, "Kirakva a polcra");
    }
    if (b.dataset.unstock) { const [item, q] = b.dataset.unstock.split("|"); return go("shop/unstock", { item, q: +q }, "Visszakerült a táskába"); }
    if (b.dataset.rent) return go("shop/rent", { days: +b.dataset.rent });
    if (b.dataset.hire) return go("helper/hire", { days: +b.dataset.hire });
    if (b.id === "gCollect") return go("shop/collect", {});
    if (b.id === "gTypeBtn") { if (confirm("A polcon lévő áru visszakerül a táskádba. Átállítod?")) go("shop/type", { type: $("gType").value }); return; }
    if (b.id === "gHAdd") return go("helper/queue", { recipe: $("gHRecipe").value, count: +$("gHCount").value }, "Sorba téve");
    if (b.id === "gHClear") return go("helper/clear", {}, "A sor üres");
  };
  body.querySelector("#gHShelf")?.addEventListener("change", e => go("helper/autoshelf", { on: e.target.checked }));
  body.querySelectorAll("input[data-price]").forEach(inp => inp.addEventListener("change", () => { const [item, q] = inp.dataset.price.split("|"); go("shop/price", { item, q: +q, price: +inp.value }, "Ár módosítva"); }));
}

/* ── Saját ház berendezése: bútor kiválasztása → koppintás a padlóra (a town.js kezeli) ── */
let placeHandler = null;
export const setPlaceHandler = fn => { placeHandler = fn; };
export async function openHomeEditor() {
  await loadState(); if (!S) return;
  const have = S.items.filter(x => FURNITURE[x.item]);
  const placed = S.home || [];
  const body = panel("🛋️ Berendezés", `<p class="gmuted">Válassz egy bútort, aztán koppints oda a padlón, ahová tenni szeretnéd. Bútort az Asztalosműhelyben készíthetsz.</p>
    <h4>A táskádban</h4><div class="ggrid">${have.map(x => `<button type="button" class="gitem gpick" data-place="${x.item}">${icon(x.item)}<span class="n">${x.qty}</span><small>${esc(ITEMS[x.item].name)}</small></button>`).join("") || '<p class="gmuted">Nincs nálad bútor.</p>'}</div>
    <h4>A házban</h4>${placed.map(p => `<div class="grow">${icon(p.item)}<div class="gname">${esc(ITEMS[p.item]?.name || p.item)}</div><button type="button" data-remove="${p.id}">Felszedem</button></div>`).join("") || '<p class="gmuted">Még üres a ház.</p>'}`);
  body.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.place) { closePanel(); placeHandler?.(b.dataset.place); toast(`Koppints oda, ahová a(z) ${ITEMS[b.dataset.place].name} kerüljön!`); }
    if (b.dataset.remove) { try { await api("home/remove", { id: +b.dataset.remove }); openHomeEditor(); } catch (er) { toast(er.message, true); } }
  };
}
export async function placeFurniture(item, x, y) {
  try { await api("home/place", { item, x, y }); toast("A helyére került!"); return true; } catch (e) { toast(e.message, true); return false; }
}

/* ── Padli: szabad kérdés (a szerver a játék kalauza alapján válaszol) ── */
const askHist = [];
export function openAsk() {
  const body = panel("💬 Kérdezd Padlit!", `<div class="gask-log" id="gAskLog"></div>
    <form class="gask" id="gAskForm"><input type="text" id="gAskQ" maxlength="300" placeholder="pl. Hol tudok gyógyitalt főzni?" autocomplete="off"><button type="submit">Kérdezem</button></form>
    <div class="gask-tips">${["Mivel kezdjek?", "Hogyan keressek pénzt?", "Hol veszek kardot?", "Mire jó a tanya?", "Hogyan gyógyulok meg?"].map(t => `<button type="button" data-tip="${esc(t)}">${esc(t)}</button>`).join("")}</div>`);
  const logEl = body.querySelector("#gAskLog"), form = body.querySelector("#gAskForm"), inp = body.querySelector("#gAskQ");
  const draw = () => {
    logEl.innerHTML = (askHist.length ? askHist : [{ who: "padli", text: "Kérdezz bátran bármit a városról, a szakmákról, a harcról — segítek! 😊" }])
      .map(h => `<div class="gask-msg ${h.who}">${h.who === "padli" ? "<b>Padli:</b> " : ""}${esc(h.text).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>")}</div>`).join("");
    logEl.scrollTop = logEl.scrollHeight;
  };
  const send = async q => {
    q = String(q || "").trim(); if (!q || form.dataset.busy) return;
    form.dataset.busy = "1"; inp.value = "";
    askHist.push({ who: "me", text: q }); askHist.push({ who: "padli", text: "…" }); draw();
    try {
      const r = await fetch("/api/game/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q, history: askHist.slice(0, -2).slice(-6) }) });
      const j = await r.json().catch(() => ({}));
      askHist[askHist.length - 1].text = r.ok ? j.answer : (j.error || "Hiba történt.");
    } catch { askHist[askHist.length - 1].text = "Nem értem el a szervert… próbáld újra!"; }
    while (askHist.length > 20) askHist.shift();
    delete form.dataset.busy; draw(); inp.focus?.();
  };
  form.onsubmit = e => { e.preventDefault(); send(inp.value); };
  body.querySelectorAll("[data-tip]").forEach(b => b.addEventListener("click", () => send(b.dataset.tip)));
  draw(); setTimeout(() => inp.focus?.(), 50);
}

/* ── A Rejtélyes kalandor vadászatai ── */
export async function openHunts() {
  await loadState(); if (!S) return;
  const st = id => S.quests?.[id]?.stage || 0;
  const rw = R => `${money(R.coins)} · ${R.xp} harci XP${Object.entries(R.items || {}).map(([k, n]) => ` · ${n}× ${esc(ITEMS[k]?.name || k)}`).join("")}`;
  const tier1Done = HUNTS.filter(h => (h.tier || 1) === 1).every(h => st(h.id) >= 3);
  const rows = HUNTS.map((h, i) => {
    const s = st(h.id), t2first = h.tier === 2 && HUNTS[i - 1]?.tier !== 2;
    const open = i === 0 || (t2first ? tier1Done : st(HUNTS[i - 1].id) >= 3);
    const head = t2first ? `<h4>💀💀 2. szintű vadászatok — Mélykazamata 2. szint</h4>` : i === 0 ? `<h4>💀 1. szintű vadászatok — Mélykazamata 1. szint</h4>` : "";
    if (!open) return head + `<div class="merc locked"><div class="gname"><b>🔒 ???</b><small>${t2first ? "Akkor nyílik, ha az összes 1. szintű vadászatot teljesítetted." : "Előbb intézd el az előzőt."}</small></div></div>`;
    const status = s === 3 ? `<small class="okc">✅ Teljesítve</small>`
      : s === 2 ? `<div class="gbtns" style="justify-content:flex-start"><button type="button" data-hreport="${h.id}">🏆 Jelentem: legyőztem!</button></div>`
      : s === 1 ? `<small>⏳ Folyamatban — Mélykazamata ${parseInt((h.map || "melyseg1").slice(7))}. szint, egy zsákutcában.</small><div class="gbtns" style="justify-content:flex-start"><button type="button" class="ghost" data-huntmap="${h.map || "melyseg1"}">🗺️ Mutasd a térképen</button></div>`
      : `<div class="gbtns" style="justify-content:flex-start"><button type="button" data-haccept="${h.id}">Elvállalom</button></div>`;
    return head + `<div class="merc ${s === 3 ? "hired" : ""}"><div class="gname"><b>💀 ${esc(h.name)}</b> <small>${esc(ENEMIES[h.foe].name)} · ajánlott ${h.rec}. szint · ${ELEMENTS[ENEMIES[h.foe].el]?.emoji || ""}</small>
      <small>${esc(h.story)}</small>${ENEMIES[h.foe].abil ? `<small class="gabil">⚡ Képességei: ${esc(ENEMIES[h.foe].abil)}</small>` : ""}<small class="gstages">Jutalom: ${rw(h.reward)}</small>${status}</div></div>`;
  }).join("");
  const body = panel("💀 A kalandor vadászatai", `<p class="gmuted">„A kazamata első szintjén vannak, akiknek nem kéne ott lenniük. Mindegyik egy eldugott zsákutcában lapul — megjelölöm neked a térképen.”</p>${rows}`);
  body.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    try {
      if (b.dataset.haccept) toast((await api("quest/hunt/accept", { id: b.dataset.haccept })).msg);
      if (b.dataset.hreport) toast((await api("quest/hunt/report", { id: b.dataset.hreport })).msg);
      if (b.dataset.huntmap) return mapHandler?.(b.dataset.huntmap);
      openHunts();
    } catch (er) { toast(er.message, true); }
  };
}

/* ── Napló: minden, amivel már találkoztál; a többi „???” ── */
const BOSS_FLOOR = {};
const mobWhere = kind => {
  const out = [];
  for (const [map, list] of Object.entries(MOBS)) {
    const n = parseInt(map.slice(7));
    if (list.some(m => m.pack.includes(kind))) out.push(list.some(m => m.boss && m.pack[0] === kind) ? `Mélykazamata ${n}. szint (főellenség)` : `Mélykazamata ${n}. szint`);
  }
  const h = HUNTS.find(x => x.pack.includes(kind)); if (h && !out.length) out.push(`a Rejtélyes kalandor vadászata: Mélykazamata 1. szint, egy zsákutca`);
  if (kind === "fenevad") out.push("a keleti erdő szélén, a titkos küldetés során");
  return out;
};
const mobPic = (e, size = 48) => {
  const k = e.boss ? size / e.boss.size : size / 16, bg = e.boss ? `${e.boss.frames * e.boss.size * k}px ${(e.boss.h || e.boss.size) * k}px` : `${64 * k}px ${64 * k}px`;
  return `<span class="gjpic" style="width:${size}px;height:${size}px;background:url('${A}mobs/${e.boss ? e.boss.file : e.sheet}') 0 0 / ${bg} no-repeat"></span>`;
};
let journalCache = null;
/* a szereplő festett portréja (ha van), különben a pixeles arca */
const npcSprite = id => Object.values(GMAPS).flatMap(m => m.npcs || []).find(n => n.id === id)?.sprite || "Villager";
const npcFace = (id, big = false) => `<img class="gjface ${big ? "big" : ""}" src="${A}portraits/${id}-alap.webp?h=${Math.floor(Date.now() / 3.6e6)}&p=${PORTRAIT_V}" data-fb="${A}faces/${npcSprite(id)}.png" alt="">`;
export async function openJournal(tab = "item", sel = null) {
  try { journalCache = await api("journal"); } catch (e) { return toast(e.message, true); }
  const J = journalCache, has = (k, id) => J[k].includes(id);
  const lists = {
    item: Object.keys(ITEMS).sort((a, b) => ITEMS[a].name.localeCompare(ITEMS[b].name, "hu")),
    mob: Object.keys(ENEMIES).sort((a, b) => (ENEMIES[a].lvl - ENEMIES[b].lvl) || a.localeCompare(b)),
    place: Object.keys(PLACE_INFO),
    npc: Object.keys(NPC_INFO),
    view: Object.keys(VIEW_INFO),
    event: Object.keys(ACH_INFO),
  };
  const TABS = { item: "🎒 Tárgyak", mob: "👹 Szörnyek", place: "🗺️ Helyek", npc: "🧑 Szereplők", view: "🖼️ Látképek", event: "🏅 Kalandok" };
  const tabs = `<div class="gtabs">${Object.entries(TABS).map(([k, l]) => `<button type="button" data-jtab="${k}" class="${k === tab ? "on" : ""}">${l} <small>${lists[k].filter(id => has(k, id)).length}/${lists[k].length}</small></button>`).join("")}</div>`;
  const tile = id => {
    const known = has(tab, id);
    if (!known) return tab === "event" ? `<button type="button" class="gjt unknown" disabled title="${esc(ACH_INFO[id].hint)}"><span class="gjq">${ACH_INFO[id].legend ? "🌟" : "❓"}</span><small>${esc(ACH_INFO[id].hint)}</small></button>`
      : `<button type="button" class="gjt unknown" disabled><span class="gjq">❓</span><small>???</small></button>`;
    const pic = tab === "item" ? icon(id, 32) : tab === "mob" ? mobPic(ENEMIES[id], 32) : tab === "place" ? `<span class="gjq">${PLACE_INFO[id].icon}</span>` : tab === "view" ? `<img class="gjview" src="${A}views/${id}-kis.v${VIEW_V}.webp" alt="">` : tab === "event" ? `<span class="gjq">${ACH_INFO[id].icon}</span>` : npcFace(id);
    const name = tab === "item" ? ITEMS[id].name : tab === "mob" ? ENEMIES[id].name : tab === "place" ? PLACE_INFO[id].name : tab === "view" ? VIEW_INFO[id].name : tab === "event" ? ACH_INFO[id].name : NPC_INFO[id].name;
    return `<button type="button" class="gjt ${sel === id ? "on" : ""}" data-jsel="${id}">${pic}<small>${esc(name)}</small></button>`;
  };
  let detail = tab === "event" ? `<p class="gmuted">Egyszeri, emlékezetes találkozások a Nagy vadonban — ha megtörtént, itt marad, és nálad soha többé nem ismétlődik. ${lists.event.filter(id => has("event", id)).length}/${lists.event.length} kaland. A 🌟 legendás: akár sok száz óra alatt is csak egyszer találkozhatsz vele.</p>`
    : tab === "view" ? `<p class="gmuted">A térkép kilátópontjain (🔭 Kilátó) festett látképeket fedezhetsz fel — itt bármikor visszanézheted őket. ${lists.view.filter(id => has("view", id)).length}/${lists.view.length} megvan.</p>`
    : `<p class="gmuted">Koppints egy felfedezett bejegyzésre. Amivel még nem találkoztál, az ❓ — fedezd fel!</p>`;
  if (sel && has(tab, sel)) {
    if (tab === "item") detail = `<div class="ginfo">${icon(sel, 40)}<div><b>${esc(ITEMS[sel].name)}</b>${itemInfo(sel).map(t => `<small>${esc(t)}</small>`).join("")}${howToGet(sel).map(t => `<small>${t}</small>`).join("")}</div></div>`;
    else if (tab === "mob") {
      const e = ENEMIES[sel], drops = Object.entries(e.drops || {}).map(([k, ch]) => `${esc(ITEMS[k]?.name || k)} (${Math.round(ch * 100)}%)`).join(", ");
      detail = `<div class="ginfo">${mobPic(e, 64)}<div><b>${esc(e.name)}</b> <small>${ELEMENTS[e.el]?.emoji || ""} ${esc(ELEMENTS[e.el]?.name || e.el)} · ${e.lvl}. szintű${e.boss ? " · 👹 főellenség" : e.hunt ? " · 💀 vadászat" : ""}</small>
        <small>❤️ ${e.hp} · ⚔️ ${e.atk} · 🔮 ${e.mag} · 🛡️ ${e.def} · 💨 ${e.spd} (alapértékek; a kazamatában erősebbek)</small>
        ${e.abil ? `<small class="gabil">⚡ ${esc(e.abil)}</small>` : ""}${e.status ? `<small>Találatkor: ${STATUS[e.status.id]?.emoji || ""} ${esc(STATUS[e.status.id]?.name || e.status.id)} (${Math.round(e.status.chance * 100)}%)</small>` : ""}
        <small>💰 ${e.xp} XP · ${e.gold} bronz${drops ? ` · zsákmány: ${drops}` : ""}</small>
        <small>📍 ${esc(mobWhere(sel).join("; ") || "ismeretlen helyen")}</small></div></div>`;
    } else if (tab === "event") detail = `<div class="gevent ${ACH_INFO[sel].legend ? "legend" : ""}"><div class="gevicon">${ACH_INFO[sel].icon}</div><div><b>🏅 ${esc(ACH_INFO[sel].name)}</b>${ACH_INFO[sel].legend ? ' <span class="gtag">✨ Legendás</span>' : ""}<p>${esc(ACH_INFO[sel].hint)}</p></div></div>
      <img class="gevpic" src="${A}events/${sel}.v${EVENT_IMG_V}.webp" alt="" data-hide-broken="1">`;
    else if (tab === "view") detail = `<div class="gviewbig"><img src="${A}views/${sel}.v${VIEW_V}.webp" alt=""><b>${esc(VIEW_INFO[sel].name)}</b><small>${esc(VIEW_INFO[sel].desc)} · 📍 ${esc(({ town: "Townia", tanya: "Gyuri tanyája", vadon: "Nagy vadon" }[VIEW_INFO[sel].map] || (VIEW_INFO[sel].map.startsWith("melyseg") ? `Mélykazamata, ${VIEW_INFO[sel].map.slice(7)}. szint` : "")))}</small></div>`;
    else if (tab === "place") detail = `<div class="ginfo"><span class="gjq big">${PLACE_INFO[sel].icon}</span><div><b>${esc(PLACE_INFO[sel].name)}</b><small>${esc(PLACE_INFO[sel].desc)}</small></div></div>`;
    else detail = `<div class="ginfo">${npcFace(sel, true)}<div><b>${esc(NPC_INFO[sel].name)}</b><small>${esc(NPC_INFO[sel].desc)}</small><small>📍 ${esc(PLACE_INFO[NPC_INFO[sel].where]?.name || "")}</small></div></div>`;
  }
  const body = panel("📖 Napló", `${tabs}${detail}<div class="gjgrid">${lists[tab].map(tile).join("")}</div>`);
  body.querySelectorAll("img[data-hide-broken]").forEach(img => img.addEventListener("error", () => img.remove()));
  body.querySelectorAll("img.gjface[data-fb]").forEach(img => img.addEventListener("error", () => { if (img.dataset.fb) { img.src = img.dataset.fb; img.dataset.fb = ""; img.classList.add("pixel"); } }));
  body.onclick = e => {
    const t = e.target.closest("[data-jtab]"); if (t) return openJournal(t.dataset.jtab);
    const b = e.target.closest("[data-jsel]"); if (b) return openJournal(tab, b.dataset.jsel === sel ? null : b.dataset.jsel);
  };
}

/* ── Társak: állapot, értékek, képességek; ital nekik harcon kívül ── */
export async function openParty() {
  let r;
  try { r = await api("party"); } catch (e) { return toast(e.message, true); }
  await loadState();
  const pots = Object.keys(BATTLE_ITEMS).filter(id => !ITEMS[id]?.food && (BATTLE_ITEMS[id].heal || BATTLE_ITEMS[id].mana) && have(id) > 0);
  const vbar = (v, max, cls) => `<div class="gxp ${cls}"><span style="width:${Math.round(v / Math.max(1, max) * 100)}%"></span></div>`;
  const hv = `?h=${Math.floor(Date.now() / 3.6e6)}`;
  const card = (f, mine) => `<div class="merc ${mine ? "hired" : ""}">
    ${mine ? (S.avatar?.file ? `<img class="merc-art" src="${A}${S.avatar.file}" alt="">` : "") : `<img class="merc-art" src="${A}portraits/merc-${f.id}-alap.webp${hv}" data-fb="${A}chars/merc-${f.id}.png" alt="">`}
    <div class="gname"><b>${mine ? `${esc(r.me_name || "Te")} (te)` : `🤝 ${esc(f.name)}`}</b> <small>${esc(RACE_NAME[f.race] || "")} ${esc(CLS_NAME[f.cls] || f.cls)} · ${r.level}. szint</small>
      <small>❤️ ${f.hp}/${f.maxhp ?? f.stats.hp}</small>${vbar(f.hp, f.maxhp ?? f.stats.hp, "hp")}<small>🔷 ${f.mp}/${f.maxmp ?? f.stats.mp}</small>${vbar(f.mp, f.maxmp ?? f.stats.mp, "mp")}
      <small>⚔️ ${f.stats.atk} · 🔮 ${f.stats.mag} · 🛡️ ${f.stats.def} · 💨 ${f.stats.spd}</small>
      ${f.skills ? `<small class="gstages">${f.skills.map(id => esc(CSKILLS[id]?.name || id)).join(" · ")}</small>` : ""}
      ${f.until ? `<small>📜 A szerződése még ${Math.max(0, Math.round((new Date(f.until) - Date.now()) / 3600e3))} óráig tart</small>` : ""}
      <div class="gbtns" style="justify-content:flex-start">${pots.map(id => `<button type="button" data-pot="${mine ? "me" : f.id}|${id}">${BATTLE_ITEMS[id].heal ? "❤️" : "🔷"} ${esc(ITEMS[id].name)} (${have(id)})</button>`).join("") || `<small class="gmuted">Nincs nálad gyógy- vagy manaital.</small>`}</div></div></div>`;
  const body = panel("🤝 Társaim", `<p class="gmuted">A társak a te harci szinteden harcolnak; az életerejük és a manájuk a harcok között lassan visszatöltődik (percenként 3%). Itt italt is adhatsz nekik. Társat a Céhházban bérelhetsz.</p>
    ${card(r.me, true)}${r.mercs.map(m => card(m, false)).join("") || '<p class="gmuted">Most nincs felbérelt társad. A Céhházban, a Toborzóban találsz!</p>'}`);
  body.querySelectorAll("img.merc-art[data-fb]").forEach(img => img.addEventListener("error", () => { if (img.dataset.fb) { img.src = img.dataset.fb; img.dataset.fb = ""; img.classList.add("pixel"); } }));
  body.onclick = async e => {
    const b = e.target.closest("button[data-pot]"); if (!b) return;
    const [who, item] = b.dataset.pot.split("|");
    try { const j = who === "me" ? await api("use", { item }) : await api("party/use", { merc: who, item }); toast(j.msg); openParty(); } catch (er) { toast(er.message, true); }
  };
}

/* ── Kovács: javítás és fejlesztés ── */
export async function openForge() {
  await loadState(); if (!S) return;
  const gear = S.items.filter(r => DURABILITY[r.item]).sort((a, b) => a.item.localeCompare(b.item) || b.q - a.q);
  const need = obj => Object.entries(obj).map(([it, n]) => `<span class="${have(it) >= n ? "" : "miss"}">${icon(it, 16)} ${n}× ${esc(ITEMS[it].name)} (${have(it)})</span>`).join(" ");
  const rows = gear.map(r => {
    const md = maxDur(r.item, r.q), wr = (S.gear || []).find(g => g.item === r.item && g.q === r.q)?.wear || 0, rc = repairCost(r.item, wr, r.q), U = UPGRADE[r.q];
    const nq = r.q + 1;
    return `<div class="merc"><div class="gname"><b>${icon(r.item, 22)} ${iname(r.item, r.q)} ${stars(r.q)}</b> <small>× ${r.qty}</small>
      <small>🛠️ Tartósság: <b>${md - wr}/${md}</b></small><div class="gxp"><span style="width:${Math.round((md - wr) / md * 100)}%"></span></div>
      ${rc ? `<small>Javítás: ${need({ [rc.mat]: rc.n })} + ${money(rc.fee)}</small>` : `<small class="okc">✅ Ép</small>`}
      ${U && r.q < MAX_Q ? `<small>Fejlesztés → ${stars(nq)}: ${need(U.in)} + ${money(U.fee)} · tartósság ${maxDur(r.item, nq)}</small>` : r.q >= MAX_Q ? `<small>✨ A legerősebb fokozat.</small>` : ""}
      <div class="gbtns" style="justify-content:flex-start">${rc ? `<button type="button" data-repair="${r.item}|${r.q}">🔧 Megjavíttatom</button>` : ""}${U && r.q < MAX_Q ? `<button type="button" data-up="${r.item}|${r.q}" ${rc ? "disabled title='Előbb javíttasd meg'" : ""}>✨ Fejlesztem</button>` : ""}</div></div></div>`;
  }).join("");
  const body = panel("⚒️ Javítás és fejlesztés", `<p class="gmuted">A fegyverek, a pajzs és a szerszámok használattal kopnak (harconként, munkánként 1 pont). Ha a tartósság elfogy, a darab végleg eltörik — addig hozd ide! A fejlesztéshez Erősítőkő kell (kőfejtő, kazamata 4. szinttől), a ★★★ fölé ametiszt és rubin is. Nálad: ${money(S.coins)}</p>
    ${rows || '<p class="gmuted">Nincs nálad se fegyver, se szerszám.</p>'}`);
  body.onclick = async e => {
    const b = e.target.closest("button"); if (!b || b.disabled) return;
    try {
      if (b.dataset.repair) { const [item, q] = b.dataset.repair.split("|"); toast((await api("forge/repair", { item, q: +q })).msg); }
      if (b.dataset.up) { const [item, q] = b.dataset.up.split("|"); if (!confirm("Biztosan fejleszted? Az anyagok elfogynak.")) return; toast((await api("forge/upgrade", { item, q: +q })).msg); }
      openForge();
    } catch (er) { toast(er.message, true); }
  };
}

/* ── Lakhatás: ház vásárlása, fogadói szoba, alvás ── */
async function buyHome() {
  await loadState(); if (!S) return;
  if (S.homeBought) return toast("Már a tiéd a lakás a Lakóházban. 🏠");
  if (!confirm(`Megveszed a lakást ${moneyText(HOME_PRICE)}-ért? (Nálad: ${moneyText(S.coins)})`)) return;
  try { const j = await api("home/buy", {}); toast(j.msg); } catch (e) { toast(e.message, true); }
}
async function rentRoom() {
  try { const j = await api("inn/room", {}); toast(j.msg); } catch (e) { toast(e.message, true); }
}
function sleepFx() {
  const d = document.createElement("div"); d.className = "gsleep"; d.innerHTML = "<span>💤</span>";
  document.body.appendChild(d); setTimeout(() => d.remove(), 2600);
}
async function doSleep() {
  try { const j = await api("sleep", {}); sleepFx(); setTimeout(() => toast(j.msg), 1400); } catch (e) { toast(e.message, true); }
}

/* ── Bérföld (Gyuri gazda): bérlés, vetés, aratás, béres, víztorony ── */
const cropLeft = b => (new Date(b.planted_at).getTime() + b.grow_min * 60e3 - Date.now()) / 60e3;
export const farmState = () => S?.farm || null;
async function plotAction(i) {
  await loadState(); if (!S) return;
  const f = S.farm;
  if (!f || new Date(f.rented_until) < new Date()) return openFarm();
  if (i >= f.plots) return toast(`Ez az ágyás még nem a tiéd: ${f.plots} ágyásod van, a Gazdálkodás szintjével több jár.`, true);
  const b = f.beds.find(x => x.bed === i);
  if (!b) return openPlant(i);
  const left = cropLeft(b);
  if (left > 0) return openBed(i, b);
  try { const j = await api("farm/harvest", { bed: i }); toast(j.msg); } catch (e) { toast(e.message, true); }
}
/* növő ágyás: mennyi van még hátra, vagy kigyomlálás (hogy mást vess a helyére) */
function openBed(i, b) {
  const left = cropLeft(b), pct = Math.max(0, Math.min(100, 100 - left / b.grow_min * 100));
  const body = panel(`🌱 ${i + 1}. ágyás`, `<div class="grow">${icon(b.crop)}<div class="gname"><b>${esc(ITEMS[b.crop].name)}</b><small>Még ${Math.ceil(left)} perc, és beérik.</small>
      <div class="gxp"><span style="width:${pct}%"></span></div></div></div>
    <p class="gmuted">Ha mást szeretnél ide, kigyomlálhatod — a vetés elvész, a vetőmag árát nem kapod vissza.</p>
    <div class="gbtns"><button type="button" class="ghost" id="gBedBack">← Vissza</button><button type="button" id="gBedClear">🗑️ Kigyomlálom, mást vetek</button></div>`);
  body.querySelector("#gBedBack").onclick = () => closePanel();
  body.querySelector("#gBedClear").onclick = async () => {
    if (!confirm(`Biztosan kigyomlálod? (${ITEMS[b.crop].name}, ${Math.ceil(left)} perc lett volna még)`)) return;
    try { const j = await api("farm/clear", { bed: i }); toast(j.msg); openPlant(i); } catch (er) { toast(er.message, true); }
  };
}
/* 12-06: a locsolókanna és a kapa a szakmai szettből számít */
const farmTools = () => { const c = toolOf(S?.equip, "locsolo"), h = toolOf(S?.equip, "kapa"); return { can: c ? TOOL_FX.grow[c.tier] : 0, hoe: h ? TOOL_FX.yield[h.tier] : 0 }; };
function cropList(L) {
  return Object.entries(CROPS).map(([id, c]) => {
    const lock = c.lvl > L, ft = farmTools(), gear = { can: ft.can, tower: !!S.farm?.tower };
    return `<div class="grow ${lock ? "locked" : ""}">${icon(id)}<div class="gname">${esc(ITEMS[id].name)}<small>${Math.round(cropMinutes(id, gear))} perc · termés: ${cropYield(id, L, ft.hoe)} db/ágyás · vetőmag: ${money(c.seed)}</small></div>
      ${lock ? `<span class="gprice">🔒 ${c.lvl}. szint</span>` : `<button type="button" data-crop="${id}">Elvetem</button>`}</div>`;
  }).join("");
}
async function openPlant(i) {
  await loadState();
  const L = S.skills?.farm?.lvl || 1, f = S.farm;
  const empty = f ? f.plots - f.beds.filter(x => x.bed < f.plots).length : 1;
  const body = panel(`🌱 Vetés — ${i + 1}. ágyástól`, `<p class="gmuted">Mit vetsz, és hány ágyásba? A vetőmagot Gyuri adja, az árát ágyásonként levonja. ${farmTools().can ? `💧 A felszerelt locsolókannád ${Math.round(farmTools().can * 100)}%-kal gyorsítja a növekedést.` : "Tipp: egy felszerelt locsolókanna (Profil → Felszerelés → Szakmai) 20%-kal gyorsít."} ${farmTools().hoe ? `⛏️ A kapád +${farmTools().hoe} termést ad.` : ""}</p>
    <div class="grow"><div class="gname"><b>Hány helyet foglaljon?</b><small>Üres ágyásod: ${empty} (a ${i + 1}.-től kezdve tölti fel)</small></div>
      <input type="number" id="gPlantN" class="gnum" min="1" max="${Math.max(1, empty)}" value="1"><button type="button" data-n="${Math.max(1, empty)}">Mind (${Math.max(1, empty)})</button></div>
    ${cropList(L)}`);
  body.onclick = async e => {
    const nb = e.target.closest("button[data-n]"); if (nb) { body.querySelector("#gPlantN").value = nb.dataset.n; return; }
    const b = e.target.closest("button[data-crop]"); if (!b) return;
    const count = Math.max(1, Math.min(empty, +body.querySelector("#gPlantN").value || 1));
    try { const j = await api("farm/plant", { bed: i, crop: b.dataset.crop, count }); toast(j.msg); closePanel(); } catch (er) { toast(er.message, true); }
  };
}
export async function openFarm() {
  await loadState(); if (!S) return;
  const f = S.farm, L = S.skills?.farm?.lvl || 1, live = f && new Date(f.rented_until) > new Date();
  const rentBtns = [1, 3, 7].map(d => `<button type="button" data-rent="${d}">${d} nap (${moneyText(FARM_RENT * farmBeds(L) * d)})</button>`).join("");   // 12-06 (g): ágyásonként
  if (!live) {
    const body = panel("🧑‍🌾 Bérföld", `<p>${f ? "Lejárt a bérleted. " : ""}„Van itt egy szép darab föld a sövényen belül, kiadom neked! Te veted, amit akarsz, a termés a tiéd. Vetőmagot tőlem kapsz, olcsón.”</p>
      <p class="gmuted">Most ${farmBeds(L)} ágyás járna neked (a Gazdálkodás szintjével több, legfeljebb ${FARM_BEDS.length}); a bérleti díj ágyásonként napi ${moneyText(FARM_RENT)}. ${FARM_WORKER_LVL}. szinttől bérest is fogadhatsz, aki magától arat és újravet, akkor is, ha nem vagy itt.</p>
      <div class="gbtns">${rentBtns}</div><p class="gmuted">Nálad: ${money(S.coins)}</p>`);
    body.onclick = async e => { const b = e.target.closest("button[data-rent]"); if (!b) return; try { const j = await api("farm/rent", { days: +b.dataset.rent }); toast(j.msg); openFarm(); } catch (er) { toast(er.message, true); } };
    return;
  }
  const hours = Math.max(0, Math.round((new Date(f.rented_until) - Date.now()) / 3.6e6));
  const worker = f.worker_until && new Date(f.worker_until) > new Date();
  const cells = FARM_BEDS.map((_, i) => {
    if (i >= f.plots) return `<div class="gbed locked">🔒</div>`;
    const b = f.beds.find(x => x.bed === i);
    if (!b) return `<div class="gbed empty gclick" data-bed="${i}">${i + 1}.<small>üres</small></div>`;
    const left = cropLeft(b), pct = Math.max(0, Math.min(100, 100 - left / b.grow_min * 100));
    return `<div class="gbed gclick ${left <= 0 ? "ripe" : ""}" data-bed="${i}">${icon(b.crop, 24)}<small>${left <= 0 ? "✅ érett" : `${Math.ceil(left)} p`}</small><i style="width:${pct}%"></i></div>`;
  }).join("");
  const ripe = f.beds.filter(b => cropLeft(b) <= 0).length, empty = f.plots - f.beds.filter(b => b.bed < f.plots).length;
  const twr = FARM_TOWER, twNeed = Object.entries(twr.in).map(([it, n]) => `${icon(it, 16)} ${n}× ${esc(ITEMS[it].name)} (nálad: ${have(it)})`).join(", ");
  const body = panel("🧑‍🌾 Bérföld", `<p class="gmuted">Még ${hours >= 24 ? `${Math.floor(hours / 24)} nap ${hours % 24} óra` : `${hours} óra`} · ${f.plots}/${FARM_BEDS.length} ágyás · Gazdálkodás ${L}. szint${f.tower ? " · 💧 víztorony" : ""}${worker ? " · 👨‍🌾 béres dolgozik" : ""}</p>
    <div class="gbeds">${cells}</div>
    <div class="gbtns"><button type="button" id="gHarvestAll" ${ripe ? "" : "disabled"}>🧺 Mind learatom (${ripe})</button></div>
    <h4>🌱 Az üres ágyások bevetése (${empty})</h4>
    <div class="grow"><select id="gCropAll">${Object.entries(CROPS).filter(([, c]) => c.lvl <= L).map(([id, c]) => `<option value="${id}">${esc(ITEMS[id].name)} — ${Math.round(cropMinutes(id, { can: farmTools().can, tower: !!f.tower }))} perc, ${moneyText(c.seed)}/ágyás</option>`).join("")}</select>
      <button type="button" id="gPlantAll" ${empty ? "" : "disabled"}>Elvetem</button></div>
    <label class="gcheck"><input type="checkbox" id="gReplant" ${f.replant ? "checked" : ""}> Aratás után ugyanazt vetem újra (a vetőmag árát levonja)</label>
    <h4>👨‍🌾 Béres</h4>${L < FARM_WORKER_LVL ? `<p class="gmuted">${FARM_WORKER_LVL}. szintű Gazdálkodástól fogadhatsz bérest: magától arat és újravet, akkor is, ha nem vagy itt (a termés a táskádba kerül, a tapasztalat fele jár).</p>`
      : `<p class="gmuted">${worker ? `Feri még ${Math.round((new Date(f.worker_until) - Date.now()) / 3.6e6)} óráig dolgozik neked: amit beérik, learatja és újraveti.` : "Feri, a béres magától arat és újravet, akkor is, ha nem vagy itt."} Ő lassabban gondozza: amit ő vet újra, 2,5-ször annyi idő alatt érik.</p>
        <div class="gbtns">${[1, 3, 7].map(d => `<button type="button" data-worker="${d}">${worker ? "+" : ""}${d} nap (${moneyText(FARM_WORKER_WAGE * farmBeds(L) * d)})</button>`).join("")}</div>`}
    <h4>💧 Víztorony</h4>${f.tower && f.tower_broken ? `<p class="miss">💥 Elromlott a víztorony — javításig nem gyorsít. Nézd meg a toronynál!</p>` : f.tower ? `<p class="gmuted">✅ Áll a víztornyod: minden 25%-kal gyorsabban nő. (Néha elromlik — akkor meg kell javítani.)</p>` : L < twr.lvl ? `<p class="gmuted">${twr.lvl}. szinttől építhetsz víztornyot: minden 25%-kal gyorsabban nő.</p>`
      : `<p class="gmuted">Ára: ${money(twr.fee)} + ${twNeed}</p><div class="gbtns"><button type="button" id="gTower">Megépíttetem</button></div>`}
    <h4>📒 Napló</h4>${(f.log || []).map(l => `<div class="glog">${hhmm(l.at)} · ${esc(l.text)}</div>`).join("") || '<p class="gmuted">Még üres.</p>'}
    <h4>Bérlet hosszabbítása</h4><div class="gbtns">${rentBtns}</div>`);
  const go = async (path, data) => { try { const j = await api(path, data); toast(j.msg); openFarm(); } catch (er) { toast(er.message, true); } };
  body.onclick = e => {
    const bed = e.target.closest("[data-bed]"); if (bed) return plotAction(+bed.dataset.bed);
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "gHarvestAll") return go("farm/harvest", { all: true });
    if (b.id === "gPlantAll") return go("farm/plant", { all: true, crop: $("gCropAll").value });
    if (b.id === "gTower") return go("farm/tower", {});
    if (b.dataset.worker) return go("farm/worker", { days: +b.dataset.worker });
    if (b.dataset.rent) return go("farm/rent", { days: +b.dataset.rent });
  };
  body.querySelector("#gReplant")?.addEventListener("change", e => go("farm/replant", { on: e.target.checked }));
}

/* Víztorony: külön ablak (építés, állapot) */
async function openTower() {
  await loadState(); if (!S) return;
  const f = S.farm, L = S.skills?.farm?.lvl || 1, live = f && new Date(f.rented_until) > new Date(), twr = FARM_TOWER;
  const need = Object.entries(twr.in).map(([it, n]) => `<div class="glog">${icon(it, 18)} ${n}× ${esc(ITEMS[it].name)} <small class="gmuted">(nálad: ${have(it)})</small></div>`).join("");
  let html = `<p>A víztoronyból csövön jut a víz a bérföldedre: ami ott nő, <b>25%-kal gyorsabban</b> érik.</p>`;
  if (f?.tower && f.tower_broken) {
    const R = f.towerRepair || { fee: 60, in: { vasrud: 2, deszka: 2 } };
    html += `<p class="miss">💥 Elromlott! A cső elrepedt, a tartály szivárog — amíg meg nem javítod, nem gyorsítja a növekedést.</p><h4>A javításhoz kell</h4>
      <div class="glog">💰 ${moneyText(R.fee)} <small class="gmuted">(nálad: ${moneyText(S.coins)})</small></div>${Object.entries(R.in).map(([it, n]) => `<div class="glog">${icon(it, 18)} ${n}× ${esc(ITEMS[it].name)} <small class="gmuted">(nálad: ${have(it)})</small></div>`).join("")}
      <div class="gbtns"><button type="button" id="gTowerFix">🔧 Megjavítom</button></div>`;
  } else if (f?.tower) html += `<p class="okc">✅ A te bérföldedet már ez a torony locsolja. Néha elromlik: ilyenkor meg kell javítani.</p>`;
  else if (!live) html += `<p class="gmuted">Előbb bérelj földet Gyuri gazdától (a sövénnyel körülvett bérföld bejáratánál vagy nála).</p>`;
  else if (L < twr.lvl) html += `<p class="gmuted">A bekötéshez ${twr.lvl}. szintű Gazdálkodás kell (most ${L}.).</p><h4>Kell majd hozzá</h4><div class="glog">💰 ${moneyText(twr.fee)}</div>${need}`;
  else html += `<h4>A bekötés ára</h4><div class="glog">💰 ${moneyText(twr.fee)} <small class="gmuted">(nálad: ${moneyText(S.coins)})</small></div>${need}<div class="gbtns"><button type="button" id="gTower">💧 Bekötöm a földemre</button></div>`;
  const body = panel("💧 Víztorony", html);
  body.onclick = async e => {
    const path = e.target.id === "gTower" ? "farm/tower" : e.target.id === "gTowerFix" ? "farm/tower/repair" : null; if (!path) return;
    try { const j = await api(path, {}); toast(j.msg); openTower(); } catch (er) { toast(er.message, true); }
  };
}

/* ── Titkos küldetés: a Holdfény-fenevad ── */
export async function openQuestFenevad() {
  await loadState(); if (!S) return;
  const st = S.quests?.fenevad?.stage || 0;
  const need = Object.entries(QUEST_FENEVAD.need).map(([it, [n, q]]) => `<div class="glog">${icon(it, 20)} ${n}× ${esc(ITEMS[it].name)} (legalább ${"★".repeat(q)}) — nálad: ${have(it, q)}</div>`).join("");
  const steps = [
    "Elvállalod a küldetést",
    "Hozz felszerelést a kalandornak",
    "Vadászd le a Holdfény-fenevadat a keleti erdő szélén (délkeleten, a fák között)",
    "Vidd hírét a kalandornak",
  ];
  let html = `<p class="gmuted">Titkos küldetés: a Holdfény-fenevad</p>${steps.map((t, i) => `<div class="glog">${i < st ? "✅" : i === st ? "👉" : "▫️"} ${t}</div>`).join("")}`;
  let btn = "";
  if (st === 0) btn = `<button type="button" data-q="accept">Elvállalom</button>`;
  else if (st === 1) { html += `<h4>A kalandor ezt kéri</h4>${need}`; btn = `<button type="button" data-q="deliver">Átadom a felszerelést</button>`; }
  else if (st === 2) html += `<p>🗝️ A titkos bolt jelszava: <b>„Holdfény”</b>. Az emeleten, a harmadik ajtó mögött.</p><p>A fenevad a keleti erdő szélén ólálkodik, délkeleten. Koppints rá, ha elég közel lopóztál — és készülj a harcra: árnyék-elemű, a fény sebzi a legjobban, és nincs előle menekvés. Vigyél gyógyitalt!</p>`;
  else if (st === 3) btn = `<button type="button" data-q="report">Jelentést teszek</button>`;
  else html += `<p>✨ Teljesítetted. A kalandor majd szól, ha újabb munkája lesz.</p>`;
  const body = panel("🗡️ Titkos küldetés", `${html}<div class="gbtns">${btn}</div>`);
  body.onclick = async e => {
    const b = e.target.closest("button[data-q]"); if (!b) return;
    try { const j = await api(`quest/fenevad/${b.dataset.q}`, {}); toast(j.msg); openQuestFenevad(); } catch (er) { toast(er.message, true); }
  };
}
/* ── Profil: kis portré, harci értékek, tulajdonságpontok és képességek erősítése ── */
const CLS_NAME = { harcos: "Harcos", magus: "Mágus", vadasz: "Vadász", gyogyito: "Gyógyító" };
const RACE_NAME = { ember: "Ember", tunde: "Tünde", felork: "Félork", rokanep: "Rókanép", demon: "Démon", felsarkany: "Félsárkány" };
/* Könyvtáros: visszatérés-tekercs megíratása */
export async function openScroll() {
  await loadState(); if (!S) return;
  const have = it => S.items.filter(r => r.item === it).reduce((a, r) => a + r.qty, 0);
  const can = n => S.coins >= SCROLL_RECIPE.fee * n && Object.entries(SCROLL_RECIPE.in).every(([it, k]) => have(it) >= k * n);
  const body = panel("📜 Visszatérés-tekercs", `<div class="grow">${icon(SCROLL_RECIPE.item)}<div class="gname">${esc(ITEMS[SCROLL_RECIPE.item].name)}
      <small>A kazamatában felolvasva (harcon kívül) azonnal a bejárat elé visz. Nálad: ${have(SCROLL_RECIPE.item)}</small></div></div>
    <h4>Kell hozzá darabonként</h4>
    ${Object.entries(SCROLL_RECIPE.in).map(([it, k]) => `<div class="glog">${icon(it, 18)} ${esc(ITEMS[it].name)} × ${k} <small class="gmuted">(nálad: ${have(it)})</small></div>`).join("")}
    <div class="glog">💰 Díj: ${moneyText(SCROLL_RECIPE.fee)}</div>
    <div class="gbtns">${[1, 3, 5].map(n => `<button type="button" data-n="${n}" ${can(n) ? "" : "disabled"}>Írd meg × ${n}</button>`).join("")}</div>`);
  body.onclick = async e => {
    const b = e.target.closest("button[data-n]"); if (!b) return;
    try { const j = await api("scroll/make", { n: +b.dataset.n }); toast(j.msg); openScroll(); } catch (err) { toast(err.message, true); }
  };
}
/* Küldetésnapló (K): minden felvett küldetés egy helyen */
const leftText = t => { const h = Math.max(0, Math.round((new Date(t) - Date.now()) / 3.6e6)); return h >= 24 ? `még ${Math.floor(h / 24)} nap ${h % 24} óra` : `még ${h} óra`; };
const bar = (a, b) => `<div class="gxp ql-bar"><span style="width:${Math.min(100, a / b * 100)}%"></span></div>`;
export async function openQuestLog() {
  let r;
  try { r = await api("questlog"); } catch (e) { return toast(e.message, true); }
  const FEN = { 1: "Vidd el a Rejtélyes kalandornak (Fogadó, emelet): " + Object.entries(QUEST_FENEVAD.need).map(([k, [n, q]]) => `${n} ${ITEMS[k]?.name || k}${q > 1 ? ` (legalább ${"★".repeat(q)})` : ""}`).join(", ") + ".",
                2: "Vadászd le a Holdfény-fenevadat a keleti erdő szélén!", 3: "Megvan a fenevad! Számolj be a Rejtélyes kalandornak a Fogadó emeletén." };
  const sec = [];
  // 12-06: Első lépések, napi és heti célok
  await loadState();
  const T = S?.tutorial, G = S?.goals;
  const rwTxt = rw => [rw.coins ? moneyText(rw.coins) : "", rw.xp ? `${rw.xp} harci XP` : "", ...Object.entries(rw.items || {}).map(([k, [n, q]]) => `${n} ${esc(ITEMS[k]?.name || k)}${q > 1 ? " " + "★".repeat(q) : ""}`)].filter(Boolean).join(" · ");
  if (T) sec.push(`<h4>📘 Első lépések (${T.i}/${T.total} kész)</h4><div class="ql-item"><b>${T.i + 1}. ${esc(T.text)}</b><small>${esc(T.hint || "")}</small>${bar(T.i, T.total)}<small class="gmuted">Jutalom: ${rwTxt(T.reward)}</small></div>`);
  const gItem = g => `<div class="ql-item ${g.done ? "ready" : ""}"><b>${g.done ? "✅ " : ""}${esc(g.text)}</b>${bar(g.progress, g.need)}<small>${g.done ? "Kész — a jutalmat megkaptad." : `${g.progress} / ${g.need}`}</small><small class="gmuted">Jutalom: ${rwTxt(g.reward)}</small></div>`;
  if (G?.daily?.length) sec.push(`<h4>🎯 Mai célok ${G.allDone ? "— mind kész! 🌟" : `<small class="gmuted">(ha mind a 3 kész, ráadás jár; holnap újak jönnek)</small>`}</h4>` + G.daily.map(gItem).join(""));
  if (G?.weekly) sec.push(`<h4>📅 Heti cél <small class="gmuted">(hétfőn új jön)</small></h4>` + gItem(G.weekly));
  if (r.specials.length) sec.push(`<h4>👑 Céhmesteri megbízások</h4>` + r.specials.map(s => `<div class="ql-item ${s.stage === 2 ? "ready" : ""}">
      <b>${esc(s.name)}</b><small>${s.stage === 2 ? "✅ A főellenség legyőzve — vedd át a jutalmat a Céhmesternél (Céhház, emelet)!"
        : `Győzd le: ${esc(ENEMIES[s.boss]?.name || s.boss)} · Mélykazamata ${s.floor}. szint (a térképen 👑)`}</small>${s.stage === 1 ? `<button type="button" class="ghost" data-huntmap="melyseg${s.floor}">🗺️ Mutasd a térképen</button>` : ""}
      <small class="gmuted">Jutalom: ${moneyText(s.reward.coins)} · ${s.reward.xp} XP${s.reward.items ? " · " + Object.entries(s.reward.items).map(([k, n]) => `${n} ${esc(ITEMS[k]?.name || k)}`).join(", ") : ""}</small></div>`).join(""));
  if (r.hunts?.length) sec.push(`<h4>💀 A Rejtélyes kalandor vadászatai</h4>` + r.hunts.map(h => `<div class="ql-item ${h.stage === 2 ? "ready" : ""}">
      <b>${esc(h.name)}</b> <small class="gmuted">· ajánlott ${h.rec}. szint</small><small>${h.stage === 2 ? "✅ Legyőzted — számolj be a Rejtélyes kalandornak (Fogadó, emelet)!"
        : `Győzd le: ${esc(ENEMIES[h.foe]?.name || h.foe)} · Mélykazamata ${parseInt((h.map || "melyseg1").slice(7))}. szint, egy zsákutcában — a térképen 💀 jelöli`}</small>
      ${h.stage === 1 ? `<button type="button" class="ghost" data-huntmap="${h.map || "melyseg1"}">🗺️ Mutasd a térképen</button>` : ""}</div>`).join(""));
  if (r.fenevad) sec.push(`<h4>🌕 Titkos küldetés: a Holdfény-fenevad</h4><div class="ql-item ${r.fenevad === 3 ? "ready" : ""}"><small>${FEN[r.fenevad]}</small></div>`);
  sec.push(`<h4>⚔️ Szörnyvadászat (${r.bounties.length}/3)</h4>` + (r.bounties.map(b => `<div class="ql-item ${b.progress >= b.need ? "ready" : ""}">
      <b>${esc(ENEMIES[b.target]?.name || b.target)} × ${b.need}</b> <small class="gmuted">· ajánlott ${b.rec}. szint</small>
      ${bar(b.progress, b.need)}<small>${b.progress >= b.need ? "✅ Kész — vedd át a jutalmat a Céhházban!" : `${b.progress} / ${b.need} legyőzve`}</small>
      <small class="gmuted">Jutalom: ${moneyText(b.reward)} · ${b.xp} XP · ${leftText(b.expires_at)}</small></div>`).join("") || `<p class="gmuted">Nincs felvett szörnyvadászat — a Céhház szörnytábláján találsz.</p>`));
  sec.push(`<h4>📦 Városi megbízások</h4>` + (r.orders.map(o => `<div class="ql-item ${o.have >= o.qty ? "ready" : ""}">
      <b>${icon(o.item, 18)} ${esc(ITEMS[o.item]?.name || o.item)} × ${o.qty}${o.min_q > 1 ? ` (legalább ${"★".repeat(o.min_q)})` : ""}</b> <small class="gmuted">· ${esc(GIVERS[o.giver]?.name || o.giver)}</small>
      ${bar(Math.min(o.have, o.qty), o.qty)}<small>${o.have >= o.qty ? "✅ Megvan — add le a Céhházban!" : `Nálad: ${o.have} / ${o.qty}`}</small>
      <small class="gmuted">Jutalom: ${moneyText(o.reward)} · ${o.xp} XP · ${leftText(o.expires_at)}</small></div>`).join("") || `<p class="gmuted">Nincs felvett városi megbízás — a Céhház megbízás-tábláján találsz.</p>`));
  const body = panel("📜 Küldetések", sec.join(""));
  body.onclick = e => { const b = e.target.closest("[data-huntmap]"); if (b) mapHandler?.(b.dataset.huntmap); };
}
/* Más játékos karakterlapja (ha odamész hozzá) */
export async function openPlayerCard(id) {
  let r;
  try { r = await api("player/" + id); } catch (e) { return toast(e.message, true); }
  const P = r.player, el = ELEMENTS[P.el];
  const eq = (it, none) => it ? `${icon(it.item, 18)} ${iname(it.item, it.q)} ${stars(it.q)}` : none;
  panel(`👤 ${esc(P.name)}`, `<div class="pf-head">${P.art ? `<img class="pf-art pf-big" src="${A}${P.art}" alt="">` : ""}<div>
      <h3>${esc(P.name)}</h3>
      <div>${esc(RACE_NAME[P.race] || "")} ${esc(CLS_NAME[P.cls] || "")} · <b>${P.level}. szint</b></div>
      <small>Elem: ${el?.emoji || ""} ${el?.name || ""}</small><br>
      <small class="gmuted">Townia lakója ${new Date(P.since).toLocaleDateString("hu-HU")} óta</small></div></div>
    <h4>Felszerelés</h4>
    <div class="glog">🗡️ ${eq(P.weapon, "nincs fegyvere")}</div>
    <div class="glog">🛡️ ${eq(P.armor, "nincs pajzsa")}</div>
    <h4>Mesterségek</h4>
    <div class="pf-stats">${Object.entries(SKILLS).map(([k, s]) => `<div>${s.icon} ${esc(s.name)} <b>${P.skills[k] || 1}. szint</b></div>`).join("")}</div>
    <div class="gbtns"><button type="button" id="gPInv">🤝 Csapatba hívom</button></div>`);
  const ib = document.getElementById("gPInv"); if (ib) ib.onclick = () => { window.__gWs?.({ t: "g:p_invite", id: P.id ?? id }); closePanel(); };
}
/* 12-06: egy tárgy értékei szövegesen („+35% támadás, +3% kritikus esély”) */
export function gearText(item, q) {
  return Object.entries(gearStats(item, q)).map(([k, v]) => k === "crit" ? `+${Math.round(v * 1000) / 10}% ${STAT_NAMES.crit[0]}` : `+${v}${STAT_NAMES[k][1]} ${STAT_NAMES[k][0]}`).join(", ");
}
const lifeText = b => [b.xp ? `+${b.xp}% szakmai tapasztalat` : "", b.pts ? `+${b.pts} pont minden mini-játékra` : "", b.emax ? `+${b.emax} max. energia` : "",
  b.eregen ? `${b.eregen}%-kal gyorsabban töltődő energia` : "", b.luck ? `+${b.luck} szint a jobb csillagra (gyűjtés, aratás)` : ""].filter(Boolean).join(" · ") || "még semmi";
const pfMode = { tab: "felszereles", set: "combat" };
export async function openProfile(tab = pfMode.tab, opts = {}) {
  let r;
  if (!S) await loadState();
  try { r = await fetch("/api/game/profile").then(x => x.ok ? x.json() : Promise.reject()); } catch { return toast("A profil most nem elérhető.", true); }
  pfMode.tab = tab;
  if (opts.set) pfMode.set = opts.set;
  renderProfile(r.profile, opts.pick || null);
}
function renderProfile(P, pick) {
  const st = P.stats, tab = pfMode.tab;
  const xpLo = 20 * (P.level - 1) * P.level, xpHi = 20 * P.level * (P.level + 1);
  const head = `<div class="pf-head">${P.art ? `<img class="pf-art" src="${A}${P.art}" alt="">` : ""}<div>
    <h3>${esc(RACE_NAME[P.race] || "")} ${esc(CLS_NAME[P.cls] || "")} · ${P.level}. szint</h3>
    <small>Elem: ${ELEMENTS[P.el]?.emoji || ""} ${ELEMENTS[P.el]?.name || ""}</small>
    <div class="bt-bar hp"><i style="width:${P.hp / st.hp * 100}%"></i><span>❤️ ${P.hp}/${st.hp}</span></div>
    <div class="bt-bar mp"><i style="width:${P.mp / st.mp * 100}%"></i><span>💧 ${P.mp}/${st.mp}</span></div>
    <div class="gxp"><span style="width:${Math.min(100, (P.xp - xpLo) / (xpHi - xpLo) * 100)}%"></span></div><small>Harci tapasztalat: ${P.xp - xpLo} / ${xpHi - xpLo}</small></div></div>
    <div class="gtabs"><button type="button" data-tab="felszereles" class="${tab === "felszereles" ? "on" : ""}">🧥 Felszerelés</button>
    <button type="button" data-tab="jellem" class="${tab === "jellem" ? "on" : ""}">💪 Tulajdonságok${P.free.stat > 0 ? ` (${P.free.stat})` : ""}</button>
    <button type="button" data-tab="kepesseg" class="${tab === "kepesseg" ? "on" : ""}">✨ Képességek${P.free.skill > 0 ? ` (${P.free.skill})` : ""}</button>
    <button type="button" data-tab="szakmak" class="${tab === "szakmak" ? "on" : ""}">🛠️ Szakmák</button></div>`;
  let html = head;
  const plus = k => { const d = st[k] - P.base[k]; return d ? ` <small class="gok">(${d > 0 ? "+" : ""}${k === "crit" ? Math.round(d * 100) + "%" : d})</small>` : ""; };
  if (tab === "felszereles") {
    const set = pfMode.set, eq = P.equip?.[set] || {}, slots = set === "combat" ? COMBAT_SLOTS : LIFE_SLOTS;
    const wearOf = (item, q) => P.wear?.find(w => w.item === item && w.q === q)?.wear || 0;
    // 12-06: a Black Desert-féle elrendezés — középen a portré, körülötte körben a helyek, a szélük a csillag színe; alatta az értékek
    const QC = ["#6b7280", "#22c55e", "#3b82f6", "#a855f7", "#f59e0b", "#f97316", "#ef4444"];
    const ring = set === "combat" ? ["pancel", "kesztyu", "gyuru2", "fulbevalo2", "nyaklanc", "masod", "fegyver", "karkoto", "csizma", "fulbevalo1", "gyuru1", "sisak"]
      : ["pancel", "kesztyu", "gyuru2", "fulbevalo2", "nyaklanc", "karkoto", "csizma", "fulbevalo1", "gyuru1", "sisak"];
    const slotHtml = (slot, style = "") => {
      const e = eq[slot], isTool = slot.startsWith("t_"), sd = isTool ? { name: TOOL_KINDS[slot.slice(2)].name, icon: "🛠️" } : SLOTS[slot];
      const dur = e && DURABILITY[e.item] ? ` · ${maxDur(e.item, e.q) - wearOf(e.item, e.q)}/${maxDur(e.item, e.q)}` : "";
      const tip = `${sd.name}${e ? `: ${ITEMS[e.item].name} ${e.q > 3 ? `★★★+${e.q - 3}` : "★".repeat(e.q)} — ${isTool ? `${TIERS[GEAR[e.item].tier].name} fokozat` : gearText(e.item, e.q)}${dur}` : " — üres"}`;
      return `<button type="button" class="pf-rs ${e ? "" : "empty"} ${pick === slot ? "on" : ""}" data-slot="${slot}" title="${esc(tip)}" style="${style}${e ? `border-color:${QC[Math.min(6, e.q)]};` : ""}">
        ${e ? icon(e.item, 34) + `<span class="pf-q">${e.q > 3 ? `+${e.q - 3}` : "★".repeat(e.q)}</span>` : `<span class="pf-e">${sd.icon}</span>`}${isTool ? `<span class="pf-tl">${esc(sd.name)}</span>` : ""}</button>`;
    };
    const step = 360 / ring.length;
    html += `<div class="gtabs gsub"><button type="button" data-set="combat" class="${set === "combat" ? "on" : ""}">⚔️ Harci szett</button>
      <button type="button" data-set="life" class="${set === "life" ? "on" : ""}">🛠️ Szakmai szett</button></div>`;
    html += `<div class="pf-eq"><div class="pf-ring"><div class="pf-core">${P.art ? `<img src="${A}${P.art}" alt="">` : `<span>🧍</span>`}</div>${ring.map((slot, k) => { const a = (step / 2 + k * step) * Math.PI / 180;
        return slotHtml(slot, `left:${(50 + 41 * Math.sin(a)).toFixed(2)}%;top:${(50 - 41 * Math.cos(a)).toFixed(2)}%;`); }).join("")}</div>
      ${set === "life" ? `<div class="pf-tools-h">🛠️ Eszközök — minden mini-játékhoz a hozzá illő</div><div class="pf-tools">${slots.filter(x => x.startsWith("t_")).map(x => slotHtml(x)).join("")}</div>` : ""}
      <p class="pf-hint">Koppints egy helyre: megmutatom, mi van rajtad, és mit vehetsz fel oda.</p></div>`;
    if (set === "combat") html += `<div class="pf-stats pf-sum">
        <div>⚔️ Támadás <b>${st.atk}</b>${plus("atk")}</div><div>🔮 Varázserő <b>${st.mag}</b>${plus("mag")}</div>
        <div>🛡️ Védekezés <b>${st.def}</b>${plus("def")}</div><div>💨 Gyorsaság <b>${st.spd}</b>${plus("spd")}</div>
        <div>🎯 Kritikus <b>${Math.round(st.crit * 100)}%</b>${plus("crit")}</div><div>❤️ <b>${st.hp}</b>${plus("hp")} · 💧 <b>${st.mp}</b>${plus("mp")}</div></div>
      <p class="gmuted">Harcban csak a felvett darabok számítanak. A fegyver és a páncél a kasztodhoz kell illjen (${esc(CLASS_HU[P.cls] || P.cls)}); a II. fokozat 8., a III. 13., a IV. 18. harci szinttől viselhető. Gyűrűből kezenként, fülbevalóból fülenként egy. Másodlagos fegyver: harcos pajzs, vadász tőr, mágus pálca, gyógyító amulett.</p>`;
    else html += `<p class="gmuted">A munkában a felvett szakmai szett és az eszközök számítanak (nem elég, ha a táskádban vannak): minden mini-játékhoz a hozzá illő eszközt vedd fel.
        <br>Most: <b>${esc(lifeText(P.life || {}))}</b>${P.energy ? ` · ⚡ ${P.energy.now}/${P.energy.max} (percenként ${P.energy.rate})` : ""}</p>`;
    if (pick) {
      const res = reservedOf(P.equip || {}), cur = eq[pick];
      const opts = (P.bag || []).filter(r => fitsSlot(set, pick, r.item, null)).map(r => {
        const free = r.qty - (res.get(`${r.item}|${r.q}`) || 0) + (cur && cur.item === r.item && cur.q === r.q ? 1 : 0);
        const g = GEAR[r.item], why = set === "combat" && g.cls && !g.cls.includes(P.cls) ? `csak ${g.cls.map(k => CLASS_HU[k]).join("/")}` : set === "combat" && wearLevel(r.item) > P.level ? `${wearLevel(r.item)}. szinttől` : free < 1 ? "már rajtad van" : "";
        const now = cur && cur.item === r.item && cur.q === r.q;
        return `<div class="grow ${why && !now ? "locked" : ""}">${icon(r.item)}<div class="gname">${iname(r.item, r.q)} ${stars(r.q)} <small>${r.qty} db · ${TIERS[g.tier].name} fokozat${g.tool ? "" : " · " + esc(gearText(r.item, r.q))}</small></div>
          ${now ? `<span class="gprice">✔ rajtad</span>` : why ? `<span class="gprice">🔒 ${esc(why)}</span>` : `<button type="button" data-eq="${r.item}" data-q="${r.q}">Felveszem</button>`}</div>`;
      });
      const sd = pick.startsWith("t_") ? TOOL_KINDS[pick.slice(2)] : SLOTS[pick];
      html += `<div class="pf-pick"><h4>${esc(sd.name)}${pick.startsWith("t_") ? ` <small class="gmuted">— ${esc(sd.use)}</small>` : ""}</h4>
        ${cur ? `<div class="grow">${icon(cur.item)}<div class="gname">Rajtad: ${iname(cur.item, cur.q)} ${stars(cur.q)}<small>${GEAR[cur.item].tool ? `${TIERS[GEAR[cur.item].tier].name} fokozat` : esc(gearText(cur.item, cur.q))}</small></div></div>` : ""}
        ${opts.length ? opts.join("") : `<p class="gmuted">Nincs a táskádban ide illő darab. ${pick.startsWith("t_") ? "Eszközt a Kovácsnál (a kosarat az Asztalosnál) készíthetsz vagy vehetsz." : "Kovácsnál, Asztalosnál, Bájitalosnál, Ékszerésznél és Gyuri gazdánál készíthetsz, vagy adj le kérést a boltban."}</p>`}
        ${cur ? `<button type="button" class="gsecondary" data-uneq="1">Leveszem</button>` : ""}</div>`;
    }
  } else if (tab === "szakmak") {   // 12-06: a szakmai szintek a táskából ide kerültek
    html += `<p class="gmuted">A szakmák szintje a készítéssel, gyűjtéssel nő. Szakmai bónuszod most: <b>${esc(lifeText(P.life || {}))}</b>${P.energy ? ` · ⚡ ${P.energy.now}/${P.energy.max}` : ""}</p>` +
      Object.entries(SKILLS).map(([k, sk]) => { const s2 = S?.skills?.[k] || { xp: 0, lvl: 1 }, ex = s2.exam;   // 12-07: szakmavizsga
        return skillBar(`${sk.icon} ${sk.name}`, s2) + (ex ? `<p class="gmuted" style="margin:-4px 0 8px;font-size:12px">${ex.capped ? "🎓 <b style='color:#fbbf24'>Vizsga kell — megállt a tapasztalat!</b>" : `🎓 Vizsga ${ex.gate === 5 ? "az" : "a"} ${ex.gate}. szinten:`} ${icon(ex.item, 16)} ${esc(ITEMS[ex.item]?.name)} → ${esc(EXAM_MASTER[k]?.who || "")}</p>` : ""); }).join("");
  } else if (tab === "jellem") {
    html += `<p class="gmuted">Szabad pont: <b>${P.free.stat}</b> — szintlépésenként 3 jár. A zárójelben a felszerelés és az étel hatása.
        A kritikus esély 25% fölött csak félig számít (legfeljebb 45%)${P.critRaw > 0.25 ? ` — nálad a nyers érték ${Math.round(P.critRaw * 100)}%` : ""}.</p>
      <div class="gbtns" style="justify-content:flex-start"><button type="button" data-reset="1" class="gsecondary">↺ Pontok újraosztása ${P.respecFree ? "(egyszer ingyen)" : `(${moneyText(P.respecFee)})`}</button></div>
      <div class="pf-stats">
        <div>⚔️ Támadás <b>${st.atk}</b>${plus("atk")}</div><div>🔮 Varázserő <b>${st.mag}</b>${plus("mag")}</div>
        <div>🛡️ Védekezés <b>${st.def}</b>${plus("def")}</div><div>💨 Gyorsaság <b>${st.spd}</b>${plus("spd")}</div>
        <div>🎯 Kritikus <b>${Math.round(st.crit * 100)}%</b>${plus("crit")}</div><div>❤️ Életerő <b>${st.hp}</b> · 💧 Mana <b>${st.mp}</b></div></div>
      ${Object.entries(ATTRS).map(([k, a]) => `<div class="grow"><div class="gname">${esc(a.name)} <b>${P.alloc[k] | 0}</b><small>${esc(a.desc)}</small></div>
        <button type="button" data-stat="${k}" ${P.free.stat > 0 ? "" : "disabled"}>+1</button></div>`).join("")}`;
  } else {
    html += `<p class="gmuted">Szabad képességpont: <b>${P.free.skill}</b> — szintlépésenként 1 jár. Fokozatonként +15% erő (legfeljebb ${MAX_SKILL_RANK}.).</p>` +
      P.skills.map(id => {
        const sk = CSKILLS[id], has = P.unlocked.includes(id), rk = P.ranks[id] | 0 || 1, el = sk.el === "race" ? P.el : sk.el;
        return `<div class="grow ${has ? "" : "locked"}"><div class="gname">${ELEMENTS[el]?.emoji || "✨"} ${esc(sk.name)} ${has ? `<span class="pf-rank">${"◆".repeat(rk)}${"◇".repeat(MAX_SKILL_RANK - rk)}</span>` : ""}
          <small>${sk.mp} MP · ${sk.kind === "heal" ? "gyógyítás" : sk.kind === "buff" ? "erősítés a csapatnak" : sk.kind === "revive" ? "feltámasztás" : sk.kind === "all" ? "minden ellenségre" : "egy ellenségre"}${sk.status ? ` · ${STATUS[sk.status.id].emoji} ${STATUS[sk.status.id].name}` : ""}${has ? ` · erő ×${rankMult(rk).toFixed(2)}` : ""}</small></div>
          ${has ? `<button type="button" data-skill="${id}" ${P.free.skill > 0 && rk < MAX_SKILL_RANK ? "" : "disabled"}>${rk >= MAX_SKILL_RANK ? "max" : "Erősít"}</button>` : `<span class="gprice">🔒 ${sk.lvl}. szint</span>`}</div>`;
      }).join("");
  }
  const body = panel("👤 Profil", html);
  if (pick) body.querySelector(".pf-pick")?.scrollIntoView?.({ block: "nearest" });
  body.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.tab) { pfMode.tab = b.dataset.tab; return renderProfile(P, null); }
    if (b.dataset.set) { pfMode.set = b.dataset.set; return renderProfile(P, null); }
    if (b.dataset.slot) return renderProfile(P, pick === b.dataset.slot ? null : b.dataset.slot);
    try {
      if (b.dataset.eq || b.dataset.uneq) {
        const j = await api("equip", { set: pfMode.set, slot: pick, item: b.dataset.uneq ? "" : b.dataset.eq, q: +b.dataset.q || 0 });
        if (j.state) { S = j.state; hud(); }
        toast(j.msg); return renderProfile(j.profile, null);
      }
      if (b.dataset.reset) { if (!confirm("Visszakapod az összes tulajdonságpontodat, és újra kioszthatod. Biztosan?")) return; const j = await api("profile/reset", {}); toast(j.msg); return openProfile("jellem"); }
      if (b.dataset.stat) { const j = await api("profile/stat", { stat: b.dataset.stat }); toast(j.msg); openProfile("jellem"); }
      if (b.dataset.skill) { const j = await api("profile/skill", { skill: b.dataset.skill }); toast(j.msg); openProfile("kepesseg"); }
    } catch (er) { toast(er.message, true); }
  };
}
export function refreshProfileButton() {
  const f = S?.avatar?.file, el = $("gMenuBtn"); if (!el) return;
  el.innerHTML = (f ? `<img src="${A}${f}" alt="">` : "🎒") + `<span class="gmenu-badge">☰</span>`;
}

/* ── Bolti kérések a Céhházban: kevés a készlet → a céh jól fizet érte ── */
/* ── 12-06: Kérések fala (játékosok kérései) ── */
export async function openRequestForm(shopId, pick = null, all = false, rcat = "") {
  await loadState();
  // 12-06: olyan, mint a vásárlás — ikonos, kategóriás lista; alapból a bolt saját árui, egy gombbal minden tárgy
  // a bolt saját árui + a kasztodhoz illő összes felszerelés (bármelyik műhely készíti — pl. a vadász bőrpáncélját az Asztalos)
  const own = SHOPS[shopId] ? [...new Set([...SHOPS[shopId].buy, ...shopItems(shopId), ...Object.keys(GEAR).filter(id => GEAR[id].slot !== "eszkoz"),
    ...Object.keys(ITEMS).filter(id => ITEMS[id].recipe && recipeShop(ITEMS[id].recipe) === shopId)])] : [];   // 12-07: a műhely összes recept-lapja is kérhető
  const myCls = S?.cls || "harcos";   // 12-06: felszerelést csak a saját kasztodnak kérhetsz
  const ids = (all || !own.length ? Object.keys(ITEMS) : own).filter(id => ITEMS[id] && !ITEMS[id].trophy && !(GEAR[id]?.set === "combat" && GEAR[id].cls && !GEAR[id].cls.includes(myCls))).sort((a, b) => ITEMS[a].name.localeCompare(ITEMS[b].name, "hu"));
  const it = pick && ITEMS[pick];
  const card = it ? `<div class="greq-card">${icon(pick, 40)}<div class="gform">
      <b>${esc(it.name)}</b>
      <label>Hány darab? <input id="rqQty" type="number" min="1" max="50" value="1" class="gnum"></label>
      ${hasQ(pick) ? `<label>Legalább <select id="rqQ"><option value="1">★</option><option value="2">★★</option><option value="3">★★★</option></select></label>` : ""}
      <label>Jutalom darabonként (bronz) <input id="rqPay" type="number" min="1" class="gnum" style="width:7em" value="${Math.max(1, Math.ceil(it.value * 1.3))}"></label>
      <label>Megjegyzés <input id="rqNote" maxlength="80" placeholder="pl. sürgős, a kazamatába kell"></label>
      <p id="rqSum" class="gmuted"></p>
      <div class="gbtns" style="justify-content:flex-start"><button type="button" id="rqGo">📌 Kiteszem a falra</button><button type="button" class="gsecondary" data-unpick="1">Mégse</button></div></div></div>` : "";
  const rows = ids.map(id => ({ id, html: `<div class="grow gclick ${pick === id ? "on" : ""}" data-info="${id}">${icon(id)}<div class="gname">${esc(ITEMS[id].name)} <span class="gmore">ⓘ</span><small>Nálad: ${have(id)} · érték: ${moneyText(ITEMS[id].value)}</small></div>
      <button type="button" data-pick="${id}">📌 Ezt kérem</button></div>` }));
  const body = panel("📌 Kérés leadása", `<p class="gmuted">Válaszd ki, mit keresel. A jutalmat most leteszed (a céh őrzi), a kérés kikerül a <b>Kalandor céh falára</b> (Céhház), és Panni, a hírvivő végigszalad vele a városon.
      Aki elhozza, a céhben adja át, és a kis futár kiviszi neked, amint a városban vagy. ${REQ_DAYS_UI} nap után lejár, a maradék pénz visszajár.</p>${card}
    <p class="gmuted" style="font-size:12px">A bolt árui mellett itt a kasztodhoz (${esc(CLASS_HU[myCls] || myCls)}) illő összes felszerelés is kérhető, bármelyik műhely készíti. Más kaszt fegyverét és páncélját nem kérheted.</p>
    ${own.length ? `<div class="gbtns" style="justify-content:flex-start"><button type="button" class="gsecondary" data-all="${all ? "" : "1"}">${all ? "🏪 Csak ennek a boltnak az árui" : "🌐 Minden tárgy"}</button></div>` : ""}
    <div id="rqList">${catView(rows, rcat, true)}</div>`);
  if (it) {
    const pay = body.querySelector("#rqPay"), qty = body.querySelector("#rqQty");
    const upd = () => { const n = Math.max(1, +qty.value || 1), p = Math.max(1, +pay.value || 1);
      body.querySelector("#rqSum").innerHTML = `${n} × ${esc(it.name)} · darabonként ${money(p)} · <b>összesen ${money(n * p)}</b> (most levonjuk) · nálad: ${money(S.coins)}`; };
    pay.oninput = qty.oninput = upd; upd();
    body.querySelector(".greq-card")?.scrollIntoView?.({ block: "nearest" });
    body.querySelector("#rqGo").onclick = async () => {
      try {
        const j = await api("requests/new", { item: pick, qty: +qty.value, minq: +(body.querySelector("#rqQ")?.value || 1), reward: +pay.value, note: body.querySelector("#rqNote").value });
        toast(j.msg); openRequestsWall();
      } catch (er) { toast(er.message, true); }
    };
  }
  body.onclick = e => {
    const b = e.target.closest("button");
    if (!b) {   // a sorra koppintva a leírás
      if (e.target.closest("input, select")) return;
      const row = e.target.closest("[data-info]"); if (!row) return;
      const open = row.nextElementSibling?.classList.contains("ginfo-drop");
      body.querySelectorAll(".ginfo-drop").forEach(x => x.remove()); if (!open) row.insertAdjacentHTML("afterend", infoBox(row.dataset.info)); return;
    }
    if (b.dataset.pick) return openRequestForm(shopId, b.dataset.pick, all, rcat);
    if (b.dataset.unpick) return openRequestForm(shopId, null, all, rcat);
    if (b.dataset.all != null) return openRequestForm(shopId, pick, !!b.dataset.all, "");
    if (b.dataset.cat != null) return openRequestForm(shopId, pick, all, b.dataset.cat);
  };
}
const REQ_DAYS_UI = 7;
/* 12-06: anyagos megrendelés zálogszerződéssel */
const matsLine = m => Object.entries(m).map(([k, n]) => `${icon(k, 16)} ${n} ${esc(ITEMS[k]?.name || k)}`).join(", ");
const dueTxt = d => new Date(d).toLocaleString("hu-HU", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
function contractRow(q, k) {
  if (k.status === "active") return `<div class="greq-card"><div>🧵 <b>${k.mineAsCrafter ? "Te készíted" : `${esc(k.crafter)} készíti`}</b> az anyagból (${matsLine(k.mats)}) · átadva ${k.delivered}/${k.qty} · határidő: <b>${dueTxt(k.due_at)}</b> · zálog: ${money(k.pledge)}
    <small class="gmuted">${k.mineAsCrafter ? "A kész tárgyat a Céhházban add át; ha lejár a határidő, a zálog a kérőé." : "Ha nem hozza el időben, a zálog a kérőé."}</small></div></div>`;
  if (q.mine) return `<div class="greq-card"><div>🧵 <b>${esc(k.crafter)}</b> elkészíti (${k.qty} db), ha adsz hozzá: ${matsLine(k.mats)} · zálog: <b>${money(k.pledge)}</b> · ${k.hours} óra
    <div class="gbtns" style="justify-content:flex-start"><button type="button" data-kacc="${k.id}">Elfogadom, küldöm az anyagot</button><button type="button" class="gsecondary" data-kdec="${k.id}">Nem kérem</button></div></div></div>`;
  return `<div class="greq-card"><div>🧵 Az ajánlatod: ${matsLine(k.mats)} · zálog: ${money(k.pledge)} · ${k.hours} óra <small class="gmuted">— a kérő válaszára vár (24 óráig)</small>
    <div class="gbtns" style="justify-content:flex-start"><button type="button" class="gsecondary" data-kdec="${k.id}">Visszavonom</button></div></div></div>`;
}
async function openOfferForm(q) {
  await loadState();
  const rc = RECIPES[q.item], left = q.qty - q.filled, batches = Math.ceil(left / (rc.out || 1));
  const ins = Object.entries(rc.in);
  const body = panel("🧵 Elkészítem, ha adsz anyagot", `<div class="greq-card">${icon(q.item, 40)}<div><b>${left} × ${esc(ITEMS[q.item].name)}</b> — kéri: ${esc(q.name)}, ${money(q.reward)}/db
      <p class="gmuted">Írd be, melyik hozzávalóból mennyit kérsz a kérőtől (0 = nem kérem, abból megvan neked). A zálogot most leteszed (legalább a kért anyag értéke):
      ha a határidőn belül elhozod a Céhházba a kész tárgyat, visszakapod a jutalommal együtt; ha nem, a kérőé lesz.</p></div></div>
    <div class="gform">${ins.map(([k, n]) => `<label>${icon(k, 18)} ${esc(ITEMS[k].name)} <small class="gmuted">(a recepthez ${n * batches} kell, nálad: ${have(k)})</small>
        <input type="number" class="gnum" min="0" max="${n * batches}" value="${["lelekkristaly", "smaragd", "topaz", "rubin", "ametiszt", "erositoko", "selyem", "mithrilrud", "aranyrud"].includes(k) ? n * batches : 0}" data-mat="${k}"></label>`).join("")}
      <label>Zálog (bronz) <input type="number" class="gnum" id="ofPledge" style="width:8em"></label>
      <label>Határidő <select id="ofHours"><option value="12">12 óra</option><option value="24" selected>24 óra</option><option value="48">48 óra</option><option value="72">72 óra</option></select></label>
      <p id="ofSum" class="gmuted"></p>
      <div class="gbtns"><button type="button" id="ofGo">🧵 Elküldöm az ajánlatot</button></div></div>`);
  const pledge = body.querySelector("#ofPledge");
  const mats = () => Object.fromEntries([...body.querySelectorAll("[data-mat]")].map(i => [i.dataset.mat, Math.max(0, +i.value || 0)]).filter(([, n]) => n > 0));
  const minP = () => Math.max(20, Object.entries(mats()).reduce((a, [k, n]) => a + ITEMS[k].value * n, 0));
  const upd = (force) => { const m = minP(); if (force || +pledge.value < m) pledge.value = m; body.querySelector("#ofSum").innerHTML = `Kért anyag értéke: ${money(m)} · a zálog legalább ennyi · nálad: ${money(S.coins)}`; };
  body.querySelectorAll("[data-mat]").forEach(i => i.oninput = () => upd(false)); pledge.oninput = () => upd(false); upd(true);
  body.querySelector("#ofGo").onclick = async () => {
    try { const j = await api("requests/offer", { id: q.id, mats: mats(), pledge: +pledge.value, hours: +body.querySelector("#ofHours").value }); toast(j.msg); openRequestsWall(); }
    catch (er) { toast(er.message, true); }
  };
}
export async function openRequestsWall() {
  await loadState();
  let r;
  try { r = await fetch("/api/game/requests").then(x => x.ok ? x.json() : Promise.reject()); } catch { return toast("Nem sikerült betölteni a falat.", true); }
  const rows = r.list.map(q => {
    const left = q.qty - q.filled, mine = have(q.item, q.minq), n = Math.min(left, mine), days = Math.max(0, Math.ceil((new Date(q.expires_at) - Date.now()) / 864e5));
    return `<div class="grow ${q.mine ? "me" : ""} gclick" data-info="${q.item}">${icon(q.item)}<div class="gname">${esc(ITEMS[q.item].name)}${q.minq > 1 ? " " + stars(Math.min(3, q.minq)) + "+" : ""} <span class="gmore">ⓘ</span>
        <small>${q.mine ? "<b>a te kérésed</b>" : `kéri: <b>${esc(q.name)}</b>`} · még kell: <b>${left}</b>/${q.qty} · ${days} nap van hátra${q.note ? ` · „${esc(q.note)}”` : ""}${q.mine ? "" : ` · nálad: ${mine}`}</small></div>
      <span class="gprice">${money(q.reward)}/db</span>
      ${q.mine ? `<button type="button" data-cancel="${q.id}" class="gsecondary">Visszavonom</button>`
        : n > 0 ? (r.atGuild ? `<button type="button" data-fill="${q.id}" data-n="${n}">Átadom (${n})</button>` : `<span class="gprice">a Céhházban adhatod át</span>`) : ""}
      ${!q.mine && RECIPES[q.item] && !(q.contracts || []).some(k => k.status === "active" || k.mineAsCrafter) ? `<button type="button" class="gsecondary" data-offer="${q.id}" title="Te elkészíted, ha a kérő ad hozzá anyagot (zálogot teszel le)">🧵 Elkészítem, ha adsz anyagot</button>` : ""}</div>
      ${(q.contracts || []).map(k => contractRow(q, k)).join("")}`;
  });
  const body = panel("📌 Kalandorok kérései", `<p class="gmuted">Amit a kalandozók keresnek. Hozd el a Céhházba, add át, és megkapod a jutalmat (a céh őrzi, biztosan kifizeti).
      Kérést bármelyik boltban leadhatsz (Vásárlás fül → 📜 Kérést adok le).</p>${rows.join("") || '<p class="gmuted">Most üres a fal. Adj le te egy kérést valamelyik boltban!</p>'}`);
  body.onclick = async e => {
    const b = e.target.closest("button");
    if (!b) { const row = e.target.closest("[data-info]"); if (!row) return; const open = row.nextElementSibling?.classList.contains("ginfo-drop");
      body.querySelectorAll(".ginfo-drop").forEach(x => x.remove()); if (!open) row.insertAdjacentHTML("afterend", infoBox(row.dataset.info)); return; }
    try {
      if (b.dataset.cancel) { if (!confirm("Leveszed a kérést? A maradék jutalom visszajár.")) return; const j = await api("requests/cancel", { id: +b.dataset.cancel }); toast(j.msg); }
      if (b.dataset.fill) { const j = await api("requests/fill", { id: +b.dataset.fill, n: +b.dataset.n }); toast(j.msg); }
      if (b.dataset.offer) return openOfferForm(r.list.find(x => x.id === +b.dataset.offer));
      if (b.dataset.kacc) { if (!confirm("Elküldöd a kért anyagot a készítőnek? Ha nem hozza el időben a kész tárgyat, a zálogja a tiéd.")) return; const j = await api("requests/offer/accept", { id: +b.dataset.kacc }); toast(j.msg); }
      if (b.dataset.kdec) { const j = await api("requests/offer/decline", { id: +b.dataset.kdec }); toast(j.msg); }
      openRequestsWall();
    } catch (er) { toast(er.message, true); }
  };
}
export async function openGuildRequests() {
  await loadState();
  let r;
  try { r = await fetch("/api/game/guildreq").then(x => x.json()); } catch { return toast("Nem sikerült betölteni.", true); }
  const SHOPN = { kovacsmuhely: "Kovácsműhely", bajitalbolt: "Bájitalbolt", piac: "Piac", asztalos: "Asztalosműhely", ekszeresz: "Ékszerész", szabo: "Szabó", pekseg: "Pék néni" };
  const body = panel("🏪 Bolti kérések", `<p class="gmuted">Ezekből kevés van a város boltjaiban. Hozd ide, és a céh jól megfizeti — a bolt készlete is feltöltődik.</p>` +
    (r.list.map(q => `<div class="grow ${have(q.item) ? "" : "locked"}">${icon(q.item)}<div class="gname">${esc(ITEMS[q.item].name)}<small>${esc(SHOPN[q.shop] || q.shop)} · készleten: ${q.have} · még kell: <b>${q.need}</b> · nálad: ${have(q.item)}</small></div>
      <span class="gprice">${money(q.pay)}/db</span>${have(q.item) ? `<button type="button" data-d="${q.shop}|${q.item}|${Math.min(q.need, have(q.item))}">Leadom (${Math.min(q.need, have(q.item))})</button>` : ""}</div>`).join("")
      || '<p class="gmuted">Most minden boltban van elég áru.</p>'));
  body.onclick = async e => {
    const b = e.target.closest("button[data-d]"); if (!b) return;
    const [shop, item, qty] = b.dataset.d.split("|");
    try { const j = await api("guildreq/deliver", { shop, item, qty: +qty }); toast(j.msg); openGuildRequests(); } catch (er) { toast(er.message, true); }
  };
}

/* ── A Céhmester különleges megbízásai ── */
export async function openSpecial() {
  let r;
  try { r = await fetch("/api/game/special").then(x => x.json()); } catch { return toast("Nem sikerült betölteni.", true); }
  const body = panel("⚔️ Különleges megbízások", `<p class="gmuted">Harci szint: ${r.level} · szörnyvadász-megbízás: ${r.bounties} · városi megbízás: ${r.orders} · nálad: ${money(r.coins)}</p>` +
    r.list.map((s, i) => {
      const bossName = ENEMIES[s.boss]?.name || s.boss;
      const head = i === 0 ? `<h4>👑 1. szintű megbízások</h4>` : s.tier === 2 && r.list[i - 1]?.tier !== 2 ? `<h4>👑👑 2. szintű megbízások</h4>` : "";
      if (s.locked) return head + `<div class="merc locked"><div class="gname"><b>🔒 ???</b><small>Akkor nyílik, ha az összes 1. szintű megbízást teljesítetted.</small></div></div>`;
      const rw = `${money(s.reward.coins)} · ${s.reward.xp} harci XP${Object.entries(s.reward.items || {}).map(([it, n]) => ` · ${n}× ${esc(ITEMS[it]?.name || it)}`).join("")}`;
      const status = s.stage === 3 ? `<small class="okc">✅ Teljesítve</small>`
        : s.stage === 2 ? `<div class="gbtns" style="justify-content:flex-start"><button type="button" data-claim="${s.id}">🏆 Jelentem a győzelmet</button></div>`
        : s.stage === 1 ? `<small>⏳ Folyamatban: győzd le — ${esc(bossName)}, Mélykazamata ${s.floor}. szint${s.lair != null ? ", egy zsákutcában" : ""} (a térképen 👑 jelöli)</small><div class="gbtns" style="justify-content:flex-start"><button type="button" class="ghost" data-smap="melyseg${s.floor}">🗺️ Mutasd a térképen</button></div>`
        : `<small>${s.checks.map(c => `${c.ok ? "✅" : "❌"} ${esc(c.label)}${c.have != null && !c.ok ? ` (most: ${c.have})` : ""}`).join("<br>")}</small>
           <div class="gbtns" style="justify-content:flex-start"><button type="button" data-accept="${s.id}" ${s.ready ? "" : "disabled"}>Elvállalom</button></div>`;
      return head + `<div class="merc ${s.stage === 3 ? "hired" : ""}"><div class="gname"><b>${esc(s.name)}</b> <small>Célpont: ${esc(bossName)} · ${s.floor}. szint</small>${ENEMIES[s.boss]?.abil ? `<small class="gabil">⚡ ${esc(ENEMIES[s.boss].abil)}</small>` : ""}
        <small>${esc(s.desc)}</small><small class="gstages">Jutalom: ${rw}</small>${status}</div></div>`;
    }).join(""));
  body.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    try {
      if (b.dataset.smap) return mapHandler?.(b.dataset.smap);
      if (b.dataset.accept) { if (!confirm("Az előleget nem kapod vissza. Elvállalod?")) return; toast((await api("special/accept", { id: b.dataset.accept })).msg); }
      if (b.dataset.claim) toast((await api("special/claim", { id: b.dataset.claim })).msg);
      loadState(); openSpecial();
    } catch (er) { toast(er.message, true); }
  };
}

/* ── Pihenőhely a kazamatában: tábortűz (pihenés, főzés) és üst (bájitalfőzés) ── */
function openRest(kind) {
  if (kind === "alch") return openCraft("bajitalbolt", true);
  const body = panel("🔥 Tábortűz", `<p class="gmuted">Eldugott pihenőhely. A tűz mellett kipihenheted magad (a társaid is), és nyárson-bográcsban főzhetsz.</p>
    <div class="gbtns"><button type="button" data-r="rest">😴 Pihenek (teljes gyógyulás)</button><button type="button" data-r="cook">🍳 Főzök</button></div>`);
  body.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.r === "cook") return openCraft("konyha", true);
    try { toast((await api("rest")).msg); closePanel(); } catch (er) { toast(er.message, true); }
  };
}

/* ── Toborzó: felbérelhető kalandorok a Céhházban ── */
export async function openMercs(focus = null) {
  let r;
  try { r = await fetch("/api/game/mercs").then(x => x.json()); } catch { return toast("Nem sikerült betölteni.", true); }
  const hv = `?h=${Math.floor(Date.now() / 3.6e6)}`;
  const hiredN = r.mercs.filter(m => m.hired).length;
  const list = [...r.mercs].sort((a, b) => (b.id === focus) - (a.id === focus) || b.hired - a.hired);
  const body = panel("🤝 Toborzó — kalandorok a csapatodba", `<p class="gmuted">A társak a te harci szinteden (${r.level}.) harcolnak melletted, saját fejjel. Egyszerre legfeljebb ${r.max} társad lehet (egy harcban 4-en vagytok). Napidíj: ${money(r.price)} · nálad: ${money(r.coins)}</p>` +
    list.map(m => `<div class="merc ${m.hired ? "hired" : ""} ${m.id === focus ? "focus" : ""}">
      <img class="merc-art" src="${A}portraits/merc-${m.id}-alap.webp${hv}" data-fb="${A}chars/merc-${m.id}.png" alt="">
      <div class="gname"><b>${esc(m.name)}</b> <small>${esc(RACE_NAME[m.race])} ${esc(CLS_NAME[m.cls])} · ${ELEMENTS[RACE_ELEMENT[m.race]]?.emoji || ""} · ❤️ ${m.stats.hp} · ⚔️ ${m.stats.atk} · 🔮 ${m.stats.mag} · 🛡️ ${m.stats.def}</small>
        <small>${esc(m.desc)}</small><small class="gstages">${m.skills.map(id => esc(CSKILLS[id].name)).join(" · ")}</small>
        ${m.hired ? `<small class="okc">✅ A csapatodban, még ${Math.max(0, Math.round((new Date(m.until) - Date.now()) / 3600e3))} óráig</small>` : ""}
        <div class="gbtns" style="justify-content:flex-start">${m.hired
          ? `<button type="button" data-hire="${m.id}|3">+3 nap</button><button type="button" class="ghost" data-dismiss="${m.id}">Elbocsátom</button>`
          : `<button type="button" data-hire="${m.id}|1" ${hiredN >= r.max ? "disabled" : ""}>1 nap</button><button type="button" data-hire="${m.id}|3" ${hiredN >= r.max ? "disabled" : ""}>3 nap</button><button type="button" data-hire="${m.id}|7" ${hiredN >= r.max ? "disabled" : ""}>7 nap</button>`}</div></div></div>`).join(""));
  body.querySelectorAll("img.merc-art").forEach(img => img.addEventListener("error", () => { if (img.dataset.fb) { img.src = img.dataset.fb; img.dataset.fb = ""; img.classList.add("pixel"); } }));
  body.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    try {
      if (b.dataset.hire) { const [id, d] = b.dataset.hire.split("|"); const j = await api("mercs/hire", { id, days: +d }); toast(j.msg); }
      if (b.dataset.dismiss) { if (!confirm("Biztosan elbocsátod?")) return; const j = await api("mercs/dismiss", { id: b.dataset.dismiss }); toast(j.msg); }
      openMercs(focus);
    } catch (er) { toast(er.message, true); }
  };
}

/* ── Szörnyvadász-tábla (Céhház) ── */
export async function openBounties() {
  let r;
  try { r = await fetch("/api/game/bounties").then(x => x.json()); } catch { return toast("Nem sikerült betölteni.", true); }
  const card = b => {
    const e = ENEMIES[b.target], left = Math.max(0, Math.round((new Date(b.expires_at) - Date.now()) / 3600e3));
    // az első képkocka, 48 px-re nagyítva (karakterlap: 16 px-es kockák; főellenség: csík)
    const k = e.boss ? 48 / e.boss.size : 3, bg = e.boss ? `${e.boss.frames * e.boss.size * k}px ${(e.boss.h || e.boss.size) * k}px` : "192px 192px";
    return `<div class="gorder ${b.status}"><span class="gface pixel" style="display:inline-block;background:url('${A}mobs/${e.boss ? e.boss.file : e.sheet}') 0 0 / ${bg} no-repeat;image-rendering:pixelated"></span>
      <div class="gname"><b>${e.boss ? "👹 " : ""}${b.need}× ${esc(e.name)}</b><small>${ELEMENTS[e.el]?.emoji || ""} ajánlott: ${b.rec}+ szint · ${money(b.reward)} · +${b.xp} harci XP · még ${left} óra</small>
      ${b.status === "accepted" ? `<small class="${b.progress >= b.need ? "okc" : ""}">Állás: ${b.progress}/${b.need}</small>` : ""}</div>
      ${b.status === "offer" ? `<button type="button" data-acc="${b.id}">Elvállalom</button>`
        : `<button type="button" data-claim="${b.id}" ${b.progress >= b.need ? "" : "disabled"}>Jutalom</button><button type="button" class="ghost" data-drop="${b.id}">✕</button>`}</div>`;
  };
  const acc = r.bounties.filter(b => b.status === "accepted"), off = r.bounties.filter(b => b.status === "offer");
  const body = panel("🗡️ Szörnyvadász-tábla", `<p class="gmuted">Harci szinted: ${r.level}. A szörnyeket a Céhház alatti kazamatában és a Mélykazamatában (északi kőboltív) találod.</p>
    <h4>Elvállalt (${acc.length}/3)</h4>${acc.map(card).join("") || '<p class="gmuted">Még nincs elvállalt megbízásod.</p>'}
    <h4>Hirdetmények</h4>${off.map(card).join("") || '<p class="gmuted">Most nincs új hirdetmény.</p>'}`);
  body.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    try {
      if (b.dataset.acc) { const j = await api("bounties/accept", { id: +b.dataset.acc }); toast(j.msg); }
      if (b.dataset.claim) { const j = await api("bounties/claim", { id: +b.dataset.claim }); toast(j.msg); }
      if (b.dataset.drop) { if (!confirm("Visszaadod ezt a megbízást?")) return; await api("bounties/drop", { id: +b.dataset.drop }); }
      openBounties();
    } catch (er) { toast(er.message, true); }
  };
}

/* A párbeszéd-választások műveletei */
export function runAction(action) {
  const [kind, arg] = action.split(":");
  if (action === "shop:manage") openShopManager();
  else if (action === "home:edit") openHomeEditor();
  else if (kind === "shop") openShop(arg);
  else if (kind === "craft") openCraft(arg);
  else if (kind === "farm") startWork({ spot: arg });
  else if (kind === "wild") startWork({ wild: arg });   // 12-07: Nagy vadon
  else if (kind === "view") openView(arg);   // 12-07: kilátópont
  else if (kind === "locked") toast(arg === "kikoto" ? "⚓ A Kikötő még épül — hamarosan hajók indulnak innen!" : "♨️ A Fürdőház még épül — hamarosan megnyitja kapuit!");
  else if (action === "energy:give") openEnergyGive();
  else if (action === "farmmgr") openFarm();
  else if (action === "farmtower") openTower();
  else if (action === "forge") openForge();
  else if (action === "padli:ask") openAsk();
  else if (kind === "exam") openExam(arg);   // 12-07
  else if (kind === "appr") import("./workshops.js?v=20261210w").then(m => m.startShift(arg));   // 12-06 (g): bedolgozás mini-játékkal
  else if (action === "arena:heal") api("arena/heal", {}).then(j => toast(j.msg)).catch(e => toast(e.message, true));
  else if (action === "guard:kit") api("guard/kit", {}).then(j => toast(j.msg)).catch(e => toast(e.message, true));
  else if (action === "guard:ok") api("guard/ok", {}).then(j => toast(j.msg)).catch(e => toast(e.message, true));
  else if (action === "quest:hunts") openHunts();
  else if (kind === "plot") plotAction(+arg);
  else if (action === "sleep") doSleep();
  else if (action === "home:buy") buyHome();
  else if (action === "inn:room") rentRoom();
  else if (kind === "orders") openOrders();
  else if (kind === "bag") openBag();
  else if (kind === "look") openCreator({ barber: true });
  else if (kind === "photo") openPhotoRequest();
  else if (kind === "pixel") openPixelEditor();
  else if (action === "bounties") openBounties();
  else if (kind === "merc") openMercs(arg);
  else if (action === "special") openSpecial();
  else if (action === "guildreq") openGuildRequests();
  else if (action === "requests") openRequestsWall();
  else if (kind === "rest") openRest(arg);
  else if (action === "profile") openProfile("felszereles");
  else if (action === "scroll") openScroll();
  else if (action === "map") openMapPanel();
  else if (action === "questlog") openQuestLog();
  else if (action === "quest:fenevad") openQuestFenevad();
  else if (action === "bakery:start") import("./bakery.js?v=20261210w").then(m => m.startBakery());
  else if (action === "inn:start") import("./inn.js?v=20261210w").then(m => m.startShift());
}
addEventListener("keydown", e => { if (e.code === "Escape") closePanel(); if (e.code === "KeyK" && document.activeElement?.id !== "gSay" && $("gPanel").hidden) openQuestLog(); if (e.code === "KeyM" && document.activeElement?.id !== "gSay" && $("gPanel").hidden) openMapPanel(); if (e.code === "KeyI" && document.activeElement?.id !== "gSay" && $("gPanel").hidden) openBag(); if (e.code === "KeyP" && document.activeElement?.id !== "gSay" && $("gPanel").hidden) openProfile(); if (e.code === "KeyT" && document.activeElement?.id !== "gSay" && $("gPanel").hidden) openParty(); if (e.code === "KeyN" && document.activeElement?.id !== "gSay" && $("gPanel").hidden) openJournal(); });

/* 12-07: szakmavizsga a mesternél */
export async function openExam(skill) {
  await loadState(); if (!S) return;
  const s2 = S.skills?.[skill], ex = s2?.exam, M = EXAM_MASTER[skill], sk = SKILLS[skill];
  if (!ex) return panel(`🎓 ${sk.name} — vizsga`, `<p>Minden vizsgát letettél ebből a szakmából. Szép munka, mester!</p>`);
  const n = (S.items || []).filter(x => x.item === ex.item).reduce((a, x) => a + x.qty, 0);
  const body = panel(`🎓 ${sk.icon} ${sk.name} — ${ex.gate}. szintű vizsga`, `<div class="greq-card">${icon(ex.item, 48)}<div>
      <p>„Ha ${ex.gate}. szintű mester akarsz lenni, mutasd meg, mit tudsz: hozz nekem egy <b>${esc(ITEMS[ex.item]?.name)}</b>-t, a saját kezed munkáját!”</p>
      <p class="gmuted">${ex.gate === 5 ? "Az" : "A"} ${ex.gate}. szint végén megáll a tapasztalatod, amíg le nem teszed a vizsgát. Most: ${s2.lvl}. szint${ex.capped ? " — ✋ megállt a tapasztalat" : ""}. A vizsgadarab bármilyen csillagú lehet; ${knowsRecipe(S.recipes, ex.item) ? "a receptjét ismered." : "⚠️ a receptjét még nem ismered!"} Nálad: ${n} db.</p>
      <div class="gbtns" style="justify-content:flex-start"><button type="button" id="exGo" ${s2.lvl >= ex.gate && n > 0 ? "" : "disabled"}>🎓 Leadom a vizsgadarabot</button></div></div></div>`);
  body.querySelector("#exGo").onclick = async () => { try { const j = await api("exam", { skill }); toast(j.msg); openExam(skill); } catch (er) { toast(er.message, true); } };
}

/* 12-07: kilátópont — a látkép megnyílik, és bekerül a Naplóba (🖼️ Látképek) */
export async function openView(id) {
  let j; try { j = await api("view", { id }); } catch (e) { return toast(e.message, true); }
  loadState();   // a kilátópont jele eltűnik a térképről
  const v = VIEW_INFO[id];
  const body = panel(`🔭 ${esc(v.name)}`, `<div class="gviewbig"><img src="${A}views/${id}.v${VIEW_V}.webp" alt="">
      ${j.fresh ? `<p class="gviewnew">🎉 Új látkép a Naplódban! (${j.count}/${j.total})</p>` : ""}<small>${esc(v.desc)}</small></div>
    <div class="gbtns"><button type="button" id="gvAlbum">🖼️ Látképeim</button></div>`);
  body.querySelector("#gvAlbum").onclick = () => openJournal("view", id);
}

const EVENT_IMG_V = 1;   // az esemény-képek verziója (új képnél emeld)
/* 12-07: véletlen esemény a Nagy vadonban (a szerver küldi: g:event) — választás, jutalom, vagy rejtett bolt */
export function openWildEvent(ev) {
  ev.exp ??= Date.now() + 170e3;
  if (busy || !$("gPanel").hidden) { pendingEv = ev; return toast(`${ev.icon} ${ev.title} — valami történik a közelben! (az ablak bezárása után megnézheted)`); }
  const pic = `<img class="gevpic ${ev.legend ? "legend" : ""}" src="${A}events/${ev.id}.v${EVENT_IMG_V}.webp" alt="">`;   // 12-07: esemény-kép
  const head = pic + `<div class="gevent ${ev.legend ? "legend" : ""}"><div class="gevicon">${ev.icon}</div><div><b>${esc(ev.title)}</b>${ev.legend ? ' <span class="gtag">✨ Legendás</span>' : ""}<p>${esc(ev.text)}</p></div></div>`;
  const body = panel(`${ev.icon} ${esc(ev.title)}`, `${head}<div class="gbtns" id="gevBtns">${ev.choices.map(([k, l]) => `<button type="button" data-evc="${k}">${esc(l)}</button>`).join("")}</div><div id="gevOut"></div>`);
  body.querySelector(".gevpic")?.addEventListener("error", e => e.target.remove());   // ha még nincs kép, ne maradjon üres keret
  const showShop = shop => {
    body.querySelector("#gevBtns").innerHTML = "";
    body.querySelector("#gevOut").innerHTML = `<p class="gmuted">Az áru csak most kapható — pár perc múlva továbbáll.</p>` + shop.map(it => `<div class="grow">${icon(it.item)}<div class="gname">${esc(it.name)} ${it.q ? stars(it.q) : ""}<small>Készlet: ${it.qty}</small></div>
      <span class="gprice">${money(it.price)}</span><button type="button" data-evb="${it.i}" ${it.qty ? "" : "disabled"}>+1</button></div>`).join("") + `<div class="gbtns"><button type="button" class="gsecondary" id="gevDone">Továbbállok</button></div>`;
    body.querySelector("#gevDone").onclick = closePanel;
  };
  body.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    try {
      if (b.dataset.evc) {
        const j = await api("event/act", { token: ev.token, choice: b.dataset.evc });
        if (j.shop) return showShop(j.shop);
        body.querySelector("#gevBtns").innerHTML = `<button type="button" id="gevOk">Rendben</button>`;
        body.querySelector("#gevOut").innerHTML = `<div class="gresult">${(j.items || []).map(([it]) => icon(it, 40)).join(" ")}<p>${esc(j.msg || "")}</p>
          ${j.ach ? `<p class="gviewnew">🏅 Új kaland a Naplódban: ${j.ach.icon} ${esc(j.ach.name)}${j.ach.legend ? " ✨ (legendás!)" : ""}</p>` : ""}</div>`;
        body.querySelector("#gevOk").onclick = closePanel;
      } else if (b.dataset.evb) { const j = await api("event/buy", { token: ev.token, i: +b.dataset.evb }); toast(j.msg); showShop(j.shop); }
    } catch (er) { toast(er.message, true); }
  };
}
