/* ── Pékség: reggeli műszak ──
   Kemence (3–5 hely): kiválasztott tésztát betolni, aranybarnán kivenni (korán nyers, későn odaég).
   Pult: a vevők sorban kérnek; ha megvan a polcon, koppints rájuk. A türelmük fogy; ha elfogy, elmennek.
   A szint (bakery_level) szerint nő a kemence, és új pékáruk jönnek. */
import { toast, closePanel, loadState } from "./ui.js?v=20261209k";

const $ = id => document.getElementById(id);
const PRODUCTS = [
  { id: "kenyer", name: "Kenyér", emoji: "🍞", bake: 9, lvl: 1 },
  { id: "kifli",  name: "Kifli",  emoji: "🥐", bake: 5, lvl: 1 },
  { id: "perec",  name: "Perec",  emoji: "🥨", bake: 6.5, lvl: 2 },
  { id: "kalacs", name: "Kalács", emoji: "🥯", bake: 11, lvl: 3 },
  { id: "retes",  name: "Rétes",  emoji: "🥧", bake: 13, lvl: 5 },
];
const FACES = ["🧑", "👩", "👨‍🦰", "👵", "🧔", "👩‍🦱", "👴", "🧑‍🎨", "👱‍♀️", "🧕"];
const busyFlag = { on: false };
export const bakeryRunning = () => busyFlag.on;

async function api(path, body) {
  const r = await fetch("/api/game/" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Hiba történt.");
  return j;
}

export async function startBakery() {
  let st;
  try { st = await api("bakery/start"); } catch (e) { return toast(e.message, true); }
  const L = st.level, slotsN = Math.min(5, 3 + Math.floor((L - 1) / 2)), prods = PRODUCTS.filter(p => p.lvl <= L);
  const spawnEvery = Math.max(3.2, 7 - L * 0.5), patience = Math.max(12, 24 - L * 1.5);
  const S = { t: 0, sel: prods[0].id, slots: Array.from({ length: slotsN }, () => null), shelf: Object.fromEntries(prods.map(p => [p.id, 0])),
              queue: [], nextCust: 1.5, served: 0, perfect: 0, burnt: 0, wasted: 0, lost: 0, coins: 0 };
  $("gpTitle").innerHTML = `🥖 Reggeli műszak a Pékségben · ${L}. szint`;
  $("gpBody").onclick = null;
  $("gpBody").innerHTML = `
    <div class="bk-top"><span id="bkTime">⏱️ ${st.duration}</span><span id="bkStat">😊 0 · 💰 0 bronz</span></div>
    <h4>Pult — koppints a vevőre, ha megvan, amit kér</h4><div class="bk-queue" id="bkQueue"></div>
    <h4>Kemence — tolj be tésztát, és vedd ki aranybarnán!</h4><div class="bk-oven" id="bkOven"></div>
    <h4>Tészta</h4><div class="bk-prods" id="bkProds">${prods.map(p => `<button type="button" data-p="${p.id}">${p.emoji} ${p.name}</button>`).join("")}</div>
    <h4>Polc</h4><div class="bk-shelf" id="bkShelf"></div>`;
  $("gpClose").hidden = true; $("gPanel").hidden = false;
  busyFlag.on = true;

  const prod = id => PRODUCTS.find(p => p.id === id);
  const doneness = s => s.t / prod(s.p).bake;                         // 1 = tökéletes
  const stateOf = d => d < 0.7 ? "nyers" : d < 0.88 ? "sápadt" : d <= 1.15 ? "arany" : d <= 1.3 ? "barna" : "égett";
  const render = () => {
    $("bkTime").textContent = `⏱️ ${Math.max(0, Math.ceil(st.duration - S.t))}`;
    $("bkStat").textContent = `😊 ${S.served} · 😞 ${S.lost} · 💰 ${S.coins} bronz`;
    $("bkProds").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.p === S.sel));
    $("bkShelf").innerHTML = prods.map(p => `<span class="${S.shelf[p.id] ? "" : "dim"}">${p.emoji} ${S.shelf[p.id]}</span>`).join("");
    $("bkOven").innerHTML = S.slots.map((s, i) => {
      if (!s) return `<button type="button" class="bk-slot empty" data-slot="${i}">➕<small>${prod(S.sel).emoji} be</small></button>`;
      const d = doneness(s), stt = stateOf(d), pct = Math.min(100, d / 1.3 * 100);
      return `<button type="button" class="bk-slot ${stt}" data-slot="${i}"><span>${prod(s.p).emoji}</span>
        <i style="width:${pct}%"></i><b class="gold" style="left:${0.88 / 1.3 * 100}%;width:${(1.15 - 0.88) / 1.3 * 100}%"></b><small>${stt}</small></button>`;
    }).join("");
    $("bkQueue").innerHTML = S.queue.map((c, i) => `<button type="button" class="bk-cust ${S.shelf[c.want] ? "ready" : ""}" data-cust="${i}">
      <span>${c.face}</span><b>${prod(c.want).emoji}</b><i style="width:${Math.max(0, c.left / c.max * 100)}%"></i></button>`).join("") || '<p class="gmuted">Most épp nincs vevő…</p>';
  };
  // lenyomásra reagálunk (a gombok 5-ször másodpercenként újrarajzolódnak, a „click” elveszhetne)
  $("gpBody").onpointerdown = e => {
    const b = e.target.closest("button"); if (!b) return;
    e.preventDefault();
    if (b.dataset.p) { S.sel = b.dataset.p; return render(); }
    if (b.dataset.slot != null) {
      const i = +b.dataset.slot, s = S.slots[i];
      if (!s) { S.slots[i] = { p: S.sel, t: 0 }; return render(); }
      const d = doneness(s), stt = stateOf(d);
      if (stt === "nyers") { S.wasted++; toast("Még nyers volt… kidobva.", true); }
      else if (stt === "égett") { S.burnt++; toast("Odaégett! 🔥", true); }
      else { S.shelf[s.p]++; if (stt === "arany") S.perfect++; }
      S.slots[i] = null; return render();
    }
    if (b.dataset.cust != null) {
      const i = +b.dataset.cust, c = S.queue[i];
      if (!S.shelf[c.want]) { toast(`Nincs a polcon: ${prod(c.want).name}`, true); return; }
      S.shelf[c.want]--; S.served++;
      const tip = Math.round(4 + c.left / c.max * 4); S.coins += tip;
      S.queue.splice(i, 1); return render();
    }
  };
  // időzítés
  let last = performance.now(), drawnAt = 0;
  await new Promise(resolve => {
    const tick = now => {
      const dt = Math.min(0.25, (now - last) / 1000); last = now;
      S.t += dt;
      for (const s of S.slots) if (s) s.t += dt;
      for (const c of S.queue) c.left -= dt;
      const gone = S.queue.filter(c => c.left <= 0).length;
      if (gone) { S.lost += gone; S.queue = S.queue.filter(c => c.left > 0); }
      S.nextCust -= dt;
      if (S.nextCust <= 0 && S.queue.length < 4) {
        S.queue.push({ face: FACES[Math.floor(Math.random() * FACES.length)], want: prods[Math.floor(Math.random() * prods.length)].id, left: patience, max: patience });
        S.nextCust = spawnEvery * (0.7 + Math.random() * 0.6);
      }
      if (now - drawnAt > 200) { drawnAt = now; render(); }
      if (S.t >= st.duration) return resolve();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  busyFlag.on = false;
  $("gpBody").onpointerdown = null;
  $("gpClose").hidden = false;
  try {
    const j = await api("bakery/finish", { token: st.token, served: S.served, perfect: S.perfect, burnt: S.burnt, wasted: S.wasted, lost: S.lost, shelf: S.shelf });
    const r = j.result;
    $("gpTitle").textContent = "🥖 Vége a műszaknak!";
    $("gpBody").innerHTML = `<div class="gresult"><h3>${r.levelUp ? "🎉 Szintlépés! Nagyobb kemence vár!" : "Szép munka!"}</h3>
      <p>Kiszolgált vevők: <b>${r.served}</b> · aranybarna pékáru: <b>${r.perfect}</b> · odaégett: ${r.burnt} · elment: ${r.lost}</p>
      <p>${j.msg}</p></div><div class="gbtns"><button type="button" id="bkAgain">Még egy műszak</button></div>`;
    $("bkAgain").onclick = () => startBakery();
    loadState();
  } catch (e) { toast(e.message, true); closePanel(); }
}
