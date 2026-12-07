/* ── PadliQuest Wiki (12-06): minden tárgy és recept — hol készül, miből, hol szerezhető, mihez kell, receptfa ──
   Belépés nélkül is olvasható; a játék saját adatfájljaiból dolgozik (craft-data.js, combat-data.js, dungeon-gen.js). */
import { ITEMS, RECIPES, SHOPS, SKILLS, GEAR, TIERS, PIECE_NAMES, CLASS_HU, gearStats, STAT_NAMES, TOOL_KINDS, TOOL_FX, STATION_TOOL, MATERIAL_SOURCE, DUNGEON_DROPS,
  CROPS, FARM_SPOTS, WORKS, GATHERED, buffOf, BUFF_MINUTES, snackOf, SNACK_TEXT, SNACK_MINUTES, STAGE_NAMES, hasQ, moneyText, gearCat } from "./game/craft-data.js?v=20261210j";
import { ENEMIES, BATTLE_ITEMS } from "./game/combat-data.js?v=20261210j";
import { NODES } from "./game/dungeon-gen.js?v=20261210j";
import { CHANGELOG, GAME_VERSION } from "./game/changelog-data.js?v=20261210j";

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ico = (id, cls = "wk-ico") => { const it = ITEMS[id]; return it ? `<img class="${cls}" src="/assets/game/items/${it.icon}" alt="" style="${it.filter ? `filter:${it.filter}` : ""}">` : ""; };
const STATION = { kovacsmuhely: "Kovácsműhely", bajitalbolt: "Bájitalbolt", konyha: "a lakásod tűzhelye (vagy kazamatai tábortűz)", asztalos: "Asztalosműhely",
  tanya: "Gyuri gazda munkapadja", ekszeresz: "Ékszerész", szabo: "Szabó" };
const SHOP = { kovacsmuhely: "Kovács", bajitalbolt: "Bájitalos", piac: "Piac", asztalos: "Asztalos", titkosbolt: "Titkos bolt", ekszeresz: "Ékszerész", szabo: "Szabó", pekseg: "Pék néni" };
const skillName = st => { const k = Object.keys(SKILLS).find(k => SKILLS[k].station === st); return k ? `${SKILLS[k].icon} ${SKILLS[k].name}` : ""; };

/* kategória (mint a játék boltjaiban) */
const CATS = [["fegyver", "⚔️ Fegyverek"], ["pancel", "🛡️ Páncélok"], ["ekszer", "💍 Ékszerek"], ["szakmai", "🧥 Szakmai felszerelés"], ["eszkoz", "🛠️ Eszközök"],
  ["ital", "🧪 Italok"], ["etel", "🍲 Ételek"], ["anyag", "🪨 Alapanyagok"], ["egyeb", "📦 Egyéb"]];
function cat(id) {
  const it = ITEMS[id], g = gearCat(id); if (g) return g;
  if (it.food) return "etel";
  if (BATTLE_ITEMS[id] || it.energy || it.luck || it.recall || /ital|főzet|elixír/i.test(it.name)) return "ital";
  if (["patko", "kulcs", "aranykehely", "szobor"].includes(id) || it.trophy) return "egyeb";
  if (RECIPES[id] && ["asztalos"].includes(RECIPES[id].station) && !["deszka"].includes(id)) return "egyeb";
  return "anyag";
}

/* honnan szerezhető */
function sources(id) {
  const out = [], r = RECIPES[id];
  if (r) out.push(`🔨 Készül: <b>${esc(STATION[r.station] || r.station)}</b> — ${skillName(r.station)} ${r.lvl}. szinttől${r.out > 1 ? `, egyszerre ${r.out} db` : ""}.`);
  const shops = Object.entries(SHOPS).filter(([, s]) => s.buy.includes(id)).map(([k]) => SHOP[k] || k);
  if (shops.length) out.push(`🛒 Kapható: ${shops.join(", ")} (amíg van a polcon).`);
  if (MATERIAL_SOURCE[id]) out.push(`📍 ${esc(MATERIAL_SOURCE[id])}.`);
  if (CROPS[id]) out.push(`🌱 Bérföldön termeszthető (Gazdálkodás ${CROPS[id].lvl}. szinttől, ${CROPS[id].grow} perc).`);
  const farm = Object.entries(WORKS).filter(([k, w]) => (w.item || k) === id && FARM_SPOTS[k]);
  if (farm.length) out.push(`🌾 Gyuri tanyáján gyűjthető (${farm.map(([k]) => FARM_SPOTS[k].label).join(", ")})${farm.some(([, w]) => w.need) ? " — a kőfejtőben szerszám kell" : ""}.`);
  if (id === "kamilla" || id === "csipkebogyo") out.push("🌼 A városban is szedhető (virágok, bokrok).");
  const nodes = Object.values(NODES).filter(n => n.item === id);
  if (nodes.length) out.push(`⛏️ Mélykazamata: ${nodes.map(n => n.name).join(", ")}.`);
  const mobs = Object.entries(ENEMIES).filter(([, e]) => e.drops?.[id]).map(([, e]) => e.name);
  if (mobs.length) out.push(`👾 Szörnyek ejtik: ${mobs.join(", ")}.`);
  const dd = DUNGEON_DROPS[id];
  if (dd) out.push(`👾 A kazamatában (${dd.floor}. szinttől): ${dd.from.map(k => ENEMIES[k]?.name || k).join(", ")}.`);
  if (!out.length) out.push("Nincs ismert forrása (különleges jutalom vagy küldetés).");
  return out;
}
/* mire jó */
function uses(id) {
  const it = ITEMS[id], out = [], g = GEAR[id], b = BATTLE_ITEMS[id];
  if (g && g.slot !== "eszkoz") {
    const st = q => Object.entries(gearStats(id, q)).map(([k, v]) => k === "crit" ? `+${Math.round(v * 1000) / 10}% ${STAT_NAMES.crit[0]}` : `+${v}${STAT_NAMES[k][1]} ${STAT_NAMES[k][0]}`).join(", ");
    out.push(`${g.set === "combat" ? "⚔️ Harci" : "🛠️ Szakmai"} felszerelés — ${PIECE_NAMES[g.slot] || g.slot}, ${TIERS[g.tier].name} fokozat${g.cls ? ` · ${g.cls.map(k => CLASS_HU[k]).join(" / ")}` : ""}${g.set === "combat" && TIERS[g.tier].wl > 1 ? ` · ${TIERS[g.tier].wl}. harci szinttől` : ""}.`);
    out.push(`📈 ★ ${st(1)} · ★★ ${st(2)} · ★★★ ${st(3)}`);
  }
  if (g?.tool) out.push(`🛠️ Eszköz (${TIERS[g.tier].name}): ${TOOL_KINDS[g.tool].use}. ${Object.values(STATION_TOOL).includes(g.tool) ? `Készítéskor +${TOOL_FX.pts[g.tier]} pont minden mini-játékra.` : g.tool === "locsolo" ? `−${Math.round(TOOL_FX.grow[g.tier] * 100)}% növekedési idő.` : `+${TOOL_FX.yield[g.tier]} termés.`}`);
  if (b?.heal) out.push(`❤️ +${b.heal} életerő (csillagonként +15%).`);
  if (b?.mana) out.push(`🔷 +${b.mana} mana.`);
  if (it.food) out.push(`🍽️ Étel: ${it.food} percig jóllakott leszel (+20% tapasztalat).`);
  const sn = snackOf(id, 1); if (sn) out.push(`🥪 Kis falat ${SNACK_MINUTES} percig: ${Object.entries(sn).map(([k, v]) => SNACK_TEXT[k](v)).join(", ")}.`);
  const bf = buffOf(id, 1); if (bf) out.push(`${bf.kind === "combat" ? "⚔️" : "🎓"} ${BUFF_MINUTES} percig: ${bf.kind === "combat" ? `+${bf.pct}% támadás és védelem` : `+${bf.pct}% szakmai tapasztalat${bf.pts ? `, +${bf.pts} pont a mini-játékokra` : ""}`}${bf.mpRegen ? `, ${bf.mpRegen}%-kal gyorsabb mana` : ""}${bf.eregen ? `, ${bf.eregen}%-kal gyorsabb energia` : ""}.`);
  if (it.energy) out.push(`⚡ +${it.energy} energia a tanyai munkákhoz.`);
  if (it.luck) out.push("🍀 Egy óráig szerencse: dupla zsákmány, +10% kritikus, jobb csillagú gyűjtés.");
  if (it.recall) out.push("📜 A kazamatából egy pillanat alatt a bejárathoz visz.");
  if (hasQ(id)) out.push("⭐ Csillagos alapanyag: jobb csillagú tárgyhoz a gyengébb csillagúból több kell — csillagonként háromszor annyi (★★★-hoz 2 helyett 6 db ★★ vagy 18 db ★).");
  out.push(`💰 Érték: ${moneyText(it.value)}`);
  return out;
}
const usedIn = id => Object.entries(RECIPES).filter(([, r]) => r.in[id]).map(([k]) => k);

/* receptfa: kinyitható ágak, összeszorzott mennyiségekkel (a csillag nélküli kellékek is) */
function tree(id, n = 1, depth = 0, seen = new Set()) {
  const r = RECIPES[id], name = `${ico(id, "")} <span class="wk-link" data-go="${id}">${esc(ITEMS[id]?.name || id)}</span>`;
  if (!r || depth > 8 || seen.has(id)) return `<div class="leaf">${n > 1 ? `<b>${n}×</b> ` : ""}${name} <small style="color:var(--muted)">${r ? "" : "— alapanyag"}</small></div>`;
  const batches = Math.ceil(n / (r.out || 1)), s2 = new Set(seen).add(id);
  return `<details ${depth < 1 ? "open" : ""}><summary>${n > 1 ? `<b>${n}×</b> ` : ""}${name} <small style="color:var(--muted)">— ${esc(STATION[r.station] || r.station)}, ${r.lvl}. szint${batches > 1 ? `, ${batches} adag` : ""}</small></summary>
    ${Object.entries(r.in).map(([k, m]) => tree(k, m * batches, depth + 1, s2)).join("")}</details>`;
}
/* az összes nyersanyag (a fa levelei) */
function rawTotals(id, n = 1, acc = {}, seen = new Set()) {
  const r = RECIPES[id];
  if (!r || seen.has(id)) { acc[id] = (acc[id] || 0) + n; return acc; }
  const batches = Math.ceil(n / (r.out || 1)), s2 = new Set(seen).add(id);
  for (const [k, m] of Object.entries(r.in)) rawTotals(k, m * batches, acc, s2);
  return acc;
}

let q = "", ccat = "", sel = null;
const all = Object.keys(ITEMS).filter(id => !ITEMS[id].trophy && !ITEMS[id].recipe).sort((a, b) => ITEMS[a].name.localeCompare(ITEMS[b].name, "hu"));
function renderCats() {
  $("wkCats").innerHTML = [["", "Mind"], ...CATS].map(([k, n]) => `<button type="button" data-c="${k}" class="${ccat === k ? "on" : ""}">${n}</button>`).join("");
}
function renderList() {
  const norm = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const nq = norm(q);
  const list = all.filter(id => (!ccat || cat(id) === ccat) && (!nq || norm(ITEMS[id].name).includes(nq)));
  $("wkList").innerHTML = list.map(id => { const r = RECIPES[id];
    return `<button type="button" class="wk-it ${sel === id ? "on" : ""}" data-go="${id}">${ico(id)}<span><b>${esc(ITEMS[id].name)}</b><small>${r ? `${esc(SHOP[r.station] || STATION[r.station] || r.station)}, ${r.lvl}. sz.` : GATHERED.has(id) || CROPS[id] ? "gyűjtött" : "bolti / ritka"}</small></span></button>`; }).join("")
    || `<p style="color:var(--muted)">Nincs találat.</p>`;
}
function renderDet() {
  if (!sel) return;
  const id = sel, it = ITEMS[id], r = RECIPES[id], u = usedIn(id), raw = r ? rawTotals(id) : null;
  $("wkDet").innerHTML = `<h2>${ico(id)} ${esc(it.name)}</h2><p><span class="wk-tag">${esc((CATS.find(([k]) => k === cat(id)) || [, ""])[1])}</span></p>
    <h3>Mire jó</h3><ul>${uses(id).map(t => `<li>${t}</li>`).join("")}</ul>
    <h3>Hol szerezhető</h3><ul>${sources(id).map(t => `<li>${t}</li>`).join("")}</ul>
    ${r ? `<h3>Recept</h3><p class="wk-sum" style="margin-top:0">📜 ${r.lvl <= 1 ? "Alapból ismert recept." : r.lvl <= 5 ? `A recept-lapot megveheted: ${esc(SHOP[r.station] || "Piac")} (${r.lvl}. szint).` : "Ritka recept: a Mélykazamata ládáiban található, a szörnyek is ejthetik — vagy kérd a Kérések falán."}</p><p>${Object.entries(r.in).map(([k, n]) => `${ico(k, "")} <span class="wk-link" data-go="${k}">${esc(ITEMS[k]?.name || k)}</span> ×${n}`).join(" · ")}${r.out > 1 ? ` → <b>${r.out} db</b>` : ""}</p>
      <p style="color:var(--muted);font-size:13px">Lépések: ${r.stages.map(s => STAGE_NAMES[s] || s).join(" → ")}</p>
      <h3>🌳 Receptfa</h3><div class="wk-tree">${tree(id)}</div>
      <p class="wk-sum">Nyersanyagban összesen: ${Object.entries(raw).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${ico(k, "")} ${esc(ITEMS[k]?.name || k)} ×${n}`).join(" · ")}</p>` : ""}
    ${u.length ? `<h3>Mihez kell (${u.length})</h3><p>${u.map(k => `${ico(k, "")} <span class="wk-link" data-go="${k}">${esc(ITEMS[k].name)}</span>`).join(" · ")}</p>` : ""}`;
  $("wkDet").scrollTop = 0;
}
function go(id) {   // 12-06: a leírás rögtön a szemed elé ugrik (gépen és telefonon is)
  sel = id; renderList(); renderDet(); history.replaceState(null, "", "#" + id);
  const top = $("wkDet").getBoundingClientRect().top + scrollY - 80;
  if (Math.abs(scrollY - top) > 40) scrollTo({ top: Math.max(0, top), behavior: "smooth" });
}
$("wkQ").addEventListener("input", e => { q = e.target.value; renderList(); });
$("wkCats").addEventListener("click", e => { const b = e.target.closest("button[data-c]"); if (b) { ccat = b.dataset.c; renderCats(); renderList(); } });
document.addEventListener("click", e => { const g = e.target.closest("[data-go]"); if (g && ITEMS[g.dataset.go]) { e.preventDefault(); go(g.dataset.go); } });
/* 12-06: Frissítések fül — verziók újdonságokkal, egyensúly-változásokkal, javításokkal */
const huDate = d => new Date(d + "T12:00:00").toLocaleDateString("hu-HU", { year: "numeric", month: "long", day: "numeric" });
function renderLog() {
  const sec = (t, list) => list?.length ? `<h3>${t}</h3><ul>${list.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
  $("wkLog").innerHTML = CHANGELOG.map((c, i) => `<article class="wk-ver ${i ? "" : "latest"}" id="v${c.v}"><h2><span class="wk-v">v${esc(c.v)}</span> ${esc(c.title)} <small>${huDate(c.date)}${i ? "" : " · legújabb"}</small></h2>
    ${sec("✨ Újdonságok", c.new)}${sec("⚖️ Egyensúly", c.balance)}${sec("🐞 Javítások", c.fix)}</article>`).join("");
}
function tab(t) {
  const log = t === "frissitesek";
  $("wkLog").hidden = !log; $("wkItems").hidden = log;
  $("wkTabs").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.tab === t));
  if (log) { renderLog(); history.replaceState(null, "", "#frissitesek"); } else if (location.hash === "#frissitesek") history.replaceState(null, "", location.pathname);
}
$("wkTabs").addEventListener("click", e => { const b = e.target.closest("button[data-tab]"); if (b) tab(b.dataset.tab); });
$("wkVer").innerHTML = `<b>Jelenlegi verzió: v${esc(GAME_VERSION)}</b> · `;
renderCats(); renderList();
const h = decodeURIComponent(location.hash.slice(1)); if (h === "frissitesek" || /^v\d/.test(h)) tab("frissitesek"); else if (ITEMS[h]) go(h);
