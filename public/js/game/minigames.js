/* ── Mini-játékok a készítéshez: mindegyik 0–100 pontot ad, ebből lesz a minőség (craft-data.js qualityOf) ──
   Telefonon a nagy gombbal, gépen szóközzel is játszható. A szerver ellenőrzi az eltelt időt is. */
import { ITEMS, STAGE_NAMES } from "./craft-data.js?v=20261208w";

const HELP = {
  heat: "Tartsd a vasat a zöld sávban! Nyomkodd a fújtatót, de ne hevítsd túl.",
  hammer: "Üss, amikor a jel a zöld sávban van! 5 ütés.",
  quench: "Mártsd vízbe, amikor a vas színe a jelölt sávba ér! Csak egy esélyed van.",
  grind: "Őröld a mozsárban: nyomkodd, amíg a finomság a zöld sávba ér. Ne őröld túl!",
  dry: "Szárítsd: vedd le a tűzről, amikor a színe a jelölt sávba ér!",
  mix: "Adagold az összetevőket a recept arányában, aztán keverd felváltva jobbra-balra!",
  distill: "Tartsd a lángot a zöld sávban: a sáv lassan vándorol. Csak így lesz tiszta a párlat.",
  chop: "Szeletelj! Nyomd meg a megjelenő nyilakat sorban, minél gyorsabban és pontosabban.",
  fry: "Tartsd a serpenyő hőjét a zöld sávban, különben odaég!",
  cook: "Főzd lassú tűzön: tartsd a hőt a zöld sávban.",
  bake: "Vedd ki a kemencéből, amikor szép aranybarna!",
  knead: "Dagassz! Nyomkodd felváltva a két gombot ütemesen.",
  saw: "Fűrészelj! Húzd felváltva előre-hátra, egyenletesen.",
  plane: "Gyalulj egyenletes erővel: tartsd a nyomást a zöld sávban.",
  sand: "Csiszold simára: nyomkodd, amíg a felület a zöld sávba ér. Túl ne csiszold!",
  sneak: "Lopakodj! Tartsd a lépteid zaját a zöld sávban: ha túl hangos vagy, megneszel.",
  trap: "Állítsd élesre a csapdát, amikor a szerkezet a jelölt sávba ér!",
  strike: "Most! Sújts le, amikor a jel a zöld sávban van! 5 csapás.",
  // gyűjtőmunkák (12-05)
  dig: "Áss! Nyomkodd a gombot, amíg a gödör a zöld sávba ér — túl mélyre ne áss!",
  pick: "Szedd le, amikor a jel a zöld sávban van! 5 szem/termés.",
  reap: "Arass ütemesen: suhints felváltva jobbra-balra, egyenletesen!",
  milk: "Fejj! Felváltva a két kézzel, nyugodt, egyenletes ütemben.",
  eggs: "Óvatosan nyúlj be a tyúk alá: akkor vedd ki a tojást, amikor a jel a sávba ér!",
  smoke: "Tartsd a füstöt a zöld sávban: ha kevés, a méhek csípnek, ha sok, elszállnak. A sáv lassan vándorol.",
  draw: "Húzd fel a vödröt egyenletes erővel: tartsd a kötelet a zöld sávban!",
  chopwood: "Vágd a fát! Csapj le, amikor a jel a zöld sávban van — 5 csapás.",
  mine: "Bányássz! Üss a csákánnyal, amikor a jel a zöld sávban van — 5 ütés.",
};
const BTN = { strike: "⚔️ Csapás", heat: "🔥 Fújtató", hammer: "🔨 Ütés", quench: "💧 Bele!", grind: "🥣 Őrlés", dry: "✋ Most!", distill: "🔥 Láng",
  fry: "🔥 Láng", cook: "🔥 Láng", bake: "🧤 Kiveszem!", plane: "🪵 Tolás", sand: "🧽 Csiszolás" };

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
async function hammerGame(area, ctl, label = BTN.hammer, icons = ["✨", "👍", "💥"]) {
  const B = bar(area); const hits = h("div", "mg-hits"); area.appendChild(hits);
  let pos = 0, scores = [], center = 35 + Math.random() * 30, period = 1300, t0 = performance.now();
  B.zone(center - 7, center + 7);
  let done = false;
  const off = bigButton(ctl, label, () => {
    if (done) return;
    const s = Math.max(0, Math.round(100 - Math.abs(pos - center) * 5));
    scores.push(s);
    hits.textContent = scores.map(x => x >= 80 ? icons[0] : x >= 50 ? icons[1] : icons[2]).join(" ");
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
async function grindGame(area, ctl, label = BTN.grind, color = "#a16207") {
  const B = bar(area); B.hideMark();
  const a = 68, z = 84; B.zone(a, z);
  let v = 0;
  const off = bigButton(ctl, label, () => { v = clamp(v + 3.2 + Math.random() * 1.6); });
  const timer = h("div", "mg-hits"); area.appendChild(timer);
  await raf(t => { B.fill(v, color); timer.textContent = `${Math.max(0, (5 - t / 1000)).toFixed(1)} mp`; return t < 5000; });
  off();
  return v >= a && v <= z ? 100 : Math.max(0, Math.round(100 - Math.min(Math.abs(v - a), Math.abs(v - z)) * 4));
}

/* váltogatás (dagasztás, fűrészelés): felváltva két gomb, egyenletes ütemben */
async function alternateGame(area, ctl, labels, target = 16) {
  const info = h("div", "mg-hits", "Kezdd!"); area.appendChild(info);
  const B = bar(area); B.hideMark(); B.zone(0, 0);
  const two = h("div", "mg-adds"); ctl.appendChild(two);
  let last = null, alt = 0, times = [];
  for (const side of labels) {
    const b = h("button", "mg-big", side); b.type = "button";
    b.addEventListener("pointerdown", e => { e.preventDefault(); if (side !== last) { alt++; last = side; times.push(performance.now()); info.textContent = "🪵".repeat(Math.min(16, alt)); } });
    two.appendChild(b);
  }
  await raf(t => { B.fill(Math.min(100, alt / target * 100), "#a16207"); return t < 4500; });
  two.remove();
  // egyenletesség: az ütemek szórása
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  const mean = gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length);
  const sd = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / Math.max(1, gaps.length));
  const even = gaps.length > 3 ? clamp(100 - (sd / mean) * 120) : 0;
  return Math.round(clamp(alt / target * 100) * 0.6 + even * 0.4);
}

/* szeletelés: nyílkombinációk (gépen nyilakkal is) */
async function chopGame(area, ctl) {
  const ARR = ["⬅️", "⬆️", "➡️", "⬇️"], KEYS = { ArrowLeft: 0, ArrowUp: 1, ArrowRight: 2, ArrowDown: 3 };
  const seqBox = h("div", "mg-seq"); area.appendChild(seqBox);
  const info = h("div", "mg-hits", ""); area.appendChild(info);
  const pad = h("div", "mg-pad"); ctl.appendChild(pad);
  let round = 0, good = 0, total = 0, seq = [], pos = 0, roundStart = 0, times = [];
  const newRound = () => { seq = Array.from({ length: 4 + round }, () => Math.floor(Math.random() * 4)); pos = 0; roundStart = performance.now();
    seqBox.innerHTML = seq.map((a, i) => `<span class="${i < pos ? "ok" : ""}">${ARR[a]}</span>`).join(""); };
  let done = false, resolve;
  const finished = new Promise(r => resolve = r);
  const press = d => {
    if (done) return;
    total++;
    if (d === seq[pos]) { good++; pos++; seqBox.children[pos - 1].className = "ok"; }
    else { area.classList.remove("mg-flash"); void area.offsetWidth; area.classList.add("mg-flash"); }
    if (pos >= seq.length) { times.push(performance.now() - roundStart); round++; info.textContent = "🔪".repeat(round); if (round >= 3) { done = true; resolve(); } else newRound(); }
  };
  ARR.forEach((a, i) => { const b = h("button", "mg-arrow", a); b.type = "button"; b.addEventListener("pointerdown", e => { e.preventDefault(); press(i); }); pad.appendChild(b); });
  const key = e => { if (e.code in KEYS) { e.preventDefault(); press(KEYS[e.code]); } };
  addEventListener("keydown", key);
  newRound();
  await Promise.race([finished, new Promise(r => setTimeout(r, 15000))]);
  done = true; removeEventListener("keydown", key); pad.remove();
  const acc = total ? good / total : 0;
  const speed = times.length ? clamp(100 - (times.reduce((a, b) => a + b, 0) / times.length - 1800) / 40) : 0;
  return Math.round(clamp(acc * 100) * 0.6 + speed * 0.4 * (round / 3));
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
    else if (st === "fry") s = await holdGame(area, ctl, { dur: 6000, decay: 22, push: 10, zone: [50, 72], label: BTN.fry, color: heatColor });
    else if (st === "cook") s = await holdGame(area, ctl, { dur: 7000, decay: 14, push: 7, zone: [40, 58], drift: 8, label: BTN.cook, color: heatColor });
    else if (st === "plane") s = await holdGame(area, ctl, { dur: 6000, decay: 26, push: 12, zone: [45, 70], drift: 10, label: BTN.plane, color: () => "#c98a4b" });
    else if (st === "bake") s = await timingGame(area, ctl, { dur: 5500, color: v => `hsl(${45 - v * 0.3}, ${60 + v * 0.3}%, ${80 - v * 0.55}%)`, label: BTN.bake });
    else if (st === "sand") s = await grindGame(area, ctl, BTN.sand, "#d6b38a");
    else if (st === "chop") s = await chopGame(area, ctl);
    else if (st === "sneak") s = await holdGame(area, ctl, { dur: 6500, decay: 20, push: 9, zone: [30, 50], drift: 10, label: "👣 Lépés", color: () => "#334155" });
    else if (st === "trap") s = await timingGame(area, ctl, { dur: 3600, color: v => `hsl(${200 - v}, 60%, ${30 + v * 0.3}%)`, label: "🪤 Most!" });
    else if (st === "strike") s = await hammerGame(area, ctl);
    else if (st === "knead") s = await alternateGame(area, ctl, ["👊 Bal", "👊 Jobb"]);
    else if (st === "saw") s = await alternateGame(area, ctl, ["⬅️ Húz", "➡️ Tol"]);
    else if (st === "dig") s = await grindGame(area, ctl, "⛏️ Ásás", "#92400e");
    else if (st === "pick") s = await hammerGame(area, ctl, "🧺 Szedd!", ["🍎", "👌", "🍂"]);
    else if (st === "reap") s = await alternateGame(area, ctl, ["🌾 Suhint", "🌾 Vissza"]);
    else if (st === "milk") s = await alternateGame(area, ctl, ["🤚 Bal", "🤚 Jobb"], 14);
    else if (st === "eggs") s = await timingGame(area, ctl, { dur: 3800, color: v => `hsl(${40 - v * 0.2}, 70%, ${85 - v * 0.4}%)`, label: "🥚 Most!" });
    else if (st === "smoke") s = await holdGame(area, ctl, { dur: 6500, decay: 18, push: 8, zone: [38, 56], drift: 10, label: "💨 Füst", color: () => "#a8a29e" });
    else if (st === "draw") s = await holdGame(area, ctl, { dur: 6000, decay: 20, push: 9, zone: [50, 70], drift: 6, label: "🪣 Húzás", color: () => "#2563eb" });
    else if (st === "chopwood") s = await hammerGame(area, ctl, "🪓 Csapás", ["🪵", "👍", "💥"]);
    else if (st === "mine") s = await hammerGame(area, ctl, "⛏️ Ütés", ["💎", "👍", "💥"]);
    scores.push(s);
    ctl.innerHTML = "";
    area.appendChild(h("div", "mg-score", `${s >= 85 ? "Tökéletes!" : s >= 60 ? "Szép munka!" : s >= 25 ? "Megjárja." : "Ez nem sikerült..."} <b>${s}</b> pont`));
    await new Promise(r => setTimeout(r, 1100));
  }
  return scores;
}
