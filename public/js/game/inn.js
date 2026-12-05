/* ── Fogadó: felszolgálós memóriajáték (a vendég „elmondja”, a pultnál visszamondod, aztán kiviszed) ── */
import { toast, closePanel } from "./ui.js?v=20261206a";

const $ = id => document.getElementById(id);
export const DISHES = [
  { name: "Gulyás",  emoji: "🍲", color: "#dc2626" },
  { name: "Sör",     emoji: "🍺", color: "#eab308" },
  { name: "Saláta",  emoji: "🥗", color: "#16a34a" },
  { name: "Víz",     emoji: "💧", color: "#2563eb" },
  { name: "Bor",     emoji: "🍷", color: "#9333ea" },
  { name: "Lángos",  emoji: "🫓", color: "#ea580c" },
];
let shift = null;
export const innShift = () => shift;

async function api(path, body) {
  const r = await fetch("/api/game/" + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Hiba történt.");
  if ("shift" in j) { shift = j.shift; hud(); }
  return j;
}
export async function loadShift() { try { await api("inn"); } catch { shift = null; hud(); } }

export function hud(inInn = true) {
  const el = $("gInn"); if (!el) return;
  if (!shift || !inInn) { el.hidden = true; return; }
  const what = shift.stage === "taken" ? "🧠 fejben a rendelés → irány a pult!" : shift.stage === "carry" ? "🍽️ tálca a kezedben → vidd ki!" : "🙋 kérdezz meg egy vendéget";
  el.hidden = false;
  el.innerHTML = `🍺 Felszolgálás · ${shift.level}. szint (${shift.len} tétel) · erszény: ${shift.wallet} bronz · ${what}`;
}

/* panel a fogadós játékhoz (a közös panelt használja) */
function panel(title, html) {
  $("gpTitle").innerHTML = title; $("gpBody").innerHTML = html; $("gpBody").onclick = null; $("gpClose").hidden = false; $("gPanel").hidden = false;
  return $("gpBody");
}
const pads = n => `<div class="inn-pads n${n}">${DISHES.slice(0, n).map((d, i) => `<button type="button" class="inn-pad" data-i="${i}" style="--c:${d.color}"><span>${d.emoji}</span><small>${d.name}</small></button>`).join("")}</div>`;

export async function startShift() {
  try { const j = await api("inn/start", {}); toast(j.msg); } catch (e) { toast(e.message, true); }
}

/* vendégnél: rendelés felvétele, vagy ha az ő tálcája van nálad, tálalás */
export async function guestTap(npc) {
  if (!shift) return toast("Előbb szólj a Fogadósnak, hogy felszolgálnál!", true);
  if (shift.stage === "carry") {
    if (shift.guest !== npc.id) return toast("Ez nem az ő rendelése! Keresd meg, kié a tálca.", true);
    try { const j = await api("inn/serve", { guest: npc.id }); toast(j.msg); } catch (e) { toast(e.message, true); }
    return;
  }
  if (shift.stage === "taken" && !confirm("Már fejben van egy rendelés. Elfelejted, és ezt a vendéget kérdezed meg?")) return;
  let r;
  try { r = await api("inn/take", { guest: npc.id }); } catch (e) { return toast(e.message, true); }
  const body = panel(`🗣️ A vendég rendel (${r.seq.length} tétel)`, `<p class="gmuted">Figyelj: ebben a sorrendben kéri!</p>${pads(r.ncolors)}<div class="inn-dots" id="innDots"></div>`);
  $("gpClose").hidden = true;
  body.querySelectorAll(".inn-pad").forEach(b => b.disabled = true);
  const padsEl = [...body.querySelectorAll(".inn-pad")];
  await new Promise(res => setTimeout(res, 700));
  for (const [k, i] of r.seq.entries()) {
    padsEl[i].classList.add("lit");
    $("innDots").textContent = "●".repeat(k + 1);
    await new Promise(res => setTimeout(res, r.speed));
    padsEl[i].classList.remove("lit");
    await new Promise(res => setTimeout(res, Math.round(r.speed * 0.35)));
  }
  body.insertAdjacentHTML("beforeend", `<p class="inn-hint">Jegyezd meg! Most menj vissza a pulthoz, és mondd el a Fogadósnak.</p><div class="gbtns"><button type="button" id="innOk">Megjegyeztem</button></div>`);
  $("gpClose").hidden = false;
  $("innOk").onclick = () => closePanel();
}

/* a pultnál: visszamondás ugyanabban a sorrendben */
export function recite() {
  if (!shift || shift.stage !== "taken") return false;
  const n = shift.ncolors, len = shift.len, answer = [];
  const body = panel("🍳 Mondd fel a Fogadósnak!", `<p class="gmuted">Nyomd meg a tételeket ugyanabban a sorrendben, ahogy a vendég kérte (${len} tétel).</p>${pads(n)}<div class="inn-dots" id="innDots"></div><div class="gbtns"><button type="button" id="innUndo" class="ghost">↺ Újrakezdem</button></div>`);
  const dots = () => { $("innDots").textContent = "●".repeat(answer.length) + "○".repeat(len - answer.length); };
  dots();
  body.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "innUndo") { answer.length = 0; return dots(); }
    if (b.dataset.i == null || answer.length >= len) return;
    answer.push(+b.dataset.i); b.classList.add("lit"); setTimeout(() => b.classList.remove("lit"), 180); dots();
    if (answer.length === len) {
      try {
        const j = await api("inn/recite", { answer });
        closePanel(); toast(j.msg, !j.ok);
        if (!j.ok) panel("😬 Nem egészen...", `<p>A vendég ezt kérte:</p><p class="inn-seq">${j.correct.map(i => DISHES[i].emoji).join(" ")}</p><p class="gmuted">Semmi baj, kérdezz meg egy másik vendéget! (A rendelések egy tétellel rövidebbek lettek.)</p>`);
      } catch (er) { toast(er.message, true); }
    }
  };
  return true;
}
