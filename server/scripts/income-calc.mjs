/* ── PadliQuest óránkénti bevétel-kalkulátor (12-07) ──
   node server/scripts/income-calc.mjs            → markdown táblázat
   Minden tevékenységre: tartós (órákon át fenntartható) bronz-érték/óra = pénz + a kapott tárgyak eladási értéke (a városi boltnak, ★★-on),
   és a tapasztalat/óra. A korlátok (energia, újratöltés, idő) benne vannak. A telített bolt (sokat egyszerre eladva kevesebbet fizet) NINCS benne.
   A kazamata 1–3. szintje a valódi harcnaplóból (game_battle_log), a többi a játék adataiból becsült. */
import { pool } from "../db.js";
const C = await import("../../public/js/game/craft-data.js");
const { ENEMIES } = await import("../../public/js/game/combat-data.js");
const D = await import("../../public/js/game/dungeon-gen.js");
const { MAPS } = await import("../../public/js/game/town-map.js");
const { ITEMS, RECIPES, sellPrice, levelOf, xpForLevel } = C;

const LV = [1, 5, 10, 15, 20];
const val = (it, q = 2) => ITEMS[it] ? sellPrice(it, C.hasQ(it) ? q : 0) : 0;
const qAvg = L => { const p3 = Math.min(0.25, 0.02 * L), p2 = Math.min(0.5, 0.12 + 0.04 * L); return 3 * p3 + 2 * p2 + (1 - p3 - p2); };   // gatherQ átlaga
const valQ = (it, L) => { if (!C.hasQ(it)) return val(it, 0); const p3 = Math.min(0.25, 0.02 * L), p2 = Math.min(0.5, 0.12 + 0.04 * L); return p3 * val(it, 3) + p2 * val(it, 2) + (1 - p3 - p2) * val(it, 1); };
const ENERGY_H = 60 * C.ENERGY_PER_MIN;   // energia-töltődés óránként (étel/szett nélkül)
const rows = [];       // { group, name, L, coins, items, xp, xpSkill, limit, note }
const add = r => rows.push(r);
const fmt = n => n >= 1000 ? `${(n / 1000).toFixed(1).replace(".", ",")}e` : String(Math.round(n));

/* valós adatok a naplóból (game_log): műszakonként elkészült darab és csillag, pékségben kiszolgált vevő */
const { rows: lg } = await pool.query(`SELECT kind, res FROM game_log WHERE kind IN ('/appr/finish', '/bakery/finish') AND ok AND NOT (user_id = ANY('{4,43}'))`);
const REAL = {}; let bakeN = 0, bakeServed = 0;
for (const { kind, res } of lg) {
  const r = res?.result; if (!r) continue;
  if (kind === "/bakery/finish") { bakeN++; bakeServed += r.served || 0; continue; }
  const st = RECIPES[r.made?.[0]?.item]?.station; if (!st) continue;
  const o = REAL[st] ||= { n: 0, items: 0, q: 0 }; o.n++; o.items += r.made.length; o.q += r.made.reduce((a, m) => a + m.q, 0);
}
/* 1. Pékség-műszak (Főzés) — energia és korlát nélkül */
for (const L of LV) {
  const spawn = Math.max(3.2, 7 - L * 0.5), served = Math.min(40, bakeN >= 3 && L === 1 ? bakeServed / bakeN : 0.75 * 90 / spawn), perfect = served * 0.6;
  const perf = Math.min(1.3, (served + 0.3 * perfect) / (0.6 * 90 / spawn)), pay = C.INCOME_BASE(L) / 6 * perf, per = Math.min(3600 / (90 + 15), ENERGY_H / C.SHIFT_ENERGY);
  add({ group: "Munka", name: "🥖 Pékség-műszak", L, coins: pay * per, items: 0, xp: served * per, xpSkill: "Főzés", limit: `energia (${per.toFixed(0)} műszak/óra)`, note: `${served.toFixed(0)} vevő, ${Math.round(pay)} bronz/műszak` });
}
/* 2. Fogadó — felszolgálás (memóriajáték); a szint sikerenként nő, hibánál csökken → feltételezzük: tartósan ~5./8. szint */
for (const L of LV) for (const [lvName, lv] of [["átlagos", 5], ["ügyes", 8]]) {
  const len = Math.min(10, 2 + lv), tip = Math.round(C.INCOME_BASE(L) / 30 * len / 7), sec = 14 + 1.6 * len, guests = Math.min(3600 / sec * 0.85, ENERGY_H / C.INN_GUEST_ENERGY);
  add({ group: "Munka", name: `🍺 Fogadó-felszolgálás (${lvName} játékos)`, L, coins: tip * guests, items: 0, xp: Math.round(len / 2) * guests, xpSkill: "Főzés", limit: `energia (${Math.round(guests)} vendég/óra)`, note: `${len} hosszú rendelés, ${tip} bronz/vendég` });
}
/* 3. Bedolgozás (öt műhely) — műszakonként ⚡20 energia → tartósan 3 műszak/óra */
const APPR = { kovacsmuhely: [90, 7, "Kovácsolás"], bajitalbolt: [90, 8, "Alkímia"], szabo: [90, 18, "Szabóság"], ekszeresz: [75, 10, "Ékszerészet"], asztalos: [100, 5, "Asztalosság"] };
for (const [st, [dur, exp, skn]] of Object.entries(APPR)) for (const L of LV) {
  const ids = Object.keys(RECIPES).filter(id => RECIPES[id].station === st && RECIPES[id].lvl <= L).sort((a, b) => RECIPES[b].lvl - RECIPES[a].lvl).slice(0, 4);
  if (!ids.length) continue;
  const avgV = ids.reduce((a, id) => a + ITEMS[id].value * (RECIPES[id].out || 1), 0) / ids.length, avgXp = ids.reduce((a, id) => a + RECIPES[id].xp, 0) / ids.length;
  const R = REAL[st], items = R?.n >= 5 ? R.items / R.n : exp, qq = R?.n >= 5 ? R.q / R.items : 2;   // valós átlag, ha van elég adat
  const perf = Math.min(1.3, items * qq / (2 * exp)), pay = C.INCOME_BASE(L) / 6 * perf, xp = avgXp * 2.5 * perf;
  const shifts = Math.min(3600 / (dur + 20), ENERGY_H / C.SHIFT_ENERGY);
  add({ group: "Bedolgozás", name: `🧑‍🔧 ${({ kovacsmuhely: "Kovács", bajitalbolt: "Bájitalos", szabo: "Szabó", ekszeresz: "Ékszerész", asztalos: "Asztalos" })[st]}`, L, coins: pay * shifts, items: 0, xp: xp * shifts, xpSkill: skn, limit: `energia (${shifts.toFixed(0)} műszak/óra)`, note: `${items.toFixed(0)} darab${R?.n >= 5 ? " (valós)" : ""}, ${Math.round(pay)} bronz/műszak; energiával ${Math.round(pay * 3600 / (dur + 20))}/óra lenne` });
}
/* 4. Tanyai mini-játékos gyűjtés — energia (átlag ⚡6) → ~10 munka/óra; jó (70 pontos) eredménnyel, a szinthez illő eszközzel */
const farmSpots = Object.entries(C.WORKS).filter(([k, w]) => C.FARM_SPOTS[k] && !w.need);
for (const L of LV) {
  let best = null;
  for (const [k, w] of farmSpots) {
    const it = w.item || k, n = C.workYield(L, 70, L >= 10 ? 2 : 1) * (w.mult || 1), e = w.energy || 5;
    const perH = Math.min(ENERGY_H / e, 3600 / 20) * n * valQ(it, L + 3);
    if (!best || perH > best.v) best = { v: perH, it, n, e };
  }
  add({ group: "Gyűjtés", name: "🌾 Tanyai munka (a legjobban fizető)", L, coins: 0, items: best.v, xp: ENERGY_H / best.e * 2, xpSkill: "Gazdálkodás", limit: "energia", note: `${ITEMS[best.it].name}: ${best.n} db/munka, ⚡${best.e}` });
}
/* 5. Városi gyűjtés (kamilla, csipkebogyó) — helyenként 15 percenként újranő */
{
  let spots = 0; for (const row of MAPS.town.grid) for (const ch of row) if (ch === "f" || ch === "n") spots++;
  for (const L of LV) {
    const perH = Math.min(spots * 4, 3600 / 8), v = (valQ("kamilla", L) + valQ("csipkebogyo", L)) / 2;
    add({ group: "Gyűjtés", name: "🌼 Városi gyűjtés (virág, bokor)", L, coins: 0, items: perH * 1.5 * v, xp: 0, xpSkill: "-", limit: `${spots} hely, 15 perc`, note: `${Math.round(perH)} szedés/óra` });
  }
}
/* 6. Kazamatai gyűjtés (ércek, növények) — csomópontonként 20 percenként; egy csomópont ~10 mp séta+munka */
for (const n of [1, 3, 5, 8]) {
  const f = D.genFloor(n), nodes = f.nodes.filter(q => !D.NODES[q.type].chest);
  for (const L of [1, 10, 20]) {
    const avg = nodes.reduce((a, q) => { const d = D.NODES[q.type]; const k = 1 + Math.floor(L / 3) + 0.5; return a + (d.rare ? 0.5 * val(d.item, 0) + 0.5 * valQ("csalan", L) * 1.5 : k * valQ(d.item, L)); }, 0) / nodes.length;
    add({ group: "Gyűjtés", name: `⛏️ Kazamatai gyűjtés (${n}. szint)`, L, coins: 0, items: avg * 180, xp: 180, xpSkill: "az adott szakma", limit: "idő (~20 mp/csomópont, valós)", note: `${nodes.length} csomópont; ${Math.round(avg)} érték/csomópont` });
  }
}
/* 7. Kincsesládák — ládánként 8 óránként; óránként a szint ládáinak 1/8-a (+ séta) */
for (let n = 1; n <= 8; n++) {
  const f = D.genFloor(n), k = f.nodes.filter(q => q.type === "L").length;
  const ingr = 2 * 25;   // ~2 hozzávaló ★★-on (átlagosan ~25 bronz)
  let rcV = 0; for (let i = 0; i < 400; i++) { const r = C.deepRecipe(n); rcV += r ? val(r, 0) : 0; } rcV /= 400;
  const per = 13 * n + ingr + (60 + 15 * n) / 1000 * rcV;
  add({ group: "Kazamata", name: `🧰 Kincsesládák (${n}. szint)`, L: `${n}. sz.`, coins: 13 * n * k / 8, items: (ingr + (60 + 15 * n) / 1000 * rcV) * k / 8, xp: 0, xpSkill: "-", limit: `${k} láda, 8 óra`, note: `${Math.round(per)} érték/láda` });
}
/* 8. Kazamata-harc — a valódi harcnaplóból: játékosonként harconkénti pénz + zsákmány, ciklusidő = két harc kezdete között (5 percen belül) */
{
  const { rows: bl } = await pool.query(`SELECT at, map, rewards, duration_ms FROM game_battle_log WHERE result = 'win' AND map LIKE 'melyseg%' AND party::text NOT LIKE '%tesztuser%' AND at > now() - interval '14 days' ORDER BY at`);
  const per = {}; // map → { n, gold, items, xp, gaps[] }
  const last = new Map();
  for (const b of bl) for (const [uid, r] of Object.entries(b.rewards || {})) {
    const p = per[b.map] ||= { n: 0, gold: 0, items: 0, xp: 0, gaps: [], dur: 0 };
    p.n++; p.gold += r.gold || 0; p.xp += r.xp || 0; p.dur += b.duration_ms / 1000;
    p.items += (r.items || []).reduce((a, it) => a + val(it, 2), 0);
    const k = `${uid}|${b.map}`, t = +new Date(b.at), lt = last.get(k);
    if (lt && t - lt < 300e3) p.gaps.push((t - lt) / 1000);
    last.set(k, t);
  }
  const med = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  for (let n = 1; n <= 8; n++) {
    const p = per[`melyseg${n}`];
    if (p && p.n >= 15) {
      const cyc = med(p.gaps) || (p.dur / p.n + 40), bh = 3600 / cyc;
      add({ group: "Kazamata", name: `⚔️ Harc a ${n}. szinten (valós adat)`, L: `${n}. sz.`, coins: p.gold / p.n * bh, items: p.items / p.n * bh, xp: p.xp / p.n * bh, xpSkill: "Harc", limit: `${Math.round(cyc)} mp/harc`, note: `${p.n} harc a naplóban, harconként ${Math.round(p.gold / p.n)} bronz + ${Math.round(p.items / p.n)} zsákmány` });
    } else {
      // becslés: a szint szörnycsapatainak átlagos pénze és tapasztalata egyedül; ~60 mp/harc; zsákmány: bőr, erősítőkő, hozzávaló, kazamatai kincsek
      const f = D.genFloor(n), mobs = f.mobs.filter(m => !m.boss && !m.hunt && m.pack);
      const g = mobs.reduce((a, m) => a + m.pack.reduce((s, k) => s + (ENEMIES[k]?.gold || 0) * (m.scale || 1), 0) * (m.rewardF || 1), 0) / Math.max(1, mobs.length);
      const x = mobs.reduce((a, m) => a + m.pack.reduce((s, k) => s + (ENEMIES[k]?.xp || 0) * (m.scale || 1), 0) * (m.rewardF || 1), 0) / Math.max(1, mobs.length);
      const loot = (n >= 2 ? 0.25 * val("bor", 2) + (0.08 + 0.03 * (n - 2)) * val("erositoko", 0) : 0) + 0.22 * 25 + 0.006 * 150 + (n >= 3 ? 0.03 * val("lelekkristaly", 0) : 0) + 8;
      add({ group: "Kazamata", name: `⚔️ Harc a ${n}. szinten (becslés)`, L: `${n}. sz.`, coins: g * 60, items: loot * 60, xp: x * 60, xpSkill: "Harc", limit: "~60 mp/harc", note: `egyedül; harconként ~${Math.round(g)} bronz` });
    }
  }
}
/* 9. Bérföld — kézzel (a növés idejéhez igazodva) és Ferivel (passzív) */
for (const L of [3, 5, 10, 20]) {
  const beds = C.farmBeds(L), crops = Object.entries(C.CROPS).filter(([, c]) => c.lvl <= L);
  let best = null;
  for (const [id, c] of crops) {
    const y = C.cropYield(id, L, 1), v = valQ(id, L + 2) * y - c.seed;
    const perBedH = v * 60 / C.cropMinutes(id, { can: 0.2, tower: L >= 5 });
    if (!best || perBedH > best.v) best = { v: perBedH, id, y };
  }
  const rentH = C.FARM_RENT * beds / 24, wageH = C.FARM_WORKER_WAGE * beds / 24;
  add({ group: "Passzív", name: "🧑‍🌾 Bérföld kézzel (ha folyamatosan aratsz)", L, coins: -rentH, items: best.v * beds, xp: 0, xpSkill: "Gazdálkodás", limit: `${beds} ágyás`, note: `${ITEMS[best.id].name}` });
  const daily = beds * C.WORKER_DAILY * (best.y * valQ(best.id, L + 2) - C.CROPS[best.id].seed);
  add({ group: "Passzív", name: "👨‍🌾 Feri (béres) — passzív, naponta", L, coins: -(rentH + wageH), items: daily / 24, xp: 0, xpSkill: "-", limit: `ágyásonként ${C.WORKER_DAILY} aratás/nap`, note: `napi ${Math.round(daily)} érték − ${Math.round((rentH + wageH) * 24)} díj` });
}
/* 10. Kézi készítés és eladás — hozzáadott érték: a kész tárgy eladási ára − a hozzávalók eladási értéke (★★), ~5 mp/lépés + 10 mp */
const ST = { kovacsmuhely: "⚒️ Kovácsolás", bajitalbolt: "⚗️ Alkímia", konyha: "🍳 Főzés", asztalos: "🪚 Asztalosság", ekszeresz: "💎 Ékszerészet", szabo: "🧵 Szabóság" };
for (const [st, nm] of Object.entries(ST)) for (const L of LV) {
  let best = null;
  for (const [id, r] of Object.entries(RECIPES)) {
    if (r.station !== st || r.lvl > L) continue;
    const add_ = val(id, 2) * (r.out || 1) - Object.entries(r.in).reduce((a, [k, n]) => a + val(k, 2) * n, 0), sec = r.stages.length * 5 + 10;
    const perH = add_ * 3600 / sec;
    if (!best || perH > best.v) best = { v: perH, id, xp: r.xp * 3600 / sec };
  }
  if (best) add({ group: "Készítés", name: `${nm} (a legjobban fizető recept, eladva)`, L, coins: 0, items: best.v, xp: best.xp, xpSkill: nm.slice(2), limit: "idő + alapanyag + telített bolt!", note: `${ITEMS[best.id].name}` });
}

/* kimenet */
const out = [`# PadliQuest — óránkénti bevétel tevékenységenként (${new Date().toLocaleString("hu-HU")})`, "",
  "Tartós bronz-érték/óra = pénz + a kapott tárgyak eladási értéke a városi boltnak. A korlátok (energia, újratöltés, idő) benne vannak; a telített bolt nincs.",
  `A tanyai munka, a bedolgozás, a pékség és a fogadó UGYANAZT az energiát használja (óránként ~${ENERGY_H} pont jön vissza) — együtt sem több. Közös alapérték: 600 + 60 × szint bronz/óra.`, ""];
for (const g of ["Munka", "Bedolgozás", "Gyűjtés", "Kazamata", "Passzív", "Készítés"]) {
  out.push(`## ${g}`, "", "| tevékenység | szint | pénz/óra | tárgy/óra | **összesen/óra** | XP/óra | korlát | megjegyzés |", "|---|---|---|---|---|---|---|---|");
  for (const r of rows.filter(x => x.group === g)) out.push(`| ${r.name} | ${r.L} | ${fmt(r.coins)} | ${fmt(r.items)} | **${fmt(r.coins + r.items)}** | ${fmt(r.xp)} ${r.xpSkill !== "-" ? r.xpSkill : ""} | ${r.limit} | ${r.note || ""} |`);
  out.push("");
}
console.log(out.join("\n"));
await pool.end?.(); process.exit(0);
