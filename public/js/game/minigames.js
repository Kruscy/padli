/* ── Mini-játékok a készítéshez: mindegyik 0–100 pontot ad, ebből lesz a minőség (craft-data.js qualityOf) ──
   Telefonon a nagy gombbal, gépen szóközzel is játszható. A szerver ellenőrzi az eltelt időt is. */
import { ITEMS, STAGE_NAMES } from "./craft-data.js?v=20261205a";

const HELP = {
  heat: "Tartsd a vasat a zöld sávban! Nyomkodd a fújtatót, de ne hevítsd túl.",
  hammer: "Üss, amikor a jel a zöld sávban van! 5 ütés.",
  quench: "Mártsd vízbe, amikor a vas színe a jelölt sávba ér! Csak egy esélyed van.",
  grind: "Őröld a mozsárban: nyomkodd, amíg a finomság a zöld sávba ér. Ne őröld túl!",
  dry: "Szárítsd: vedd le a tűzről, amikor a színe a jelölt sávba ér!",
  mix: "Adagold az összetevőket a recept arányában, aztán keverd felváltva jobbra-balra!",
  distill: "Tartsd a lángot a zöld sávban: a sáv lassan vándorol. Csak így lesz tiszta a párlat.",
};
const BTN = { heat: "🔥 Fújtató", hammer: "🔨 Ütés", quench: "💧 Bele!", grind: "🥣 Őrlés", dry: "✋ Most!", distill: "🔥 Láng" };

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const clamp = v => Math.max(0, Math.min(100, v));

/* Egy vízszintes sáv: zóna (zöld), kitöltés vagy jelölő */
function bar(box) {
  const b = h("div", "mg-bar"), zone = h("div", "mg-zone"), fill = h("div", "mg-fill"), mark = h("div", "mg-mark");
  b.append(zone, fill, mark); box.appendChild(b);
  return {
    zone(a, z) { zone.style.left = a + "%"; zone.style.width = (z - a) + "%"; },
    fill(v, color) { fill.style.width = clamp(v) + "%"; if (color) fill.style.background = color; },
    mark(v) { mark.style.left = clamp(v) + "%"; mark.hidden = false; },
    hideMark() { mark.hidden = true; },
  };
}
const heatColor = v => `hsl(${Math.max(0, 50 - v * 0.5)}, 95%, ${35 + v * 0.3}%)`;
const dryColor = v => `hsl(${110 - v * 0.85}, ${70 - v * 0.2}%, ${45 - v * 0.15}%)`;

/* Közös keret: leírás → Kezdés → játék → eredmény */
function frame(root, stage, idx, total) {
  root.innerHTML = "";
  root.append(h("div", "mg-title", `${idx + 1}/${total} · ${STAGE_NAMES[stage]}`), h("p", "mg-help", HELP[stage]));
  const area = h("div", "mg-area"); root.appendChild(area);
  const ctl = h("div", "mg-ctl"); root.appendChild(ctl);
  return { area, ctl };
}
function bigButton(ctl, label, onPress) {
  const b = h("button", "mg-big", label); b.type = "button";
  b.addEventListener("pointerdown", e => { e.preventDefault(); onPress(); });
  ctl.appendChild(b);
  const key = e => { if (e.code === "Space") { e.preventDefault(); if (!e.repeat) onPress(); } };
  addEventListener("keydown", key);
  return () => removeEventListener("keydown", key);
}
const waitStart = (ctl, text = "Kezdés") => new Promise(res => {
  const b = h("button", "mg-start", text); b.type = "button";
  b.addEventListener("click", () => { b.remove(); res(); }, { once: true });
  ctl.appendChild(b);
});
const raf = fn => new Promise(res => { const t0 = performance.now(); const step = now => { if (fn(now - t0) === false) res(); else requestAnimationFrame(step); }; requestAnimationFrame(step); });

/* hőntartás (hevítés, lepárlás) */
async function holdGame(area, ctl, { dur, decay, push, zone, drift, label, color }) {
  const B = bar(area); B.hideMark();
  let v = 20, inZone = 0, counted = 0, last = 0;
  const off = bigButton(ctl, label, () => { v = clamp(v + push); });
  await raf(t => {
    const dt = (t - last) / 1000; last = t;
    v = clamp(v - decay * dt);
    const shift = drift ? Math.sin(t / 1300) * drift : 0;
    const a = zone[0] + shift, z = zone[1] + shift;
    B.zone(a, z); B.fill(v, color(v));
    if (t > 1000) { counted += dt; if (v >= a && v <= z) inZone += dt; }
    return t < dur;
  });
  off();
  return Math.round(clamp(inZone / Math.max(.001, counted) * 105));
}

/* ütés a mozgó jelzővel */
async function hammerGame(area, ctl) {
  const B = bar(area); const hits = h("div", "mg-hits"); area.appendChild(hits);
  let pos = 0, scores = [], center = 35 + Math.random() * 30, period = 1300, t0 = performance.now();
  B.zone(center - 7, center + 7);
  let done = false;
  const off = bigButton(ctl, BTN.hammer, () => {
    if (done) return;
    const s = Math.max(0, Math.round(100 - Math.abs(pos - center) * 5));
    scores.push(s);
    hits.textContent = scores.map(x => x >= 80 ? "✨" : x >= 50 ? "👍" : "💥").join(" ");
    area.classList.remove("mg-flash"); void area.offsetWidth; area.classList.add("mg-flash");
    if (scores.length >= 5) done = true;
    else { center = 25 + Math.random() * 50; B.zone(center - 7, center + 7); period *= 0.92; }
  });
  await raf(() => {
    const t = (performance.now() - t0) % (2 * period);
    pos = t < period ? t / period * 100 : 200 - t / period * 100;
    B.mark(pos); B.fill(0);
    return !done && performance.now() - t0 < 20000;
  });
  off();
  while (scores.length < 5) scores.push(0);
  return Math.round(scores.reduce((a, b) => a + b, 0) / 5);
}

/* egyszeri időzítés (edzés, szárítás) */
async function timingGame(area, ctl, { dur, color, label }) {
  const B = bar(area); B.hideMark();
  const a = 62 + Math.random() * 18, z = a + 10;
  B.zone(a, z);
  let v = 0, hit = null;
  const off = bigButton(ctl, label, () => { if (hit == null) hit = v; });
  await raf(t => { v = clamp(t / dur * 100); B.fill(v, color(v)); return hit == null && t < dur; });
  off();
  if (hit == null) return 0;
  B.mark(hit);
  const mid = (a + z) / 2;
  return hit >= a && hit <= z ? Math.round(100 - Math.abs(hit - mid) * 3) : Math.max(0, Math.round(60 - Math.min(Math.abs(hit - a), Math.abs(hit - z)) * 6));
}

/* őrlés: nyomkodás a célsávig */
async function grindGame(area, ctl) {
  const B = bar(area); B.hideMark();
  const a = 68, z = 84; B.zone(a, z);
  let v = 0;
  const off = bigButton(ctl, BTN.grind, () => { v = clamp(v + 3.2 + Math.random() * 1.6); });
  const timer = h("div", "mg-hits"); area.appendChild(timer);
  await raf(t => { B.fill(v, "#a16207"); timer.textContent = `${Math.max(0, (5 - t / 1000)).toFixed(1)} mp`; return t < 5000; });
  off();
  return v >= a && v <= z ? 100 : Math.max(0, Math.round(100 - Math.min(Math.abs(v - a), Math.abs(v - z)) * 4));
}

/* keverés: arány + kevergetés */
async function mixGame(area, ctl, recipe) {
  const target = recipe.mix, keys = Object.keys(target);
  const tsum = keys.reduce((s, k) => s + target[k], 0);
  const add = Object.fromEntries(keys.map(k => [k, 0]));
  area.innerHTML = `<p class="mg-ratio">Arány: ${keys.map(k => `${ITEMS[k].name} <b>${target[k]}</b>`).join(" : ")}</p>`;
  const comp = h("div", "mg-comp"); area.appendChild(comp);
  const draw = () => {
    const tot = keys.reduce((s, k) => s + add[k], 0) || 1;
    comp.innerHTML = keys.map((k, i) => `<span style="width:${add[k] / tot * 100}%;background:hsl(${i * 110 + 20},60%,50%)"></span>`).join("");
  };
  const row = h("div", "mg-adds"); ctl.appendChild(row);
  for (const [i, k] of keys.entries()) {
    const b = h("button", "mg-add", `<span style="color:hsl(${i * 110 + 20},70%,60%)">●</span> ${ITEMS[k].name} <b>0</b>`); b.type = "button";
    b.addEventListener("click", () => { if (keys.reduce((s, x) => s + add[x], 0) >= 16) return; add[k]++; b.querySelector("b").textContent = add[k]; draw(); });
    row.appendChild(b);
  }
  const reset = h("button", "mg-add", "↺ Újra"); reset.type = "button";
  reset.addEventListener("click", () => { for (const k of keys) add[k] = 0; row.querySelectorAll("b").forEach(b => b.textContent = 0); draw(); });
  row.appendChild(reset);
  draw();
  await waitStart(ctl, "Megvan, keverés!");
  row.remove();
  const tot = keys.reduce((s, k) => s + add[k], 0);
  let errSum = 0;
  for (const k of keys) errSum += Math.abs((tot ? add[k] / tot : 0) - target[k] / tsum);
  const ratio = tot < tsum ? 0 : clamp(100 - errSum * 160);
  // kevergetés: felváltva bal/jobb, 4 mp
  const stir = h("div", "mg-hits", "Keverd: felváltva ⟲ és ⟳!"); area.appendChild(stir);
  const two = h("div", "mg-adds"); ctl.appendChild(two);
  let lastSide = null, alt = 0;
  for (const side of ["⟲", "⟳"]) {
    const b = h("button", "mg-big", side); b.type = "button";
    b.addEventListener("pointerdown", e => { e.preventDefault(); if (side !== lastSide) { alt++; lastSide = side; stir.textContent = "🌀".repeat(Math.min(14, alt)); } });
    two.appendChild(b);
  }
  await raf(t => t < 4000);
  two.remove();
  return Math.round(ratio * 0.75 + clamp(alt / 14 * 100) * 0.25);
}

/* Egy recept összes szakasza egymás után → pontszámok */
export async function runStages(root, recipe, stages) {
  const scores = [];
  for (const [i, st] of stages.entries()) {
    const { area, ctl } = frame(root, st, i, stages.length);
    if (st !== "mix") await waitStart(ctl);
    let s;
    if (st === "heat") s = await holdGame(area, ctl, { dur: 6500, decay: 24, push: 11, zone: [56, 78], label: BTN.heat, color: heatColor });
    else if (st === "distill") s = await holdGame(area, ctl, { dur: 7500, decay: 15, push: 7.5, zone: [60, 74], drift: 12, label: BTN.distill, color: () => "#a855f7" });
    else if (st === "hammer") s = await hammerGame(area, ctl);
    else if (st === "quench") s = await timingGame(area, ctl, { dur: 3200, color: heatColor, label: BTN.quench });
    else if (st === "dry") s = await timingGame(area, ctl, { dur: 6000, color: dryColor, label: BTN.dry });
    else if (st === "grind") s = await grindGame(area, ctl);
    else if (st === "mix") s = await mixGame(area, ctl, recipe);
    scores.push(s);
    ctl.innerHTML = "";
    area.appendChild(h("div", "mg-score", `${s >= 85 ? "Tökéletes!" : s >= 60 ? "Szép munka!" : s >= 25 ? "Megjárja." : "Ez nem sikerült..."} <b>${s}</b> pont`));
    await new Promise(r => setTimeout(r, 1100));
  }
  return scores;
}
