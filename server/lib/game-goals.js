/* ── 12-06: „Első lépések” (bevezető küldetéslánc) és napi/heti célok ──
   A 28 karakterből 19 egyetlen harcot sem vívott: a kezdőket lépésről lépésre végigvezetjük a játékon, jutalmakkal.
   A napi (3) és heti (1) célok önmaguktól számolódnak (harc, készítés, gyűjtés, eladás, sütés…), teljesítéskor rögtön jár a jutalom.
   Nincs büntetés, ha egy nap kimarad. Minden függvény a hívó tranzakciós kliensét kapja (db), hogy ne zárjon ki önmagát. */
import { sendToUser } from "./game-town.js";

/* ── Első lépések: minden lépésnél egy feltétel (a játékos sorából + pár lekérdezésből) és egy jutalom ── */
export const TUTORIAL = [
  { id: "padli",   text: "Beszélj Padlival a város közepén, a szökőkútnál!", hint: "Koppints rá, vagy állj mellé és nyomd meg a szóközt.",
    reward: { coins: 20 } },
  { id: "kamilla", text: "Szedj 10 kamillát a város virágairól!", hint: "A sárga virágokra koppints a város füves részein (15 percenként újranőnek).",
    reward: { coins: 20 } },
  { id: "szarit",  text: "Szárítsd meg a kamillát a Bájitalboltban!", hint: "A Bájitalosnál: „Dolgozom” → Kamilla szárítása (10 kamilla kell hozzá).",
    reward: { coins: 30, items: { gyogyital: [2, 2] } } },
  { id: "eat",     text: "Egyél valamit!", hint: "A Piacon vehetsz kenyeret, aztán a táskádból (I) edd meg. Jóllakottan +20% tapasztalatot kapsz.",
    reward: { items: { kenyer: [2, 1] } } },
  { id: "equip",   text: "Vegyél fel egy fegyvert!", hint: "Profil → Felszerelés. Ha nincs fegyvered, a Mélykazamata bejáratánál az őrök adnak egyet.",
    reward: { coins: 30 } },
  { id: "arena",   text: "Győzz le 3 Gyakorlóárnyat a Gyakorlótéren!", hint: "A Mélykazamata bejárata mellett. Gábor, a gyakorlómester elmagyarázza a harcot, és meggyógyít.",
    reward: { coins: 40, xp: 40 } },
  { id: "stat",    text: "Oszd ki a tulajdonságpontjaidat!", hint: "Profil → Tulajdonságok. Harcos: Erő, Kitartás · Vadász: Erő, Ügyesség · Mágus, gyógyító: Ész.",
    reward: { coins: 20 } },
  { id: "dungeon", text: "Győzz le 3 szörnyet a Mélykazamatában!", hint: "Az őrök engednek le. Vigyél gyógyitalt; egy felbérelt társ (Céhház) sokat segít.",
    reward: { coins: 80, items: { visszateres: [1, 0] } } },
  { id: "sell",    text: "Adj el valamit egy boltban!", hint: "Bármelyik boltban, az Eladás fülön. Ami nem kell, abból pénz lesz.",
    reward: { coins: 30 } },
  { id: "guild",   text: "Vállalj el egy megbízást a Céhházban!", hint: "Céhház → 📜 Megbízások tábla. A napi és heti célokat a Küldetések (K) között látod.",
    reward: { coins: 100, items: { szerencse: [1, 2] } } },
];
async function tutorialMet(db, pl, step) {
  const uid = pl.user_id;
  const one = async (sql, args = [uid]) => (await db.query(sql, args)).rowCount > 0;
  switch (step.id) {
    case "padli":   return one(`SELECT 1 FROM game_discover WHERE user_id = $1 AND kind = 'npc' AND key = 'padli'`);
    case "kamilla": return one(`SELECT 1 FROM game_items WHERE user_id = $1 AND item = 'kamilla' GROUP BY user_id HAVING sum(qty) >= 10`) || (pl.alch_xp || 0) > 0;
    case "szarit":  return (pl.alch_xp || 0) > 0;
    case "eat":     return !!pl.fed_until;
    case "equip":   return !!pl.equip?.combat?.fegyver;
    case "arena":   return (await db.query(`SELECT count(*)::int n FROM game_battle_log WHERE map = 'gyakorloter' AND result = 'win' AND party @> $1::jsonb`, [JSON.stringify([{ uid }])])).rows[0].n >= 3;
    case "stat":    return Object.values(pl.stat_alloc || {}).some(n => n > 0);
    case "dungeon": return (await db.query(`SELECT count(*)::int n FROM game_battle_log WHERE map LIKE 'melyseg%' AND result = 'win' AND party @> $1::jsonb`, [JSON.stringify([{ uid }])])).rows[0].n >= 3;
    case "sell":    return one(`SELECT 1 FROM game_npc_contrib WHERE user_id = $1`);
    case "guild":   return one(`SELECT 1 FROM game_orders WHERE user_id = $1 AND status IN ('accepted', 'done')`) || one(`SELECT 1 FROM game_bounties WHERE user_id = $1`);
  }
  return false;
}
async function grant(db, uid, rw, addItem) {
  if (rw.coins) await db.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [uid, rw.coins]);
  if (rw.xp) await db.query(`UPDATE game_players SET combat_xp = combat_xp + $2 WHERE user_id = $1`, [uid, rw.xp]);
  for (const [it, [n, q]] of Object.entries(rw.items || {})) await addItem(db, uid, it, q, n);
}
export const rewardText = (rw, ITEMS) => [rw.coins ? `${rw.coins} bronz` : "", rw.xp ? `${rw.xp} harci XP` : "",
  ...Object.entries(rw.items || {}).map(([it, [n, q]]) => `${n} ${ITEMS[it]?.name || it}${q > 1 ? " " + "★".repeat(q) : ""}`)].filter(Boolean).join(", ");
/* a soron következő lépés(ek) ellenőrzése; ami teljesült, azt jutalmazza és lépteti. Visszaadja: [{ step, reward }] */
export async function tutorialCheck(db, pl, addItem) {
  const done = [];
  let i = pl.tutorial ?? 0;
  while (i < TUTORIAL.length && done.length < 4 && await tutorialMet(db, pl, TUTORIAL[i])) {
    await grant(db, pl.user_id, TUTORIAL[i].reward, addItem);
    done.push(TUTORIAL[i]); i++;
  }
  if (done.length) {
    await db.query(`UPDATE game_players SET tutorial = $2 WHERE user_id = $1`, [pl.user_id, i]);
    pl.tutorial = i;
    for (const s of done) { pl.coins += s.reward.coins || 0; pl.combat_xp = (pl.combat_xp || 0) + (s.reward.xp || 0); }
  }
  return done;
}

/* ── Napi és heti célok ── */
export const DAILY_POOL = [
  { id: "kill",     kind: "kill",     n: 10, text: "Győzz le 10 szörnyet a Mélykazamatában", reward: { coins: 40, items: { gyogyital: [2, 2] } }, minLvl: 3 },
  { id: "practice", kind: "practice", n: 3,  text: "Győzz le 3 Gyakorlóárnyat", reward: { coins: 25, xp: 20 }, maxLvl: 6 },
  { id: "craft",    kind: "craft",    n: 5,  text: "Készíts 5 dolgot bármelyik műhelyben", reward: { coins: 40, items: { energiaital: [1, 2] } } },
  { id: "gather",   kind: "gather",   n: 20, text: "Gyűjts 20 alapanyagot (város, tanya, kazamata)", reward: { coins: 35, items: { kenyer: [2, 2] } } },
  { id: "sell",     kind: "sell",     n: 10, text: "Adj el 10 tárgyat a városi boltoknak", reward: { coins: 30 } },
  { id: "bake",     kind: "bake",     n: 1,  text: "Segíts egyszer a Pék néninek a sütésben", reward: { coins: 30, items: { kalacs: [1, 2] } } },
  { id: "appr",     kind: "appr",     n: 2,  text: "Végezz 2 segédmunkát a mestereknél (Ékszerész, Asztalos, Szabó)", reward: { coins: 35 } },
  { id: "eat",      kind: "eat",      n: 2,  text: "Egyél meg 2 ételt", reward: { coins: 20, items: { mezeskalacs: [1, 2] } } },
];
export const WEEKLY_POOL = [
  { id: "wkill",   kind: "kill",   n: 120, text: "Győzz le 120 szörnyet a Mélykazamatában", reward: { coins: 400, items: { erositoko: [2, 0], ametiszt: [1, 0] } }, minLvl: 6 },
  { id: "wboss",   kind: "boss",   n: 2,   text: "Győzz le 2 főellenséget a Mélykazamatában", reward: { coins: 500, items: { lelekkristaly: [1, 0], erositoko: [1, 0] } }, minLvl: 9 },
  { id: "wcraft",  kind: "craft",  n: 40,  text: "Készíts 40 dolgot a műhelyekben", reward: { coins: 350, items: { szerencse: [1, 2] } } },
  { id: "wgather", kind: "gather", n: 150, text: "Gyűjts 150 alapanyagot", reward: { coins: 300, items: { erositoko: [1, 0] } } },
  { id: "wfill",   kind: "fill",   n: 3,   text: "Teljesíts 3 kérést a Kérések falán (Céhház)", reward: { coins: 400, items: { ametiszt: [1, 0] } } },
];
const ALL_BONUS = { coins: 50, items: { szerencse: [1, 1] } };   // mind a 3 napi kész
const hash = s => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
function pick(pool, n, seed, L) {
  const ok = pool.filter(g => (!g.minLvl || L >= g.minLvl) && (!g.maxLvl || L <= g.maxLvl));
  return ok.map(g => [hash(seed + g.id), g]).sort((a, b) => a[0] - b[0]).slice(0, n).map(([, g]) => g);
}
async function today(db) { const { rows: [d] } = await db.query(`SELECT current_date::text AS d, to_char(current_date, 'IYYY-"W"IW') AS w`); return d; }
/* a mai/heti célok (ha új nap/hét van, újakat sorsol); a játékos sorában: goals = { day, daily: [{id, n, done}], allDone, week, weekly: {id, n, done} } */
export async function goalsOf(db, pl, L) {
  const t = await today(db);
  let g = pl.goals || {}, changed = false;
  if (g.day !== t.d) { g = { ...g, day: t.d, daily: pick(DAILY_POOL, 3, `${pl.user_id}|${t.d}`, L).map(x => ({ id: x.id, n: 0, done: false })), allDone: false }; changed = true; }
  if (g.week !== t.w) { const w = pick(WEEKLY_POOL, 1, `${pl.user_id}|${t.w}`, L)[0]; g = { ...g, week: t.w, weekly: { id: w.id, n: 0, done: false } }; changed = true; }
  if (changed) { await db.query(`UPDATE game_players SET goals = $2 WHERE user_id = $1`, [pl.user_id, g]); pl.goals = g; }
  return g;
}
export const goalDef = id => DAILY_POOL.find(x => x.id === id) || WEEKLY_POOL.find(x => x.id === id);
/* esemény: kind (kill, boss, practice, craft, gather, sell, bake, appr, eat, fill) × n — haladás, és ha kész, jutalom (és értesítés) */
export async function bump(db, uid, kind, n, { addItem, ITEMS, L = 1 } = {}) {
  if (!n) return;
  const { rows: [pl] } = await db.query(`SELECT user_id, goals FROM game_players WHERE user_id = $1`, [uid]);
  if (!pl) return;
  const g = await goalsOf(db, pl, L), msgs = [];
  const step = (x) => {
    const d = goalDef(x.id); if (!d || x.done || d.kind !== kind) return null;
    x.n = Math.min(d.n, x.n + n);
    if (x.n >= d.n) { x.done = true; return d; }
    return null;
  };
  const won = [];
  for (const x of g.daily || []) { const d = step(x); if (d) won.push(["Napi cél", d]); }
  if (g.weekly) { const d = step(g.weekly); if (d) won.push(["Heti cél", d]); }
  let bonus = false;
  if ((g.daily || []).length && g.daily.every(x => x.done) && !g.allDone) { g.allDone = true; bonus = true; }
  await db.query(`UPDATE game_players SET goals = $2 WHERE user_id = $1`, [uid, g]);
  for (const [label, d] of won) { await grant(db, uid, d.reward, addItem); msgs.push(`🎯 ${label} teljesítve: ${d.text} — jutalom: ${rewardText(d.reward, ITEMS)}`); }
  if (bonus) { await grant(db, uid, ALL_BONUS, addItem); msgs.push(`🌟 Mind a 3 napi cél kész! Ráadás: ${rewardText(ALL_BONUS, ITEMS)}`); }
  for (const m of msgs) sendToUser(uid, { t: "g:note", text: m });
  return msgs;
}
