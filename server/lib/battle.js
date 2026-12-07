/* ── Townia harcmotor: körökre osztott csapatharc a szerveren (2026-12-05) ──
   Ötletek: Spell-Swing (szerver-vezérelt körök, elemi erősségek, csapat), RPGAtlas (klasszikus RPG-csata) — saját kód.
   Menet: szörny mellől „g:b_start” → harc; a közelben állók meghívást kapnak („g:b_join”, 12-06: bármikor be lehet szállni).
   Minden körben minden élő csapattag választ („g:b_act”; 60 mp után automatikusan védekezik), aztán gyorsaság szerint
   cselekszik mindenki. A böngésző a „g:b_state”-ből (események listája) animál. Győzelem: tapasztalat, pénz, zsákmány. */
import crypto from "crypto";
import { pool } from "../db.js";
import { roomHooks, sendToUser, sendToMap, playerObj, playersInMap, partyMembers, teleport } from "./game-town.js";
import { MOBS, FENEVAD, MAPS } from "../../public/js/game/town-map.js";
import { ITEMS, hasQ, DUNGEON_DROPS, gatherQ, deepRecipe, deepIngredient } from "../../public/js/game/craft-data.js";
import { addWear } from "./game-gear.js";
import { fullStats, vitalsOf, pruneEquip } from "./game-stats.js";
import { bump as bumpGoal } from "./game-goals.js";
import { critCap } from "../../public/js/game/combat-data.js";
import { ELEMENTS, elemMult, RACE_ELEMENT, statsFor, SKILLS, skillsFor, WEAPONS, ARMOR, qualityMult, BATTLE_ITEMS, ENEMIES, ELEMENT_FX, combatLevel, applyAlloc, rankMult, recommendedLevel, MERCS, SPECIAL, HUNTS, HUNT_MAP, healOf, manaOf } from "../../public/js/game/combat-data.js";

const ROUND_MS = 60e3, MAX_PARTY = 4;   // 12-06: 1 perces körök (a társakat is irányítani kell); ha mindenki választott, azonnal megy
const battles = new Map();            // id → battle
const mobState = new Map();           // mob id → { deadUntil, battle }
const rand = (a, b) => a + Math.random() * (b - a);
/* Küldetés-szörnyek: csak annak létezik, aki a küldetés adott szakaszában jár (egyedül harcol vele) */
const QUEST_MOBS = { "q:fenevad": { id: "q:fenevad", map: "town", x: FENEVAD.x, y: FENEVAD.y, pack: ["fenevad"], boss: true, quest: "fenevad", stage: 2, winStage: 3, trophy: "fenevadkoponya",
  cooldown: 5 * 60e3, intro: "A Holdfény-fenevad előtör a fák közül! Nincs menekvés!", escaped: "A fenevad elmenekült az erdőbe. Várj egy kicsit, amíg visszatér..." } };
/* a Rejtélyes kalandor vadászatai: a Mélykazamata 1. szintjének zsákutcáiban */
for (const h of HUNTS) {
  const map = h.map || HUNT_MAP, l = MAPS[map]?.lairs?.[h.lair]; if (!l) continue;
  QUEST_MOBS[`q:${h.id}`] = { id: `q:${h.id}`, map, x: l.x, y: l.y, pack: h.pack, boss: true, hunt: true, rec: h.rec, quest: h.id, stage: 1, winStage: 2, cooldown: 2 * 60e3,
    intro: `${ENEMIES[h.foe].name} felbőszülten rád támad!`, escaped: `${ENEMIES[h.foe].name} visszahúzódott a sötétbe. Várj egy kicsit, és próbáld újra!` };
}
/* a Céhmester 2. szintű megbízásai: a célpont egy zsákutcában lapul (csak a megbízásnak látszik) */
for (const sp of SPECIAL) {
  if (sp.lair == null) continue;
  const map = `melyseg${sp.floor}`, l = MAPS[map]?.lairs?.[sp.lair]; if (!l) continue;
  const name = ENEMIES[sp.boss].name;
  QUEST_MOBS[`q:${sp.id}`] = { id: `q:${sp.id}`, map, x: l.x, y: l.y, pack: [sp.boss], boss: true, hunt: true, rec: sp.req.level, quest: sp.id, stage: 1, winStage: 2, cooldown: 3 * 60e3,
    intro: `👑 ${name} előlép az árnyékból! A céh legnehezebb megbízása vár rád.`, escaped: `${name} visszavonult. Gyűjts erőt, és próbáld újra!` };
}
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

/* ── szörnyek a térképen ── */
function mobsOf(mapId) {
  const now = Date.now();
  return (MOBS[mapId] || []).filter(m => !(mobState.get(m.id)?.deadUntil > now)).map(m => ({ id: m.id, kind: m.kind, x: m.x, y: m.y, boss: !!m.boss, big: !!m.big, busy: !!mobState.get(m.id)?.battle, adapt: !!m.adapt,
    rec: m.rec || Math.max(...m.pack.map(k => recommendedLevel(k, m.scale || 1))) }));
}
/* az élő szörny mezőjére nem lehet lépni (a folyosón így elállja az utat) */
const mobAt = new Map();   // mapId → Map("x,y" → mob)
const cellsOf = m => m.big ? [[m.x, m.y], [m.x + 1, m.y], [m.x, m.y + 1], [m.x + 1, m.y + 1]] : [[m.x, m.y]];   // a főellenség 2×2 mezős
for (const [mapId, list] of Object.entries(MOBS)) mobAt.set(mapId, new Map(list.flatMap(m => cellsOf(m).map(([x, y]) => [`${x},${y}`, m]))));
roomHooks.mobBlocked = (mapId, x, y) => { const m = mobAt.get(mapId)?.get(`${x},${y}`); return !!m && !(mobState.get(m.id)?.deadUntil > Date.now()); };
/* Észlelés: 2 mezőn belül a szörny magától rád támad. Ha épp másokkal harcol, és elszaladsz mellette (belépsz a 2 mezős
   körébe, majd csatlakozás nélkül kilépsz), életerőt veszítesz — cserébe a harcolóknál az egyik ellenség kimarad egy körből. */
const AGGRO = 2, SNEAK_HP = 0.15;
const dist = (a, b) => b.big ? Math.min(...cellsOf(b).map(([x, y]) => Math.abs(a.x - x) + Math.abs(a.y - y))) : Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
/* 12-06: a főellenség a termébe lépőre támad (nem csak 2 mezőről) */
const inRoom = (p, r) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
/* 12-06 (b): a főellenség nem a terembe lépéskor támad (még nem is látszott), hanem ha már látod — 4 mezőn belül; elosonni mellette
   viszont nem lehet: a lefelé vezető lépcsőnél elállja az utat (bossGate) */
const BOSS_AGGRO = 4, STAIR_ZONE = 3;
const near = (p, m) => dist(p, m) <= (m.big ? BOSS_AGGRO : AGGRO);
/* a lefelé vezető lépcső helye szintenként; a körülötte lévő 3 mezős körzetben a főellenség nem támad (aki alulról feljön, visszafordulhat) */
const DOWN = Object.fromEntries(Object.keys(MOBS).filter(k => MAPS[k]?.grid).map(k => { const g = MAPS[k].grid; for (let y = 0; y < g.length; y++) { const x = g[y].indexOf("D"); if (x >= 0) return [k, [x, y]]; } return [k, null]; }));
const inStairZone = p => { const d = DOWN[p.map]; return !!d && Math.abs(p.x - d[0]) + Math.abs(p.y - d[1]) <= STAIR_ZONE; };
roomHooks.onMove = async p => {
  const list = MOBS[p.map]; if (!list) return;
  const now = Date.now();
  // elszaladás: korábban a harc közelében volt, most kilépett anélkül, hogy beszállt volna
  if (p.nearBusy?.size) for (const [bid, mob] of [...p.nearBusy]) {
    const b = battles.get(bid);
    if (!b || p.inBattle === bid || b.party.some(f => f.uid === p.id && !f.comp && !f.fled)) { p.nearBusy.delete(bid); continue; }
    if (!near(p, mob)) { p.nearBusy.delete(bid); await sneakPast(p, b); }
  }
  if (p.upPass === p.map && !inStairZone(p)) p.upPass = null;   // kilépett a lépcső körzetéből: lefelé már csak a főellenségen át
  if (p.inBattle || (p.calmUntil || 0) > now) return;
  for (const m of list) {
    if (m.passive || !near(p, m)) continue;   // 12-06: a gyakorlóárnyak nem támadnak maguktól
    if (m.big && inStairZone(p)) continue;    // 12-06 (b): a lépcső körzetében a főellenség még nem támad
    const st = mobState.get(m.id);
    if (st?.deadUntil > now) continue;
    if (st?.battle) {
      // 12-06: a folyó harcba bármikor be lehet szállni — aki odaér, meghívást kap
      if (!p.nearBusy?.has(st.battle)) { const b = battles.get(st.battle); if (b && !b.solo) sendToUser(p.id, { t: "g:b_invite", id: b.id, by: b.party.find(f => !f.comp)?.name || "Valaki", foes: alive(b.enemies).map(e => e.name).join(", ") }); }
      (p.nearBusy ||= new Map()).set(st.battle, m); continue;
    }
    sendToUser(p.id, { t: "g:toast", text: m.boss ? `👹 ${ENEMIES[m.kind]?.name || "A főellenség"} észrevett — rád támad!` : `${ENEMIES[m.kind]?.name || "Egy szörny"} észrevett, és rád támad!` });
    return start(p, m.id);
  }
};
async function sneakPast(p, b) {
  if ((b.sneaked ||= new Set()).has(p.id)) return;
  b.sneaked.add(p.id);
  const f = await loadFighter(p.id, p.name);
  const dmg = Math.max(1, Math.round(f.maxhp * SNEAK_HP)), hp = Math.max(1, f.hp - dmg);
  await pool.query(`UPDATE game_players SET hp = $2, hp_at = now() WHERE user_id = $1`, [p.id, hp]);
  const e = alive(b.enemies).find(x => !x.skip);
  if (e) e.skip = 1;
  sendToUser(p.id, { t: "g:toast", text: `Elszaladtál egy harc mellett: a szörnyek utánad kaptak! −${dmg} életerő (${hp}/${f.maxhp})` });
  for (const m of b.party) if (!m.comp && !m.fled) sendToUser(m.uid, { t: "g:toast", text: `${p.name} elszaladt mellettetek${e ? ` — ${e.name} utána kap, és kimarad a következő körből!` : "."}` });
}
const announceMobs = mapId => sendToMap(mapId, { t: "g:mobs", map: mapId, mobs: mobsOf(mapId) });
roomHooks.roomInfo = mapId => MOBS[mapId] ? { mobs: mobsOf(mapId) } : {};
setInterval(() => { const now = Date.now(); for (const [id, s] of mobState) if (s.deadUntil && s.deadUntil <= now && !s.announced) { s.announced = true; for (const mapId of Object.keys(MOBS)) if (MOBS[mapId].some(m => m.id === id)) announceMobs(mapId); } }, 5000).unref();

/* ── játékos betöltése (kaszt, faj, szint, felszerelés, életerő) ── */
async function loadFighter(uid, name) {
  const { rows: [pl] } = await pool.query(`SELECT p.*, a.file AS art FROM game_players p LEFT JOIN game_art a ON a.id = p.avatar_art_id WHERE p.user_id = $1`, [uid]);
  if (!pl) throw new Error("Előbb nézz be a táskádba (a játékos még nincs létrehozva).");
  const race = pl.race || "ember";
  // 12-06: a FELSZERELT harci szett (fegyver, pajzs, fej, test, kesztyű, láb, ékszerek) + étel-erősítések — lib/game-stats.js
  pl.equip = await pruneEquip(pool, uid, pl.equip || {});
  const { st, L: lvl, cls, combat } = fullStats(pl), v = vitalsOf(pl);
  const luck = !!(pl.buffs?.luck?.until && new Date(pl.buffs.luck.until) > new Date());   // Szerencsefőzet: +10% kritikus, dupla zsákmány-esély
  // a harcban kopó darabok (az ékszer nem kopik)
  const worn = ["fegyver", "masod", "sisak", "pancel", "kesztyu", "csizma"].map(k => combat[k]).filter(Boolean);
  return { side: "party", uid, name, cls, race, lvl, el: RACE_ELEMENT[race], art: pl.art, sprite: pl.sprite_file,
    maxhp: st.hp, maxmp: st.mp, hp: Math.max(1, v.hp), mp: v.mp, atk: st.atk, mag: st.mag, def: st.def, spd: st.spd, crit: critCap(st.critRaw + (luck ? 0.1 : 0)), luck,
    weapon: combat.fegyver || null, armor: combat.pancel || combat.pajzs || null, worn, status: {}, skills: skillsFor(cls, lvl), ranks: pl.skill_ranks || {}, xpNow: pl.combat_xp };
}
/* a játékos felbérelt társai: a játékos harci szintjén, saját életerővel (game_mercs) */
async function loadMercs(owner) {
  const { rows } = await pool.query(`SELECT merc, hp, mp, hp_at FROM game_mercs WHERE user_id = $1 AND hired_until > now() ORDER BY merc`, [owner.uid]);
  return rows.filter(r => MERCS[r.merc]).map(r => {
    const m = MERCS[r.merc], st = statsFor(m.cls, owner.lvl), mins = r.hp_at ? (Date.now() - new Date(r.hp_at)) / 60e3 : 999;
    const hp = r.hp == null ? st.hp : Math.min(st.hp, Math.round(r.hp + st.hp * 0.03 * mins)), mp = r.mp == null ? st.mp : Math.min(st.mp, Math.round(r.mp + st.mp * 0.03 * mins));
    return { side: "party", comp: true, merc: r.merc, uid: owner.uid, owner: owner.uid, name: m.name, cls: m.cls, race: m.race, lvl: owner.lvl, el: RACE_ELEMENT[m.race],
      art: `portraits/merc-${r.merc}-alap.webp`, maxhp: st.hp, maxmp: st.mp, hp: Math.max(1, hp), mp, atk: st.atk, mag: st.mag, def: st.def, spd: st.spd, crit: st.crit,
      status: {}, skills: skillsFor(m.cls, owner.lvl), ranks: {}, xpNow: 0 };
  });
}
/* 12-05: a harc túl egyoldalú volt (7. szinten minden egy ütés) → a sima szörnyek 2,5×, a főellenségek 1,6× életerőt kapnak, és 20%-kal nagyobbat ütnek */
/* a kalandor vadászatainak szörnyei (hunt) mini-főellenségek: 3× életerő, 35%-kal nagyobb ütés (12-05: a Mocsárkirály gyengébb volt egy denevérnél) */
const HP_MULT = e => e.practice ? 1 : e.hunt ? 3 : e.quest ? 1 : e.boss || e.bigSprite ? 1.6 : 2.5, HIT_MULT = e => e.practice ? 1 : e.hunt ? 1.35 : e.quest ? 1 : 1.2;
function makeEnemy(kind, i, scale = 1, hpF = 1, atkF = 1) {
  const e = ENEMIES[kind], sc = v => Math.round(v * scale);   // a mélyebb szinteken erősebbek; 12-06: + a szint ereje (hpF, atkF)
  const hp = Math.round(sc(e.hp) * HP_MULT(e) * hpF);
  return { side: "enemy", id: `e${i}`, kind, name: e.name, el: e.el, lvl: Math.round(e.lvl * scale), maxhp: hp, hp, atk: Math.round(sc(e.atk) * HIT_MULT(e) * atkF), mag: Math.round(sc(e.mag) * HIT_MULT(e) * atkF), def: sc(e.def), spd: e.spd, scale,
           crit: 0.05, magic: !!e.magic, onHit: e.status || null, status: {} };
}

/* 12-05: a főellenségek és a fél-bossok (vadászatok) a csapat legmagasabb szintű tagjához igazodnak: az ajánlott szint fölött
   szintenként +10% életerő és +8% sebzés (a kísérőiknek is); a jutalom (XP, pénz, a vadászat díja) szintenként +10%. */
/* 12-07: alkalmazkodó szörnyek (a vadon barlangja): úgy erősödnek, hogy az ajánlott szintjük a csapat legmagasabb szintje legyen;
   a mélyebb kazamataszintekhez hasonlóan szintenként keményebbek, a jutalom is nő. */
function adaptTo(mob, L) {
  // a Mélykazamata szintjeihez mérve (8. szint ≈ 28. szint: szorzó 2,5, életerő ×3,6): itt kicsit szelídebb — gyors harc
  const k = Math.max(0, Math.min(40, L - 1)), sc = 1 + 0.06 * k;
  return { L, scale: mob.pack.map(() => sc), hpF: Math.min(3, 0.8 + 0.06 * k), atkF: Math.min(2.4, 0.9 + 0.04 * k), rewardF: (mob.rewardF || 1) * (1 + 0.05 * k) };
}
function levelScale(b) {
  const mob = b.mob; if (!mob || mob.adapt) return;
  const main = b.enemies[0]; if (!main) return;
  const big = mob.boss || mob.hunt;
  if (!big && !mob.rec) return;   // 12-06: a 2. szinttől a sima szörnyek is (szelídebben: +6% életerő, +5% sebzés szintenként, legfeljebb 15 szintig)
  const rec = mob.rec || Math.max(...mob.pack.map(k => recommendedLevel(k, mob.scale || 1)));   // ugyanaz, ami a szörny feletti „(N+)”
  const L = Math.max(...b.party.filter(f => !f.comp).map(f => f.lvl || 1));
  const over = Math.max(0, L - rec), o = big ? over : Math.min(15, over);
  b.rewardF = (mob.rewardF || 1) * (1 + (big ? 0.1 : 0.05) * o); b.overLvl = big ? over : 0;
  if (!o) return;
  const hf = 1 + (big ? 0.1 : 0.08) * o, df = 1 + (big ? 0.08 : 0.07) * o;   // 12-06 (c): a sima szörnyeknél is meredekebb (6%/5% volt)
  b.lvlHF = hf; b.lvlDF = df;
  for (const e of b.enemies) { e.maxhp = Math.round(e.maxhp * hf); e.hp = e.maxhp; e.atk = Math.round(e.atk * df); e.mag = Math.round(e.mag * df); }
}

/* 12-05: a szörnyek a csapat méretéhez igazodnak (a bérelt társak is számítanak): fős többletenként +60% életerő, +10% ütés.
   Csak az 1. körben változhat (csatlakozni is csak akkor lehet), így a sérült szörny nem gyógyul meg. */
function partyScale(b) {
  if (b.mob?.quest && !b.mob.hunt) return;   // a fenevad egyedül vívott párbaj; a vadászatok a csapathoz igazodnak
  const n = Math.max(1, b.party.filter(f => !f.fled).length), hm = 1 + 0.5 * (n - 1), am = 1 + 0.45 * (n - 1);   // 12-06 (d): +10%/fő volt — 4 fős csapatnál (társakkal) alig sebeztek
  for (const e of b.enemies) {
    e.base ??= { maxhp: e.maxhp, atk: e.atk, mag: e.mag };
    const ratio = e.hp / e.maxhp;
    e.maxhp = Math.round(e.base.maxhp * hm); e.hp = Math.max(1, Math.round(e.maxhp * ratio));
    e.atk = Math.round(e.base.atk * am); e.mag = Math.round(e.base.mag * am);
  }
  b.partyN = n;
}
/* harcnapló: ki mennyit sebzett, gyógyított, kapott be */
function tally(b, events) {
  const byId = new Map([...b.party, ...b.enemies].map(f => [fid(f), f]));
  for (const ev of events) {
    const a = ev.actor && byId.get(ev.actor), t = ev.target && byId.get(ev.target);
    if (ev.dmg && t) {
      if (t.side === "enemy" && a?.side === "party") a.dealt = (a.dealt || 0) + ev.dmg;
      if (t.side === "party") t.taken = (t.taken || 0) + ev.dmg;
    }
    if (ev.heal && a?.side === "party") a.healed = (a.healed || 0) + ev.heal;
    if (ev.kind === "ko" && t?.side === "party") t.kos = (t.kos || 0) + 1;
  }
}
async function logBattle(b, result, rewards) {
  const party = b.party.map(f => ({ uid: f.uid, name: f.name, cls: f.cls, lvl: f.lvl, merc: f.comp ? f.merc : undefined, maxhp: f.maxhp, hp0: f.hp0, hp: f.hp,
    atk: f.atk, def: f.def, dealt: f.dealt || 0, healed: f.healed || 0, taken: f.taken || 0, kos: f.kos || 0, fled: !!f.fled, weapon: f.weapon?.item || null }));
  const enemies = b.enemies.map(e => ({ kind: e.kind, lvl: e.lvl, maxhp: e.maxhp, atk: e.atk, def: e.def, dead: e.hp <= 0 }));
  await pool.query(`INSERT INTO game_battle_log (map, mob, boss, result, rounds, duration_ms, party_size, party, enemies, rewards) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [b.map, b.mob?.id || null, !!b.boss, result, b.round, Date.now() - b.t0, b.party.length, JSON.stringify(party), JSON.stringify(enemies), JSON.stringify(rewards)])
    .catch(e => console.error("[harc] napló:", e.message));
}

/* ── nézet a böngészőnek ── */
const fid = f => f.side === "party" ? (f.comp ? `c${f.uid}_${f.merc}` : `p${f.uid}`) : f.id;
const fighterView = f => ({ side: f.side, id: fid(f), uid: f.uid, comp: !!f.comp, kind: f.kind, name: f.name, cls: f.cls, race: f.race, lvl: f.lvl,
  hp: f.hp, maxhp: f.maxhp, mp: f.mp, maxmp: f.maxmp, el: f.el, art: f.art, sprite: f.sprite, status: f.status, skills: f.skills, weapon: f.weapon, armor: f.armor,
  fled: !!f.fled, ready: !!f.pending, merc: f.merc || null, owner: f.owner || null,
  order: f.order ? (f.order.type === "skill" ? SKILLS[f.order.skill]?.name || f.order.skill : f.order.type) : null,
  intent: f.intent || null, special: !!f.intentSpecial });
function view(b, events = []) {
  return { t: "g:b_state", id: b.id, round: b.round, phase: b.phase, deadline: b.deadline, holdUntil: b.holdUntil || 0, boss: b.boss, map: b.map, warn: b.warn || null,
           party: b.party.map(fighterView), enemies: b.enemies.map(fighterView), events, result: b.result || null };
}
// játékosonként egyszer (a felbérelt társak a gazdájuk azonosítóját viselik — különben annyiszor futna le az animáció, ahány társ van)
const broadcast = (b, events) => {
  const v = view(b, events);
  for (const uid of new Set(b.party.map(f => f.uid))) {
    const known = b.known?.[uid];
    const hide = k => !known || !known.has(k);
    if (!v.enemies.some(e => e.special && hide(e.kind)) && !events.some(ev => ev.kind === "warn" && hide(ev.kindOf))) { sendToUser(uid, v); continue; }
    sendToUser(uid, { ...v,
      enemies: v.enemies.map(e => e.special && hide(e.kind) ? { ...e, intent: "❓❓❓" } : e),
      warn: v.warn ? v.warn.map((w, i) => { const e = b.enemies.filter(x => x.intentSpecial)[i]; return e && hide(e.kind) ? `❓ ${e.name} valamire készül… legyetek résen!` : w; }) : null,
      events: events.map(ev => ev.kind === "warn" && hide(ev.kindOf) ? { ...ev, text: `❓ Valami készül… legyetek résen!` } : ev) });
  }
};

/* Napló: ezekkel a szörnyekkel már harcolt */
async function discoverMobs(uid, b) {
  try {
    const { rows } = await pool.query(`SELECT key FROM game_discover WHERE user_id = $1 AND kind = 'mob'`, [uid]);
    (b.known ||= {})[uid] = new Set(rows.map(r => r.key));   // amivel MÁR harcolt (a mostani harc előtt)
    for (const k of new Set(b.enemies.map(e => e.kind)))
      await pool.query(`INSERT INTO game_discover (user_id, kind, key) VALUES ($1, 'mob', $2) ON CONFLICT DO NOTHING`, [uid, k]);
  } catch {}
}
/* ── harc indítása / csatlakozás ── */
async function start(p, mobId, force = false) {
  if (QUEST_MOBS[mobId]) return startQuest(p, QUEST_MOBS[mobId]);
  const mob = (MOBS[p.map] || []).find(m => m.id === mobId);
  if (!mob) return sendToUser(p.id, { t: "g:toast", text: "Itt nincs ilyen szörny." });
  const st = mobState.get(mob.id);
  if (st?.deadUntil > Date.now()) return sendToUser(p.id, { t: "g:toast", text: "Ezt már legyőzték, később visszajön." });
  if (st?.battle) return join(p, st.battle);   // 12-06: ha már harcolnak vele, beszállsz
  if (!force && !near(p, mob)) return sendToUser(p.id, { t: "g:toast", text: "Menj közelebb." });
  if (p.inBattle) return;
  const me = await loadFighter(p.id, p.name);
  let ad = null;
  if (mob.adapt) {   // a csapat legmagasabb szintű tagja számít (akkor is, ha később szállnak be)
    const ids = partyMembers(p.id), { rows } = ids.length ? await pool.query(`SELECT combat_xp FROM game_players WHERE user_id = ANY($1)`, [ids]) : { rows: [] };
    ad = adaptTo(mob, Math.max(me.lvl || 1, ...rows.map(r => combatLevel(r.combat_xp))));
  }   // 12-07: a barlang szörnyei a harcoló szintjéhez igazodnak
  const b = { id: crypto.randomBytes(6).toString("hex"), map: p.map, mob, boss: !!mob.boss, round: 1, phase: "choose", ...(ad ? { rewardF: ad.rewardF, adaptL: ad.L } : {}),
              party: [me, ...(await loadMercs(me))].slice(0, MAX_PARTY), enemies: mob.pack.map((k, i) => ad ? makeEnemy(k, i, ad.scale[i], ad.hpF, ad.atkF) : makeEnemy(k, i, i && mob.escortScale ? mob.escortScale : mob.scale || 1, mob.hpF || 1, mob.atkF || 1)), deadline: Date.now() + ROUND_MS, log: [] };
  b.t0 = Date.now(); for (const f of b.party) f.hp0 = f.hp;
  if (ad) for (const e of b.enemies) e.lvl = ad.L;   // 12-07: a barlangban a szörny szintje = a harcolóé
  levelScale(b);
  partyScale(b);
  battles.set(b.id, b);
  mobState.set(mob.id, { battle: b.id });
  p.inBattle = b.id; await discoverMobs(p.id, b); setIntents(b, b.round);
  schedule(b);
  broadcast(b, [{ kind: "start", text: `${mob.boss ? "Főellenség! " : ""}${b.enemies.map(e => e.name).join(", ")} támad!${b.overLvl ? ` (⚔️ ${b.overLvl} szinttel az ajánlott fölött vagy — erősebb lett, de többet is ér!)` : ""}` }]);
  announceMobs(p.map);
  pullParty(p, b);
  // a közelben állók meghívást kapnak
  for (const o of playersInMap(p.map)) if (o.id !== p.id && !o.inBattle && Math.abs(o.x - p.x) + Math.abs(o.y - p.y) <= 8)
    sendToUser(o.id, { t: "g:b_invite", id: b.id, by: p.name, foes: b.enemies.map(e => e.name).join(", ") });
}
async function startQuest(p, mob) {
  if (p.map !== mob.map || Math.abs(p.x - mob.x) + Math.abs(p.y - mob.y) > 2) return sendToUser(p.id, { t: "g:toast", text: "Közelebb kell lopakodnod." });
  if (p.inBattle) return;
  const { rows: [q] } = await pool.query(`SELECT stage, data FROM game_quests WHERE user_id = $1 AND quest = $2`, [p.id, mob.quest]);
  if ((q?.stage || 0) !== mob.stage) return sendToUser(p.id, { t: "g:toast", text: "Itt nincs semmi... csak a szél." });
  if (q.data?.escapedAt && Date.now() - q.data.escapedAt < mob.cooldown) return sendToUser(p.id, { t: "g:toast", text: mob.escaped });
  const me = await loadFighter(p.id, p.name);
  const b = { id: crypto.randomBytes(6).toString("hex"), map: p.map, mob, boss: true, solo: true, round: 1, phase: "choose",
              party: [me, ...(await loadMercs(me))].slice(0, MAX_PARTY), enemies: mob.pack.map((k, i) => makeEnemy(k, i)), deadline: Date.now() + ROUND_MS, log: [] };
  b.t0 = Date.now(); for (const f of b.party) f.hp0 = f.hp;
  levelScale(b);
  partyScale(b);
  battles.set(b.id, b);
  p.inBattle = b.id; await discoverMobs(p.id, b); setIntents(b, b.round);
  schedule(b);
  broadcast(b, [{ kind: "start", text: mob.intro + (b.overLvl ? ` (⚔️ ${b.overLvl} szinttel az ajánlott fölött vagy — erősebb lett, de többet is ér!)` : "") }]);
}
async function join(p, id) {
  const b = battles.get(id);
  if (!b || b.solo || b.phase === "over") return sendToUser(p.id, { t: "g:toast", text: b?.solo ? "Ez egy párbaj — ebbe nem lehet beszállni." : "Ez a harc már véget ért." });
  if (p.inBattle || p.map !== b.map) return;
  if (b.party.some(x => x.uid === p.id && !x.comp && !x.fled)) return;
  if (b.phase === "resolve") {   // épp zajlik a kör: a kör végén száll be
    (b.joinQ ||= new Set()).add(p.id); p.inBattle = b.id;
    return sendToUser(p.id, { t: "g:toast", text: "⚔️ Épp zajlik a kör — a végén beszállsz!" });
  }
  const f = await loadFighter(p.id, p.name);
  let swapped = null;
  if (b.party.filter(x => !x.fled).length >= MAX_PARTY) {
    const comps = b.party.filter(x => x.comp && !x.fled);
    swapped = comps.find(x => x.cls === f.cls) || comps.sort((a, c) => a.hp / a.maxhp - c.hp / c.maxhp)[0];
    if (!swapped) return sendToUser(p.id, { t: "g:toast", text: "Megtelt a csapat (egy harcban legfeljebb 4-en lehettek)." });
    b.party.splice(b.party.indexOf(swapped), 1);
    await pool.query(`UPDATE game_mercs SET hp = $3, mp = $4, hp_at = now() WHERE user_id = $1 AND merc = $2`, [swapped.owner, swapped.merc, Math.max(1, swapped.hp), swapped.mp]).catch(() => {});
  }
  b.party.push(f); p.inBattle = b.id; await discoverMobs(p.id, b);
  for (const m of await loadMercs(f)) if (b.party.filter(x => !x.fled).length < MAX_PARTY) b.party.push(m);
  for (const x of b.party) x.hp0 ??= x.hp;
  partyScale(b);
  broadcast(b, [{ kind: "join", text: swapped ? `${p.name} beállt ${swapped.name} helyére!` : `${p.name} csatlakozott a harchoz!` }]);
  pullParty(p, b);
}
/* 12-06: csapat — aki harcba kezd vagy beszáll, a csapattársai (ugyanazon a helyszínen) magától beszállnak */
function pullParty(p, b) {
  if (b.solo) return;
  for (const id of partyMembers(p.id)) {
    if (id === p.id) continue;
    const q = playerObj(id);
    if (q && !q.inBattle && q.map === b.map) join(q, b.id).catch(e => console.error("[harc] csapat-beszállás:", e.message));
  }
}

/* ── akciók ── */
function schedule(b) { clearTimeout(b.timer); b.timer = setTimeout(() => resolveRound(b).catch(e => console.error("[harc] kör:", e)), Math.max(0, b.deadline - Date.now())); }
/* 12-06: ha a játékos a felületen kattint (társ-menü, képesség-, célpontválasztás), a számláló 5 mp-re megáll —
   körönként legfeljebb 40 mp-ig, hogy szándékos kattintgatással senki ne tarthassa fel a többieket (ők közben el is menekülhetnek) */
const HOLD_MS = 5000, HOLD_MAX = 40e3;
function hold(p, id) {
  const b = battles.get(id);
  if (!b || b.phase !== "choose" || !b.party.some(x => x.uid === p.id && !x.comp && !x.fled && x.hp > 0)) return;
  const now = Date.now(), until = now + HOLD_MS, from = Math.max(now, b.holdUntil || 0);
  b.holdUsed ||= 0;
  const add = Math.min(until - from, HOLD_MAX - b.holdUsed);
  if (add <= 0) return;
  b.holdUntil = from + add; b.holdUsed += add; b.deadline += add;
  schedule(b);
  broadcast(b, []);
}
/* azonnali menekülés várakozás közben (ha más játékos is van a csapatban, és nem főellenség) */
function fleeNow(p, b, f) {
  if (b.boss) return sendToUser(p.id, { t: "g:toast", text: "A főellenség elől nincs menekvés!" });
  if (!b.party.some(x => !x.comp && x.uid !== p.id && !x.fled && x.hp > 0)) return false;   // egyedül: marad a sima menekülés a kör végén
  f.fled = true; for (const c of b.party) if (c.comp && c.owner === f.uid) c.fled = true;
  const q = playerObj(f.uid); if (q) { q.inBattle = null; q.calmUntil = Date.now() + 8000; }
  sendToUser(p.id, { t: "g:b_left", id: b.id, text: "Elmenekültél a harcból." });
  broadcast(b, [{ actor: fid(f), kind: "flee", ok: true, text: `${f.name} nem várta meg a kört, és elmenekült!` }]);
  if (b.party.every(x => x.comp || x.fled || x.hp <= 0 || x.pending)) resolveRound(b).catch(e => console.error("[harc] kör:", e));
  return true;
}
async function act(p, id, a) {
  const b = battles.get(id);
  if (!b || b.phase !== "choose") return;
  if (a?.type === "flee" && a.now) { const f0 = b.party.find(x => x.uid === p.id && !x.comp && !x.fled && x.hp > 0); if (f0 && fleeNow(p, b, f0) !== false) return; }
  if (a?.order) {   // parancs egy társnak erre a körre (különben magától dönt)
    const m = b.party.find(x => x.comp && x.owner === p.id && x.merc === String(a.merc || "") && x.hp > 0 && !x.fled);
    if (!m) return;
    const t = String(a.type || ""), target = a.target ? String(a.target) : null;   // 12-06: a parancsnak célpontja is lehet (kire)
    if (t === "auto") m.order = null;
    else if (t === "defend") m.order = { type: t };
    else if (t === "attack") m.order = { type: t, target };
    else if (t === "skill" && m.skills.includes(a.skill)) {
      if (m.mp < SKILLS[a.skill].mp) return sendToUser(p.id, { t: "g:toast", text: `${m.name}: ehhez nincs elég manája.` });
      m.order = { type: "skill", skill: a.skill, target };
    } else return;
    return broadcast(b, []);
  }
  const f = b.party.find(x => x.uid === p.id && !x.comp && !x.fled);
  if (!f || f.hp <= 0) return;
  const type = String(a?.type || "");
  if (!["attack", "skill", "item", "defend", "flee"].includes(type)) return;
  if (type === "skill" && !(f.skills.includes(a.skill) && f.mp >= SKILLS[a.skill].mp)) return sendToUser(p.id, { t: "g:toast", text: "Ehhez nincs elég manád." });
  if (type === "item") {
    if (!BATTLE_ITEMS[a.item]) return;
    const { rows: [r] } = await pool.query(`SELECT COALESCE(sum(qty),0)::int n FROM game_items WHERE user_id = $1 AND item = $2`, [p.id, a.item]);
    if (!r.n) return sendToUser(p.id, { t: "g:toast", text: "Nincs nálad ilyen." });
  }
  if (type === "flee" && b.boss) return sendToUser(p.id, { t: "g:toast", text: "A főellenség elől nincs menekvés!" });
  f.pending = { type, target: String(a.target || ""), skill: a.skill, item: a.item, score: Math.max(0, Math.min(100, Number(a.score) || 0)) };
  broadcast(b, []);
  if (b.party.every(x => x.comp || x.fled || x.hp <= 0 || x.pending)) resolveRound(b).catch(e => console.error("[harc] kör:", e));
}

/* ── egy kör ── */
const alive = arr => arr.filter(f => f.hp > 0 && !f.fled);
/* Fenyegetettség (aggro): az ellenség inkább azt támadja, aki a legfenyegetőbb. A harcos (tank) alapból sokat gyűjt, a sebzése
   duplán számít, és védekezve magára vonja a figyelmet; a gyógyító a gyógyítással csak keveset. Körönként 20%-ot felejtenek. */
const THREAT_BASE = { harcos: 60, vadasz: 15, magus: 12, gyogyito: 8 };
const threatOf = f => (f.threat ??= THREAT_BASE[f.cls] ?? 12);
function damage(attacker, target, { stat, pow, el, crit = 0, score = null }) {
  const base = (stat === "mag" ? attacker.mag : attacker.atk) * pow * rand(0.9, 1.1);
  const swing = score == null ? 1 : 0.7 + 0.7 * score / 100;                       // időzített csapás: 0,7–1,4×
  const isCrit = Math.random() < Math.min(0.6, (attacker.crit || 0) + crit + (score != null && score >= 90 ? 0.25 : 0));   // 12-06: legfeljebb 60% (képességgel, jó ütéssel együtt)
  let d = base * swing * (isCrit ? 1.6 : 1);
  d *= elemMult(el, target.el);
  if (attacker.side === "party" && el && el !== "fizikai" && el === attacker.el) d *= 1.15;   // faji kötődés
  if (target.side === "party" && el && el === target.el) d *= 0.85;
  if (attacker.status.erositett) d *= 1.3;
  if (target.status.sebezheto) d *= 1.3;
  if (target.status.aldott) d *= 0.8;
  if (target.defending) d *= 0.5;
  if (target.side === "party" && target.cls === "harcos") d *= 0.9;   // harcos kasztképesség: 10% sebzéselnyelés
  // a játékosok védekezése arányosan csökkent (a régi levonás miatt a gyenge szörnyek mindenkit csak 1-gyel sebeztek)
  if (target.side === "party") d *= stat === "mag" ? 60 / (60 + target.def) : 30 / (30 + target.def);
  else d -= target.def * (stat === "mag" ? 0.3 : 0.6);
  return { dmg: Math.max(1, Math.round(d)), crit: isCrit, mult: elemMult(el, target.el) };
}
function applyStatus(t, s, ev) {
  if (!s || Math.random() > (s.chance ?? 1)) return;
  if (s.id === "kabult" && t.side === "enemy") {
    if (t.stunCd > 0) { ev.text = (ev.text || "") + " — de még kábulatából éledezve ellenáll! 💢"; return; }
    t.stunCd = 5;   // a kábulás után 4 körig nem lehet újra elkábítani (így minden második nagy támadás ellen védekezni kell)
    ev.text = (ev.text || "") + " — 💫 elkábult, kimarad ebből a körből!";
  }
  t.status[s.id] = Math.max(t.status[s.id] || 0, s.turns);
  ev.status = s.id;
}
async function resolveRound(b) {
  if (b.phase !== "choose") return;
  b.phase = "resolve"; clearTimeout(b.timer);
  const events = [];
  const threatened = b.enemies.filter(e => e.hp > 0 && e.intentSpecial);
  b.warn = null;
  for (const f of alive(b.party)) if (f.comp) { f.pending = f.order ? orderPlan(b, f, f.order) : mercPlan(b, f, threatened); f.order = null; } else if (!f.pending) f.pending = { type: "defend", auto: true };
  for (const f of [...b.party, ...b.enemies]) f.defending = false;
  for (const f of alive(b.party)) if (f.pending.type === "defend") f.defending = true;
  for (const f of b.party) f.taunt = f.cls === "harcos" && f.defending && f.hp > 0;   // védekező harcos: ebben a körben magára vonja a támadásokat
  const order = [...alive(b.party), ...alive(b.enemies)].map(f => ({ f, s: f.spd + rand(0, 3) })).sort((a, c) => c.s - a.s).map(o => o.f);
  for (const f of order) {
    if (f.hp <= 0 || f.fled || !alive(b.enemies).length || !alive(b.party).length) continue;
    const who = fid(f);
    if (f.skip) { f.skip--; events.push({ actor: who, kind: "skip", text: `${f.name} az elszaladó után néz — kimarad ebből a körből!` }); continue; }
    if (f.status.fagyott && f.side === "enemy" && isBig(b, f) && Math.random() < 0.5) {   // a főellenség gyakran kitör a jégből
      delete f.status.fagyott; events.push({ actor: who, kind: "ability", text: `❄️💥 ${f.name} szétzúzza a jeget!` });
    }
    if (f.status.fagyott) { events.push({ actor: who, kind: "frozen", text: `${f.name} meg van fagyva!` }); continue; }
    if (f.status.kabult) { events.push({ actor: who, kind: "frozen", text: `💫 ${f.name} kábult, kimarad ebből a körből!` }); continue; }
    if (f.side === "party") {
      const foeHp = b.enemies.reduce((a, e) => a + e.hp, 0), allyHp = b.party.reduce((a, x) => a + x.hp, 0);
      await partyAct(b, f, who, events);
      const dealt = foeHp - b.enemies.reduce((a, e) => a + e.hp, 0), healed = Math.max(0, b.party.reduce((a, x) => a + x.hp, 0) - allyHp);
      f.threat = threatOf(f) + dealt * (f.cls === "harcos" ? 3 : 0.7) + healed * 0.3;
      if (f.taunt) { f.threat += 100; events.push({ actor: who, kind: "taunt", text: `🛡️ ${f.name} pajzsát döngetve magára vonja a szörnyek figyelmét!` }); }
      if (f.pending?.skill === "csatakialtas" || f.pending?.skill === "pajzstores") f.threat += 40;
    } else enemyAct(b, f, who, events);
  }
  for (const f of b.party) if (f.threat != null) f.threat = Math.max(THREAT_BASE[f.cls] ?? 12, f.threat * 0.8);
  // kör vége: méreg, égés, állapotok fogyása
  for (const f of [...alive(b.party), ...alive(b.enemies)]) {
    for (const [sid, dot] of [["mergezett", 0.07], ["eges", 0.06]]) if (f.status[sid]) {
      const d = Math.max(1, Math.round(f.maxhp * dot * (f.side === "enemy" && isBig(b, f) ? 0.5 : 1))); f.hp = Math.max(0, f.hp - d);   // a nagy életerejű főellenségnek fele
      events.push({ actor: fighterView(f).id, kind: "dot", target: fighterView(f).id, dmg: d, status: sid, text: `${f.name}: ${d} sebzés (${sid === "eges" ? "égés" : "méreg"})` });
    }
    if (f.status.aldott && f.side === "party") { const h = Math.round(f.maxhp * 0.04); /* 12-06 (d): 6% volt */ f.hp = Math.min(f.maxhp, f.hp + h); events.push({ kind: "heal", target: fighterView(f).id, heal: h }); }
    for (const k of Object.keys(f.status)) if (--f.status[k] <= 0) delete f.status[k];
  }
  for (const e of alive(b.enemies)) if (PASSIVES[e.kind] && !e.spawned) PASSIVES[e.kind](b, e, events);
  // a következő körben jövő nagy támadást előre jelzi, hogy legyen idő védekezni
  const warns = [];
  for (const e of alive(b.enemies)) { const w = !e.spawned && WARNINGS[e.kind]?.(b.round + 1); if (w) { warns.push(w); events.push({ actor: fid(e), kind: "warn", kindOf: e.kind, text: w }); } }
  b.warn = warns.length ? warns : null;
  for (const e of b.enemies) if (e.stunCd > 0) e.stunCd--;
  setIntents(b, b.round + 1);
  for (const f of b.party) delete f.pending;
  tally(b, events);
  // vége?
  if (!alive(b.enemies).length) return finish(b, "win", events);
  if (!alive(b.party).length) return finish(b, b.party.some(f => f.fled) && !b.party.some(f => f.hp <= 0 && !f.fled) ? "fled" : "lose", events);
  b.round++; b.phase = "choose"; b.deadline = Date.now() + ROUND_MS; b.holdUsed = 0; b.holdUntil = 0;
  schedule(b);
  broadcast(b, events);
  // akik a kör közben jelentkeztek, most beszállnak
  if (b.joinQ?.size) for (const uid of [...b.joinQ]) { b.joinQ.delete(uid); const q = playerObj(uid); if (q && q.inBattle === b.id) { q.inBattle = null; await join(q, b.id).catch(e => console.error("[harc] beszállás:", e)); } }
}
async function partyAct(b, f, who, events) {
  const a = f.pending;
  const foe = id => alive(b.enemies).find(e => e.id === id) || alive(b.enemies)[0];
  const ally = id => b.party.find(x => fid(x) === id) || f;
  if (a.type === "defend") { events.push({ actor: who, kind: "defend", text: `${f.name} ${a.auto ? "(nem választott) " : ""}védekezik.` }); return; }
  if (a.type === "flee") {
    const ok = Math.random() < Math.min(0.9, Math.max(0.25, 0.55 + (f.spd - avg(alive(b.enemies), "spd")) * 0.04));
    if (ok) { f.fled = true; for (const c of b.party) if (c.comp && c.owner === f.uid) c.fled = true; const p = playerObj(f.uid); if (p) { p.inBattle = null; p.calmUntil = Date.now() + 8000; } }   // a társai vele mennek; 8 mp, hogy elmenekülhessen
    events.push({ actor: who, kind: "flee", ok, text: ok ? `${f.name} elmenekült!` : `${f.name} nem tudott elmenekülni!` });
    return;
  }
  if (a.type === "attack") {
    const t = foe(a.target), r = damage(f, t, { stat: "atk", pow: 1, el: "fizikai", score: a.score });
    t.hp = Math.max(0, t.hp - r.dmg);
    events.push({ actor: who, kind: "hit", target: t.id, dmg: r.dmg, crit: r.crit, fx: a.score >= 90 ? "slash" : "claw", text: `${f.name} → ${t.name}: ${r.dmg}${r.crit ? " (kritikus!)" : ""}` });
    if (t.hp <= 0) events.push({ kind: "ko", target: t.id, text: `${t.name} legyőzve!` });
    return;
  }
  if (a.type === "item") {
    const it = BATTLE_ITEMS[a.item], t = ally(a.target);
    const { rows: [r] } = await pool.query(`SELECT q FROM game_items WHERE user_id = $1 AND item = $2 AND qty > 0 ORDER BY q LIMIT 1`, [f.uid, a.item]);
    if (!r) { events.push({ actor: who, kind: "fail", text: `${f.name}: elfogyott a(z) ${ITEMS[a.item].name}.` }); return; }
    await pool.query(`UPDATE game_items SET qty = qty - 1 WHERE user_id = $1 AND item = $2 AND q = $3`, [f.uid, a.item, r.q]);
    await pool.query(`DELETE FROM game_items WHERE user_id = $1 AND qty <= 0`, [f.uid]);
    const ev = { actor: who, kind: "item", target: fid(t), fx: it.fx, item: a.item, text: `${f.name}: ${ITEMS[a.item].name}` };
    if (it.heal && t.hp > 0) { const h = Math.min(t.maxhp - t.hp, healOf(a.item, r.q)); t.hp += h; ev.heal = h; }   // 12-05: fix érték
    if (it.mana) { const m = Math.min(t.maxmp - t.mp, manaOf(a.item, r.q)); t.mp += m; ev.mana = m; }
    if (it.status) { t.status[it.status] = it.turns; ev.status = it.status; }
    events.push(ev);
    return;
  }
  // képesség
  const sk = SKILLS[a.skill];
  if (!sk || f.mp < sk.mp) { events.push({ actor: who, kind: "fail", text: `${f.name}: nincs elég mana.` }); return; }
  f.mp -= sk.mp;
  const el = sk.el === "race" ? f.el : sk.el;
  const fx = sk.el === "race" ? ELEMENT_FX[f.el] : sk.fx;
  if (sk.kind === "dmg" || sk.kind === "all") {
    const targets = sk.kind === "all" ? alive(b.enemies) : [foe(a.target)];
    for (const t of targets) {
      const r = damage(f, t, { stat: sk.stat, pow: sk.pow * rankMult(f.ranks[a.skill]), el, crit: sk.crit || 0 });
      t.hp = Math.max(0, t.hp - r.dmg);
      const ev = { actor: who, kind: "skill", skill: a.skill, target: t.id, dmg: r.dmg, crit: r.crit, el, fx, weak: r.mult > 1, resist: r.mult < 1,
                   text: `${f.name} – ${sk.name} → ${t.name}: ${r.dmg}${r.mult > 1 ? " (hatásos!)" : r.mult < 1 ? " (gyenge)" : ""}` };
      if (t.hp > 0) applyStatus(t, sk.status && { ...sk.status, chance: Math.min(1, (sk.status.chance ?? 1) + 0.05 * ((f.ranks[a.skill] || 1) - 1)) }, ev);
      events.push(ev);
      if (t.hp <= 0) events.push({ kind: "ko", target: t.id, text: `${t.name} legyőzve!` });
    }
  } else if (sk.kind === "heal") {
    const t = ally(a.target);
    if (t.hp <= 0) { events.push({ actor: who, kind: "fail", text: `${t.name} elájult — ehhez feltámasztás kell.` }); return; }
    const h = Math.round(f.mag * sk.pow * rankMult(f.ranks[a.skill]) * rand(0.9, 1.1) + 10); t.hp = Math.min(t.maxhp, t.hp + h);
    events.push({ actor: who, kind: "skill", skill: a.skill, target: fid(t), heal: h, fx, text: `${f.name} – ${sk.name}: ${t.name} +${h}` });
  } else if (sk.kind === "buff") {
    for (const t of alive(b.party)) t.status[sk.status.id] = sk.status.turns + Math.floor(((f.ranks[a.skill] || 1) - 1) / 2);
    events.push({ actor: who, kind: "skill", skill: a.skill, target: "party", status: sk.status.id, fx, text: `${f.name} – ${sk.name}!` });
  } else if (sk.kind === "revive") {
    const t = b.party.find(x => fid(x) === a.target && x.hp <= 0) || b.party.find(x => x.hp <= 0 && !x.fled);
    if (!t) { events.push({ actor: who, kind: "fail", text: "Nincs kit feltámasztani." }); f.mp += sk.mp; return; }
    t.hp = Math.round(t.maxhp * 0.4);
    events.push({ actor: who, kind: "skill", skill: a.skill, target: fid(t), heal: t.hp, fx, text: `${f.name} feltámasztotta: ${t.name}!` });
  }
}
/* Társ: egyszerű, de értelmes döntések. Gyógyító: a legrosszabb állapotú szövetséges, ha 60% alatt van; mágus: az ellenség
   gyengeségét kereső elem; harcos: erősítés az első körben; mindenki: ha van mana és jó képesség, használja. */
/* a gazdája parancsa: a célpontot a társ választja ki értelmesen */
function orderPlan(b, f, o) {
  const foes = alive(b.enemies), allies = b.party.filter(x => !x.fled);
  const weakest = foes.reduce((a, e) => (e.hp < a.hp ? e : a), foes[0]);
  const foeT = foes.find(e => e.id === o.target), allyT = allies.find(x => fid(x) === o.target);   // 12-06: akit a gazdája kijelölt
  if (o.type === "defend") return { type: "defend" };
  if (o.type === "attack") return { type: "attack", target: (foeT || weakest).id, score: 70 };
  const sk = SKILLS[o.skill];
  if (!sk || f.mp < sk.mp) return mercPlan(b, f);
  if (sk.kind === "dmg") return { type: "skill", skill: o.skill, target: (foeT || weakest).id };
  if (sk.kind === "heal") { const h = allyT && allyT.hp > 0 ? allyT : allies.filter(x => x.hp > 0).sort((a, c) => a.hp / a.maxhp - c.hp / c.maxhp)[0]; return { type: "skill", skill: o.skill, target: fid(h) }; }
  if (sk.kind === "revive") { const d = allyT && allyT.hp <= 0 ? allyT : allies.find(x => x.hp <= 0); return d ? { type: "skill", skill: o.skill, target: fid(d) } : mercPlan(b, f); }
  return { type: "skill", skill: o.skill };
}
function mercPlan(b, f, threatened = []) {
  const foes = alive(b.enemies), allies = b.party.filter(x => !x.fled);
  // nagy támadás készül: ha tudja, elkábítja (hacsak valaki más már nem tervezi)
  const stunId = f.skills.find(id => SKILLS[id]?.stun && f.mp >= SKILLS[id].mp);
  const tgt = threatened.find(e => !(e.stunCd > 0) && !b.party.some(x => x !== f && x.pending?.target === e.id && SKILLS[x.pending?.skill]?.stun));
  if (stunId && tgt) return { type: "skill", skill: stunId, target: tgt.id };
  const target = foes.reduce((a, e) => (e.hp < a.hp ? e : a), foes[0]);
  const can = id => f.skills.includes(id) && f.mp >= SKILLS[id].mp;
  const hurt = allies.filter(x => x.hp > 0).sort((a, c) => a.hp / a.maxhp - c.hp / c.maxhp)[0];
  const dead = allies.find(x => x.hp <= 0);
  if (f.cls === "gyogyito") {
    if (dead && can("feltamasztas")) return { type: "skill", skill: "feltamasztas", target: fid(dead) };
    if (hurt && hurt.hp / hurt.maxhp < 0.6 && can("gyogyitas")) return { type: "skill", skill: "gyogyitas", target: fid(hurt) };
    // áldás csak akkor, ha már sérült valaki (vagy főellenség ellen), és még nincs rajtuk — teli csapatra nem pazarolja
    const hurtN = allies.filter(x => x.hp > 0 && x.hp / x.maxhp < 0.8).length;
    if (can("aldas") && !allies.some(x => x.status.aldott) && (hurtN >= 2 || (b.boss && b.round === 1))) return { type: "skill", skill: "aldas" };
  }
  if (f.cls === "harcos" && b.round === 1 && can("csatakialtas")) return { type: "skill", skill: "csatakialtas" };
  // tank: ha egy társa bajban van, védekezve magára vonja a figyelmet
  if (f.cls === "harcos" && f.hp / f.maxhp > 0.4 && allies.some(x => x !== f && x.hp > 0 && x.hp / x.maxhp < 0.5)) return { type: "defend" };
  const dmg = f.skills.filter(id => ["dmg", "all"].includes(SKILLS[id].kind) && can(id))
    .map(id => { const sk = SKILLS[id], el = sk.el === "race" ? f.el : sk.el; return { id, v: sk.pow * elemMult(el, target.el) * (sk.kind === "all" ? Math.min(2, foes.length * 0.7) : 1) }; })
    .sort((a, c) => c.v - a.v)[0];
  if (dmg && dmg.v >= 1.2 && Math.random() < 0.75) return { type: "skill", skill: dmg.id, target: target.id };
  return { type: "attack", target: target.id, score: 55 + Math.random() * 35 };
}
const avg = (arr, k) => arr.reduce((s, f) => s + f[k], 0) / Math.max(1, arr.length);
/* ── Szörnyképességek (12-05): a vadászatok szörnyei nem csak ütnek ── */
function partyMult(b) { const n = Math.max(1, b.party.filter(f => !f.fled).length); return { hm: 1 + 0.6 * (n - 1), am: 1 + 0.1 * (n - 1) }; }
function spawnFoe(b, kind, name, scale, events, who) {
  if (alive(b.enemies).length >= 6) return null;
  const e = makeEnemy(kind, b.enemies.length, scale);
  e.id = `e${b.enemies.length}_${b.round}`; e.name = name; e.spawned = true;
  const { hm, am } = partyMult(b);
  e.maxhp = Math.round(e.maxhp * (b.lvlHF || 1)); e.atk = Math.round(e.atk * (b.lvlDF || 1)); e.mag = Math.round(e.mag * (b.lvlDF || 1));   // az osztódás is a szinthez igazodik
  e.base = { maxhp: e.maxhp, atk: e.atk, mag: e.mag };
  e.maxhp = Math.round(e.maxhp * hm); e.hp = e.maxhp; e.atk = Math.round(e.atk * am); e.mag = Math.round(e.mag * am);
  b.enemies.push(e);
  events.push({ actor: who, kind: "spawn", foe: fighterView(e), text: `${name} pattan elő!` });
  return e;
}
function aoe(b, e, who, events, { pow, el, status, fx }) {
  for (const t of alive(b.party)) {
    const r = damage(e, t, { stat: "mag", pow, el });
    let shield = 0;
    if (t.cls === "magus" && t.defending && t.mp > 0) { shield = Math.min(t.mp, r.dmg); t.mp -= shield; r.dmg -= shield; }
    t.hp = Math.max(0, t.hp - r.dmg);
    const ev = { actor: who, kind: "skill", target: fid(t), dmg: r.dmg, el, fx: fx || ELEMENT_FX[el], text: `${e.name} → ${t.name}: ${r.dmg}${shield ? ` (🔮 manapajzs: −${shield} mana)` : t.defending ? " (kivédve felét)" : ""}` };
    if (t.hp > 0 && status && Math.random() < status.chance) applyStatus(t, status, ev);
    events.push(ev);
    if (t.hp <= 0) events.push({ kind: "ko", target: fid(t), text: `${t.name} elájult!` });
  }
}
/* Mire készül a szörny ebben a körben (a harci képernyőn a feje fölött): különleges támadás vagy sima ütés */
const SPECIAL_NAME = { gombakiraly: "🍄 Spórafelhő", langur: "🔥 Lángeső", csonthadur: "⚔️ Halálos csapás", demonkuklopsz: "🌋 Pokoli dobbantás",
  mocsarkiraly: "🌊 Mocsárhullám", sporaanya: "🍄 Spórafelhő", liderckiraly: "🔥 Lángeső", csontlovag: "⚔️ Halálos csapás",
  csontkiraly: "⚔️ Halálos csapás", kisertetur: "👻 Jajveszékelés", pokolkuklopsz: "🌋 Földrengés", osbeka: "☠️ Mocsárgőz", viharkiraly: "🌪️ Vihar", arnyakura: "🌑 Árnyhullám" };
function setIntents(b, round) {
  for (const e of b.enemies) {
    const sp = !e.spawned && WARNINGS[e.kind]?.(round) ? SPECIAL_NAME[e.kind] : null;
    e.intentSpecial = sp;
    e.intent = e.hp <= 0 ? null : sp || (e.magic ? "⚔️/🔮 Támad" : "⚔️ Támad");
  }
}
/* figyelmeztetés egy körrel a nagy támadás előtt (a következő kör sorszámát kapja) */
const WARNINGS = {
  gombakiraly: r => r % 3 === 0 && "🍄 A Gombakirály kalapja felfúvódik… a következő körben spórafelhő jön!",
  langur: r => r % 3 === 0 && "🔥 A Lángúr lángja az égig csap… a következő körben lángeső hull az egész csapatra!",
  csonthadur: r => r % 4 === 0 && "⚔️ A Csonthadúr felemeli a pallosát… a következő körben halálos csapás jön!",
  demonkuklopsz: r => r % 3 === 0 && "🌋 A Démon-küklopsz felemeli a lábát… a következő körben pokoli dobbantás jön!",
  mocsarkiraly: r => r % 3 === 0 && "🌊 A Mocsárkirály vizet gyűjt… a következő körben az egész csapatot elönti! Védekezzetek!",
  sporaanya: r => r % 3 === 0 && "🍄 A Spóraanya felfúvódik… a következő körben mérgező spórafelhő jön!",
  liderckiraly: r => r % 3 === 0 && "🔥 A Lidérckirály lángja feltámad… a következő körben lángeső hull az egész csapatra!",
  csontlovag: r => r % 4 === 0 && "⚔️ A Csontlovag kardja izzani kezd… a következő körben halálos csapás jön a legerősebbre!",
  csontkiraly: r => r % 4 === 0 && "⚔️ A Csontkirály felemeli a pallosát… a következő körben halálos csapás jön!",
  kisertetur: r => r % 3 === 0 && "👻 A Kísértetúr levegőt vesz… a következő körben jajveszékelés jön!",
  pokolkuklopsz: r => r % 3 === 0 && "🌋 A Pokoli küklopsz felemeli a buzogányát… a következő körben földrengés jön!",
  osbeka: r => r % 3 === 0 && "☠️ Az Ősbéka felfúvódik… a következő körben mérgező gőz jön!",
  viharkiraly: r => r % 3 === 0 && "🌪️ A Viharkirály szárnyai megfeszülnek… a következő körben vihar jön!",
  arnyakura: r => r % 3 === 0 && "🌑 Az Árnyak Ura sötétséget gyűjt… a következő körben árnyhullám jön!",
};
/* főellenség vagy vadászat-szörny (a csapat fő ellenfele, nem a kísérője) */
const isBig = (b, e) => (b.mob?.boss || b.mob?.hunt) && e === b.enemies[0];
/* általános építőkövek: nagy támadás N körönként az egész csapatra; segítséghívás életerő-küszöböknél */
const aoeEvery = (n, text, el, status, pow = 0.8) => (b, e, who, events) => {
  if (b.round % n !== 0 || e.aoeRound === b.round) return false;
  e.aoeRound = b.round; events.push({ actor: who, kind: "ability", text }); aoe(b, e, who, events, { pow, el, status }); return true;
};
const summonAt = (kind, name, ths, scale = 1) => (b, e, events) => {
  e.sum ??= 0;
  if (e.sum < ths.length && e.hp / e.maxhp < ths[e.sum]) {
    e.sum++; events.push({ actor: fid(e), kind: "ability", text: `📯 ${e.name} segítséget hív: ${name}k sietnek oda!` });
    spawnFoe(b, kind, name, scale, events, fid(e)); spawnFoe(b, kind, name, scale, events, fid(e));
  }
};
/* passzív képességek: a kör végén, akkor is, ha a szörny nem került sorra (pl. fagyott volt) */
const PASSIVES = {
  mocsarkiraly(b, e, events) {   // Osztódás: 2/3 és 1/3 életerőnél két kis slime válik le róla
    e.splits ??= 0;
    const ratio = e.hp / e.maxhp, who = fid(e);
    if ((e.splits === 0 && ratio < 0.67) || (e.splits === 1 && ratio < 0.34)) {
      e.splits++;
      events.push({ actor: who, kind: "ability", text: "💦 A Mocsárkirály megremeg… és kettéválik! Kis slime-ok pattannak le róla!" });
      spawnFoe(b, "slime", "Kis slime", 0.7, events, who); spawnFoe(b, "slime", "Kis slime", 0.7, events, who);
    }
  },
};
const AOE2 = {
  kisertetur: aoeEvery(3, "👻 Jajveszékelés! A Kísértetúr hangja a csontig hatol!", "arnyek", { id: "sebezheto", turns: 2, chance: 0.5 }),
  pokolkuklopsz: aoeEvery(3, "🌋 Földrengés! A Pokoli küklopsz a földbe csap, megremeg az egész barlang!", "fold", { id: "sebezheto", turns: 2, chance: 0.3 }, 0.9),
  osbeka: aoeEvery(3, "☠️ Mocsárgőz! Mérgező pára árad az egész csapatra!", "fold", { id: "mergezett", turns: 3, chance: 0.7 }, 0.6),
  viharkiraly: aoeEvery(3, "🌪️ Vihar! A Viharkirály forgószelet kavar!", "szel", { id: "fagyott", turns: 1, chance: 0.15 }, 0.85),
  arnyakura: aoeEvery(3, "🌑 Árnyhullám! Fekete hullám önti el az egész csapatot!", "arnyek", { id: "sebezheto", turns: 2, chance: 0.4 }, 0.9),
};
const ABILITIES = {
  mocsarkiraly(b, e, who, events) {
    const ratio = e.hp / e.maxhp;
    // Elnyelés: ha sérült, visszaszív egy kis slime-ot, és gyógyul tőle
    const small = alive(b.enemies).find(x => x.spawned && x !== e);
    if (small && ratio < 0.6 && Math.random() < 0.3) {
      const h = Math.min(e.maxhp - e.hp, Math.round(small.hp * 1.5 + e.maxhp * 0.05));
      small.hp = 0; e.hp += h;
      events.push({ actor: who, kind: "ability", target: small.id, kill: true, text: `🫧 A Mocsárkirály magába szívja a kis slime-ot! (+${h} életerő)` });
      events.push({ kind: "heal", target: e.id, heal: h });
      return true;
    }
    // Mocsárhullám: minden 3. körben az egész csapatra
    if (b.round % 3 === 0 && e.waveRound !== b.round) {
      e.waveRound = b.round;
      events.push({ actor: who, kind: "ability", text: "🌊 Mocsárhullám! A Mocsárkirály sáros vízzel önti el az egész csapatot!" });
      aoe(b, e, who, events, { pow: 0.75, el: "viz", status: { id: "fagyott", turns: 1, chance: 0.15 } });
      return true;
    }
    return false;
  },
  sporaanya(b, e, who, events) {   // Spórafelhő: minden 3. körben mindenkit megmérgez
    if (b.round % 3 !== 0 || e.cloudRound === b.round) return false;
    e.cloudRound = b.round;
    events.push({ actor: who, kind: "ability", text: "🍄 Spórafelhő! Mérgező por száll az egész csapatra!" });
    aoe(b, e, who, events, { pow: 0.45, el: "fold", status: { id: "mergezett", turns: 3, chance: 0.7 } });
    return true;
  },
  verszivo(b, e, who, events) {    // Vérszívás: harap, és a sebzéssel gyógyul
    if (Math.random() > 0.35) return false;
    const t = pick(alive(b.party)), r = damage(e, t, { stat: "atk", pow: 1.1, el: "fizikai" });
    t.hp = Math.max(0, t.hp - r.dmg);
    const h = Math.min(e.maxhp - e.hp, r.dmg); e.hp += h;
    events.push({ actor: who, kind: "hit", target: fid(t), dmg: r.dmg, fx: "claw", text: `🩸 Vérszívás! ${e.name} → ${t.name}: ${r.dmg}${h ? ` (+${h} életerő neki)` : ""}` });
    if (h) events.push({ kind: "heal", target: e.id, heal: h });
    if (t.hp <= 0) events.push({ kind: "ko", target: fid(t), text: `${t.name} elájult!` });
    return true;
  },
  kiralykigyo(b, e, who, events) { // Szorítás: megbénít egy kört
    if (Math.random() > 0.3) return false;
    const t = pick(alive(b.party)), r = damage(e, t, { stat: "atk", pow: 0.8, el: "fizikai" });
    t.hp = Math.max(0, t.hp - r.dmg);
    const ev = { actor: who, kind: "hit", target: fid(t), dmg: r.dmg, fx: "claw", text: `🐍 Szorítás! ${e.name} rátekeredik: ${t.name} — ${r.dmg}, és egy körig mozdulni sem tud!` };
    if (t.hp > 0) applyStatus(t, { id: "fagyott", turns: 1, chance: 1 }, ev);
    events.push(ev);
    if (t.hp <= 0) events.push({ kind: "ko", target: fid(t), text: `${t.name} elájult!` });
    return true;
  },
  liderckiraly(b, e, who, events) { // Lángeső: minden 3. körben tűz az egész csapatra
    if (b.round % 3 !== 0 || e.rainRound === b.round) return false;
    e.rainRound = b.round;
    events.push({ actor: who, kind: "ability", text: "🔥 Lángeső! Izzó parázs hull az egész csapatra!" });
    aoe(b, e, who, events, { pow: 0.8, el: "tuz", status: { id: "eges", turns: 2, chance: 0.4 } });
    return true;
  },
  csontlovag(b, e, who, events) {   // Pajzsfal fél életerőnél, Halálos csapás minden 4. körben
    if (!e.walled && e.hp < e.maxhp / 2) {
      e.walled = true; e.status.aldott = 3;
      events.push({ actor: who, kind: "ability", target: e.id, fx: "shield", text: `🛡️ ${e.name} pajzsfalat emel: 3 körig kisebbet sebződik!` });
      return true;
    }
    if (b.round % 4 !== 0 || e.smashRound === b.round) return false;
    e.smashRound = b.round;
    const t = alive(b.party).sort((a, c) => c.hp - a.hp)[0], r = damage(e, t, { stat: "atk", pow: 1.8, el: "fizikai" });
    t.hp = Math.max(0, t.hp - r.dmg);
    events.push({ actor: who, kind: "hit", target: fid(t), dmg: r.dmg, crit: true, fx: "slash", text: `⚔️ Halálos csapás! ${e.name} → ${t.name}: ${r.dmg}` });
    if (t.hp <= 0) events.push({ kind: "ko", target: fid(t), text: `${t.name} elájult!` });
    return true;
  },
};
/* az új szörnyek a meglévő képességeket is használják (12-05) */
Object.assign(ABILITIES, {
  gombakiraly: (...a) => ABILITIES.sporaanya(...a),
  langur: (...a) => ABILITIES.liderckiraly(...a),
  csonthadur: (...a) => ABILITIES.csontlovag(...a),
  demonkuklopsz: aoeEvery(3, "🌋 Pokoli dobbantás! A Démon-küklopsz megrengeti a barlangot!", "arnyek", { id: "sebezheto", turns: 2, chance: 0.3 }, 0.85),
  denevervezer: (...a) => ABILITIES.verszivo(...a),
  kigyoanya: (...a) => ABILITIES.kiralykigyo(...a),
  kisertetur: AOE2.kisertetur,
  csontkiraly: (...a) => ABILITIES.csontlovag(...a),
  pokolkuklopsz: AOE2.pokolkuklopsz,
  osbeka: (...a) => AOE2.osbeka(...a) || ABILITIES.kiralykigyo(...a),
  viharkiraly: AOE2.viharkiraly,
  arnyakura: AOE2.arnyakura,
});
Object.assign(PASSIVES, {
  csonthadur: summonAt("csontvaz", "Csontváz", [0.4], 0.8),
  denevervezer: summonAt("denever", "Denevér", [0.5], 0.9),
  kigyoanya: summonAt("kigyo", "Kígyó", [0.5], 0.9),
  csontkiraly: summonAt("csontvaz", "Csontváz", [0.67, 0.34], 0.9),
  viharkiraly: summonAt("denever", "Szélszellem", [0.5], 1.4),
  arnyakura: summonAt("kisertet", "Kísértet", [0.67, 0.34], 1.4),
});
function enemyAct(b, e, who, events) {
  if (ABILITIES[e.kind] && !e.spawned && ABILITIES[e.kind](b, e, who, events)) return;
  const targets = alive(b.party);
  // fenyegetettség szerint súlyozott választás (15% teljesen véletlen)
  let t;
  const taunter = targets.find(x => x.taunt);
  if (taunter && Math.random() < 0.6) t = taunter;
  else if (Math.random() < 0.15) t = pick(targets);
  else { const sum = targets.reduce((a, x) => a + threatOf(x), 0); let r = Math.random() * sum; t = targets.find(x => (r -= threatOf(x)) <= 0) || targets[0]; }
  const magic = e.magic && Math.random() < 0.55;
  // vadász kasztképesség: kitérés (alapból 12%, védekezve 35%)
  if (t.cls === "vadasz" && Math.random() < (t.defending ? 0.35 : 0.12)) {
    events.push({ actor: who, kind: "miss", target: fid(t), dmg: 0, text: `${e.name} → ${t.name}: kitért! 💨` });
    return;
  }
  const r = damage(e, t, magic ? { stat: "mag", pow: 1.2, el: e.el } : { stat: "atk", pow: 1, el: "fizikai" });
  // mágus kasztképesség: védekezéskor manapajzs — a sebzést a manájából vonja le, a maradék megy az életerőből
  let shield = 0;
  if (t.cls === "magus" && t.defending && t.mp > 0) { shield = Math.min(t.mp, r.dmg); t.mp -= shield; r.dmg -= shield; }
  t.hp = Math.max(0, t.hp - r.dmg);
  const ev = { actor: who, kind: magic ? "skill" : "hit", target: fid(t), dmg: r.dmg, crit: r.crit, el: magic ? e.el : "fizikai",
               fx: magic ? ELEMENT_FX[e.el] : "claw", text: `${e.name} → ${t.name}: ${r.dmg}${shield ? ` (🔮 manapajzs: −${shield} mana)` : t.defending ? " (kivédve felét)" : ""}` };
  if (t.hp > 0 && e.onHit) applyStatus(t, e.onHit, ev);
  events.push(ev);
  if (t.hp <= 0) events.push({ kind: "ko", target: fid(t), text: `${t.name} elájult!` });
}

/* 12-06: a kazamatai zsákmány legalább ★★, mélyebben egyre nagyobb eséllyel ★★★ (2. szint 23%, 8. szint 47%; szerencsével +10%) */
function dropQ(b, it, r) {
  const depth = +(/^melyseg(\d+)$/.exec(b.map)?.[1] || 0);
  if (!depth) return r.q?.[it] || 1;
  return Math.max(2, Math.min(3, r.q?.[it] || 0), Math.random() < 0.15 + 0.04 * depth + (r.lucky ? 0.1 : 0) ? 3 : 2);
}
/* ── vége: jutalom, életerő mentése, a szörny újraéledése ── */
async function finish(b, result, events) {
  b.phase = "over"; clearTimeout(b.timer);
  const mob = b.mob, members = b.party;
  const rewards = {};
  if (result === "win") {
    const xp = Math.round(b.enemies.reduce((s, e) => s + Math.round(ENEMIES[e.kind].xp * (e.scale || 1)), 0) * (b.rewardF || 1));
    const gold = Math.round(b.enemies.reduce((s, e) => s + Math.round(ENEMIES[e.kind].gold * (e.scale || 1)), 0) * (b.rewardF || 1));
    const winners = members.filter(f => !f.fled && !f.comp);
    const each = { xp: Math.round(xp / Math.sqrt(winners.length)), gold: Math.ceil(gold / winners.length) };
    for (const f of winners) rewards[f.uid] = { xp: each.xp, gold: each.gold, items: [] };
    // 12-06: Gyakorlótér — pénz és zsákmány nincs, a tapasztalat 5. szintig teljes, utána szintenként −30% (legalább 10%)
    if (mob.practice) for (const f of winners) Object.assign(rewards[f.uid], { gold: 0, xp: Math.max(1, Math.round(each.xp * (f.lvl <= 5 ? 1 : Math.max(0.1, 1 - 0.3 * (f.lvl - 5))))) });
    const lk = winners.filter(w => w.luck);   // Szerencsefőzet: dupla esély, és a szerencsésé lesz
    for (const w of lk) rewards[w.uid].lucky = true;
    for (const e of b.enemies) for (const [it, ch] of Object.entries(ENEMIES[e.kind].drops || {})) if (Math.random() < (lk.length ? Math.min(0.95, ch * 2) : ch)) rewards[pick(lk.length ? lk : winners).uid].items.push(it);
    // 12-07: helyhez kötött zsákmány (a vadon barlangja: speciális húsok) — mob.drops: { szörnyfajta: { tárgy: esély } }
    if (mob.drops && winners.length) for (const e of b.enemies) for (const [it, ch] of Object.entries(mob.drops[e.kind] || {})) if (Math.random() < (lk.length ? Math.min(0.95, ch * 1.5) : ch)) rewards[pick(lk.length ? lk : winners).uid].items.push(it);
    // a Mélykazamata mélyén (4. szinttől) Erősítőkő is akadhat
    const depth = +(/^melyseg(\d+)$/.exec(b.map)?.[1] || 0);
    if (depth >= 2 && winners.length && Math.random() < 0.08 + 0.03 * (depth - 2)) rewards[pick(winners).uid].items.push("erositoko");   // 12-06: a 2. szinttől (4.-től volt)
    if (depth >= 3 && winners.length && Math.random() < 0.03) rewards[pick(winners).uid].items.push("lelekkristaly");   // 12-06: ritkán a sima szörnyektől is
    if (depth >= 5 && winners.length && Math.random() < 0.02) rewards[pick(winners).uid].items.push("rubin");
    // 12-06: a felszereléshez — bőr (2. szinttől), Holdselyem (3. szinttől); Lélekkristály a főellenségektől és a vadászatok szörnyeitől (mindenkinek)
    if (depth >= 2 && winners.length && Math.random() < 0.25) rewards[pick(winners).uid].items.push("bor");
    if (depth >= 3 && winners.length && Math.random() < 0.12 + 0.02 * (depth - 3)) rewards[pick(winners).uid].items.push("selyem");
    // 12-06 (c): a kazamata kincsei (hús, fűszer, kísértetfény…) — csak innen, a mélyebb szinteken jobb csillaggal
    if (depth && winners.length) for (const e of b.enemies) for (const [it, d] of Object.entries(DUNGEON_DROPS)) {
      if (depth < d.floor || !d.from.includes(e.kind) || Math.random() >= (lk.length ? Math.min(0.95, d.ch * 1.5) : d.ch)) continue;
      const w = pick(lk.length ? lk : winners), q = gatherQ(4 * depth + (w.luck ? 5 : 0));
      rewards[w.uid].items.push(it); (rewards[w.uid].q ||= {})[it] = Math.max(rewards[w.uid].q?.[it] || 0, q);
    }
    // 12-07: a szörnyek a mélységhez illő receptek hozzávalóit dobják (22%), és nagyon kis eséllyel receptet (főellenség 4%, más 0,6%)
    if (depth && winners.length && !mob.practice) {
      if (Math.random() < 0.22) { const it = deepIngredient(depth); if (it) rewards[pick(winners).uid].items.push(it); }
      if (Math.random() < (mob.big ? 0.04 : 0.006)) { const rc = deepRecipe(depth); if (rc) rewards[pick(winners).uid].items.push(rc); }
    }
    const soul = mob.big ? (depth >= 2 ? Math.max(1, Math.floor(depth / 2)) : 0) : b.enemies.some(e => e.hunt) || mob.hunt ? 1 : 0;   // a főellenség 15 percenként éled újra
    if (soul) for (const w of winners) for (let k = 0; k < soul; k++) rewards[w.uid].items.push("lelekkristaly");
    if (!mob.quest) mobState.set(mob.id, { deadUntil: Date.now() + (mob.respawn || 90) * 1000 });
  } else if (!mob.quest) mobState.delete(mob.id);
  if (mob.quest) {   // küldetés: győzelem → trófea és a következő szakasz; vereség → a fenevad elmenekül egy időre
    for (const f of members.filter(x => !x.fled && !x.comp)) {
      if (result === "win") {
        await pool.query(`INSERT INTO game_quests (user_id, quest, stage, data) VALUES ($1, $2, $4, $3)
          ON CONFLICT (user_id, quest) DO UPDATE SET stage = $4, data = game_quests.data || $3, updated_at = now()`, [f.uid, mob.quest, { huntedAt: Date.now(), power: b.rewardF || 1 }, mob.winStage || 3]);
        if (mob.trophy) {
          await pool.query(`INSERT INTO game_items (user_id, item, q, qty) VALUES ($1, $2, 3, 1)
            ON CONFLICT (user_id, item, q) DO UPDATE SET qty = game_items.qty + 1`, [f.uid, mob.trophy]);
          rewards[f.uid].trophy = mob.trophy;   // közvetlenül került a táskába (★★★), nem a zsákmánnyal
        }
      } else {
        await pool.query(`UPDATE game_quests SET data = data || $3, updated_at = now() WHERE user_id = $1 AND quest = $2`, [f.uid, mob.quest, { escapedAt: Date.now() }]);
      }
    }
  }
  for (const f of members.filter(x => x.comp)) {   // társ: csak az életereje mentődik
    await pool.query(`UPDATE game_mercs SET hp = $3, mp = $4, hp_at = now() WHERE user_id = $1 AND merc = $2`, [f.owner, f.merc, Math.max(1, f.hp), f.mp]).catch(() => {});
  }
  const gearMsgs = [];
  for (const f of members.filter(x => !x.comp)) {
    const r = rewards[f.uid];
    let hp = f.hp, coinsLost = 0;
    if (result === "lose" && !f.fled) { hp = mob.practice ? f.maxhp : Math.round(f.maxhp * 0.25); }   // a gyakorlóharcból teljes életerővel állsz fel
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      if (result === "lose" && !f.fled && !mob.practice) {
        const { rows: [pl] } = await c.query(`SELECT coins FROM game_players WHERE user_id = $1 FOR UPDATE`, [f.uid]);
        coinsLost = Math.min(50, Math.floor((pl?.coins || 0) * 0.1));
      }
      await c.query(`UPDATE game_players SET hp = $2, mp = $3, hp_at = now(), combat_xp = combat_xp + $4, coins = coins + $5 - $6 WHERE user_id = $1`,
        [f.uid, Math.max(1, hp), f.mp, r?.xp || 0, r?.gold || 0, coinsLost]);
      for (const it of r?.items || []) await c.query(`INSERT INTO game_items (user_id, item, q, qty) VALUES ($1, $2, $3, 1)
        ON CONFLICT (user_id, item, q) DO UPDATE SET qty = game_items.qty + 1`, [f.uid, it, hasQ(it) ? dropQ(b, it, r) : 0]);
      // a használt fegyver és pajzs kopik (harconként 1); ha eltörik, szólunk
      // 12-06: napi/heti célok (győzelem)
      if (r && result === "win" && !f.fled) {
        const depth = +(/^melyseg(\d+)$/.exec(b.map)?.[1] || 0), gopt = { addItem: async (db, u, it, q, n) => db.query(`INSERT INTO game_items (user_id, item, q, qty) VALUES ($1,$2,$3,$4) ON CONFLICT (user_id, item, q) DO UPDATE SET qty = game_items.qty + $4`, [u, it, q, n]), ITEMS, L: f.lvl };
        if (mob.practice) await bumpGoal(c, f.uid, "practice", b.enemies.length, gopt).catch(() => {});
        if (depth) await bumpGoal(c, f.uid, "kill", b.enemies.length, gopt).catch(() => {});
        if (depth && mob.big) await bumpGoal(c, f.uid, "boss", 1, gopt).catch(() => {});
      }
      for (const g of mob.practice ? [] : f.worn || [f.weapon, f.armor]) {   // gyakorláskor nem kopik
        if (!g) continue;
        const w = await addWear(c, f.uid, g.item, g.q, 1);
        if (w?.broke) gearMsgs.push([f.uid, `💥 Eltört a(z) ${ITEMS[g.item].name.toLowerCase()}! A Kovácsnál csináltathatsz újat.`]);
        else if (w && w.left <= 5) gearMsgs.push([f.uid, `⚠️ ${ITEMS[g.item].name}: már csak ${w.left}/${w.max} tartósság — vidd a Kovácshoz javítani!`]);
      }
      await c.query("COMMIT");
    } catch (e) { await c.query("ROLLBACK").catch(() => {}); console.error("[harc] jutalom:", e.message); } finally { c.release(); }
    const lvlUp = r && combatLevel(f.xpNow + r.xp) > f.lvl;
    if (lvlUp) await pool.query(`UPDATE game_players SET hp = NULL, mp = NULL WHERE user_id = $1`, [f.uid]);   // szintlépéskor teljes gyógyulás
    if (r) r.levelUp = lvlUp ? combatLevel(f.xpNow + r.xp) : null;
    if (coinsLost) rewards[f.uid] = { lost: coinsLost };
    const p = playerObj(f.uid); if (p) { p.inBattle = null; p.calmUntil = Date.now() + 4000; }
    // 12-06: aki a kazamatában elesett, azt az őrök kihozzák a bejárathoz (ne ragadjon 25% életerővel a szörnyek között)
    if (p && result === "lose" && !f.fled && /^melyseg\d+$/.test(b.map)) setTimeout(() => {
      teleport(f.uid, "town", 43, 7, "down").then(ok => ok && sendToUser(f.uid, { t: "g:toast", text: "🛡️ Elestél — a kazamata őrei kihoztak a bejárathoz. Pihenj (ágy, Fogadó), igyál gyógyitalt, vagy gyakorolj a Gyakorlótéren!" })).catch(() => {});
    }, 4500);   // harc után pár mp, hogy ne kapja el rögtön a következő
  }
  if (result === "win") for (const f of members.filter(x => !x.fled && !x.comp)) {
    const kills = {}; for (const e of b.enemies) kills[e.kind] = (kills[e.kind] || 0) + 1;
    for (const s of SPECIAL) if (kills[s.boss] && b.map === `melyseg${s.floor}`)
      await pool.query(`UPDATE game_quests SET stage = 2, updated_at = now() WHERE user_id = $1 AND quest = $2 AND stage = 1`, [f.uid, s.id]).catch(() => {});
    for (const [kind, n] of Object.entries(kills))
      await pool.query(`UPDATE game_bounties SET progress = LEAST(need, progress + $3) WHERE user_id = $1 AND status = 'accepted' AND target = $2 AND expires_at > now()`, [f.uid, kind, n]).catch(() => {});
  }
  for (const [uid, text] of gearMsgs) setTimeout(() => sendToUser(uid, { t: "g:toast", text }), 2500);
  b.result = { outcome: result, rewards };
  logBattle(b, result, rewards);
  broadcast(b, [...events, { kind: "end", result }]);
  battles.delete(b.id);
  if (!mob.quest) announceMobs(b.map);
}

/* ── üzenetek a városi szervertől ── */
roomHooks.onBattle = async (p, m) => {
  if (m.t === "g:b_start") return start(p, String(m.mob || ""));
  if (m.t === "g:b_join") return join(p, String(m.id || ""));
  if (m.t === "g:b_act") return act(p, String(m.id || ""), m.act);
  if (m.t === "g:b_hold") return hold(p, String(m.id || ""));
  if (m.t === "g:b_me") {   // harcon kívül: a saját harci adataim (életerő, szint, felszerelés)
    try { const f = await loadFighter(p.id, p.name); sendToUser(p.id, { t: "g:b_me", me: fighterView(f), xp: f.xpNow }); } catch (e) { sendToUser(p.id, { t: "g:toast", text: e.message }); }
  }
};
export const battleStats = () => ({ battles: battles.size });
/* 12-06 (b): a szint főellensége elállja a lefelé vezető lépcsőt — ha él, rád támad (vagy ha épp harcolnak vele, nem engedi le) */
export function bossGate(uid, mapId) {
  const boss = (MOBS[mapId] || []).find(m => m.big);
  if (!boss) return null;
  const st = mobState.get(boss.id);
  if (st?.deadUntil > Date.now()) return null;   // nemrég legyőzték: szabad az út
  const p = playerObj(uid);
  if (!p || p.inBattle) return "Harc közben nem.";
  if (p.upPass === mapId) return null;   // most jött fel alulról, és nem lépett ki a lépcső körzetéből: visszafordulhat
  const name = ENEMIES[boss.kind]?.name || "A főellenség";
  if (st?.battle) return `👹 ${name} épp harcol a lépcső előtt — szállj be (kattints rá), vagy várd meg a harc végét!`;
  start(p, boss.id, true).catch(e => console.error("[harc] lépcső-őr:", e));
  return `👹 ${name} elállja a lépcsőt — előbb vele kell megküzdened!`;
}
