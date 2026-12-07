/* ── Padlizsán-város: táska, pénz (bronz/ezüst/arany, a coins oszlop bronzban), bolt, gyűjtés, kovácsolás/főzés, céhes megbízások (2026-12-04) ──
   Minden pénz- és tárgymozgás itt, tranzakcióban történik (a játékos sorát zárolva), a böngésző csak kér.
   Helyhez kötött: bolt/készítés csak a megfelelő házban, gyűjtés csak a növény mellett (game-town.js tudja, ki hol áll).
   A mini-játékok a böngészőben futnak; a szerver az eredményt 0–100 közé szorítja, és a készítés kezdete óta eltelt
   időt is nézi (nem lehet azonnal „kész” jelentést küldeni). Csak játékbeli pénz, az oldal pontjait nem érinti. */
import { gameLogMiddleware } from "../lib/game-analytics.js";
import express from "express";
import crypto from "crypto";
import fs from "fs";
import { pool } from "../db.js";
import { requireLogin } from "../middleware/auth.js";
import { gameAllowed, wherePlayer, setLook, extraBlocked, roomHooks, teleport, playerObj, allPlayers, sendToUser, sendToMap, partyMembers } from "../lib/game-town.js";
import sharp from "sharp";
import { makeSprite, makeSpriteFromOpts } from "../lib/pixel-avatar.js";
import { bossGate } from "../lib/battle.js";
import { addWear } from "../lib/game-gear.js";
import { GAME_GUIDE } from "../lib/game-guide.js";
import { NPC_INFO, VIEW_INFO, ACH_INFO } from "../../public/js/game/journal-data.js";
import { callGemini } from "../lib/gemini-client.js";
import padliConfig from "../padli-config.js";   // harcmotor (a városi szerver WebSocketjén fut)
import { statsFor, applyAlloc, pointsFree, ATTRS, SKILLS as CSKILLS, skillsFor, MAX_SKILL_RANK, combatLevel, ENEMIES, recommendedLevel, RACE_ELEMENT, WEAPONS, ARMOR, qualityMult, MERCS, MAX_MERCS, mercPrice, SPECIAL, BATTLE_ITEMS, HUNTS, HUNT_MAP, healOf, manaOf } from "../../public/js/game/combat-data.js";
import { NODES } from "../../public/js/game/dungeon-gen.js";
import { GENDERS, RACES, CLASSES, avatarPrompt, ART_NEG, BG, cleanPixelOpts } from "../../public/js/game/avatar-data.js";
import { MAPS, LOCKED, VIEW_SPOTS } from "../../public/js/game/town-map.js";
import { SCROLL_RECIPE, FARM_SPOTS, FARMED, ITEMS, RECIPES, SHOPS, GIVERS, buyPrice, sellPrice, levelOf, skillOf, qualityOf, catOf, SKILLS, FURNITURE, SHOP_TYPES, SHOP_RENT, HELPER_WAGE, moneyText, QUEST_FENEVAD,
  STOCKED, WORKSHOPS, GATHERED, shopItems, STOCK_BASE, STOCK_LOW, STOCK_WANT, commissionFee, guildPay, commissionNeed,
  CROPS, FARM_BEDS, FARM_RENT, FARM_WORKER_WAGE, FARM_WORKER_LVL, FARM_TOWER, farmBeds, cropMinutes, cropYield, HOME_PRICE, INN_ROOM_PRICE,
  JOB_MIN_LVL, jobMax, jobMinutes as jobMins, sellShopFor, WORKS, workYield, energyMax, ENERGY_PER_MIN, ENERGY_GIVE,
  WORKSHOP_STATIONS, workshopFee, WORKSHOP_FX, workshopActive,
  INCOME_BASE, SHIFT_ENERGY, INN_GUEST_ENERGY, WILD_NODES,
  knowsRecipe, isRecipeItem, deepRecipe, deepIngredient, EXAM_MASTER, examItem, nextExam, xpCapFor, xpForLevel, examGates,
  DURABILITY, maxDur, repairCost, UPGRADE, MAX_Q, hasQ, gatherQ, workQ, LUCKY_LVL, LUCKY_CHANCE, buyPriceQ, bestInputQ, starPlan, maxTargetQ, buffOf, BUFF_MINUTES, LUCK, luckMinutes,
  sellFactor, stockCap, WORKER_DAILY, BAKERY_GOODS,
  GEAR, fitsSlot, wearLevel, COMBAT_SLOTS, LIFE_SLOTS, STATION_TOOL, xpFalloff, SNACK_MINUTES, snackOf, SNACK_TEXT, CLASS_HU, TIERS } from "../../public/js/game/craft-data.js";
import { TUTORIAL, tutorialCheck, goalsOf, goalDef, bump as bumpGoal, rewardText } from "../lib/game-goals.js";
import { activeBuffs, fullStats, vitalsOf, lifeBonus, energyOf, toolFx, equipOf, reservedCount, pruneEquip, validCombat } from "../lib/game-stats.js";

const router = express.Router();
const START_KIT = { vaserc: 4, szen: 2, fa: 1, kamilla: 3, forrasviz: 1, uvegcse: 1 };
const GATHER = { f: "kamilla", n: "csipkebogyo" };
const GATHER_COOLDOWN_MIN = 15;
const MAX_OFFERS = 5, MAX_ACCEPTED = 3;
const crafts = new Map();   // token → { uid, recipe, start }

const err = (status, message) => Object.assign(new Error(message), { status });
const shopTakes = (shopId, item) => !!ITEMS[item] && SHOPS[shopId].takes.includes(catOf(item));
const XPCOL = { smith: "smith_xp", alch: "alch_xp", cook: "cook_xp", wood: "wood_xp", farm: "farm_xp", jewel: "jewel_xp", tailor: "tailor_xp" };
const ARUS = MAPS.town.npcs.find(n => n.id === "arus");
/* melyik boltban áll: a ház térképe, a piacon pedig az árus mellett */
function shopHere(uid) {
  const w = at(uid);
  if (SHOPS[w.map] && w.map !== "piac") return w.map;
  if (w.map === "town" && ARUS && Math.abs(w.x - ARUS.x) + Math.abs(w.y - ARUS.y) <= 2) return "piac";
  throw err(400, "Itt nincs bolt.");
}
/* munkahely: a konyha a saját otthonod, a többi a ház; a kazamata pihenőhelyén főzni és bájitalt főzni is lehet */
const stationMap = (station, uid) => station === "konyha" ? `home:${uid}` : station;
function atStation(uid, station) {
  const w = at(uid);
  if (w.map === stationMap(station, uid)) return w;
  if ((station === "konyha" || station === "bajitalbolt") && MAPS[w.map]?.nearRest?.(w.x, w.y)) return w;
  if (station === "konyha" && w.map === "pekseg") return w;   // 12-07: a Pékség konyhájában is lehet főzni
  throw err(409, "Ezt itt nem lehet.");
}

/* ── PadliQuest Top 10 (12-05): nyilvános ranglista — leggazdagabb, legmagasabb harci szint, legképzettebb (szakmák összesen) és szakmánként ── */
let topCache = null, topAt = 0;
router.get("/top", async (req, res) => {
  try {
    if (!topCache || Date.now() - topAt > 60e3) {
      const { rows } = await pool.query(`SELECT p.user_id, u.username, p.coins, p.combat_xp, p.smith_xp, p.alch_xp, p.cook_xp, p.wood_xp, p.farm_xp, p.jewel_xp, p.tailor_xp, p.class, p.race, p.appr_stats, a.file AS art
        FROM game_players p JOIN users u ON u.id = p.user_id LEFT JOIN game_art a ON a.id = p.avatar_art_id`);
      const sk = ["smith", "alch", "cook", "wood", "farm", "jewel", "tailor"];
      const all = rows.map(r => {
        const lv = Object.fromEntries(sk.map(k => [k, levelOf(r[XPCOL[k]] || 0)]));
        return { name: r.username, art: r.art, cls: r.class, race: r.race, coins: r.coins, level: combatLevel(r.combat_xp), combat_xp: r.combat_xp,
                 skills: lv, skillSum: sk.reduce((a, k) => a + lv[k], 0), skillXp: sk.reduce((a, k) => a + (r[XPCOL[k]] || 0), 0), xp: Object.fromEntries(sk.map(k => [k, r[XPCOL[k]] || 0])),
                 appr: Object.fromEntries(["szabo", "ekszeresz", "asztalos", "kovacsmuhely", "bajitalbolt"].map(st => [st, r.appr_stats?.[st]?.shifts || 0])),
                 apprShifts: Object.values(r.appr_stats || {}).reduce((a, v) => a + (v?.shifts || 0), 0), apprItems: Object.values(r.appr_stats || {}).reduce((a, v) => a + (v?.items || 0), 0) };
      });
      const top = (key, val, tie) => [...all].sort((a, b) => val(b) - val(a) || (tie ? tie(b) - tie(a) : 0)).filter(x => val(x) > 0).slice(0, 10)
        .map(x => ({ name: x.name, art: x.art, cls: x.cls, race: x.race, value: val(x), level: x.level, skills: x.skills, skillSum: x.skillSum, appr: x.appr, apprItems: x.apprItems }));
      topCache = {
        rich: top("rich", x => x.coins),
        level: top("level", x => x.level, x => x.combat_xp),
        skilled: top("skilled", x => x.skillSum, x => x.skillXp),
        appr: top("appr", x => x.apprShifts, x => x.apprItems),   // 12-06 (i): legtöbbet bedolgozó
        skills: Object.fromEntries(sk.map(k => [k, top(k, x => x.skills[k], x => x.xp[k])])),
        players: all.length, updated: new Date(),
      };
      topAt = Date.now();
    }
    res.json(topCache);
  } catch (e) { console.error("[játék] top:", e.message); res.status(500).json({ error: "Hiba történt." }); }
});

router.use(requireLogin, (req, res, next) => gameAllowed(req.session.user) ? next() : res.status(403).json({ error: "A város még épül." }));
router.use(gameLogMiddleware);   // 12-06: játék-napló elemzéshez (server/lib/game-analytics.js)

/* Tranzakció a játékos zárolt sorával; első alkalommal kezdőcsomag */
async function tx(userId, fn) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const ins = await c.query(`INSERT INTO game_players (user_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING user_id`, [userId]);
    if (ins.rowCount) for (const [item, qty] of Object.entries(START_KIT)) await addItem(c, userId, item, 0, qty);
    const { rows: [pl] } = await c.query(`SELECT * FROM game_players WHERE user_id = $1 FOR UPDATE`, [userId]);
    const out = await fn(c, pl);
    await c.query("COMMIT");
    return out;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally { c.release(); }
}
async function addItem(c, uid, item, q, qty) {
  if (hasQ(item) && !(q >= 1)) q = 1;   // 12-06: a csillagos alapanyag legalább ★
  await c.query(`INSERT INTO game_items (user_id, item, q, qty) VALUES ($1, $2, $3, $4)
                 ON CONFLICT (user_id, item, q) DO UPDATE SET qty = game_items.qty + EXCLUDED.qty`, [uid, item, q, qty]);
}
/* Elvesz qty darabot (a legalacsonyabb, de legalább minQ minőségűből kezdve); ha nincs elég: hiba. Visszaadja: [[q, db], …] */
async function takeItem(c, uid, item, qty, minQ = 0) {
  const taken = [];
  const { rows } = await c.query(`SELECT q, qty FROM game_items WHERE user_id = $1 AND item = $2 AND q >= $3 AND qty > 0 ORDER BY q`, [uid, item, minQ]);
  if (GEAR[item]) { const eq = await equipOf(c, uid); for (const r of rows) r.qty -= reservedCount(eq, item, r.q); }   // 12-06: a felszerelt darab foglalt
  if (rows.reduce((a, r) => a + Math.max(0, r.qty), 0) < qty) throw err(400, `Nincs elég: ${ITEMS[item]?.name || item}${GEAR[item] ? " (a felszerelt darabot előbb vedd le)" : ""}`);
  let left = qty;
  for (const r of rows) {
    if (!left) break;
    const n = Math.min(left, r.qty);
    if (n <= 0) continue;
    await c.query(`UPDATE game_items SET qty = qty - $4 WHERE user_id = $1 AND item = $2 AND q = $3`, [uid, item, r.q, n]);
    taken.push([r.q, n]);
    left -= n;
  }
  await c.query(`DELETE FROM game_items WHERE user_id = $1 AND qty = 0`, [uid]);
  return taken;
}
/* a recept hozzávalóinak elvétele; a kész tárgy legfeljebb a leggyengébb csillagos hozzávaló csillagát kaphatja → cap */
async function takeInputs(c, uid, r, mult = 1, minQ = 0) {
  let cap = 3;
  for (const [it, n] of Object.entries(r.in)) {
    const t = await takeItem(c, uid, it, n * mult, hasQ(it) ? minQ : 0);
    if (hasQ(it)) cap = Math.min(cap, ...t.map(([q]) => Math.max(1, q)));
  }
  return cap;
}
/* 12-06: napi/heti cél haladása (a hívó tranzakciójában) */
const goal = (c, pl, kind, n) => bumpGoal(c, pl.user_id, kind, n, { addItem, ITEMS, L: combatLevel(pl.combat_xp) }).catch(e => console.error("[célok]", e.message));
/* eladható/kirakható darab (a felszereltet nem számolja) */
async function freeQty(c, uid, item, q) {
  const { rows: [r] } = await c.query(`SELECT qty FROM game_items WHERE user_id = $1 AND item = $2 AND q = $3`, [uid, item, q]);
  return Math.max(0, (r?.qty || 0) - (GEAR[item] ? reservedCount(await equipOf(c, uid), item, q) : 0));
}
/* 12-06 (c): tárgyanként csillag szerinti darabszám (a felszerelt darab nélkül) */
async function byQOf(c, uid, items) {
  const { rows } = await c.query(`SELECT item, q, qty FROM game_items WHERE user_id = $1 AND item = ANY($2) AND qty > 0`, [uid, items]);
  const eq = items.some(it => GEAR[it]) ? await equipOf(c, uid) : null, out = Object.fromEntries(items.map(it => [it, {}]));
  for (const r of rows) { const k = r.qty - (eq && GEAR[r.item] ? reservedCount(eq, r.item, r.q) : 0); if (k > 0) out[r.item][r.q] = (out[r.item][r.q] || 0) + k; }
  return out;
}
/* a recept hozzávalóinak elvétele célcsillagra (T): a gyengébb csillagúból többet visz el; visszaadja T-t */
async function takeInputsStar(c, uid, r, T, mult = 1) {
  const bq = await byQOf(c, uid, Object.keys(r.in));
  for (const [it, n] of Object.entries(r.in)) {
    if (!hasQ(it)) { await takeItem(c, uid, it, n * mult); continue; }
    const plan = starPlan(n * mult, bq[it], T);
    if (!plan) throw err(400, `Nincs elég ${ITEMS[it].name} ${"★".repeat(T)} minőséghez (a gyengébb csillagúból háromszor annyi kell).`);
    for (const [q, k] of plan) await c.query(`UPDATE game_items SET qty = qty - $4 WHERE user_id = $1 AND item = $2 AND q = $3`, [uid, it, q, k]);
  }
  await c.query(`DELETE FROM game_items WHERE user_id = $1 AND qty <= 0`, [uid]);
  return T;
}
const countItem = async (c, uid, item, minQ = 0) => (await c.query(`SELECT COALESCE(sum(qty), 0)::int s FROM game_items WHERE user_id = $1 AND item = $2 AND q >= $3`, [uid, item, minQ])).rows[0].s;
/* 12-06: egyórás étel-erősítések: lásd lib/game-stats.js (activeBuffs) */
const lifeBuff = pl => activeBuffs(pl).life || null;
const lucky = pl => !!activeBuffs(pl).luck;   // Szerencsefőzet
const lvl = (pl, skill) => levelOf(pl[XPCOL[skill]] || 0);

/* Megbízások pótlása: lejárt ajánlatok törlése, és ha kevés van, újak a szinthez illően */
async function refillOrders(c, pl) {
  await c.query(`DELETE FROM game_orders WHERE user_id = $1 AND status IN ('offer','accepted') AND expires_at < now()`, [pl.user_id]);
  const { rows: [{ n }] } = await c.query(`SELECT count(*)::int n FROM game_orders WHERE user_id = $1 AND status = 'offer'`, [pl.user_id]);
  const giverIds = Object.keys(GIVERS);
  for (let i = n, tries = 0; i < MAX_OFFERS && tries < 40; tries++) {
    const gid = giverIds[crypto.randomInt(giverIds.length)];
    const wants = GIVERS[gid].wants.filter(it => RECIPES[it] && RECIPES[it].lvl <= lvl(pl, skillOf(it)));
    if (!wants.length) continue;
    const item = wants[crypto.randomInt(wants.length)];
    const r = RECIPES[item], L = lvl(pl, skillOf(item));
    const qty = item === "szog" ? 8 * (1 + crypto.randomInt(3)) : 1 + crypto.randomInt(item === "kard" || item === "pajzs" ? 1 : 3);
    const minQ = 1 + crypto.randomInt(Math.min(3, Math.max(1, L)));
    const reward = Math.round(ITEMS[item].value * qty * (1.5 + 0.35 * (minQ - 1)));
    const xp = Math.max(2, Math.round(r.xp * Math.ceil(qty / r.out) * 0.8));
    await c.query(`INSERT INTO game_orders (user_id, giver, item, qty, min_q, reward, xp, expires_at)
                   VALUES ($1, $2, $3, $4, $5, $6, $7, now() + interval '24 hours')`, [pl.user_id, gid, item, qty, minQ, reward, xp]);
    i++;
  }
}

async function state(c, pl) {
  // 12-06: Első lépések — ami teljesült, azt jutalmazza, és szól
  if ((pl.tutorial ?? 0) < TUTORIAL.length) {
    const done = await tutorialCheck(c, pl, addItem);
    for (const st of done) sendToUser(pl.user_id, { t: "g:note", text: `📘 Első lépések: „${st.text}” — kész! Jutalom: ${rewardText(st.reward, ITEMS)}` });
    if (done.length) { const { rows: [fresh] } = await c.query(`SELECT * FROM game_players WHERE user_id = $1`, [pl.user_id]); Object.assign(pl, fresh, { equip: pl.equip }); }
  }
  // Napló: minden tárgy, ami valaha a táskájába került
  await c.query(`INSERT INTO game_discover (user_id, kind, key) SELECT user_id, 'item', item FROM game_items WHERE user_id = $1 ON CONFLICT DO NOTHING`, [pl.user_id]);
  await helperTick(c, pl);   // előbb a háttérmunkák (segéd, gyártás, béres), hogy a táska már a friss állapotot mutassa
  await jobTick(c, pl);
  await farmTick(c, pl);
  await refillOrders(c, pl);
  const { rows: items } = await c.query(`SELECT item, q, qty FROM game_items WHERE user_id = $1 AND qty > 0 ORDER BY item, q`, [pl.user_id]);
  const { rows: orders } = await c.query(`SELECT id, giver, item, qty, min_q, reward, xp, status, expires_at FROM game_orders
                                          WHERE user_id = $1 AND status IN ('offer','accepted') ORDER BY status DESC, id`, [pl.user_id]);
  const { rows: cool } = await c.query(`SELECT spot FROM game_gather WHERE user_id = $1 AND at > now() - make_interval(mins => $2)`, [pl.user_id, GATHER_COOLDOWN_MIN]);
  const { rows: [{ done }] } = await c.query(`SELECT count(*)::int done FROM game_orders WHERE user_id = $1 AND status = 'done'`, [pl.user_id]);
  let avatar = null;
  if (pl.avatar_art_id) {
    const { rows: [a] } = await c.query(`SELECT id, file FROM game_art WHERE id = $1`, [pl.avatar_art_id]);
    const { rows: [ar] } = await c.query(`SELECT attrs FROM game_art WHERE id = $1`, [pl.avatar_art_id]);
    avatar = { race: pl.race, class: pl.class, gender: pl.gender, art_id: pl.avatar_art_id, file: a?.file || null, sprite: pl.sprite_file, changes: pl.looks_changed,
               pixel: pl.sprite_opts || null, attrs: ar?.attrs || {} };
  }
  const { rows: [{ pend }] } = await c.query(`SELECT count(*)::int pend FROM avatar_requests WHERE user_id = $1 AND status = 'pending'`, [pl.user_id]);
  const { rows: [staleInn] } = await c.query(`SELECT 1 FROM game_inn_shift WHERE user_id = $1 AND updated_at < now() - interval '30 minutes'`, [pl.user_id]);
  if (staleInn && !INN_MAPS.has(wherePlayer(pl.user_id)?.map)) { const got = await innPayout(c, pl.user_id); pl.coins += got; }
  // 12-07: a tapasztalat-határ (szakmavizsga) — a válaszban se látszódjon több, mint amennyi a táblában van
  for (const [k, col] of Object.entries(XPCOL)) { const cap = pl.xp_caps?.[k]; if (cap != null && pl[col] > cap) pl[col] = Math.max(cap, 0); }
  const skills = Object.fromEntries(Object.entries(XPCOL).map(([k, col]) => {
    const G = nextExam(k, pl.exams?.[k] || []), cap = pl.xp_caps?.[k];
    return [k, { xp: pl[col], lvl: levelOf(pl[col]), exam: G ? { gate: G, item: examItem(k, G), ready: levelOf(pl[col]) >= G, capped: cap != null && pl[col] >= cap } : null }];
  }));
  const { rows: home } = await c.query(`SELECT id, item, x, y FROM game_home_items WHERE user_id = $1 ORDER BY id`, [pl.user_id]);
  const { rows: [shop] } = await c.query(`SELECT type, rented_until, cash, sold_total FROM game_shops WHERE user_id = $1`, [pl.user_id]);
  const { rows: [helper] } = await c.query(`SELECT name, sprite, hired_until, queue, busy_recipe, busy_until, made FROM game_helpers WHERE user_id = $1`, [pl.user_id]);
  const { rows: qrows } = await c.query(`SELECT quest, stage, data FROM game_quests WHERE user_id = $1`, [pl.user_id]);
  const quests = Object.fromEntries(qrows.map(q => [q.quest, { stage: q.stage, ...q.data }]));
  await c.query(`DELETE FROM game_gear g WHERE g.user_id = $1 AND NOT EXISTS (SELECT 1 FROM game_items i WHERE i.user_id = g.user_id AND i.item = g.item AND i.q = g.q AND i.qty > 0)`, [pl.user_id]);
  const { rows: gear } = await c.query(`SELECT item, q, wear FROM game_gear WHERE user_id = $1 AND wear > 0`, [pl.user_id]);
  const { rows: helperShelf } = await c.query(`SELECT autoshelf FROM game_helpers WHERE user_id = $1`, [pl.user_id]);
  if (helper) helper.autoshelf = helperShelf[0]?.autoshelf !== false;
  const { rows: jobs } = await c.query(`SELECT id, recipe, total, done, start_at, next_at, dest, status, note, made, earned, cost_mult, updated_at FROM game_jobs
    WHERE user_id = $1 AND (status = 'run' OR updated_at > now() - interval '24 hours') ORDER BY (status = 'run') DESC, id DESC LIMIT 12`, [pl.user_id]);
  pl.equip = await pruneEquip(c, pl.user_id, pl.equip || {});   // 12-06: felszerelés (ami eltört/elfogyott, lekerül)
  pl.goals = (await c.query(`SELECT goals FROM game_players WHERE user_id = $1`, [pl.user_id])).rows[0]?.goals || {};   // a célok közben (ugyanebben a műveletben) haladhattak
  const gl = await goalsOf(c, pl, combatLevel(pl.combat_xp));
  const gv = x => { const d = goalDef(x.id); return d ? { id: x.id, progress: x.n, need: d.n, done: !!x.done, text: d.text, reward: d.reward } : null; };
  const goals = { daily: (gl.daily || []).map(gv).filter(Boolean), weekly: gl.weekly ? gv(gl.weekly) : null, allDone: !!gl.allDone };
  const tut = (pl.tutorial ?? 0) < TUTORIAL.length ? { i: pl.tutorial ?? 0, total: TUTORIAL.length, ...TUTORIAL[pl.tutorial ?? 0] } : null;
  return { coins: pl.coins, quests, avatar, avatarRequestPending: pend > 0, smith: skills.smith, alch: skills.alch, skills, fedUntil: pl.fed_until, buffs: activeBuffs(pl),
           tutorial: tut, goals,
           equip: pl.equip, workshops: pl.workshops || {}, recipes: pl.recipes || [],
           views: (await c.query(`SELECT key FROM game_discover WHERE user_id = $1 AND kind = 'view'`, [pl.user_id])).rows.map(r => r.key),   // 12-07: megszerzett látképek lifeBonus: lifeBonus(pl), cls: pl.class || "harcos", combatLevel: combatLevel(pl.combat_xp), apprLeft: await apprLeft(c, pl),
           home, shop: shop || null, helper: helper || null, homeBought: !!pl.home_bought, energy: energyNow(pl), gear, innKeyUntil: pl.inn_key_until, vit: vitals(pl),
           farm: await farmView(c, pl), jobs,
           items, orders, ordersDone: done, gathered: cool.map(r => r.spot) };
}

const handle = fn => async (req, res) => {
  try { res.json(await fn(req, req.session.user.id)); }
  catch (e) {
    if (!e.status) console.error("[játék]", e);
    res.status(e.status || 500).json({ error: e.status ? e.message : "Hiba történt." });
  }
};
const at = (uid, mapId) => {
  const w = wherePlayer(uid);
  if (!w) throw err(409, "Előbb lépj be a városba.");
  if (mapId && w.map !== mapId) throw err(409, "Ezt itt nem lehet.");
  return w;
};

router.get("/state", handle((req, uid) => tx(uid, state)));

router.post("/buy", handle((req, uid) => {
  const { item } = req.body, qty = Math.min(50, Math.max(1, parseInt(req.body.qty) || 1));
  const sid = shopHere(uid), shop = SHOPS[sid];
  if (!ITEMS[item]) throw err(400, "Ezt itt nem árulják.");
  // 12-06: a boltkészletnek csillaga van (amit eladtak nekik, az olyan csillagos marad); a régi kliens q nélkül a legolcsóbbat kéri
  const wantQ = req.body.q == null ? null : Math.max(0, Math.min(MAX_Q, parseInt(req.body.q) || 0));
  return tx(uid, async (c, pl) => {
    let q = hasQ(item) ? 1 : 0;
    if (STOCKED.includes(sid)) {
      await npcDaily(c);
      const { rows } = await c.query(`SELECT q, qty FROM game_npc_stock WHERE shop = $1 AND item = $2 AND qty > 0 ORDER BY q FOR UPDATE`, [sid, item]);
      if (!rows.length && !shopItems(sid).includes(item)) throw err(400, "Ezt itt nem árulják.");
      const st = wantQ == null ? rows[0] : rows.find(r => r.q === wantQ);
      if (!st || st.qty < qty) throw err(400, st?.qty ? `Csak ${st.qty} darab van készleten.` : "Elfogyott. A Céhházban kérést tettek ki rá — ha hozol, jól fizetnek érte.");
      q = st.q;
      await c.query(`UPDATE game_npc_stock SET qty = qty - $4 WHERE shop = $1 AND item = $2 AND q = $3`, [sid, item, q, qty]);
    } else if (!shop.buy.includes(item)) throw err(400, "Ezt itt nem árulják.");
    const cost = buyPriceQ(sid, item, q) * qty;
    if (pl.coins < cost) throw err(400, "Nincs elég pénzed.");
    await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, cost]);
    await addItem(c, uid, item, q, qty);
    pl.coins -= cost;
    return state(c, pl);
  });
}));

router.post("/sell", handle((req, uid) => {
  const { item } = req.body, q = Math.min(MAX_Q, Math.max(0, parseInt(req.body.q) || 0));
  let qty = Math.min(500, Math.max(1, parseInt(req.body.qty) || 1));
  const asked = qty, sid = shopHere(uid);
  if (!shopTakes(sid, item)) throw err(400, "Ezt itt nem veszik meg.");
  return tx(uid, async (c, pl) => {
    // 12-06 (e): telített bolt — sok készletnél kevesebbet fizet, a határtól nem veszi át
    let factor = 1;
    if (STOCKED.includes(sid)) {
      await npcDaily(c);
      const { rows: [st] } = await c.query(`SELECT COALESCE(sum(qty), 0)::int n FROM game_npc_stock WHERE shop = $1 AND item = $2`, [sid, item]);
      factor = sellFactor(item, st.n);
      const room = stockCap(item) - st.n;
      if (factor <= 0 || room <= 0) throw err(400, `${SHOP_NAME_HU[sid] || "A bolt"}: ebből már tele a polc (${st.n} db) — most nem veszi át. Próbáld később, vagy add el egy kalandozónak a Kérések falán.`);
      qty = Math.min(qty, room);
    }
    if (await freeQty(c, uid, item, q) < qty) throw err(400, GEAR[item] ? "Nincs ennyi — a felszerelt darabot nem adhatod el." : "Nincs ennyi.");
    await c.query(`UPDATE game_items SET qty = qty - $4 WHERE user_id = $1 AND item = $2 AND q = $3`, [uid, item, q, qty]);
    await c.query(`DELETE FROM game_items WHERE user_id = $1 AND qty = 0`, [uid]);
    const gain = Math.max(1, Math.round(sellPrice(item, q) * factor)) * qty;
    await goal(c, pl, "sell", qty);
    if (STOCKED.includes(sid)) { await npcDaily(c); await stockAdd(c, sid, item, qty, q); await contrib(c, sid, uid, qty, gain); }   // 12-06: ami eladsz, az a polcukra kerül, a csillagával
    await c.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [uid, gain]);
    pl.coins += gain;
    return { ...(await state(c, pl)), msg: `+${moneyText(gain)} (${qty} db${qty < asked ? ` — többet nem vesz át, tele a polc` : ""}${factor < 1 ? `, sok van belőle: ${Math.round(factor * 100)}% áron` : ""})` };
  });
}));

/* ── Városi gazdaság: boltkészlet, napi munka, bérmunka, céh-kérések ── */
const stockAdd = (c, shop, item, n, q = null) => c.query(`INSERT INTO game_npc_stock (shop, item, q, qty) VALUES ($1, $2, $4, $3)
  ON CONFLICT (shop, item, q) DO UPDATE SET qty = game_npc_stock.qty + $3`, [shop, item, n, hasQ(item) ? Math.max(1, q || 1) : 0]);
let npcSeeded = false;
async function npcDaily(c) {
  if (!npcSeeded) {
    for (const sh of STOCKED) for (const it of shopItems(sh)) await c.query(`INSERT INTO game_npc_stock (shop, item, q, qty) SELECT $1, $2, $4, $3 WHERE NOT EXISTS (SELECT 1 FROM game_npc_stock WHERE shop = $1 AND item = $2)`, [sh, it, STOCK_BASE(it), hasQ(it) ? 1 : 0]);
    await c.query(`INSERT INTO game_npc_meta (shop, last_day) VALUES ('town', current_date) ON CONFLICT DO NOTHING`);
    npcSeeded = true;
  }
  const { rows: [m] } = await c.query(`SELECT last_day < current_date AS due FROM game_npc_meta WHERE shop = 'town' FOR UPDATE`);
  if (!m?.due) return;
  await c.query(`UPDATE game_npc_meta SET last_day = current_date WHERE shop = 'town'`);
  // beszállítók: ami nem gyűjthető és nem készül (liszt, üvegcse…), naponta +5, legfeljebb 15
  for (const sh of STOCKED) for (const it of shopItems(sh)) {
    if (sh === "pekseg") continue;   // 12-06: a Pék néni polcát a sütésben segítők töltik
    if (!RECIPES[it] && !GATHERED.has(it))
      await c.query(`UPDATE game_npc_stock SET qty = LEAST(GREATEST(qty, 15), qty + 5) WHERE shop = $1 AND item = $2 AND q <= 1`, [sh, it]);
    else if (FARMED.has(it))   // tanyai áru: a beszállító csak kis tartalékot hoz (+2/nap, legfeljebb 6), a többit a kalandozók termelik
      await c.query(`UPDATE game_npc_stock SET qty = LEAST(GREATEST(qty, 6), qty + 2) WHERE shop = $1 AND item = $2 AND q <= 1`, [sh, it]);
  }
  // műhelyfőnökök: minden receptből 1 adag, a város anyagkészletéből (előbb a saját boltjából)
  const { rows } = await c.query(`SELECT shop, item, q, qty FROM game_npc_stock WHERE qty > 0 ORDER BY q`);   // a műhelyfőnök a leggyengébbet használja el
  const pool_ = {}; for (const r of rows) (pool_[r.item] ||= []).push(r);
  for (const sh of Object.keys(WORKSHOPS)) for (const [id, r] of Object.entries(RECIPES)) {
    if (r.station !== sh || r.lvl > 3) continue;   // 12-05: a drágább dolgokat csak a kalandozók készítik (a céh kéri tőlük)
    // mindenből 1 adag naponta: ha van rá anyag a városban, abból; ha nincs, a saját beszerzéséből
    const ok = Object.entries(r.in).every(([it, n]) => (pool_[it] || []).reduce((a, x) => a + x.qty, 0) >= n);
    if (ok) for (const [it, n] of Object.entries(r.in)) {
      let left = n;
      for (const x of (pool_[it] || []).sort((a, b) => (b.shop === sh) - (a.shop === sh) || a.q - b.q)) {
        const t = Math.min(left, x.qty); if (!t) continue;
        x.qty -= t; left -= t;
        await c.query(`UPDATE game_npc_stock SET qty = qty - $3 WHERE shop = $1 AND item = $2 AND q = $4`, [x.shop, it, t, x.q]);
        if (!left) break;
      }
    }
    await stockAdd(c, sh, id, r.out || 1);
  }
}
async function guildRequests(c) {
  await npcDaily(c);
  const { rows } = await c.query(`SELECT shop, item, sum(qty)::int qty FROM game_npc_stock WHERE shop = ANY($1) GROUP BY shop, item`, [STOCKED]);
  return rows.filter(r => ITEMS[r.item] && shopItems(r.shop).includes(r.item) && r.qty < STOCK_LOW(r.item))
    .map(r => ({ shop: r.shop, item: r.item, have: r.qty, need: STOCK_WANT(r.item) - r.qty, pay: guildPay(r.shop, r.item) }))
    .sort((a, b) => b.pay * b.need - a.pay * a.need);
}
router.get("/npcstock", handle((req, uid) => tx(uid, async c => {
  const sid = String(req.query.shop || "");
  if (!STOCKED.includes(sid)) return { stock: null };
  await npcDaily(c);
  const { rows } = await c.query(`SELECT item, q, qty FROM game_npc_stock WHERE shop = $1`, [sid]);
  const stock = {}, byq = {};
  for (const r of rows) { stock[r.item] = (stock[r.item] || 0) + r.qty; if (r.qty > 0) (byq[r.item] ||= {})[r.q] = r.qty; }
  return { stock, byq };
})));
router.get("/guildreq", handle((req, uid) => tx(uid, async c => ({ list: await guildRequests(c) }))));

/* ══ 12-06: Kérések fala — bármelyik boltban leadhatod, mit keresel (pl. 5 gyógyital, egy ★★ acélkard), és mennyit fizetsz darabjáért.
   A jutalmat a leadáskor zároljuk (levonjuk), a kérés kikerül a Kalandor céh (Céhház) falára; aki elhozza, a céhben teljesíti:
   a tárgy rögtön a kérőhöz kerül (akkor is, ha nincs fent), a jutalom a teljesítőé. 7 nap után lejár, a maradék pénz visszajár. ══ */
const REQ_MAX_OPEN = 6, REQ_DAYS = 7;
async function expireRequests(c) {
  const { rows } = await c.query(`UPDATE game_requests SET status = 'expired' WHERE status = 'open' AND expires_at < now() RETURNING user_id, (qty - filled) * reward AS back`);
  for (const r of rows) if (r.back > 0) await c.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [r.user_id, r.back]);
}
async function requestList(c, uid) {
  await expireRequests(c);
  const { rows } = await c.query(`SELECT r.id, r.user_id, u.username AS name, r.shop, r.item, r.minq, r.qty, r.filled, r.reward, r.note, r.created_at, r.expires_at
    FROM game_requests r JOIN users u ON u.id = r.user_id WHERE r.status = 'open' ORDER BY r.created_at DESC LIMIT 200`);
  const { rows: ks } = await c.query(`SELECT k.*, u.username AS crafter_name FROM game_req_contracts k JOIN users u ON u.id = k.crafter_id
    WHERE k.status IN ('offer', 'active') AND k.request_id = ANY($1)`, [rows.map(r => r.id)]);
  return rows.filter(r => ITEMS[r.item]).map(r => ({ ...r, mine: r.user_id === uid,
    contracts: ks.filter(k => k.request_id === r.id && (r.user_id === uid || k.crafter_id === uid || k.status === "active"))
      .map(k => ({ id: k.id, crafter: k.crafter_name, mineAsCrafter: k.crafter_id === uid, mats: k.mats, qty: k.qty, delivered: k.delivered, pledge: k.pledge, hours: k.hours, status: k.status, due_at: k.due_at })) }));
}
/* ══ 12-06: anyagos megrendelés zálogszerződéssel ══
   A szakmázó a Kérések falán ajánlatot tesz: „elkészítem, ha adsz hozzá anyagot” (a recept hozzávalóiból), és zálogot zárol (legalább a kért anyag értékét).
   A kérő elfogadja → az anyagot a kis futár elviszi a készítőnek, indul a határidő. Ha a készítő határidőn belül átadja a kért tárgyat (Céhház),
   megkapja a jutalmat és visszakapja a zálogot; ha nem, a zálog a kérőé (a nem teljesítés miatt). */
const CONTRACT_HOURS = [12, 24, 48, 72], OFFER_HOURS = 24;
const matsValue = mats => Object.entries(mats).reduce((a, [k, n]) => a + (ITEMS[k]?.value || 0) * n, 0);
const matsText = mats => Object.entries(mats).map(([k, n]) => `${n} ${ITEMS[k]?.name || k}`).join(", ");
async function refundPledge(c, k, why) {
  await c.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [k.crafter_id, k.pledge]);
  await c.query(`UPDATE game_req_contracts SET status = $2, closed_at = now() WHERE id = $1`, [k.id, why]);
}
router.post("/requests/offer", handle((req, uid) => tx(uid, async (c, pl) => {
  const { rows: [r] } = await c.query(`SELECT * FROM game_requests WHERE id = $1 AND status = 'open' FOR UPDATE`, [parseInt(req.body.id)]);
  if (!r) throw err(400, "Ez a kérés már nincs a falon.");
  if (r.user_id === uid) throw err(400, "A saját kérésedre nem tehetsz ajánlatot.");
  const rc = RECIPES[r.item]; if (!rc) throw err(400, "Ezt nem lehet elkészíteni — csak hozni.");
  if (lvl(pl, skillOf(r.item)) < rc.lvl) throw err(400, `Ehhez ${SKILLS[skillOf(r.item)].name} ${rc.lvl}. szint kell.`);
  const qty = r.qty - r.filled, batches = Math.ceil(qty / (rc.out || 1)), mats = {};
  for (const [k, n] of Object.entries(req.body.mats || {})) {
    const m = Math.max(0, parseInt(n) || 0); if (!m) continue;
    if (!rc.in[k]) throw err(400, `${ITEMS[k]?.name || k} nem hozzávalója ennek.`);
    if (m > rc.in[k] * batches) throw err(400, `${ITEMS[k].name}-ból legfeljebb ${rc.in[k] * batches} kérhető.`);
    mats[k] = m;
  }
  if (!Object.keys(mats).length) throw err(400, "Jelöld meg, milyen anyagot kérsz a kérőtől.");
  const hours = CONTRACT_HOURS.includes(parseInt(req.body.hours)) ? parseInt(req.body.hours) : 24;
  const minPledge = Math.max(20, matsValue(mats)), pledge = Math.max(minPledge, parseInt(req.body.pledge) || 0);
  if (pl.coins < pledge) throw err(400, `A zálog ${moneyText(pledge)} — ennyi nincs nálad.`);
  const { rows: [{ n }] } = await c.query(`SELECT count(*)::int n FROM game_req_contracts WHERE request_id = $1 AND crafter_id = $2 AND status IN ('offer', 'active')`, [r.id, uid]);
  if (n) throw err(400, "Erre a kérésre már tettél ajánlatot.");
  await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, pledge]); pl.coins -= pledge;
  await c.query(`INSERT INTO game_req_contracts (request_id, crafter_id, requester_id, mats, qty, pledge, hours) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [r.id, uid, r.user_id, mats, qty, pledge, hours]);
  sendToUser(r.user_id, { t: "g:note", text: `🧵 ${req.session.user.username} elkészítené: ${qty} × ${ITEMS[r.item].name}, ha adsz hozzá: ${matsText(mats)} (zálog: ${moneyText(pledge)}, ${hours} óra). Nézd meg a Kérések falán!` });
  return { ...(await state(c, pl)), list: await requestList(c, uid), msg: `🧵 Ajánlat elküldve. A zálogot (${moneyText(pledge)}) a céh őrzi; ha a kérő ${OFFER_HOURS} órán belül nem fogadja el, visszakapod.` };
})));
router.post("/requests/offer/accept", handle((req, uid) => tx(uid, async (c, pl) => {
  const { rows: [k] } = await c.query(`SELECT * FROM game_req_contracts WHERE id = $1 AND requester_id = $2 AND status = 'offer' FOR UPDATE`, [parseInt(req.body.id), uid]);
  if (!k) throw err(400, "Ez az ajánlat már nem él.");
  const { rows: [r] } = await c.query(`SELECT * FROM game_requests WHERE id = $1 AND status = 'open'`, [k.request_id]);
  if (!r) throw err(400, "A kérés már nincs a falon.");
  const { rows: [act] } = await c.query(`SELECT 1 FROM game_req_contracts WHERE request_id = $1 AND status = 'active'`, [r.id]);
  if (act) throw err(400, "Erre a kérésre már van elfogadott megrendelés.");
  for (const [it, n] of Object.entries(k.mats)) {
    const taken = await takeItem(c, uid, it, n);
    for (const [q, m] of taken) await c.query(`INSERT INTO game_deliveries (user_id, item, q, qty, from_name) VALUES ($1, $2, $3, $4, $5)`, [k.crafter_id, it, q, m, req.session.user.username]);
  }
  courierPending.add(k.crafter_id);
  await c.query(`UPDATE game_req_contracts SET status = 'active', accepted_at = now(), due_at = now() + make_interval(hours => $2) WHERE id = $1`, [k.id, k.hours]);
  const { rows: others } = await c.query(`SELECT * FROM game_req_contracts WHERE request_id = $1 AND status = 'offer' AND id <> $2`, [r.id, k.id]);
  for (const o of others) { await refundPledge(c, o, "declined"); sendToUser(o.crafter_id, { t: "g:note", text: `🧵 A kérő mást választott (${ITEMS[r.item].name}) — a zálogod (${moneyText(o.pledge)}) visszajárt.` }); }
  sendToUser(k.crafter_id, { t: "g:note", text: `🧵 Elfogadták a megrendelésed: ${k.qty} × ${ITEMS[r.item].name}, ${k.hours} órád van. Az anyagot (${matsText(k.mats)}) a futár hozza, amint a városban vagy. A kész tárgyat a Céhházban add át!` });
  return { ...(await state(c, pl)), list: await requestList(c, uid), msg: `🧵 Elfogadva: az anyagot a futár viszi a készítőnek. Ha ${k.hours} órán belül nem hozza el, a zálogja (${moneyText(k.pledge)}) a tiéd.` };
})));
router.post("/requests/offer/decline", handle((req, uid) => tx(uid, async (c, pl) => {
  const { rows: [k] } = await c.query(`SELECT * FROM game_req_contracts WHERE id = $1 AND status = 'offer' AND (requester_id = $2 OR crafter_id = $2) FOR UPDATE`, [parseInt(req.body.id), uid]);
  if (!k) throw err(400, "Ez az ajánlat már nem él.");
  await refundPledge(c, k, "declined");
  if (k.crafter_id === uid) pl.coins += k.pledge;
  sendToUser(k.crafter_id === uid ? k.requester_id : k.crafter_id, { t: "g:note", text: k.crafter_id === uid ? "🧵 A készítő visszavonta az ajánlatát." : `🧵 A kérő nem fogadta el az ajánlatodat — a zálogod (${moneyText(k.pledge)}) visszajárt.` });
  return { ...(await state(c, pl)), list: await requestList(c, uid), msg: k.crafter_id === uid ? `Visszavontad; a zálog (${moneyText(k.pledge)}) visszajárt.` : "Elutasítottad az ajánlatot." };
})));
/* lejárat: elfogadatlan ajánlat (24 óra) → zálog vissza; lejárt megrendelés → zálog a kérőé */
setInterval(async () => {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const { rows: old } = await c.query(`SELECT * FROM game_req_contracts WHERE status = 'offer' AND created_at < now() - make_interval(hours => $1) FOR UPDATE`, [OFFER_HOURS]);
    for (const k of old) { await refundPledge(c, k, "expired"); sendToUser(k.crafter_id, { t: "g:note", text: `🧵 Az ajánlatodat nem fogadták el időben — a zálogod (${moneyText(k.pledge)}) visszajárt.` }); }
    const { rows: late } = await c.query(`SELECT k.*, r.item FROM game_req_contracts k JOIN game_requests r ON r.id = k.request_id WHERE k.status = 'active' AND k.due_at < now() FOR UPDATE OF k`);
    for (const k of late) {
      await c.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [k.requester_id, k.pledge]);
      await c.query(`UPDATE game_req_contracts SET status = 'failed', closed_at = now() WHERE id = $1`, [k.id]);
      sendToUser(k.requester_id, { t: "g:note", text: `🧵 A készítő nem hozta el időben (${ITEMS[k.item]?.name || k.item}) — a zálogja (${moneyText(k.pledge)}) a tiéd. A kérésed a falon maradt.` });
      sendToUser(k.crafter_id, { t: "g:note", text: `🧵 Lejárt a határidő (${ITEMS[k.item]?.name || k.item}) — a zálogod (${moneyText(k.pledge)}) a kérőé lett.` });
    }
    await c.query("COMMIT");
  } catch (e) { await c.query("ROLLBACK").catch(() => {}); console.error("[megrendelés]", e.message); } finally { c.release(); }
}, 60e3).unref();
/* a hírvivő kislány: új kérésnél végigszalad a városon és Gyuri tanyáján, és kiabál (mindenki látja, aki fent van) */
let herald = null;
function heraldRun(text) {
  const now = Date.now();
  if (herald && now - herald.start < 150e3) { herald.text = text; herald.more = (herald.more || 0) + 1; }
  else herald = { start: now, text, more: 0 };
  const seen = new Set();
  for (const p of allPlayers()) {
    if (seen.has(p.id)) continue; seen.add(p.id);
    sendToUser(p.id, { t: "g:herald", start: herald.start, now, text });
  }
}
/* 12-06: a kis futár — a Kérések falán teljesített tárgyakat kiviszi a címzettnek, amint az a városban van (nem harcol);
   kb. 6 mp-ig szalad (a böngészőben látszik), aztán átadja: ekkor kerül a táskába. Aki nincs fent vagy a kazamatában van, annak megvárja. */
const courierPending = new Set(), courierBusy = new Set();
pool.query(`SELECT DISTINCT user_id FROM game_deliveries WHERE delivered_at IS NULL`).then(r => r.rows.forEach(x => courierPending.add(x.user_id))).catch(() => {});
const COURIER_MS = 6000;
setInterval(async () => {
  for (const uid of [...courierPending]) {
    if (courierBusy.has(uid)) continue;
    const p = playerObj(uid); if (!p || p.map !== "town" || p.inBattle) continue;
    courierBusy.add(uid);
    try {
      const { rows } = await pool.query(`SELECT id, item, q, qty, from_name FROM game_deliveries WHERE user_id = $1 AND delivered_at IS NULL ORDER BY id LIMIT 30`, [uid]);
      if (!rows.length) { courierPending.delete(uid); courierBusy.delete(uid); continue; }
      const from = [...new Set(rows.map(r => r.from_name).filter(Boolean))].join(", ");
      sendToUser(uid, { t: "g:courier", ms: COURIER_MS, from, items: rows.map(r => ({ item: r.item, q: r.q, qty: r.qty })) });
      setTimeout(async () => {
        const c = await pool.connect();
        try {
          await c.query("BEGIN");
          const { rows: d } = await c.query(`UPDATE game_deliveries SET delivered_at = now() WHERE id = ANY($1) AND delivered_at IS NULL RETURNING item, q, qty`, [rows.map(r => r.id)]);
          for (const r of d) await addItem(c, uid, r.item, r.q, r.qty);
          await c.query("COMMIT");
          if (d.length) sendToUser(uid, { t: "g:courier_done", text: `📦 Megjött a csomagod${from ? ` (${from} küldte)` : ""}: ${d.map(r => `${r.qty} × ${ITEMS[r.item]?.name || r.item}`).join(", ")} — a táskádban van!` });
        } catch (e) { await c.query("ROLLBACK").catch(() => {}); console.error("[futár]", e.message); }
        finally { c.release(); courierBusy.delete(uid); }
      }, COURIER_MS);
    } catch (e) { courierBusy.delete(uid); console.error("[futár]", e.message); }
  }
}, 4000).unref();
router.get("/herald", handle(() => ({ herald: herald && Date.now() - herald.start < 240e3 ? { ...herald, now: Date.now() } : null })));
router.get("/requests", handle((req, uid) => tx(uid, async c => ({ list: await requestList(c, uid), atGuild: ["cehhaz", "cehhaz2"].includes(wherePlayer(uid)?.map) }))));
router.post("/requests/new", handle((req, uid) => {
  const sid = shopHere(uid);
  const item = String(req.body.item || ""), it = ITEMS[item];
  if (!it || it.trophy) throw err(400, "Ilyen tárgyat nem lehet kérni.");
  const qty = Math.max(1, Math.min(50, parseInt(req.body.qty) || 1)), minq = hasQ(item) ? Math.max(1, Math.min(MAX_Q, parseInt(req.body.minq) || 1)) : 0;
  const reward = Math.max(1, Math.min(200000, parseInt(req.body.reward) || 0)), note = String(req.body.note || "").replace(/[<>]/g, "").trim().slice(0, 80) || null;
  if (reward < Math.ceil(it.value * 0.5)) throw err(400, `Ennyiért senki nem hozza el — legalább ${moneyText(Math.ceil(it.value * 0.5))} darabonként.`);
  return tx(uid, async (c, pl) => {
    const g = GEAR[item], cls = pl.class || "harcos";   // 12-06: felszerelést csak a saját kasztodnak kérhetsz
    if (g?.set === "combat" && g.cls && !g.cls.includes(cls)) throw err(400, `Ez ${g.cls.map(k => CLASS_HU[k]).join(" / ")} felszerelés — csak a saját kasztodnak (${CLASS_HU[cls]}) való felszerelést kérheted.`);
    await expireRequests(c);
    const { rows: [{ n }] } = await c.query(`SELECT count(*)::int n FROM game_requests WHERE user_id = $1 AND status = 'open'`, [uid]);
    if (n >= REQ_MAX_OPEN) throw err(400, `Egyszerre legfeljebb ${REQ_MAX_OPEN} kérésed lehet a falon.`);
    const total = qty * reward;
    if (pl.coins < total) throw err(400, `A jutalmat előre le kell tenni: ${moneyText(total)} kell hozzá.`);
    await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, total]); pl.coins -= total;
    const { rows: [r] } = await c.query(`INSERT INTO game_requests (user_id, shop, item, minq, qty, reward, note, expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7, now() + make_interval(days => $8)) RETURNING id`,
      [uid, sid, item, minq, qty, reward, note, REQ_DAYS]);
    const who = req.session.user.username;
    heraldRun(`Új kérés a céhnél! ${who}: ${qty} × ${it.name}${minq > 1 ? ` (${"★".repeat(Math.min(3, minq))})` : ""} — ${moneyText(reward)}/db`);
    return { ...(await state(c, pl)), id: r.id, msg: `📌 Kikerült a Kalandor céh falára: ${qty} × ${it.name}. A jutalmat (${moneyText(total)}) a céh őrzi.` };
  });
}));
router.post("/requests/cancel", handle((req, uid) => tx(uid, async (c, pl) => {
  const { rows: [r] } = await c.query(`UPDATE game_requests SET status = 'cancel' WHERE id = $2 AND user_id = $1 AND status = 'open' RETURNING (qty - filled) * reward AS back`, [uid, parseInt(req.body.id)]);
  if (!r) throw err(400, "Ez a kérés már nincs a falon.");
  if (r.back > 0) { await c.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [uid, r.back]); pl.coins += r.back; }
  const { rows: ks } = await c.query(`SELECT * FROM game_req_contracts WHERE request_id = $1 AND status IN ('offer', 'active') FOR UPDATE`, [parseInt(req.body.id)]);
  for (const k of ks) { await refundPledge(c, k, "cancelled"); sendToUser(k.crafter_id, { t: "g:note", text: `🧵 A kérő levette a kérést — a zálogod (${moneyText(k.pledge)}) visszajárt.` }); }
  return { ...(await state(c, pl)), list: await requestList(c, uid), msg: `Levetted a kérést.${r.back > 0 ? ` Visszakaptad: ${moneyText(r.back)}` : ""}` };
})));
router.post("/requests/fill", handle((req, uid) => {
  const w = at(uid);
  if (!["cehhaz", "cehhaz2"].includes(w.map)) throw err(400, "A kéréseket a Kalandor céhben (Céhház) lehet teljesíteni.");
  return tx(uid, async (c, pl) => {
    const { rows: [r] } = await c.query(`SELECT * FROM game_requests WHERE id = $1 AND status = 'open' AND expires_at > now() FOR UPDATE`, [parseInt(req.body.id)]);
    if (!r) throw err(400, "Ez a kérés már nincs a falon.");
    if (r.user_id === uid) throw err(400, "A saját kérésedet nem teljesítheted.");
    const n = Math.max(1, Math.min(r.qty - r.filled, parseInt(req.body.n) || 1));
    const taken = await takeItem(c, uid, r.item, n, r.minq);
    // 12-06: nem egyből a táskájába kerül — a kis futár viszi ki neki, amint a városban van
    for (const [q, k] of taken) await c.query(`INSERT INTO game_deliveries (user_id, item, q, qty, from_name) VALUES ($1, $2, $3, $4, $5)`, [r.user_id, r.item, q, k, req.session.user.username]);
    courierPending.add(r.user_id);
    await goal(c, pl, "fill", 1);
    const pay = n * r.reward;
    await c.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [uid, pay]); pl.coins += pay;
    const done = r.filled + n >= r.qty;
    await c.query(`UPDATE game_requests SET filled = filled + $2, status = CASE WHEN $3 THEN 'done' ELSE status END WHERE id = $1`, [r.id, n, done]);
    const name = ITEMS[r.item].name, who = req.session.user.username;
    // 12-06: megrendelés — ha ő a készítője, beszámít (ha megvan mind, visszakapja a zálogot); ha más hozta el az egészet, a készítő zálogja visszajár
    const { rows: ks } = await c.query(`SELECT * FROM game_req_contracts WHERE request_id = $1 AND status = 'active' FOR UPDATE`, [r.id]);
    for (const k of ks) {
      if (k.crafter_id === uid) {
        const dl = k.delivered + n;
        if (dl >= k.qty || done) { await refundPledge(c, k, "done"); pl.coins += k.pledge; sendToUser(r.user_id, { t: "g:note", text: `🧵 A megrendelés teljesült: ${who} elkészítette és elhozta (${name}).` }); }
        else await c.query(`UPDATE game_req_contracts SET delivered = $2 WHERE id = $1`, [k.id, dl]);
      } else if (done) { await refundPledge(c, k, "cancelled"); sendToUser(k.crafter_id, { t: "g:note", text: `🧵 A kérést más teljesítette (${name}) — a zálogod (${moneyText(k.pledge)}) visszajárt; az anyag nálad marad.` }); }
    }
    sendToUser(r.user_id, { t: "g:note", text: `📌 ${who} elhozta a kérésed: ${n} × ${name} — a kis futár kiviszi neked, amint a városban vagy!${done ? " (A kérés teljesült.)" : ` (Még ${r.qty - r.filled - n} hiányzik.)`}` });
    return { ...(await state(c, pl)), list: await requestList(c, uid), msg: `Átadtad: ${n} × ${name} → +${moneyText(pay)}` };
  });
}));
router.post("/guildreq/deliver", handle((req, uid) => {
  at(uid, "cehhaz");
  const sid = String(req.body.shop || ""), item = String(req.body.item || ""), want = Math.max(1, parseInt(req.body.qty) || 1);
  return tx(uid, async (c, pl) => {
    const r = (await guildRequests(c)).find(x => x.shop === sid && x.item === item);
    if (!r) throw err(400, "Erre már nincs kérés.");
    const { rows: [{ s }] } = await c.query(`SELECT COALESCE(sum(qty), 0)::int s FROM game_items WHERE user_id = $1 AND item = $2`, [uid, item]);
    const n = Math.min(want, r.need, s);
    if (n < 1) throw err(400, `Nincs nálad: ${ITEMS[item].name}`);
    for (const [tq, tn] of await takeItem(c, uid, item, n)) await stockAdd(c, sid, item, tn, tq);
    const gain = r.pay * n;
    await contrib(c, sid, uid, n, gain);
    await c.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [uid, gain]); pl.coins += gain;
    return { ...(await state(c, pl)), list: await guildRequests(c), msg: `A céh átvette (${ITEMS[item].name} ×${n}) és kifizette: +${moneyText(gain)}` };
  });
}));
/* bérmunka: a műhelyfőnök a te anyagodból készít (★1), darabonként díjért; az anyag 15%-át adóként megtartja (a boltja készletébe) */
/* 12-06 (f): a bérmunka megszűnt — a műhelyekben a kicsi segéd dolgozik */
const HELPER_STOCK = { kovacsmuhely: "kovacsmuhely", bajitalbolt: "bajitalbolt", asztalos: "asztalos", ekszeresz: "ekszeresz", szabo: "szabo", konyha: "piac", tanya: "piac" };
router.post("/commission", handle(() => { throw err(400, "A műhelyek már nem vállalnak bérmunkát — a készítés-ablakban a „🧒 Segéd” gombbal a kicsi segéd elkészíti helyetted (az anyagtöbblet a műhely polcára kerül)."); }));
router.post("/commission-old", handle((req, uid) => {
  const sid = shopHere(uid), id = String(req.body.recipe || ""), r = RECIPES[id];
  if (!WORKSHOPS[sid]) throw err(400, "Itt nem vállalnak bérmunkát.");
  if (!r || r.station !== sid) throw err(400, "Ezt itt nem készítik.");
  return tx(uid, async (c, pl) => {
    await npcDaily(c);
    let N = Infinity;
    for (const [it, n] of Object.entries(r.in)) {
      const { rows: [{ s }] } = await c.query(`SELECT COALESCE(sum(qty), 0)::int s FROM game_items WHERE user_id = $1 AND item = $2`, [uid, it]);
      N = Math.min(N, Math.floor(s / n));
    }
    let maxB = 0; while (commissionNeed(maxB + 1) <= N) maxB++;
    const B = Math.min(maxB, Math.max(1, parseInt(req.body.batches) || maxB));
    if (B < 1) throw err(400, "Ehhez nincs elég anyagod (az adóval együtt).");
    const made = B * (r.out || 1), fee = commissionFee(id) * made, used = commissionNeed(B);
    if (pl.coins < fee) throw err(400, `A munkadíj ${moneyText(fee)}.`);
    for (const [it, n] of Object.entries(r.in)) { await takeItem(c, uid, it, n * used); if (used > B) await stockAdd(c, sid, it, n * (used - B), 1); }   // az adó a műhely anyagkészletébe
    await addItem(c, uid, id, 1, made);
    await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, fee]); pl.coins -= fee;
    return { ...(await state(c, pl)), msg: `${WORKSHOPS[sid]} elkészítette: ${made}× ${ITEMS[id].name} ★1 (−${moneyText(fee)}; adóként megtartott ${used - B} adag anyagot)` };
  });
}));

/* ── Gyűjtőmunkák a tanyán (12-05): mini-játék (a böngészőben), a szerver az indításkor ellenőriz és levon (energia / visszanövés),
   a befejezéskor a 0–100 pontból és a szintből számolja a hozamot; a hozzá illő szerszám a táskában +1.
   Tanya: energia (percenként 2 pont töltődik, max a Gazdálkodás szintjével nő) — nincs 15 perces várakozás.
   Város (virág, bokor): 15 perc visszanövés; Mélykazamata: 20 perc. ── */
const DEEP_COOLDOWN_MIN = 20;
const works = new Map();   // token → { uid, item, stage, tool, skill, kind, t0, rare }
setInterval(() => { const old = Date.now() - 5 * 60e3; for (const [k, v] of works) if (v.t0 < old) works.delete(k); }, 60e3).unref();
/* 12-06: a maximum és a töltődés a szakmai szettől és az ételtől is függ (lib/game-stats.js) */
const energyNow = pl => { const e = energyOf(pl); return { now: e.now, max: e.max, rate: e.rate }; };
async function setEnergy(c, pl, v) {
  await c.query(`UPDATE game_players SET energy = $2, energy_at = now() WHERE user_id = $1`, [pl.user_id, v]);
  pl.energy = v; pl.energy_at = new Date();
}
const WORK_SKILL = { kamilla: "alch", csipkebogyo: "alch" };
const WILD_ENERGY = { mine: 10, chopwood: 8, draw: 5, pick: 5, reap: 5, hunt: 8 };   // 12-07 (e): a vadon mini-játékainak energiaára (a tanyaihoz igazítva)
/* 12-07: a vadon farkasai — levadászva 5–10 percre eltűnnek mindenkinél */
const WOLF_GONE = new Map();
const wolvesGone = () => { const now = Date.now(); for (const [k, t] of WOLF_GONE) if (t <= now) WOLF_GONE.delete(k); return [...WOLF_GONE.keys()]; };
setInterval(() => { const before = WOLF_GONE.size, g = wolvesGone(); if (g.length !== before) sendToMap("vadon", { t: "g:wolves", gone: g }); }, 30e3).unref();
router.get("/wolves", (req, res) => res.json({ gone: wolvesGone() }));
router.post("/work/start", handle(async (req, uid) => {
  const w = at(uid);
  let job;
  if (w.map === "tanya") {
    const id = String(req.body.spot || ""), f = FARM_SPOTS[id], W = WORKS[id];
    if (!f || !W) throw err(400, "Itt nincs mit gyűjteni.");
    if (Math.abs(w.x - f.x) + Math.abs(w.y - f.y) > 1) throw err(400, "Menj közelebb.");
    job = { item: W.item || id, stage: W.stage, toolItem: W.tool, need: !!W.need, mult: W.mult || 1, gem: !!W.rare, skill: W.skill || "farm", kind: "farm", cost: W.energy || 5 };
  } else if (w.map === "vadon") {   // 12-07: a Nagy vadon — oda kell sétálni; játékosonként külön visszanövési idő, energia nem kell
    const q = MAPS.vadon.spots.find(sp => sp.action === `wild:${String(req.body.wild || "")}`), D = q && WILD_NODES[q.wild];
    if (!D) throw err(400, "Itt nincs mit gyűjteni.");
    if (Math.abs(w.x - q.x) + Math.abs(w.y - q.y) > 1) throw err(400, "Menj közelebb.");
    if (q.wild === "farkas") {   // 12-07: a levadászott farkas mindenkinél eltűnik 5–10 percre
      const gone = WOLF_GONE.get(req.body.wild);
      if (gone && gone > Date.now()) throw err(400, `Ez a farkas már elfutott — kb. ${Math.ceil((gone - Date.now()) / 60e3)} perc múlva visszajön. Keress egy másik falkát!`);
    }
    job = { item: D.item, stage: D.stages ? D.stages[0] : D.stage, stages: D.stages || null, toolItem: D.tool || null, need: !!D.need, mult: D.mult || 1, gem: !!D.gem, skill: D.skill, kind: "wild",
            spot: `vadon:${req.body.wild}`, cd: D.cd, bonus: D.bonus || null, wolf: q.wild === "farkas" ? String(req.body.wild) : null, cost: D.energy || WILD_ENERGY[D.stages ? "hunt" : D.stage] || 6 };   // 12-07 (e): energia is, mint a tanyán
  } else throw err(400, "Mini-játékos gyűjtés csak Gyuri gazda tanyáján és a Nagy vadonban van.");
  return tx(uid, async (c, pl) => {
    let energy = null;
    // 12-06: az eszköz a szakmai szettből számít (Profil → Felszerelés → Szakmai), nem elég a táskában
    const tf = job.toolItem ? toolFx(pl, job.toolItem) : null, tq = tf ? { q: tf.q } : null;
    if (job.need && !tq) throw err(400, `Ehhez ${ITEMS[job.toolItem].name.toLowerCase()} kell — szereld fel a szakmai szettedben (Profil → Felszerelés). Szerszám nélkül csak a kazamatában lehet gyűjteni.`);
    if (job.kind === "farm" || job.kind === "wild") {   // 12-07 (e): a vadon mini-játékai is energiába kerülnek
      const e = energyNow(pl);
      if (e.now < job.cost) throw err(400, `Elfogyott az energiád (⚡ ${e.now}/${e.max}). Percenként 2 pont visszajön — vagy igyál Gazdaerő-főzetet (Bájitalos).`);
      await setEnergy(c, pl, e.now - job.cost);
      energy = { now: e.now - job.cost, max: e.max };
    }
    if (job.kind !== "farm") {
      const r = await c.query(`INSERT INTO game_gather (user_id, spot, at) VALUES ($1, $2, now())
                               ON CONFLICT (user_id, spot) DO UPDATE SET at = now()
                               WHERE game_gather.at < now() - make_interval(mins => $3) RETURNING spot`, [uid, job.spot, job.cd]);
      if (!r.rowCount) throw err(400, job.kind === "wild" ? (job.stages ? "A farkasok elmentek innen — később visszajönnek. Nézz körül máshol!" : `Ezt nemrég kitermelted — ${job.cd} perc, mire újra lesz. Járd körbe a vadont!`)
        : job.kind === "deep" ? "Ezt nemrég kitermelted, még nem nőtt / gyűlt újra." : "Ezt nemrég szedted le, még nem nőtt újra.");
    }
    if (job.wolf) {   // csak sikeres indításkor tűnik el (energia és minden ellenőrzés után)
      WOLF_GONE.set(job.wolf, Date.now() + (5 + crypto.randomInt(6)) * 60e3);
      sendToMap("vadon", { t: "g:wolves", gone: wolvesGone() });
    }
    const tool = !!tq;
    const token = crypto.randomBytes(12).toString("hex");
    works.set(token, { uid, ...job, tool, toolGear: tf?.item || null, toolYield: tf?.yield || 0, toolQ: tq?.q ?? null, L: lvl(pl, job.skill), t0: Date.now() });
    return { token, stage: job.stage, stages: job.stages, item: job.item, tool: job.toolItem || null, hasTool: !!tool, energy, cost: job.cost || 0, level: lvl(pl, job.skill), skill: job.skill };
  });
}));
router.post("/work/finish", handle((req, uid) => {
  const j = works.get(String(req.body.token || ""));
  if (!j || j.uid !== uid) throw err(400, "Ez a munka már lezárult.");
  works.delete(req.body.token);
  if (Date.now() - j.t0 < 2500) throw err(400, "Ez túl gyors volt.");
  const score0 = Math.max(0, Math.min(100, Math.round(Number(req.body.score) || 0)));
  return tx(uid, async (c, pl) => {
    const lb = lifeBonus(pl), score = Math.min(100, score0 + lb.pts);   // 12-06: szakmai szett + étel
    const item = j.item, n = workYield(j.L, score, j.toolYield || 0) * (j.mult || 1);
    let wq = lucky(pl) ? Math.min(3, workQ(score) + (Math.random() < 0.5 ? 1 : 0)) : workQ(score);
    if (lb.luck && wq < 3 && Math.random() < 0.05 * lb.luck) wq++;   // szerencse-karkötő
    if (n > 0) { await addItem(c, uid, item, wq, n); await goal(c, pl, "gather", n); }
    // kőfejtő: kis eséllyel Erősítőkő (a jó ütés növeli)
    const gem = j.gem && n > 0 && crypto.randomInt(1000) < 30 + score / 2 * 1;
    if (gem) await addItem(c, uid, "erositoko", 0, 1);
    // a használt szerszám kopik
    let wear = null;
    if (j.tool && j.toolQ != null) wear = await addWear(c, uid, j.toolGear || j.toolItem, j.toolQ, 1);
    // 12-07: a vadon ráadása (farkas: bőr is)
    const extra = [];
    if (j.bonus && n > 0) for (const [it, ch] of Object.entries(j.bonus)) if (Math.random() < ch) { const bq = hasQ(it) ? wq : 0; await addItem(c, uid, it, bq, 1); extra.push(it); }
    const col = XPCOL[j.skill], xp = Math.round((j.kind === "farm" || j.kind === "wild" ? 3 + Math.round(score / 25) : 1 + Math.round(score / 50)) * (1 + lb.xp / 100));
    await c.query(`UPDATE game_players SET ${col} = ${col} + $2 WHERE user_id = $1`, [uid, xp]); pl[col] = (pl[col] || 0) + xp;
    const st = await state(c, pl);
    const tn = ITEMS[j.toolGear || j.toolItem]?.name || "";
    const wearTxt = wear?.broke ? ` · 💥 Eltört a(z) ${tn.toLowerCase()}!` : wear && wear.left <= 5 ? ` · ⚠️ ${tn}: már csak ${wear.left}/${wear.max} — vidd a Kovácshoz!` : "";
    return { ...st, result: { item, n, xp, score, skill: j.skill, tool: j.tool ? (j.toolGear || j.toolItem) : null, gem, wear, extra },
             msg: (n ? `+${n} ${ITEMS[item].name} ${"★".repeat(hasQ(item) ? wq : 0)} · ${SKILLS[j.skill].icon} +${xp} XP` : `Most nem jött össze… · +${xp} XP`) + (gem ? " · 💎 +1 Erősítőkő!" : "") + wearTxt };
  });
}));
/* Város (virág, bokor) és Mélykazamata: azonnali gyűjtés, visszanövési idővel (mini-játék csak a tanyán van) */
router.post("/gather", handle((req, uid) => {
  const x = parseInt(req.body.x), y = parseInt(req.body.y);
  const w0 = at(uid);
  if (w0.map.startsWith("melyseg") || w0.map === "barlang") return gatherDeep(uid, w0, x, y);   // 12-07: a vadon barlangja is
  if (w0.map === "vadon") {   // 12-07 (b): vadvirág a vadon rétjein — azonnal szedhető, mezőnként 20 percenként (játékosonként)
    if (!MAPS.vadon.flower(x, y)) throw err(400, "Itt nincs mit szedni.");
    if (Math.abs(w0.x - x) + Math.abs(w0.y - y) > 1) throw err(400, "Menj közelebb.");
    return tx(uid, async (c, pl) => {
      const r = await c.query(`INSERT INTO game_gather (user_id, spot, at) VALUES ($1, $2, now()) ON CONFLICT (user_id, spot) DO UPDATE SET at = now()
                               WHERE game_gather.at < now() - interval '20 minutes' RETURNING spot`, [uid, `vadon:f:${x},${y}`]);
      if (!r.rowCount) throw err(400, "Ezt a virágot nemrég szedted le — nézz körül, van még bőven!");
      const { rows: [hv] } = await c.query(`SELECT bool_or(key = 'oreg_1') a, bool_or(key = 'oreg') b FROM game_discover WHERE user_id = $1 AND kind = 'event'`, [uid]);
      if (hv?.a && !hv?.b && crypto.randomInt(100) < 12 && !(await c.query(`SELECT 1 FROM game_items WHERE user_id = $1 AND item = 'holdvirag' AND qty > 0`, [uid])).rowCount) {
        await addItem(c, uid, "holdvirag", 2, 1); return { ...(await state(c, pl)), msg: "🌙 Egy holdvirág! Pont olyan, amilyet az öregember keres…" };
      }
      const roll = crypto.randomInt(100), item = roll < 55 ? "vadvirag" : roll < 78 ? "kamilla" : roll < 90 ? "levendula" : "csalan";
      const n = item === "vadvirag" ? 1 + crypto.randomInt(2) : 1, gq = gatherQ(lvl(pl, "alch") + (lucky(pl) ? LUCK.gatherLvl : 0));
      await addItem(c, uid, item, gq, n); await goal(c, pl, "gather", n);
      await c.query(`UPDATE game_players SET alch_xp = alch_xp + 1 WHERE user_id = $1`, [uid]); pl.alch_xp += 1;
      return { ...(await state(c, pl)), msg: `+${n} ${ITEMS[item].name} ${"★".repeat(gq)}` };
    });
  }
  const w = at(uid, "town");
  if (Math.abs(w.x - x) + Math.abs(w.y - y) > 1) throw err(400, "Menj közelebb.");
  const item = GATHER[MAPS.town.grid[y]?.[x]];
  if (!item) throw err(400, "Itt nincs mit szedni.");
  const spot = `${x},${y}`;
  return tx(uid, async (c, pl) => {
    const r = await c.query(`INSERT INTO game_gather (user_id, spot, at) VALUES ($1, $2, now())
                             ON CONFLICT (user_id, spot) DO UPDATE SET at = now()
                             WHERE game_gather.at < now() - make_interval(mins => $3) RETURNING spot`, [uid, spot, GATHER_COOLDOWN_MIN]);
    if (!r.rowCount) throw err(400, "Ezt nemrég szedted le, még nem nőtt újra.");
    const n = 1 + crypto.randomInt(2), gq = gatherQ(lvl(pl, "alch") + (lucky(pl) ? LUCK.gatherLvl : 0));
    await addItem(c, uid, item, gq, n); await goal(c, pl, "gather", n);
    return { ...(await state(c, pl)), msg: `+${n} ${ITEMS[item].name} ${"★".repeat(gq)}` };
  });
}));

/* Gyűjtés a Mélykazamatában: a hozam a szakma szintjétől függ (a kovács több ércet, az alkimista több növényt talál) */
function gatherDeep(uid, w, x, y) {
  const node = MAPS[w.map]?.node?.(x, y);
  if (!node) throw err(400, "Itt nincs mit gyűjteni.");
  if (Math.abs(w.x - x) + Math.abs(w.y - y) > 1) throw err(400, "Menj közelebb.");
  const def = NODES[node.type], spot = `${w.map}:${x},${y}`;
  if (def.chest) return openChest(uid, w, spot);
  return tx(uid, async (c, pl) => {
    const r = await c.query(`INSERT INTO game_gather (user_id, spot, at) VALUES ($1, $2, now())
                             ON CONFLICT (user_id, spot) DO UPDATE SET at = now()
                             WHERE game_gather.at < now() - make_interval(mins => $3) RETURNING spot`, [uid, spot, DEEP_COOLDOWN_MIN]);
    if (!r.rowCount) throw err(400, "Ezt nemrég kitermelted, még nem nőtt / gyűlt újra.");
    const L = lvl(pl, def.skill);
    let item = def.item, n = 1 + Math.floor(L / 3) + crypto.randomInt(2);
    if (def.rare) { if (crypto.randomInt(100) < 40 + L * 3) n = 1; else { item = "csalan"; n = 1 + crypto.randomInt(2); } }   // 12-06: 25 + 2/szint volt
    const gq = gatherQ(L + (lucky(pl) ? LUCK.gatherLvl : 0) + lifeBonus(pl).luck);
    await addItem(c, uid, item, gq, n); await goal(c, pl, "gather", n);
    const xpCol = XPCOL[def.skill];
    await c.query(`UPDATE game_players SET ${xpCol} = ${xpCol} + 1 WHERE user_id = $1`, [uid]);   // egy kis szakmai tapasztalat is
    pl[xpCol] += 1;
    return { ...(await state(c, pl)), msg: `+${n} ${ITEMS[item].name}${hasQ(item) ? " " + "★".repeat(gq) : ""}${L >= 3 ? ` (${SKILLS[def.skill].name} ${L}. szint)` : ""}` };
  });
}

/* 12-07: kincsesláda a kazamatában — játékosonként 8 óránként tölt újra; pénz, hozzávalók (★★ vagy jobb), kis eséllyel jobb recept */
const CHEST_HOURS = 8;
function openChest(uid, w, spot) {
  const depth = +(/^melyseg(\d+)$/.exec(w.map)?.[1] || 1);
  return tx(uid, async (c, pl) => {
    const r = await c.query(`INSERT INTO game_gather (user_id, spot, at) VALUES ($1, $2, now())
                             ON CONFLICT (user_id, spot) DO UPDATE SET at = now()
                             WHERE game_gather.at < now() - make_interval(hours => $3) RETURNING spot`, [uid, spot, CHEST_HOURS]);
    if (!r.rowCount) throw err(400, `Ezt a ládát nemrég kiürítetted — ${CHEST_HOURS} óránként telik meg újra.`);
    const got = [], gold = 8 * depth + crypto.randomInt(10 * depth + 1);
    await c.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [uid, gold]); pl.coins += gold;
    const n = 1 + crypto.randomInt(3);
    for (let k = 0; k < n; k++) { const it = deepIngredient(depth); if (!it) continue; const q = hasQ(it) ? Math.max(2, gatherQ(4 * depth)) : 0; await addItem(c, uid, it, q, 1); got.push(`${ITEMS[it].name}${q ? " " + "★".repeat(q) : ""}`); }
    let rc = null;
    if (crypto.randomInt(1000) < 60 + 15 * depth + (lucky(pl) ? 40 : 0)) { rc = deepRecipe(depth); if (rc) { await addItem(c, uid, rc, 0, 1); got.push(`📜 ${ITEMS[rc].name}`); } }
    if (rc) sendToMap(w.map, { t: "g:note", text: `📜 ${playerObj(uid)?.name || "Valaki"} receptet talált egy ládában: ${ITEMS[rc].name}!` });
    return { ...(await state(c, pl)), msg: `🧰 A ládában: ${moneyText(gold)}${got.length ? ", " + got.join(", ") : ""}${rc ? " — 🎉 RECEPT!" : ""}` };
  });
}
router.post("/farm", handle(() => { throw err(400, "Frissítsd az oldalt (F5): a tanyán a gyűjtés mostantól mini-játék."); }));

/* ── Kovács: javítás (a kopással arányos anyagért) és fejlesztés (Erősítőkő + ritka kövek) ── */
const KOVACS = MAPS.kovacsmuhely.npcs[0];
const atKovacs = uid => { const w = at(uid, "kovacsmuhely"); if (Math.abs(w.x - KOVACS.x) + Math.abs(w.y - KOVACS.y) > 3) throw err(400, "Menj oda a Kovácshoz."); };
router.post("/forge/repair", handle((req, uid) => {
  atKovacs(uid);
  const item = String(req.body.item || ""), q = parseInt(req.body.q) || 0;
  if (!DURABILITY[item]) throw err(400, "Ezt nem kell javítani.");
  return tx(uid, async (c, pl) => {
    const { rows: [g] } = await c.query(`SELECT wear FROM game_gear WHERE user_id = $1 AND item = $2 AND q = $3 FOR UPDATE`, [uid, item, q]);
    const cost = repairCost(item, g?.wear || 0, q);
    if (!cost) throw err(400, "Ez ép, nincs mit javítani.");
    if (pl.coins < cost.fee) throw err(400, `A javítás díja ${moneyText(cost.fee)}.`);
    await takeItem(c, uid, cost.mat, cost.n);
    await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, cost.fee]); pl.coins -= cost.fee;
    await c.query(`DELETE FROM game_gear WHERE user_id = $1 AND item = $2 AND q = $3`, [uid, item, q]);
    return { ...(await state(c, pl)), msg: `🔧 A Kovács kikalapálta: ${ITEMS[item].name} újra ép (${maxDur(item, q)}/${maxDur(item, q)}). −${cost.n} ${ITEMS[cost.mat].name}, −${moneyText(cost.fee)}` };
  });
}));
router.post("/forge/upgrade", handle((req, uid) => {
  atKovacs(uid);
  const item = String(req.body.item || ""), q = parseInt(req.body.q) || 0, U = UPGRADE[q];
  if (!DURABILITY[item]) throw err(400, "Ezt nem lehet fejleszteni.");
  if (!U || q >= MAX_Q) throw err(400, "Ezt már nem lehet tovább fejleszteni.");
  return tx(uid, async (c, pl) => {
    const { rows: [g] } = await c.query(`SELECT wear FROM game_gear WHERE user_id = $1 AND item = $2 AND q = $3`, [uid, item, q]);
    if (g?.wear) throw err(400, "Előbb javíttasd meg — sérült darabot nem fejlesztek.");
    if (pl.coins < U.fee) throw err(400, `A fejlesztés díja ${moneyText(U.fee)}.`);
    // 12-06: ha a felszerelt darabot fejleszted (és nincs másik ugyanilyen), a fejlesztett lesz rajtad
    const eq = pl.equip || {}, free = await freeQty(c, uid, item, q);
    const u = await c.query(`UPDATE game_items SET qty = qty - 1 WHERE user_id = $1 AND item = $2 AND q = $3 AND qty > 0`, [uid, item, q]);
    if (!u.rowCount) throw err(400, "Nincs nálad ilyen.");
    await c.query(`DELETE FROM game_items WHERE user_id = $1 AND qty <= 0`, [uid]);
    for (const [it, n] of Object.entries(U.in)) await takeItem(c, uid, it, n);
    await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, U.fee]); pl.coins -= U.fee;
    await addItem(c, uid, item, q + 1, 1);
    if (free < 1) {
      const slotOf = ["combat", "life"].flatMap(set => Object.entries(eq[set] || {}).filter(([, e]) => e?.item === item && e.q === q).map(([slot]) => [set, slot]))[0];
      if (slotOf) { const ne = { ...eq, [slotOf[0]]: { ...eq[slotOf[0]], [slotOf[1]]: { item, q: q + 1 } } }; await c.query(`UPDATE game_players SET equip = $2 WHERE user_id = $1`, [uid, ne]); pl.equip = ne; }
    }
    return { ...(await state(c, pl)), msg: `✨ Fejlesztve: ${ITEMS[item].name} ${q + 1 > 3 ? `★★★+${q - 2}` : "★".repeat(q + 1)} — erősebb és tartósabb!` };
  });
}));

/* ── Ki van itt? A város (a házakkal, a tanyával együtt) egy terület; a Mélykazamata szintenként külön ── */
const areaOf = mapId => { const b = String(mapId).split(":")[0]; return b.startsWith("melyseg") ? b : "town"; };
function placeName(mapId) {
  const [b] = String(mapId).split(":");
  if (b === "home") return "otthon";
  if (b === "shop") return "a boltjában";
  if (b.startsWith("vendegszoba")) return "Fogadó, vendégszoba";
  if (b === "town") return "Townia utcáin";
  if (b === "tanya") return "Gyuri gazda tanyáján";
  return MAPS[b]?.name || b;
}
router.get("/who", handle(async (req, uid) => {
  const w = at(uid), area = areaOf(w.map);
  const list = allPlayers().filter(p => areaOf(p.map) === area)
    .map(p => ({ id: p.id, name: p.name, place: placeName(p.map), here: p.map === w.map, me: p.id === uid, battle: !!p.inBattle }))
    .sort((a, b) => b.me - a.me || b.here - a.here || a.name.localeCompare(b.name, "hu"));
  return { area, title: area === "town" ? "Townia (a házakkal és a tanyával)" : `Mélykazamata, ${parseInt(area.slice(7))}. szint`, count: list.length, list, online: allPlayers().length };
}));

/* ── Napló: amivel már találkoztál (tárgyak, szörnyek, helyek, szereplők) ── */
router.get("/journal", handle(async (req, uid) => {
  await pool.query(`INSERT INTO game_discover (user_id, kind, key) VALUES ($1, 'place', 'town') ON CONFLICT DO NOTHING`, [uid]);
  const { rows } = await pool.query(`SELECT kind, key FROM game_discover WHERE user_id = $1`, [uid]);
  const out = { item: [], mob: [], place: [], npc: [], view: [], event: [] };
  for (const r of rows) out[r.kind]?.push(r.key);
  return out;
}));
/* 12-07: kilátópont — odaérve felfedezed a látképet (Napló → 🖼️ Látképek) */
router.post("/view", handle(async (req, uid) => {
  const id = String(req.body.id || ""), info = VIEW_INFO[id], sp = VIEW_SPOTS.find(v => v.id === id);
  if (!info || !sp) throw err(400, "Ismeretlen kilátópont.");
  const w = at(uid);
  if (w.map !== sp.map || Math.abs(w.x - sp.x) + Math.abs(w.y - sp.y) > 2) throw err(400, "Menj közelebb a kilátóponthoz.");
  const r = await pool.query(`INSERT INTO game_discover (user_id, kind, key) VALUES ($1, 'view', $2) ON CONFLICT DO NOTHING`, [uid, id]);
  const { rows: [{ n }] } = await pool.query(`SELECT count(*)::int n FROM game_discover WHERE user_id = $1 AND kind = 'view'`, [uid]);
  return { id, fresh: r.rowCount > 0, count: n, total: Object.keys(VIEW_INFO).length };
}));
router.post("/discover", handle(async (req, uid) => {
  const key = String(req.body.key || "");
  if (req.body.kind !== "npc" || !NPC_INFO[key]) throw err(400, "Ismeretlen.");
  await pool.query(`INSERT INTO game_discover (user_id, kind, key) VALUES ($1, 'npc', $2) ON CONFLICT DO NOTHING`, [uid, key]);
  return { ok: true };
}));

/* ── Padli a szökőkútnál: bármit kérdezhetsz a játékról (a kalauz + a te állapotod alapján válaszol, Geminivel) ── */
const PADLI_NPC = MAPS.town.npcs.find(n => n.id === "padli");
const STATION_NAME = { kovacsmuhely: "Kovácsműhely", bajitalbolt: "Bájitalbolt", konyha: "a lakásod tűzhelye / tábortűz", asztalos: "Asztalosműhely", tanya: "Gyuri munkapadja a tanyán", ekszeresz: "Ékszerész műhely", szabo: "Szabóműhely" };
const SHOP_NAME_HU = { kovacsmuhely: "Kovács", bajitalbolt: "Bájitalos", piac: "Piaci árus", asztalos: "Asztalos", titkosbolt: "Titkos bolt (Árnyárus)", ekszeresz: "Ékszerész", szabo: "Szabó", pekseg: "Pék néni" };
/* a receptek és a boltok kínálata a játék adataiból (mindig naprakész) */
const RECIPE_LIST = () => "## Receptek (hol, hányas szinttől, mi kell hozzá)\n" + Object.entries(RECIPES).map(([id, r]) =>
  `- ${ITEMS[id].name}${r.out > 1 ? ` (×${r.out})` : ""}: ${STATION_NAME[r.station] || r.station}, ${r.lvl}. szint — ${Object.entries(r.in).map(([k, n]) => `${n} ${ITEMS[k].name}`).join(", ")}`).join("\n")
  + "\n\n## Boltok kínálata (amíg van készleten)\n" + Object.entries(SHOPS).filter(([k]) => k !== "titkosbolt").map(([k, sh]) => `- ${SHOP_NAME_HU[k]}: ${sh.buy.map(i => ITEMS[i].name).join(", ")}`).join("\n");
const askLog = new Map();   // uid → [időbélyegek]
router.post("/ask", handle(async (req, uid) => {
  const w = at(uid, "town");
  if (Math.abs(w.x - PADLI_NPC.x) + Math.abs(w.y - PADLI_NPC.y) > 4) throw err(400, "Menj oda Padlihoz, a szökőkúthoz.");
  const q = String(req.body.q || "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (q.length < 2) throw err(400, "Mit szeretnél kérdezni?");
  const now = Date.now(), log = (askLog.get(uid) || []).filter(t => now - t < 3600e3);
  if (log.length && now - log[log.length - 1] < 3000) throw err(429, "Lassabban, még az előzőn gondolkodom! 😅");
  if (log.length >= 40) throw err(429, "Most már elfáradtam a sok kérdéstől… nézz vissza kicsit később!");
  log.push(now); askLog.set(uid, log);
  const hist = (Array.isArray(req.body.history) ? req.body.history : []).slice(-6)
    .map(h => ({ role: h.who === "padli" ? "model" : "user", parts: [{ text: String(h.text || "").slice(0, 600) }] }));
  // a kérdező állapota, hogy személyre szabottan tudjon tanácsot adni
  const me = await tx(uid, async (c, pl) => {
    const st = await state(c, pl);
    const sk = Object.entries(st.skills).map(([k, v]) => `${SKILLS[k].name} ${v.lvl}.`).join(", ");
    return `A kérdező neve: ${req.session.user.username}. Harci szint: ${combatLevel(pl.combat_xp)}. Kaszt: ${pl.class || "?"}, faj: ${pl.race || "?"}. Pénz: ${moneyText(st.coins)}. Szakmák: ${sk}. `
      + `Lakás: ${st.homeBought ? "van" : "nincs"}. Bérföld: ${st.farm && new Date(st.farm.rented_until) > new Date() ? "van" : "nincs"}. Tanyai energia: ${st.energy.now}/${st.energy.max}. `
      + `Táskában: ${st.items.slice(0, 25).map(i => `${ITEMS[i.item]?.name || i.item}${i.q ? ` ${"★".repeat(Math.min(3, i.q))}` : ""} ×${i.qty}`).join(", ") || "üres"}.`;
  });
  const system = `Te Padli vagy, Townia (egy magyar, böngészős pixel-RPG) kedves, vidám mindenese, aki a város közepén, a szökőkútnál áll. `
    + `Egy játékos kérdez tőled. Válaszolj magyarul, tegezve, nagyon kezdőbarát módon: röviden (legfeljebb 5-6 mondat), konkrétan, `
    + `hogy hova menjen, kihez, mit csináljon, lépésenként, ha kell. Csak a lenti kalauzban szereplő dolgokat állítsd a játékról; `
    + `ha valamit nem tudsz, mondd meg őszintén, és javasolj valamit, ami biztosan létezik. Ne találj ki helyeket, tárgyakat, szereplőket. `
    + `Ha nem a játékról kérdeznek, egy mondatban, kedvesen tereld vissza a beszélgetést a játékra. Ne használj Markdown-címsorokat; legfeljebb rövid felsorolást. `
    + `${hist.length ? "Ez egy folytatódó beszélgetés: NE köszönj újra, és ne üdvözöld újra Towniában, rögtön válaszolj. " : "Ez az első kérdése: egy rövid, kedves köszönés belefér. "}`
    + `Nézd meg a kérdező táskáját is, és ha kell, mondd meg pontosan, mi hiányzik még neki (pl. a kamillát előbb szárítani kell). `
    + `Emojit mértékkel használhatsz. Ne használj **csillagos** kiemelést.\n\n${me}\n\n${GAME_GUIDE}\n\n${RECIPE_LIST()}`;
  let text = null;
  try {
    const data = await callGemini(padliConfig.general.geminiModel, {
      systemInstruction: { parts: [{ text: system }] },
      contents: [...hist, { role: "user", parts: [{ text: q }] }],
      generationConfig: { temperature: 0.6, maxOutputTokens: 600, thinkingConfig: { thinkingBudget: 0 } },
    }, 30000, "padli-jatek");
    text = data?.candidates?.[0]?.content?.parts?.map(p => p.text).join("").trim() || null;
  } catch (e) { console.error("[játék] Padli kérdés:", e.message); }
  return { answer: text || "Hűha, most összegabalyodtak a gondolataim… 😵 Kérdezd meg újra egy kicsit később, vagy válassz a kérdéseim közül!" };
}));

/* ── Energia leadása Gyuri gazdának: 40 pontból 1 Gazdaerő-főzet lesz a Bájitalosnál, érte 20 bronz jár ── */
const GAZDA = MAPS.tanya.npcs.find(n => n.id === "gazda");
router.post("/energy/give", handle((req, uid) => {
  const w = at(uid, "tanya");
  if (Math.abs(w.x - GAZDA.x) + Math.abs(w.y - GAZDA.y) > 3) throw err(400, "Menj oda Gyuri gazdához.");
  const want = Math.max(1, Math.min(50, parseInt(req.body.n) || 1));
  return tx(uid, async (c, pl) => {
    const e = energyNow(pl), n = Math.min(want, Math.floor(e.now / ENERGY_GIVE.per));
    if (n < 1) throw err(400, `Egy főzethez ${ENERGY_GIVE.per} energia kell (most ⚡ ${e.now}).`);
    await setEnergy(c, pl, e.now - n * ENERGY_GIVE.per);
    await npcDaily(c);
    await stockAdd(c, "bajitalbolt", ENERGY_GIVE.item, n);
    const pay = n * ENERGY_GIVE.pay;
    await c.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [uid, pay]); pl.coins += pay;
    await contrib(c, "bajitalbolt", uid, n, pay);
    return { ...(await state(c, pl)), msg: `⚡ −${n * ENERGY_GIVE.per} energia → ${n} Gazdaerő-főzet a Bájitalosnak · +${moneyText(pay)}` };
  });
}));

/* Pihenés a kazamata pihenőhelyén: teljes gyógyulás neked és a társaidnak (5 percenként) */
const restAt = new Map();
router.post("/rest", handle((req, uid) => {
  const w = at(uid);
  if (!MAPS[w.map]?.nearRest?.(w.x, w.y)) throw err(400, "Itt nem lehet pihenni.");
  if (Date.now() - (restAt.get(uid) || 0) < 5 * 60e3) throw err(400, "Nemrég pihentél. Pár perc múlva újra lehet.");
  restAt.set(uid, Date.now());
  return tx(uid, async (c, pl) => {
    await c.query(`UPDATE game_players SET hp = NULL, mp = NULL, hp_at = now() WHERE user_id = $1`, [uid]);
    await c.query(`UPDATE game_mercs SET hp = NULL, mp = NULL WHERE user_id = $1`, [uid]);
    return { ...(await state(c, pl)), msg: "A tűz mellett kipihented magad: teljes életerő és mana — a társaidnak is." };
  });
}));

/* ── Profil: harci értékek, pontok elosztása, képességek erősítése ── */
async function profileView(c, pl) {
  const L = combatLevel(pl.combat_xp), cls = pl.class || "harcos";
  pl.equip = await pruneEquip(c, pl.user_id, pl.equip || {});
  const fs = fullStats(pl), st = fs.st;   // 12-06: a felszereléssel és az ételekkel együtt
  const wpn = fs.combat.fegyver, weapon = wpn ? { ...wpn, pct: fs.gear.atk || 0 } : null;
  const armor = fs.combat.pancel || fs.combat.masod ? { ...(fs.combat.pancel || fs.combat.masod), pct: fs.gear.def || 0 } : null;
  const { rows: items } = await c.query(`SELECT item, q, qty FROM game_items WHERE user_id = $1 AND qty > 0`, [pl.user_id]);
  const { rows: wearRows } = await c.query(`SELECT item, q, wear FROM game_gear WHERE user_id = $1`, [pl.user_id]);
  const { rows: [art] } = pl.avatar_art_id ? await c.query(`SELECT file FROM game_art WHERE id = $1`, [pl.avatar_art_id]) : { rows: [] };
  return { level: L, xp: pl.combat_xp, cls, race: pl.race, el: RACE_ELEMENT[pl.race || "ember"], art: art?.file || null,
           hp: vitals(pl).hp, mp: vitals(pl).mp,
           stats: st, alloc: pl.stat_alloc || {}, ranks: pl.skill_ranks || {}, free: pointsFree(L, pl.stat_alloc || {}, pl.skill_ranks || {}),
           skills: Object.keys(CSKILLS).filter(id => CSKILLS[id].cls === cls || CSKILLS[id].cls === "*"), unlocked: skillsFor(cls, L),
           weapon: weapon && { ...weapon, bonus: st.atk - fs.base.atk }, armor: armor && { ...armor, bonus: st.def - fs.base.def },
           base: fs.base, gear: fs.gear, respecFree: !!pl.respec_free, respecFee: pl.respec_free ? 0 : 100 * L, critRaw: fs.st.critRaw, equip: pl.equip, life: lifeBonus(pl), energy: energyNow(pl),
           bag: items.filter(r => GEAR[r.item]).map(r => ({ item: r.item, q: r.q, qty: r.qty })), wear: wearRows };
}
router.get("/profile", handle((req, uid) => tx(uid, async (c, pl) => ({ profile: await profileView(c, pl) }))));
/* ── 12-06: felszerelés — harci és szakmai szett. A darab a táskában marad, de foglalt (nem adható el, nem használható el). ── */
router.post("/equip", handle((req, uid) => {
  const set = req.body.set === "life" ? "life" : "combat", slot = String(req.body.slot || "");
  const item = String(req.body.item || ""), q = Math.max(0, Math.min(MAX_Q, parseInt(req.body.q) || 0));
  if (!(set === "combat" ? COMBAT_SLOTS : LIFE_SLOTS).includes(slot)) throw err(400, "Ismeretlen hely.");
  if (playerObj(uid)?.inBattle) throw err(400, "Harc közben nem lehet átöltözni.");
  return tx(uid, async (c, pl) => {
    const eq = await pruneEquip(c, uid, pl.equip || {}), cur = { combat: { ...(eq.combat || {}) }, life: { ...(eq.life || {}) } };
    let msg;
    if (!item) { delete cur[set][slot]; msg = "Levetted."; }
    else {
      const cls = pl.class || "harcos", L = combatLevel(pl.combat_xp), g = GEAR[item];
      if (!g) throw err(400, "Ezt nem lehet felvenni.");
      if (!fitsSlot(set, slot, item, null)) throw err(400, "Ez nem erre a helyre való.");
      if (set === "combat" && g.cls && !g.cls.includes(cls)) throw err(400, `Ezt csak ${g.cls.map(k => CLASS_HU[k]).join(" vagy ")} viselheti.`);
      if (set === "combat" && wearLevel(item) > L) throw err(400, `Ezt ${wearLevel(item)}. harci szinttől viselheted (most ${L}.).`);
      delete cur[set][slot];
      if (await freeQtyEq(c, uid, item, q, cur) < 1) throw err(400, "Nincs ilyen szabad darabod (a másik szettben vagy a másik kezeden már rajtad van?).");
      cur[set][slot] = { item, q };
      msg = `Felvetted: ${ITEMS[item].name} ${q > 3 ? `★★★+${q - 3}` : "★".repeat(q)}`;
    }
    await c.query(`UPDATE game_players SET equip = $2 WHERE user_id = $1`, [uid, cur]);
    pl.equip = cur;
    return { profile: await profileView(c, pl), state: await state(c, pl), msg };
  });
}));
async function freeQtyEq(c, uid, item, q, eq) {
  const { rows: [r] } = await c.query(`SELECT qty FROM game_items WHERE user_id = $1 AND item = $2 AND q = $3`, [uid, item, q]);
  return (r?.qty || 0) - reservedCount(eq, item, q);
}
/* Más játékos karakterlapja: csak ha mellette állsz (ugyanott, legfeljebb 3 kockára) */
router.get("/player/:id", handle(async (req, uid) => {
  const id = parseInt(req.params.id, 10);
  if (!id || id === uid) throw err(400, "Ismeretlen játékos.");
  const a = wherePlayer(uid), b = wherePlayer(id);
  if (!a || !b || a.map !== b.map || Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 3) throw err(409, "Menj közelebb hozzá!");
  const { rows: [pl] } = await pool.query(`SELECT p.*, u.username FROM game_players p JOIN users u ON u.id = p.user_id WHERE p.user_id = $1`, [id]);
  if (!pl) throw err(404, "Még nincs karaktere.");
  const L = combatLevel(pl.combat_xp), cls = pl.class || "harcos";
  const { rows: [art] } = pl.avatar_art_id ? await pool.query(`SELECT file FROM game_art WHERE id = $1`, [pl.avatar_art_id]) : { rows: [] };
  const eqv = validCombat(pl, L, cls), weapon = eqv.fegyver || null, armor = eqv.pancel || eqv.masod || null;   // 12-06: amit visel
  const skills = Object.fromEntries(Object.entries(XPCOL).map(([k, col]) => [k, levelOf(pl[col] || 0)]));
  return { player: { id, name: pl.username, level: L, cls, race: pl.race, el: RACE_ELEMENT[pl.race || "ember"], art: art?.file || null,
    weapon, armor, equip: eqv, skills, since: pl.created_at } };
}));
/* 12-06: tulajdonságpontok újraosztása — egyszer ingyen (az Ügyesség kritikus esélye megváltozott), utána szintenként 100 bronz */
router.post("/profile/reset", handle((req, uid) => tx(uid, async (c, pl) => {
  const L = combatLevel(pl.combat_xp), fee = pl.respec_free ? 0 : 100 * L;
  if (!Object.values(pl.stat_alloc || {}).some(n => n > 0)) throw err(400, "Még nem osztottál ki pontot.");
  if (pl.coins < fee) throw err(400, `Az újraosztás ára ${moneyText(fee)}.`);
  await c.query(`UPDATE game_players SET stat_alloc = '{}'::jsonb, respec_free = false, coins = coins - $2 WHERE user_id = $1`, [uid, fee]);
  Object.assign(pl, { stat_alloc: {}, respec_free: false, coins: pl.coins - fee });
  return { profile: await profileView(c, pl), msg: `Minden tulajdonságpontodat visszakaptad${fee ? ` (${moneyText(fee)})` : " (ingyen)"} — oszd ki újra!` };
})));
router.post("/profile/stat", handle((req, uid) => {
  const k = String(req.body.stat || "");
  if (!ATTRS[k]) throw err(400, "Ismeretlen tulajdonság.");
  return tx(uid, async (c, pl) => {
    const L = combatLevel(pl.combat_xp);
    if (pointsFree(L, pl.stat_alloc || {}, pl.skill_ranks || {}).stat <= 0) throw err(400, "Nincs szabad tulajdonságpontod. Szintlépéskor kapsz újat.");
    const alloc = { ...(pl.stat_alloc || {}), [k]: ((pl.stat_alloc || {})[k] | 0) + 1 };
    await c.query(`UPDATE game_players SET stat_alloc = $2 WHERE user_id = $1`, [uid, alloc]);
    pl.stat_alloc = alloc;
    return { profile: await profileView(c, pl), msg: `+1 ${ATTRS[k].name}` };
  });
}));
router.post("/profile/skill", handle((req, uid) => {
  const id = String(req.body.skill || "");
  return tx(uid, async (c, pl) => {
    const L = combatLevel(pl.combat_xp);
    if (!skillsFor(pl.class || "harcos", L).includes(id)) throw err(400, "Ezt a képességet még nem tanultad meg.");
    const cur = (pl.skill_ranks || {})[id] | 0 || 1;
    if (cur >= MAX_SKILL_RANK) throw err(400, "Ez a képesség már a legerősebb fokozaton van.");
    if (pointsFree(L, pl.stat_alloc || {}, pl.skill_ranks || {}).skill <= 0) throw err(400, "Nincs szabad képességpontod.");
    const ranks = { ...(pl.skill_ranks || {}), [id]: cur + 1 };
    await c.query(`UPDATE game_players SET skill_ranks = $2 WHERE user_id = $1`, [uid, ranks]);
    pl.skill_ranks = ranks;
    return { profile: await profileView(c, pl), msg: `${CSKILLS[id].name}: ${cur + 1}. fokozat` };
  });
}));

/* ── Felbérelhető társak (Céhház): napidíj a te harci szinted szerint; legfeljebb 3 egyszerre ── */
async function mercView(c, pl) {
  const L = combatLevel(pl.combat_xp);
  const { rows } = await c.query(`SELECT merc, hired_until, hp FROM game_mercs WHERE user_id = $1 AND hired_until > now()`, [pl.user_id]);
  const hired = Object.fromEntries(rows.map(r => [r.merc, r]));
  return { level: L, price: mercPrice(L), max: MAX_MERCS, coins: pl.coins,
           mercs: Object.entries(MERCS).map(([id, m]) => ({ id, name: m.name, race: m.race, cls: m.cls, desc: m.desc, hired: !!hired[id],
             until: hired[id]?.hired_until || null, skills: skillsFor(m.cls, L), stats: statsFor(m.cls, L) })) };
}
router.get("/mercs", handle((req, uid) => tx(uid, async (c, pl) => mercView(c, pl))));
/* ── Társak kezelése (12-05): a felbérelt társak állapota (a harcok között percenként 3%-ot töltődnek), és ital nekik harcon kívül ── */
function mercVitals(r, st) {
  const mins = r.hp_at ? (Date.now() - new Date(r.hp_at)) / 60e3 : 999;
  return { hp: r.hp == null ? st.hp : Math.min(st.hp, Math.round(r.hp + st.hp * 0.03 * mins)), mp: r.mp == null ? st.mp : Math.min(st.mp, Math.round(r.mp + st.mp * 0.03 * mins)) };
}
async function partyView(c, pl) {
  const L = combatLevel(pl.combat_xp);
  const { rows } = await c.query(`SELECT merc, hired_until, hp, mp, hp_at FROM game_mercs WHERE user_id = $1 AND hired_until > now() ORDER BY merc`, [pl.user_id]);
  const me = vitals(pl), myStats = fullStats(pl).st;
  return { level: L, me: { name: null, cls: pl.class || "harcos", race: pl.race, ...me, stats: myStats },
    mercs: rows.filter(r => MERCS[r.merc]).map(r => { const m = MERCS[r.merc], st = statsFor(m.cls, L);
      return { id: r.merc, name: m.name, cls: m.cls, race: m.race, desc: m.desc, until: r.hired_until, ...mercVitals(r, st), maxhp: st.hp, maxmp: st.mp, stats: st, skills: skillsFor(m.cls, L) }; }) };
}
router.get("/party", handle((req, uid) => tx(uid, async (c, pl) => ({ ...(await partyView(c, pl)), me_name: req.session.user.username }))));
router.post("/party/use", handle((req, uid) => {
  const merc = String(req.body.merc || ""), item = String(req.body.item || ""), bi = BATTLE_ITEMS[item];
  if (!MERCS[merc]) throw err(400, "Nincs ilyen társad.");
  if (!bi || (!bi.heal && !bi.mana)) throw err(400, "Ezt nem lehet így odaadni.");
  if (playerObj(uid)?.inBattle) throw err(400, "Harc közben a harci menüből add oda.");
  return tx(uid, async (c, pl) => {
    const { rows: [r] } = await c.query(`SELECT * FROM game_mercs WHERE user_id = $1 AND merc = $2 AND hired_until > now() FOR UPDATE`, [uid, merc]);
    if (!r) throw err(400, "Ő most nem a társad.");
    const { rows: [it] } = await c.query(`SELECT q FROM game_items WHERE user_id = $1 AND item = $2 AND qty > 0 ORDER BY q DESC LIMIT 1`, [uid, item]);
    if (!it) throw err(400, `Nincs nálad: ${ITEMS[item].name}`);
    const st = statsFor(MERCS[merc].cls, combatLevel(pl.combat_xp)), v = mercVitals(r, st), qm = 1 + 0.15 * Math.max(0, it.q - 1);
    const h = bi.heal ? Math.min(st.hp - v.hp, healOf(item, it.q)) : 0;
    const m = bi.mana ? Math.min(st.mp - v.mp, manaOf(item, it.q)) : 0;
    if (h <= 0 && m <= 0) throw err(400, bi.heal ? `${MERCS[merc].name} teljesen ép, kár lenne elpazarolni.` : `${MERCS[merc].name} manája tele van.`);
    await takeItem(c, uid, item, 1, it.q);
    await c.query(`UPDATE game_mercs SET hp = $3, mp = $4, hp_at = now() WHERE user_id = $1 AND merc = $2`, [uid, merc, v.hp + h, v.mp + m]);
    return { ...(await state(c, pl)), party: await partyView(c, pl),
             msg: `${MERCS[merc].name} megitta: ${h ? `❤️ +${h}` : ""}${h && m ? ", " : ""}${m ? `🔷 +${m}` : ""}` };
  });
}));
router.post("/mercs/hire", handle((req, uid) => {
  at(uid, "cehhaz");
  const id = String(req.body.id || ""), days = [1, 3, 7].includes(+req.body.days) ? +req.body.days : 1;
  if (!MERCS[id]) throw err(400, "Nincs ilyen kalandor.");
  return tx(uid, async (c, pl) => {
    const { rows } = await c.query(`SELECT merc FROM game_mercs WHERE user_id = $1 AND hired_until > now()`, [uid]);
    if (!rows.some(r => r.merc === id) && rows.length >= MAX_MERCS) throw err(400, `Legfeljebb ${MAX_MERCS} társad lehet (egy harcban 4-en vagytok).`);
    const cost = mercPrice(combatLevel(pl.combat_xp)) * days;
    if (pl.coins < cost) throw err(400, `${MERCS[id].name} bére ${moneyText(cost)}.`);
    await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, cost]);
    await c.query(`INSERT INTO game_mercs (user_id, merc, hired_until) VALUES ($1, $2, now() + make_interval(days => $3))
                   ON CONFLICT (user_id, merc) DO UPDATE SET hired_until = GREATEST(game_mercs.hired_until, now()) + make_interval(days => $3)`, [uid, id, days]);
    pl.coins -= cost;
    return { ...(await mercView(c, pl)), msg: `${MERCS[id].name} csatlakozott a csapatodhoz ${days} napra!` };
  });
}));
router.post("/mercs/dismiss", handle((req, uid) => tx(uid, async (c, pl) => {
  await c.query(`DELETE FROM game_mercs WHERE user_id = $1 AND merc = $2`, [uid, String(req.body.id || "")]);
  return { ...(await mercView(c, pl)), msg: "Elbocsátottad. (A kifizetett napokat nem adja vissza.)" };
})));

/* ── A Céhmester különleges megbízásai (Céhház, emelet) ── */
async function specialView(c, pl) {
  const uid = pl.user_id, L = combatLevel(pl.combat_xp);
  const { rows: [{ b }] } = await c.query(`SELECT count(*)::int b FROM game_bounties WHERE user_id = $1 AND status = 'done'`, [uid]);
  const { rows: [{ o }] } = await c.query(`SELECT count(*)::int o FROM game_orders WHERE user_id = $1 AND status = 'done'`, [uid]);
  const { rows } = await c.query(`SELECT quest, stage FROM game_quests WHERE user_id = $1 AND quest LIKE 'ceh%'`, [uid]);
  const st = Object.fromEntries(rows.map(r => [r.quest, r.stage]));
  return { level: L, bounties: b, orders: o, coins: pl.coins, list: SPECIAL.map(s => {
    const checks = [
      { label: `Harci szint: ${s.req.level}.`, ok: L >= s.req.level, have: L },
      { label: `Teljesített szörnyvadász-megbízás: ${s.req.bounties}`, ok: b >= s.req.bounties, have: b },
      { label: `Teljesített városi megbízás: ${s.req.orders}`, ok: o >= s.req.orders, have: o },
      ...(s.req.prev ? [{ label: `Előtte: „${SPECIAL.find(x => x.id === s.req.prev).name}”`, ok: (st[s.req.prev] || 0) >= 3 }] : []),
      { label: `Előleg: ${moneyText(s.req.fee)}`, ok: pl.coins >= s.req.fee },
    ];
    return { id: s.id, tier: s.tier || 1, name: s.name, desc: s.desc, boss: s.boss, floor: s.floor, lair: s.lair ?? null, reward: s.reward, stage: st[s.id] || 0, checks, ready: checks.every(x => x.ok),
             locked: (s.tier || 1) === 2 && !SPECIAL.filter(x => (x.tier || 1) === 1).every(x => (st[x.id] || 0) >= 3) };
  }) };
}
const atMester = uid => { const w = at(uid, "cehhaz2"), n = MAPS.cehhaz2.npcs[0]; if (Math.abs(w.x - n.x) + Math.abs(w.y - n.y) > 3) throw err(400, "Menj közelebb a Céhmesterhez."); };
router.get("/special", handle((req, uid) => tx(uid, async (c, pl) => specialView(c, pl))));
router.post("/special/accept", handle((req, uid) => { atMester(uid); return tx(uid, async (c, pl) => {
  const s = SPECIAL.find(x => x.id === req.body.id); if (!s) throw err(400, "Nincs ilyen megbízás.");
  const v = (await specialView(c, pl)).list.find(x => x.id === s.id);
  if (v.stage > 0) throw err(400, "Ezt már elvállaltad.");
  const miss = v.checks.find(x => !x.ok); if (miss) throw err(400, `Még nem vagy rá méltó. Hiányzik: ${miss.label}`);
  await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, s.req.fee]); pl.coins -= s.req.fee;
  await setQuest(c, uid, s.id, 1);
  return { ...(await specialView(c, pl)), msg: `Elvállaltad: „${s.name}”. A Mélykazamata ${s.floor}. szintjén vár. Sok szerencsét!` };
}); }));
router.post("/special/claim", handle((req, uid) => { atMester(uid); return tx(uid, async (c, pl) => {
  const s = SPECIAL.find(x => x.id === req.body.id); if (!s) throw err(400, "Nincs ilyen megbízás.");
  const q = await questStage(c, uid, s.id);
  if (q.stage !== 2) throw err(400, q.stage === 3 ? "Ezt már kifizettem." : "Előbb győzd le!");
  await c.query(`UPDATE game_players SET coins = coins + $2, combat_xp = combat_xp + $3 WHERE user_id = $1`, [uid, s.reward.coins, s.reward.xp]);
  for (const [it, n] of Object.entries(s.reward.items || {})) await c.query(`INSERT INTO game_items (user_id, item, q, qty) VALUES ($1, $2, 0, $3)
    ON CONFLICT (user_id, item, q) DO UPDATE SET qty = game_items.qty + $3`, [uid, it, n]);
  pl.coins += s.reward.coins; pl.combat_xp += s.reward.xp;
  await setQuest(c, uid, s.id, 3);
  return { ...(await specialView(c, pl)), msg: `A Céhmester elismerően bólint: +${moneyText(s.reward.coins)}, +${s.reward.xp} harci tapasztalat.` };
}); }));

/* ── Szörnyvadász-tábla (Céhház): „győzz le N szörnyet / egy főellenséget” ── */
const BOUNTY_KINDS = Object.keys(ENEMIES).filter(k => !ENEMIES[k].quest);
async function refillBounties(c, pl) {
  await c.query(`DELETE FROM game_bounties WHERE user_id = $1 AND status IN ('offer','accepted') AND expires_at < now()`, [pl.user_id]);
  const { rows: [{ n }] } = await c.query(`SELECT count(*)::int n FROM game_bounties WHERE user_id = $1 AND status = 'offer'`, [pl.user_id]);
  const L = combatLevel(pl.combat_xp);
  const pool_ = BOUNTY_KINDS.filter(k => recommendedLevel(k) <= L + (ENEMIES[k].boss ? 2 : 1));
  for (let i = n; i < 4 && pool_.length; i++) {
    const k = pool_[crypto.randomInt(pool_.length)], e = ENEMIES[k], boss = !!e.boss;
    const need = boss ? 1 : 3 + crypto.randomInt(6);
    const reward = Math.round((e.gold * 1.6 + e.xp * 0.4) * need + (boss ? 80 : 10));
    const xp = Math.round(e.xp * need * 0.5);
    await c.query(`INSERT INTO game_bounties (user_id, target, need, reward, xp, expires_at) VALUES ($1,$2,$3,$4,$5, now() + interval '48 hours')`, [pl.user_id, k, need, reward, xp]);
  }
}
async function bountyView(c, pl) {
  await refillBounties(c, pl);
  const { rows } = await c.query(`SELECT id, target, need, progress, reward, xp, status, expires_at FROM game_bounties WHERE user_id = $1 AND status IN ('offer','accepted') ORDER BY status DESC, id`, [pl.user_id]);
  return rows.map(r => ({ ...r, rec: recommendedLevel(r.target) }));
}
/* Küldetésnapló: minden, amit a játékos felvett (szörnyvadászat, városi megbízás, céhmesteri különleges, titkos küldetés) */
router.get("/questlog", handle((req, uid) => tx(uid, async (c, pl) => {
  const { rows: bounties } = await c.query(`SELECT id, target, need, progress, reward, xp, expires_at FROM game_bounties
                                            WHERE user_id = $1 AND status = 'accepted' ORDER BY expires_at`, [uid]);
  const { rows: orders } = await c.query(`SELECT o.id, o.giver, o.item, o.qty, o.min_q, o.reward, o.xp, o.expires_at,
      COALESCE((SELECT sum(i.qty) FROM game_items i WHERE i.user_id = o.user_id AND i.item = o.item AND i.q >= o.min_q), 0)::int AS have
    FROM game_orders o WHERE o.user_id = $1 AND o.status = 'accepted' ORDER BY o.expires_at`, [uid]);
  const { rows: qs } = await c.query(`SELECT quest, stage FROM game_quests WHERE user_id = $1`, [uid]);
  const st = Object.fromEntries(qs.map(r => [r.quest, r.stage]));
  const specials = SPECIAL.filter(s => st[s.id] === 1 || st[s.id] === 2)
    .map(s => ({ id: s.id, name: s.name, desc: s.desc, boss: s.boss, floor: s.floor, reward: s.reward, stage: st[s.id] }));
  const hunts = HUNTS.filter(h => st[h.id] === 1 || st[h.id] === 2).map(h => ({ id: h.id, name: h.name, foe: h.foe, rec: h.rec, stage: st[h.id], lair: MAPS[h.map || HUNT_MAP].lairs?.[h.lair] || null, map: h.map || HUNT_MAP, tier: h.tier || 1 }));
  return { bounties: bounties.map(r => ({ ...r, rec: recommendedLevel(r.target) })), orders, specials, hunts,
           fenevad: st.fenevad >= 1 && st.fenevad <= 3 ? st.fenevad : 0 };
})));
router.get("/bounties", handle((req, uid) => tx(uid, async (c, pl) => ({ bounties: await bountyView(c, pl), level: combatLevel(pl.combat_xp) }))));
router.post("/bounties/accept", handle((req, uid) => { at(uid, "cehhaz"); return tx(uid, async (c, pl) => {
  const { rows: [{ n }] } = await c.query(`SELECT count(*)::int n FROM game_bounties WHERE user_id = $1 AND status = 'accepted'`, [uid]);
  if (n >= 3) throw err(400, "Egyszerre legfeljebb 3 szörnyvadász-megbízásod lehet.");
  const r = await c.query(`UPDATE game_bounties SET status = 'accepted', expires_at = now() + interval '72 hours' WHERE id = $2 AND user_id = $1 AND status = 'offer'`, [uid, parseInt(req.body.id)]);
  if (!r.rowCount) throw err(400, "Ez a megbízás már nem elérhető.");
  return { bounties: await bountyView(c, pl), msg: "Elvállaltad! A harcok maguktól számolódnak." };
}); }));
router.post("/bounties/drop", handle((req, uid) => tx(uid, async (c, pl) => {
  await c.query(`DELETE FROM game_bounties WHERE id = $2 AND user_id = $1 AND status = 'accepted'`, [uid, parseInt(req.body.id)]);
  return { bounties: await bountyView(c, pl) };
})));
router.post("/bounties/claim", handle((req, uid) => { at(uid, "cehhaz"); return tx(uid, async (c, pl) => {
  const { rows: [b] } = await c.query(`SELECT * FROM game_bounties WHERE id = $2 AND user_id = $1 AND status = 'accepted' FOR UPDATE`, [uid, parseInt(req.body.id)]);
  if (!b) throw err(400, "Nincs ilyen megbízásod.");
  if (b.progress < b.need) throw err(400, `Még ${b.need - b.progress} hiányzik.`);
  await c.query(`UPDATE game_bounties SET status = 'done' WHERE id = $1`, [b.id]);
  await c.query(`UPDATE game_players SET coins = coins + $2, combat_xp = combat_xp + $3 WHERE user_id = $1`, [uid, b.reward, b.xp]);
  pl.coins += b.reward; pl.combat_xp += b.xp;
  return { bounties: await bountyView(c, pl), msg: `A Céhmester kifizet: +${moneyText(b.reward)}, +${b.xp} harci tapasztalat` };
}); }));

/* Készítés: start → (mini-játékok a böngészőben) → finish */
/* 12-06: segédmunka a mesternél (Ékszerész, Asztalos, Szabó) — a mester adja az anyagot, te dolgozol; tapasztalatot és egy kis bért kapsz,
   a kész áru a mester polcára kerül. Naponta legfeljebb APPR_DAILY munka (összesen). */
const APPR_STATIONS = new Set(["ekszeresz", "asztalos", "szabo", "kovacsmuhely", "bajitalbolt"]), APPR_DAILY = Infinity;   // 12-06 (i): nincs napi korlát (a mai számot csak kiírjuk)
/* 12-06 (h): műhelyenként külön számolja (pl.appr = { day, by: { szabo: n, … } }); station nélkül mindhárom */
const apprDone = (pl, day, st) => pl.appr?.day === day && pl.appr.by ? pl.appr.by[st] || 0 : 0;
const apprNext = (pl, day, st) => ({ day, by: { ...(pl.appr?.day === day && pl.appr.by ? pl.appr.by : {}), [st]: apprDone(pl, day, st) + 1 } });
async function apprLeft(c, pl, station) {
  const { rows: [d] } = await c.query(`SELECT current_date::text AS d`);
  if (!station) return Object.fromEntries([...APPR_STATIONS].map(st => [st, APPR_DAILY - apprDone(pl, d.d, st)]));
  return APPR_DAILY - apprDone(pl, d.d, station);
}
/* 12-06 (g): bedolgozás mini-játékkal (workshops.js) — Szabó: varróműhely-műszak, Ékszerész: precíz kőfoglalás, Asztalos: hátsó műhely.
   A tapasztalat a teljesítménytől függ (egy jó műszak ~2,5 kézi készítésnyi), a kész darabok fele a mester polcára kerül. */
const APPR_SHIFT = {
  szabo:     { dur: 90,  expect: 18, maxPer: 6 },   // 12-07: expect a valós átlaghoz igazítva (a bér a teljesítmény/expect arányából jön)    // ennyi darab egy jó műszakban; legalább ennyi mp kell egy darabhoz (gépenként)
  ekszeresz: { dur: 75,  expect: 10, maxPer: 5 },
  asztalos:  { dur: 100, expect: 5,  maxPer: 9 },
  kovacsmuhely: { dur: 90, expect: 7, maxPer: 5 },   // 12-06 (j): kohó → üllő → edzés
  bajitalbolt:  { dur: 90, expect: 8, maxPer: 4 },   // 12-06 (j): őrlés, szárítás, lepárlás, keverés a recept szerint
};
const apprShifts = new Map();   // uid → { token, station, start, products, level }
const APPR_ENERGY = SHIFT_ENERGY;   // 12-07: egy bedolgozós műszak energiába kerül (ugyanaz az energia, mint a tanyán)
/* 12-07: recept megtanulása a táskából (a lap elfogy) */
router.post("/recipe/learn", handle((req, uid) => tx(uid, async (c, pl) => {
  const item = String(req.body.item || ""), id = ITEMS[item]?.recipe;
  if (!id) throw err(400, "Ez nem recept.");
  if (knowsRecipe(pl.recipes, id)) throw err(400, "Ezt már ismered — a lapot eladhatod a műhely boltjában, vagy odaadhatod a Kérések falán.");
  await takeItem(c, uid, item, 1);
  const known = [...(pl.recipes || []), id];
  await c.query(`UPDATE game_players SET recipes = $2 WHERE user_id = $1`, [uid, known]); pl.recipes = known;
  const r = RECIPES[id], sk = skillOf(id);
  return { ...(await state(c, pl)), msg: `📜 Megtanultad: ${r.title || ITEMS[id].name}${lvl(pl, sk) < r.lvl ? ` — elkészíteni ${SKILLS[sk].name} ${r.lvl}. szinttől tudod` : ""}.` };
})));
/* 12-07: szakmavizsga — a vizsgadarabot a mesternek kell leadni; utána megy tovább a tapasztalat */
router.post("/exam", handle((req, uid) => {
  const skill = String(req.body.skill || ""), M = EXAM_MASTER[skill];
  if (!M) throw err(400, "Ismeretlen szakma.");
  if (at(uid).map !== M.map) throw err(409, `A vizsgát ${M.who} kell leadni, a műhelyében.`);
  return tx(uid, async (c, pl) => {
    const passed = pl.exams?.[skill] || [], G = nextExam(skill, passed);
    if (!G) throw err(400, "Ebből a szakmából már minden vizsgát letettél.");
    const L = lvl(pl, skill);
    if (L < G) throw err(400, `A következő vizsga ${G === 5 ? "az" : "a"} ${G}. szinten lesz — most ${L}. szintű vagy.`);
    const item = examItem(skill, G);
    if (Object.values((await byQOf(c, uid, [item]))[item] || {}).reduce((x, y) => x + y, 0) < 1) throw err(400, `A vizsgadarab: ${ITEMS[item].name} — készíts egyet, és hozd el!`);
    await takeItem(c, uid, item, 1);
    const exams = { ...(pl.exams || {}), [skill]: [...passed, G] }, caps = { ...(pl.xp_caps || {}) };
    const cap = xpCapFor(skill, exams[skill]); if (cap == null) delete caps[skill]; else caps[skill] = cap;
    await c.query(`UPDATE game_players SET exams = $2, xp_caps = $3 WHERE user_id = $1`, [uid, exams, caps]); pl.exams = exams; pl.xp_caps = caps;
    const nx = nextExam(skill, exams[skill]);
    return { ...(await state(c, pl)), msg: `🎓 Sikeres vizsga! ${SKILLS[skill].name}: ${G === 5 ? "az" : "a"} ${G}. szintű mestervizsga megvan — újra gyűlik a tapasztalat.${nx ? ` A következő vizsga ${nx === 5 ? "az" : "a"} ${nx}. szinten: ${ITEMS[examItem(skill, nx)].name}.` : " Ez volt az utolsó vizsga."}` };
  });
}));
/* 12-06 (g): saját műhelysarok bérlése (napidíj a szakma szintjével nő, 25–60 bronz) */
router.post("/workshop/rent", handle((req, uid) => {
  const station = String(req.body.station || "");
  if (!WORKSHOP_STATIONS.includes(station)) throw err(400, "Itt nem lehet műhelysarkot bérelni.");
  atStation(uid, station);
  const days = [1, 3, 7].includes(+req.body.days) ? +req.body.days : 1;
  return tx(uid, async (c, pl) => {
    const skill = Object.keys(SKILLS).find(k => SKILLS[k].station === station), cost = workshopFee(lvl(pl, skill)) * days;
    if (pl.coins < cost) throw err(400, `A bérleti díj ${moneyText(cost)} — ennyi nincs nálad.`);
    const ws = { ...(pl.workshops || {}) }, from = workshopActive(ws, station) ? +new Date(ws[station]) : Date.now();
    ws[station] = new Date(from + days * 86400e3).toISOString();
    await c.query(`UPDATE game_players SET coins = coins - $2, workshops = $3 WHERE user_id = $1`, [uid, cost, ws]);
    pl.coins -= cost; pl.workshops = ws;
    return { ...(await state(c, pl)), msg: `🔧 A saját műhelysarkod ${days} nappal tovább a tiéd (${moneyText(cost)}): +${WORKSHOP_FX.pts} pont minden mini-játékra, a kicsi segéd gyorsabb és kevesebb anyagot használ.` };
  });
}));
router.post("/appr/start", handle((req, uid) => {
  const station = String(req.body.station || ""), cfg = APPR_SHIFT[station];
  if (!cfg) throw err(400, "Itt nem lehet bedolgozni.");
  if (at(uid).map !== stationMap(station, uid)) throw err(409, "A mester műhelyében lehet bedolgozni.");   /* a kazamatai tábortűznél nem */
  return tx(uid, async (c, pl) => {
    const { rows: [dd] } = await c.query(`SELECT current_date::text AS d`);
    const today = apprDone(pl, dd.d, station) + 1;   // 12-06 (i): hányadik mai műszak itt (nincs korlát)
    const e = energyNow(pl);
    if (e.now < APPR_ENERGY) throw err(400, `Egy bedolgozós műszak ⚡ ${APPR_ENERGY} energiába kerül — most ${e.now}/${e.max} van. Percenként 2 pont visszajön, vagy igyál Energiaitalt / Gazdaerő-főzetet.`);
    await setEnergy(c, pl, e.now - APPR_ENERGY);
    const skill = Object.keys(SKILLS).find(k => SKILLS[k].station === station), L = lvl(pl, skill);
    const ids = Object.keys(RECIPES).filter(id => RECIPES[id].station === station && RECIPES[id].lvl <= L).sort((a, b) => RECIPES[b].lvl - RECIPES[a].lvl).slice(0, 4);
    if (!ids.length) throw err(400, "Még semmit nem tudsz itt elkészíteni.");
    const token = crypto.randomBytes(12).toString("hex");
    apprShifts.set(uid, { token, station, start: Date.now(), products: ids, level: L });
    return { token, duration: cfg.dur, level: L, products: ids, recipeLvl: Object.fromEntries(ids.map(id => [id, RECIPES[id].lvl])), stages: Object.fromEntries(ids.map(id => [id, RECIPES[id].stages])), today, energy: { now: e.now - APPR_ENERGY, max: e.max, cost: APPR_ENERGY } };
  });
}));
router.post("/appr/finish", handle((req, uid) => {
  const sh = apprShifts.get(uid);
  if (!sh || sh.token !== req.body.token) throw err(400, "Ez a műszak már lezárult.");
  apprShifts.delete(uid);
  const cfg = APPR_SHIFT[sh.station];
  if (Date.now() - sh.start < (cfg.dur - 4) * 1000) throw err(400, "A műszak túl hamar véget ért.");
  if (at(uid).map !== stationMap(sh.station, uid)) throw err(409, "A mester műhelyében lehet bedolgozni.");
  const slots = sh.station === "szabo" ? Math.min(4, 2 + Math.floor(sh.level / 4)) : 1;
  const cap = Math.ceil(cfg.dur / cfg.maxPer * slots) + 1;
  const made = (Array.isArray(req.body.made) ? req.body.made : []).slice(0, cap)
    .map(m => ({ item: String(m?.item || ""), q: Math.max(1, Math.min(3, parseInt(m?.q) || 1)) })).filter(m => sh.products.includes(m.item));
  return tx(uid, async (c, pl) => {
    const skill = Object.keys(SKILLS).find(k => SKILLS[k].station === sh.station), col = XPCOL[skill], L = lvl(pl, skill), lb = lifeBonus(pl);
    const avgXp = made.length ? made.reduce((a, m) => a + RECIPES[m.item].xp, 0) / made.length : 0;
    const perf = Math.min(1.3, made.reduce((a, m) => a + m.q, 0) / (2 * cfg.expect));
    const fall = made.length ? made.reduce((a, m) => a + xpFalloff(L, RECIPES[m.item].lvl), 0) / made.length : 1;
    const xp = made.length ? Math.max(1, Math.round(avgXp * 2.5 * perf * fall * (1 + lb.xp / 100))) : 1;
    const served = Math.max(0, Math.min(made.length, parseInt(req.body.served) || 0));
    // 12-07: a bér a közös alapértékből: egy jó műszak az óránkénti alapérték hatoda (óránként ~6 műszakra van energia), a teljesítménnyel arányosan (legfeljebb 130%)
    const pay = made.length ? Math.max(1, Math.round(INCOME_BASE(L) / 6 * perf)) : 0;
    const { rows: [d] } = await c.query(`SELECT current_date::text AS d`);
    const appr = apprNext(pl, d.d, sh.station);
    // 12-06 (i): összesítő a Top 10 „Legtöbbet bedolgozó” listájához (műhelyenként műszak és elkészült darab)
    const stats = { ...(pl.appr_stats || {}) }, cur = stats[sh.station] || { shifts: 0, items: 0 };
    stats[sh.station] = { shifts: cur.shifts + 1, items: cur.items + made.length };
    await c.query(`UPDATE game_players SET ${col} = ${col} + $2, coins = coins + $3, appr = $4, appr_stats = $5 WHERE user_id = $1`, [uid, xp, pay, appr, stats]);
    pl[col] += xp; pl.coins += pay; pl.appr = appr; pl.appr_stats = stats;
    const shelf = made.filter((_, i) => i % 2 === 1);   // a kész darabok fele (minden második) a mester polcára
    if (shelf.length) { await npcDaily(c); for (const m of shelf) await stockAdd(c, sh.station, m.item, RECIPES[m.item].out || 1, m.q); }
    if (made.length) { await goal(c, pl, "appr", 1); await goal(c, pl, "craft", made.length); }
    return { ...(await state(c, pl)), result: { made, shelf, xp, pay, payText: moneyText(pay), today: appr.by[sh.station], total: stats[sh.station].shifts, fall: fall < 1 ? Math.round(fall * 100) : null } };
  });
}));
router.post("/craft/start", handle((req, uid) => {
  const id = req.body.recipe, r = RECIPES[id];
  if (!r) throw err(400, "Ismeretlen recept.");
  atStation(uid, r.station);
  const appr = !!req.body.appr;
  if (appr && !APPR_STATIONS.has(r.station)) throw err(400, "Itt nem lehet segédként dolgozni.");
  return tx(uid, async (c, pl) => {
    if (lvl(pl, skillOf(id)) < r.lvl) throw err(400, `Ehhez ${r.lvl}. szint kell.`);
    if (appr) {
      if (await apprLeft(c, pl, r.station) <= 0) throw err(400, `Mára elég volt a segédmunkából (naponta ${APPR_DAILY}). Holnap újra várnak!`);
      for (const [t, v] of crafts) if (v.uid === uid || Date.now() - v.start > 15 * 60e3) crafts.delete(t);
      const token = crypto.randomBytes(12).toString("hex");
      crafts.set(token, { uid, recipe: id, start: Date.now(), appr: true });
      return { token, stages: r.stages, appr: true };
    }
    if (!knowsRecipe(pl.recipes, id)) throw err(400, "Ezt a receptet még nem ismered. Az egyszerűeket a műhely boltjában veheted meg, a jobbakat a kazamatában találhatod.");
    // 12-06: melyik csillagú alapanyagból (alapból a legjobból, amiből mind megvan)
    // 12-06 (c): célcsillag — a gyengébb csillagú alapanyagból többet kell betenni
    const bq = await byQOf(c, uid, Object.keys(r.in));
    const best = maxTargetQ(id, it => bq[it] || {});
    if (!best) { const miss = Object.entries(r.in).find(([it, n]) => Object.values(bq[it] || {}).reduce((a, b) => a + b, 0) < n); throw err(400, `Nincs elég: ${ITEMS[miss?.[0]]?.name || "alapanyag"}`); }
    const want = parseInt(req.body.minq), minq = want >= 1 && want <= 3 ? want : best;
    if (minq > best) throw err(400, `${"★".repeat(minq)} minőséghez nincs elég alapanyag — legfeljebb ${"★".repeat(best)} megy (a gyengébb csillagúból háromszor annyi kell).`);
    for (const [t, v] of crafts) if (v.uid === uid || Date.now() - v.start > 15 * 60e3) crafts.delete(t);
    const token = crypto.randomBytes(12).toString("hex");
    crafts.set(token, { uid, recipe: id, start: Date.now(), minq });
    return { token, stages: r.stages, minq };
  });
}));

router.post("/craft/finish", handle((req, uid) => {
  const job = crafts.get(String(req.body.token || ""));
  if (!job || job.uid !== uid) throw err(400, "Ez a munka már lezárult.");
  crafts.delete(req.body.token);
  const r = RECIPES[job.recipe];
  atStation(uid, r.station);
  const scores = (Array.isArray(req.body.scores) ? req.body.scores : []).slice(0, r.stages.length).map(v => Math.max(0, Math.min(100, Number(v) || 0)));
  if (scores.length !== r.stages.length) throw err(400, "Hiányos eredmény.");
  if (Date.now() - job.start < r.stages.length * 2500) throw err(400, "Túl gyors volt, próbáld újra.");
  if (job.appr) return tx(uid, async (c, pl) => {   // 12-06: segédmunka — a mester anyagából, a mester polcára
    const lb = lifeBonus(pl), tf = STATION_TOOL[r.station] ? toolFx(pl, STATION_TOOL[r.station]) : null, bonus = lb.pts + (tf?.pts || 0) + (workshopActive(pl.workshops, r.station) ? WORKSHOP_FX.pts : 0);
    const q = Math.min(3, qualityOf(bonus ? scores.map(v => Math.min(100, v + bonus)) : scores));
    const skill = skillOf(job.recipe), col = XPCOL[skill], fall = xpFalloff(lvl(pl, skill), r.lvl);
    const xp = q ? Math.max(1, Math.round(r.xp * 0.6 * (1 + lb.xp / 100) * fall)) : 1;
    const pay = q ? Math.max(1, Math.round(ITEMS[job.recipe].value * r.out * 0.1)) : 0;
    const { rows: [d] } = await c.query(`SELECT current_date::text AS d`);
    const appr = apprNext(pl, d.d, r.station);
    await c.query(`UPDATE game_players SET ${col} = ${col} + $2, coins = coins + $3, appr = $4 WHERE user_id = $1`, [uid, xp, pay, appr]);
    pl[col] += xp; pl.coins += pay; pl.appr = appr;
    if (q) { await npcDaily(c); await stockAdd(c, r.station, job.recipe, r.out, q); await goal(c, pl, "appr", 1); await goal(c, pl, "craft", 1); }
    const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    return { ...(await state(c, pl)), result: { item: job.recipe, q, qty: q ? r.out : 0, xp, avg, appr: true, pay, left: APPR_DAILY - appr.by[r.station], fall: fall < 1 ? Math.round(fall * 100) : null } };
  });
  return tx(uid, async (c, pl) => {
    // 12-06: szakmai szett + étel + a munkahelyhez illő felszerelt eszköz (kalapács, üst, kés, fűrész, csipesz) pontot ad minden mini-játékra
    const lb = lifeBonus(pl), tf = STATION_TOOL[r.station] ? toolFx(pl, STATION_TOOL[r.station]) : null, bonus = lb.pts + (tf?.pts || 0) + (workshopActive(pl.workshops, r.station) ? WORKSHOP_FX.pts : 0);
    const raw = qualityOf(bonus ? scores.map(v => Math.min(100, v + bonus)) : scores);
    const cap = await takeInputsStar(c, uid, r, job.minq || 1);
    const skill = skillOf(job.recipe), col = XPCOL[skill];
    let q = Math.min(raw, cap), isLucky = false;
    // 12-06: magas szinten 1% eséllyel egy csillaggal jobb sikerül (★★★ fölé is: ★★★+1)
    const lc = lucky(pl) ? LUCK.craftChance : lvl(pl, skill) >= LUCKY_LVL ? LUCKY_CHANCE : 0;
    if (q && Math.random() < lc) { q = Math.min(4, q + 1); isLucky = true; }
    const fed = pl.fed_until && new Date(pl.fed_until) > new Date();
    const fall = xpFalloff(lvl(pl, skill), r.lvl);   // 12-06: a túl könnyű recept kevesebb tapasztalatot ad
    const xp = q ? Math.max(1, Math.round(r.xp * (0.7 + 0.2 * Math.min(3, q)) * (fed ? 1.2 : 1) * (1 + lb.xp / 100) * fall)) : 1;
    const wear = tf ? await addWear(c, uid, tf.item, tf.q, 1) : null;
    const avgNow = scores.reduce((a, b) => a + b, 0) / scores.length;
    const prev = pl.skill_avg?.[skill];
    const ema = Math.round(prev == null ? avgNow : prev * 0.7 + avgNow * 0.3);   // a segéd ügyességéhez
    await c.query(`UPDATE game_players SET ${col} = ${col} + $2, skill_avg = skill_avg || jsonb_build_object($3::text, $4::int) WHERE user_id = $1`, [uid, xp, skill, ema]);
    pl[col] += xp; pl.skill_avg = { ...(pl.skill_avg || {}), [skill]: ema };
    if (q) { await addItem(c, uid, job.recipe, q, r.out); await goal(c, pl, "craft", 1); }
    const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    return { ...(await state(c, pl)), result: { item: job.recipe, q, qty: q ? r.out : 0, xp, avg, cap, capped: raw > cap && !isLucky, lucky: isLucky, fall: fall < 1 ? Math.round(fall * 100) : null,
      tool: tf ? { item: tf.item, pts: tf.pts, broke: !!wear?.broke, left: wear?.left } : null, bonus } };
  });
}));

/* Céhes megbízások: felvétel és leadás (a Céhházban) */
router.post("/orders/accept", handle((req, uid) => {
  at(uid, "cehhaz");
  return tx(uid, async (c, pl) => {
    const { rows: [{ n }] } = await c.query(`SELECT count(*)::int n FROM game_orders WHERE user_id = $1 AND status = 'accepted'`, [uid]);
    if (n >= MAX_ACCEPTED) throw err(400, `Egyszerre legfeljebb ${MAX_ACCEPTED} megbízásod lehet.`);
    const r = await c.query(`UPDATE game_orders SET status = 'accepted', expires_at = now() + interval '48 hours'
                             WHERE id = $2 AND user_id = $1 AND status = 'offer' AND expires_at > now()`, [uid, parseInt(req.body.id)]);
    if (!r.rowCount) throw err(400, "Ez a megbízás már nem elérhető.");
    return state(c, pl);
  });
}));

router.post("/orders/drop", handle((req, uid) => tx(uid, async (c, pl) => {
  await c.query(`DELETE FROM game_orders WHERE id = $2 AND user_id = $1 AND status = 'accepted'`, [uid, parseInt(req.body.id)]);
  return state(c, pl);
})));

router.post("/orders/deliver", handle((req, uid) => {
  at(uid, "cehhaz");
  return tx(uid, async (c, pl) => {
    const { rows: [o] } = await c.query(`SELECT * FROM game_orders WHERE id = $2 AND user_id = $1 AND status = 'accepted' FOR UPDATE`, [uid, parseInt(req.body.id)]);
    if (!o) throw err(400, "Nincs ilyen felvett megbízás.");
    await takeItem(c, uid, o.item, o.qty, o.min_q);
    const col = XPCOL[skillOf(o.item)];
    await c.query(`UPDATE game_players SET coins = coins + $2, ${col} = ${col} + $3 WHERE user_id = $1`, [uid, o.reward, o.xp]);
    await c.query(`UPDATE game_orders SET status = 'done', done_at = now() WHERE id = $1`, [o.id]);
    pl.coins += o.reward; pl[col] += o.xp;
    return { ...(await state(c, pl)), msg: `${GIVERS[o.giver]?.name || "A megbízó"} hálás! +${moneyText(o.reward)}, +${o.xp} XP` };
  });
}));

/* ── Karakterkészítő, Borbély ── */
const LOOK_PRICE = 25;
const validCombo = (r, c, g) => RACES[r] && CLASSES[c] && GENDERS[g];

// választható portrék egy kombinációhoz (+ a saját fotóból készültek), és hogy mennyi készült el összesen
router.get("/avatar/options", handle(async (req, uid) => {
  const { race, class: cls, gender } = req.query;
  if (!validCombo(race, cls, gender)) throw err(400, "Érvénytelen választás.");
  const { rows } = await pool.query(
    `SELECT id, file, variant, kind FROM game_art WHERE status = 'done' AND (
       (kind = 'avatar' AND race = $1 AND class = $2 AND gender = $3) OR (kind = 'custom' AND owner_user_id = $4))
     ORDER BY kind DESC, variant, id`, [race, cls, gender, uid]);
  const { rows: [st] } = await pool.query(
    `SELECT count(*) FILTER (WHERE status = 'done')::int done, count(*)::int total FROM game_art WHERE kind = 'avatar' AND race = $1 AND class = $2 AND gender = $3`,
    [race, cls, gender]);
  return { options: rows, done: st.done, total: st.total };
}));

router.post("/avatar/choose", handle(async (req, uid) => {
  const artId = parseInt(req.body.art_id);
  const { rows: [art] } = await pool.query(`SELECT * FROM game_art WHERE id = $1 AND status = 'done'`, [artId]);
  if (!art) throw err(400, "Ez a kép nem választható.");
  let race = art.race, cls = art.class, gender = art.gender;
  if (art.kind === "custom") {
    if (art.owner_user_id !== uid) throw err(403, "Ez nem a te képed.");
  } else if (art.kind !== "avatar") throw err(400, "Ez a kép nem választható.");
  return tx(uid, async (c, pl) => {
    const first = !pl.avatar_art_id;
    if (!first) {
      at(uid, "borbely");
      if (pl.coins < LOOK_PRICE) throw err(400, `A megjelenés váltása ${moneyText(LOOK_PRICE)}.`);
    }
    // ha a játékos már maga alakította a figuráját, az marad; különben a portréhoz illő alap
    const sprite = pl.sprite_opts ? pl.sprite_file : await makeSprite(gender, cls, art.attrs, race);
    await c.query(`UPDATE game_players SET race = $2, class = $3, gender = $4, avatar_art_id = $5, sprite_file = $6,
                   coins = coins - $7, looks_changed = looks_changed + $8 WHERE user_id = $1`,
      [uid, race, cls, gender, art.id, sprite, first ? 0 : LOOK_PRICE, first ? 0 : 1]);
    await c.query(`INSERT INTO avatar_history (user_id, art_id, race, class, gender) VALUES ($1, $2, $3, $4, $5)`, [uid, art.id, race, cls, gender]);
    Object.assign(pl, { race, class: cls, gender, avatar_art_id: art.id, sprite_file: sprite, coins: pl.coins - (first ? 0 : LOOK_PRICE) });
    setLook(uid, sprite);
    // első karakter: a honlapi profilképből automatikusan készül egy saját portré is (választható lesz a Borbélynál)
    if (first) queueSiteAvatar(uid, race, cls, gender, 1).catch(() => {});
    return { ...(await state(c, pl)), msg: first ? "Üdv Towniában! A profilképedből is készül egy saját portré — ha kész, a Borbélynál választhatod." : "Új külső, új élet!" };
  });
}));

/* Pixelfigura alakítása: az első alkalom ingyenes (bárhol), utána a Borbélynál 10 bronz */
const PIXEL_PRICE = 10;
router.post("/avatar/pixel", handle(async (req, uid) => {
  const opts = cleanPixelOpts(req.body.opts || {});
  if (!opts) throw err(400, "Érvénytelen figura-beállítás.");
  return tx(uid, async (c, pl) => {
    if (!pl.avatar_art_id) throw err(400, "Előbb válassz karaktert.");
    const first = !pl.sprite_opts;
    if (!first) {
      at(uid, "borbely");
      if (pl.coins < PIXEL_PRICE) throw err(400, `A figura alakítása ${moneyText(PIXEL_PRICE)}.`);
    }
    const made = await makeSpriteFromOpts(opts);    // csak az ellenőrzések után készül fájl
    await c.query(`UPDATE game_players SET sprite_opts = $2, sprite_file = $3, coins = coins - $4 WHERE user_id = $1`, [uid, made.opts, made.url, first ? 0 : PIXEL_PRICE]);
    Object.assign(pl, { sprite_opts: made.opts, sprite_file: made.url, coins: pl.coins - (first ? 0 : PIXEL_PRICE) });
    setLook(uid, made.url);
    return { ...(await state(c, pl)), msg: "Kész az új figurád!" };
  });
}));

// saját fotó → avatar (a képkészítő gépen, amikor be van kapcsolva); Ascyra értesítést kap
/* Saját avatar a honlapi profilképből (12-05: fotófeltöltés megszűnt). A képkészítő a profilképről leolvassa a külső
   jegyeket (haj, szem, szemüveg…), és a katalógussal azonos beállítással rajzol egy derékig érő portrét a választott fajjal/kaszttal. */
async function siteAvatarFile(uid) {
  const { rows: [u] } = await pool.query(`SELECT avatar FROM users WHERE id = $1`, [uid]);
  let url = String(u?.avatar || "");
  if (!url) return null;
  if (url.startsWith("/uploads/") && !url.includes("..")) url = `http://127.0.0.1:${process.env.PORT || 3000}${url}`;
  else if (!/^https:\/\/[a-z.]*padlizsanfansub\.hu\//.test(url)) return null;   // csak a saját oldalunkról
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!r?.ok) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  let jpg;
  try { jpg = await sharp(buf, { limitInputPixels: 50e6 }).rotate().flatten({ background: "#ffffff" }).resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 92 }).toBuffer(); }
  catch { return null; }
  const photo = `/srv/padli-avatar/uploads/${uid}-${Date.now()}.jpg`;
  fs.writeFileSync(photo, jpg, { mode: 0o600 });
  return photo;
}
export async function queueSiteAvatar(uid, race, cls, gender, variants = 2, note = "") {
  const { rows: [{ n }] } = await pool.query(`SELECT count(*)::int n FROM avatar_requests WHERE user_id = $1 AND status = 'pending'`, [uid]);
  if (n) throw err(400, "Már készül egy saját avatarod. Ha elkészült, kérhetsz újat.");
  const photo = await siteAvatarFile(uid);
  if (!photo) throw err(400, "Nincs profilképed a honlapon (vagy nem olvasható). Állíts be egyet a profilodban, és utána kérd újra!");
  const { rows: [r] } = await pool.query(`INSERT INTO avatar_requests (user_id, photo, race, class, gender, note) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [uid, photo, race, cls, gender, note]);
  const prompt = [GENDERS[gender].tag, RACES[race].tag, CLASSES[cls].tag, "anime style portrait", BG].join(", ");
  for (let i = 0; i < variants; i++) await pool.query(`INSERT INTO game_art (kind, race, class, gender, prompt, negative, seed, init_image, owner_user_id, request_id, priority, attrs)
    VALUES ('custom',$1,$2,$3,$4,$5,-1,$6,$7,$8,5,'{}')`, [race, cls, gender, prompt, ART_NEG, photo, uid, r.id]);
  console.log(`[avatar] saját avatar a profilképből #${r.id}: user ${uid}`);
  const { rows: [u] } = await pool.query(`SELECT username FROM users WHERE id = $1`, [uid]);
  await pool.query(`INSERT INTO notifications (user_id, type, message, link) VALUES (5, 'avatar_request', $1, '/jatek.html')`,
    [`Saját avatar készül ${u?.username || uid} profilképéből (${RACES[race].name}, ${CLASSES[cls].name}, ${GENDERS[gender].name}). Ha a képkészítő gép ki van kapcsolva, kapcsold be!`]).catch(() => {});
  return r.id;
}
router.get("/avatar/site", handle(async (req, uid) => {
  const { rows: [u] } = await pool.query(`SELECT avatar FROM users WHERE id = $1`, [uid]);
  return { avatar: u?.avatar || null };
}));
router.post("/avatar/request", handle(async (req, uid) => {
  at(uid, "borbely");
  const { race, class: cls, gender } = req.body;
  if (!validCombo(race, cls, gender)) throw err(400, "Válassz fajt, kasztot és nemet.");
  await queueSiteAvatar(uid, race, cls, gender, 3, String(req.body.note || "").slice(0, 200));
  return tx(uid, async (c, pl) => ({ ...(await state(c, pl)), msg: "Készül a saját avatarod a profilképedből! Ha elkészült, értesítünk, és itt választhatsz közülük." }));
}));

/* ── Evés: jóllakottan +20% tapasztalat (az étel értékétől függő ideig, legfeljebb 3 óra) ── */
/* Térkép: a bejárt mezők (bitkészlet helyszínenként), hogy a térkép és a kazamata emléke frissítés után is megmaradjon */
const exploreMap = id => { const m = MAPS[String(id)]; return m && (m.kind === "town" || m.kind === "dungeon") ? m : null; };
router.get("/explore", handle(async (req, uid) => {
  const m = exploreMap(req.query.map); if (!m) throw err(400, "Ismeretlen helyszín.");
  const { rows: [r] } = await pool.query(`SELECT bits FROM game_explore WHERE user_id = $1 AND map = $2`, [uid, req.query.map]);
  return { bits: r ? r.bits.toString("base64") : null };
}));
router.get("/explore/all", handle(async (req, uid) => {
  const { rows } = await pool.query(`SELECT map, bits FROM game_explore WHERE user_id = $1`, [uid]);
  return { maps: Object.fromEntries(rows.map(r => [r.map, r.bits.toString("base64")])) };
}));
router.post("/explore", handle(async (req, uid) => {
  const id = String(req.body.map || ""), m = exploreMap(id); if (!m) throw err(400, "Ismeretlen helyszín.");
  const len = Math.ceil(m.w * m.h / 8), add = Buffer.from(String(req.body.bits || ""), "base64");
  if (add.length !== len) throw err(400, "Hibás térképadat.");
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const { rows: [r] } = await c.query(`SELECT bits FROM game_explore WHERE user_id = $1 AND map = $2 FOR UPDATE`, [uid, id]);
    if (r && r.bits.length === len) for (let i = 0; i < len; i++) add[i] |= r.bits[i];   // csak bővülhet
    await c.query(`INSERT INTO game_explore (user_id, map, bits) VALUES ($1, $2, $3)
                   ON CONFLICT (user_id, map) DO UPDATE SET bits = EXCLUDED.bits, updated_at = now()`, [uid, id, add]);
    await c.query("COMMIT");
  } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
  return { ok: true };
}));
/* Visszatérés-tekercs: megíratás a Könyvtárosnál, használat a kazamatában */
router.post("/scroll/make", handle((req, uid) => {
  at(uid, "konyvtar");
  const n = Math.max(1, Math.min(10, parseInt(req.body.n) || 1));
  return tx(uid, async (c, pl) => {
    if (pl.coins < SCROLL_RECIPE.fee * n) throw err(400, `A Könyvtáros díja ${moneyText(SCROLL_RECIPE.fee * n)}.`);
    for (const [it, k] of Object.entries(SCROLL_RECIPE.in)) await takeItem(c, uid, it, k * n);
    await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, SCROLL_RECIPE.fee * n]);
    pl.coins -= SCROLL_RECIPE.fee * n;
    await addItem(c, uid, SCROLL_RECIPE.item, 0, n);
    return { ...(await state(c, pl)), msg: `📜 A Könyvtáros megírta: ${n} Visszatérés-tekercs.` };
  });
}));
router.post("/recall", handle(async (req, uid) => {
  const w = wherePlayer(uid);
  if (!w) throw err(409, "Előbb lépj be a városba.");
  if (!w.map.startsWith("melyseg")) throw err(400, "A tekercs csak a kazamatában működik.");
  if (playerObj(uid)?.inBattle) throw err(400, "Harc közben nem tudod elolvasni a tekercset!");
  const r = await tx(uid, async (c, pl) => { await takeItem(c, uid, "visszateres", 1); return state(c, pl); });
  if (!(await teleport(uid, "town", 43, 5, "down"))) {   // közben harcba keveredett: visszakapja
    await tx(uid, c => addItem(c, uid, "visszateres", 0, 1));
    throw err(400, "Harc közben nem tudod elolvasni a tekercset!");
  }
  return { ...r, msg: "📜 A tekercs fénybe borul… és már a Mélykazamata bejárata előtt állsz." };
}));
router.post("/eat", handle((req, uid) => {
  const item = String(req.body.item || ""), it = ITEMS[item];
  if (!it?.food) throw err(400, "Ez nem étel.");
  return tx(uid, async (c, pl) => {
    const { rows: [r] } = await c.query(`SELECT q FROM game_items WHERE user_id = $1 AND item = $2 AND qty > 0 ORDER BY q DESC LIMIT 1`, [uid, item]);
    if (!r) throw err(400, "Nincs nálad ilyen.");
    await takeItem(c, uid, item, 1, r.q);
    const mins = Math.round(it.food * (1 + 0.25 * Math.max(0, r.q - 1)));
    const { rows: [u] } = await c.query(`UPDATE game_players SET fed_until = LEAST(GREATEST(COALESCE(fed_until, now()), now()) + make_interval(mins => $2), now() + interval '3 hours')
                                          WHERE user_id = $1 RETURNING fed_until`, [uid, mins]);
    pl.fed_until = u.fed_until;
    await goal(c, pl, "eat", 1);
    const bi = BATTLE_ITEMS[item]; let extra = "";
    if (bi?.heal && !playerObj(uid)?.inBattle) {
      const v = vitals(pl), h = Math.min(v.maxhp - v.hp, healOf(item, r.q));
      if (h > 0) { await c.query(`UPDATE game_players SET hp = $2, mp = $3, hp_at = now() WHERE user_id = $1`, [uid, v.hp + h, v.mp]); pl.hp = v.hp + h; pl.mp = v.mp; pl.hp_at = new Date(); extra = ` ❤️ +${h} életerő.`; }
    }
    // 12-06: a tálak és lakomák egyórás erősítést adnak (harci vagy szakmai; az újabb felülírja az azonos fajtát)
    const bf = buffOf(item, r.q);
    if (bf) {
      const until = new Date(Date.now() + BUFF_MINUTES * 60e3);
      const val = { until, pct: bf.pct, ...(bf.kind === "life" ? { pts: bf.pts } : {}), ...(bf.mpRegen ? { mpRegen: bf.mpRegen } : {}), ...(bf.eregen ? { eregen: bf.eregen } : {}), item, q: r.q };
      const { rows: [u2] } = await c.query(`UPDATE game_players SET buffs = COALESCE(buffs, '{}'::jsonb) || jsonb_build_object($2::text, $3::jsonb) WHERE user_id = $1 RETURNING buffs`, [uid, bf.kind, JSON.stringify(val)]);
      pl.buffs = u2.buffs;
      extra += bf.kind === "combat" ? ` ⚔️ Egy óráig +${bf.pct}% támadás és védelem${bf.mpRegen ? `, és ${bf.mpRegen}%-kal gyorsabban töltődő mana` : ""}!`
        : ` 🎓 Egy óráig +${bf.pct}% szakmai tapasztalat${bf.pts ? `, minden mini-játékra +${bf.pts} pont` : ""}${bf.eregen ? `, és ${bf.eregen}%-kal gyorsabban töltődő energia` : ""}!`;
    }
    // 12-06 (b): az alap ételek kicsike, félórás bónusza (kis falat)
    const sn = snackOf(item, r.q);
    if (sn) {
      const val = { until: new Date(Date.now() + SNACK_MINUTES * 60e3), eff: sn, item, q: r.q };
      const { rows: [u3] } = await c.query(`UPDATE game_players SET buffs = COALESCE(buffs, '{}'::jsonb) || jsonb_build_object('snack', $2::jsonb) WHERE user_id = $1 RETURNING buffs`, [uid, JSON.stringify(val)]);
      pl.buffs = u3.buffs;
      extra += ` 🍽️ Fél óráig: ${Object.entries(sn).map(([k, v]) => SNACK_TEXT[k](v)).join(", ")}.`;
    }
    return { ...(await state(c, pl)), msg: `Finom volt! Jóllakottan +20% tapasztalatot kapsz.${extra}` };
  });
}));

/* ── Saját ház: bútorok ── */
async function loadHome(mapId) {
  const owner = parseInt(String(mapId).split(":")[1]);
  const { rows } = await pool.query(`SELECT item, x, y FROM game_home_items WHERE user_id = $1`, [owner]);
  const set = new Set();
  for (const r of rows) { const f = FURNITURE[r.item]; if (!f || f.walk) continue; for (let dy = 0; dy < f.s[3] / 16; dy++) for (let dx = 0; dx < f.s[2] / 16; dx++) set.add(`${r.x + dx},${r.y + dy}`); }
  extraBlocked.set(mapId, set);
}
roomHooks.onEnter = async (mapId, uid) => {
  if (mapId.startsWith("home:")) await loadHome(mapId);
  if (uid) pool.query(`INSERT INTO game_discover (user_id, kind, key) VALUES ($1, 'place', $2) ON CONFLICT DO NOTHING`, [uid, String(mapId).split(":")[0]]).catch(() => {});   // Napló: itt már járt
};

router.post("/home/place", handle(async (req, uid) => {
  const item = String(req.body.item || ""), f = FURNITURE[item], x = parseInt(req.body.x), y = parseInt(req.body.y);
  const w = at(uid, `home:${uid}`), M = MAPS.home;
  if (!f) throw err(400, "Ezt nem lehet lerakni.");
  const tw = f.s[2] / 16, th = f.s[3] / 16;
  const out = await tx(uid, async (c, pl) => {
    const { rows } = await c.query(`SELECT item, x, y FROM game_home_items WHERE user_id = $1`, [uid]);
    const taken = new Set();
    for (const r of rows) { const g = FURNITURE[r.item]; if (!g) continue; for (let dy = 0; dy < g.s[3] / 16; dy++) for (let dx = 0; dx < g.s[2] / 16; dx++) taken.add(`${r.x + dx},${r.y + dy}`); }
    for (let dy = 0; dy < th; dy++) for (let dx = 0; dx < tw; dx++) {
      const X = x + dx, Y = y + dy;
      if (M.blocked(X, Y) || M.portal(X, Y) || taken.has(`${X},${Y}`)) throw err(400, "Ide nem fér.");
      if ((X === M.spawn[0] && Y === M.spawn[1]) || M.spots.some(s => s.x === X && s.y === Y)) throw err(400, "Ezt a helyet hagyd szabadon.");
      if (!f.walk && X === w.x && Y === w.y) throw err(400, "Ott állsz.");
    }
    await takeItem(c, uid, item, 1);
    await c.query(`INSERT INTO game_home_items (user_id, item, x, y) VALUES ($1, $2, $3, $4)`, [uid, item, x, y]);
    return state(c, pl);
  });
  await loadHome(`home:${uid}`);   // a véglegesítés után: másik kapcsolat olvassa
  return out;
}));
router.post("/home/remove", handle(async (req, uid) => {
  at(uid, `home:${uid}`);
  const out = await tx(uid, async (c, pl) => {
    const { rows: [r] } = await c.query(`DELETE FROM game_home_items WHERE id = $2 AND user_id = $1 RETURNING item`, [uid, parseInt(req.body.id)]);
    if (!r) throw err(400, "Nincs ilyen bútor.");
    await addItem(c, uid, r.item, 1, 1);
    return state(c, pl);
  });
  await loadHome(`home:${uid}`);
  return out;
}));

/* ── Bérelt bolt: vevők szimulációja ──
   Az utolsó számolás óta eltelt időre (legfeljebb 12 óra, és csak amíg a bérlet tart) véletlenszerűen érkeznek vevők;
   óránként 2 + min(40, 0,8 × darabszám + 3 × féleség) — minél nagyobb és változatosabb a készlet, annál többen jönnek.
   A vevő vagy a kirakott áruból választ, vagy valamit a bolt típusának kínálatából; ha nincs, vagy drága, kimegy. */
const VISITORS = ["Villager", "Villager2", "Villager3", "Villager4", "Villager5", "Woman", "Boy", "OldWoman", "OldMan2", "Monk", "Noble", "Princess"];
const SHOP_CATALOG = Object.fromEntries(Object.entries(SHOP_TYPES).map(([k, t]) => [k, Object.keys(RECIPES).filter(id => skillOf(id) === t.skill && !["vasrud", "rezrud", "deszka", "szaritott_kamilla", "szaritott_csalan", "orolt_csipke", "levendulaparlat"].includes(id))]));
const expMinutes = rate => -Math.log(1 - Math.random()) / rate;
async function simulateShop(c, uid) {
  const { rows: [sh] } = await c.query(`SELECT * FROM game_shops WHERE user_id = $1 FOR UPDATE`, [uid]);
  if (!sh) return null;
  const now = new Date(), end = new Date(Math.min(now, new Date(sh.rented_until)));
  let from = new Date(Math.max(new Date(sh.last_sim), end - 12 * 3600e3));
  if (end <= from) { await c.query(`UPDATE game_shops SET last_sim = now() WHERE user_id = $1`, [uid]); return sh; }
  const { rows: stock } = await c.query(`SELECT item, q, qty, price FROM game_shop_stock WHERE user_id = $1 AND qty > 0`, [uid]);
  const events = [];
  let cash = 0, sold = 0, t = from.getTime();
  for (let n = 0; n < 300; n++) {
    const total = stock.reduce((a, r) => a + r.qty, 0), distinct = new Set(stock.filter(r => r.qty > 0).map(r => r.item)).size;
    const perMin = (total ? 2 + Math.min(40, 0.8 * total + 3 * distinct) : 0.5) / 60;
    t += expMinutes(perMin) * 60e3;
    if (t >= end.getTime()) break;
    const live = stock.filter(r => r.qty > 0);
    const cat = SHOP_CATALOG[sh.type] || [];
    const want = live.length && Math.random() < 0.45 ? live[crypto.randomInt(live.length)].item : cat[crypto.randomInt(Math.max(1, cat.length))];
    const who = VISITORS[crypto.randomInt(VISITORS.length)], at = new Date(t);
    const offer = live.filter(r => r.item === want).sort((a, b) => b.q - a.q)[0];
    if (!offer) { events.push([at, "nincs", want, null, null, who]); continue; }
    const willing = ITEMS[want].value * (1.4 + 0.3 * offer.q) * (0.85 + Math.random() * 0.3);
    if (offer.price > willing) { events.push([at, "draga", want, offer.q, offer.price, who]); continue; }
    offer.qty--; cash += offer.price; sold++;
    events.push([at, "vett", want, offer.q, offer.price, who]);
  }
  for (const r of stock) await c.query(`UPDATE game_shop_stock SET qty = $4 WHERE user_id = $1 AND item = $2 AND q = $3`, [uid, r.item, r.q, r.qty]);
  await c.query(`DELETE FROM game_shop_stock WHERE user_id = $1 AND qty = 0`, [uid]);
  for (const e of events) await c.query(`INSERT INTO game_shop_events (user_id, at, kind, item, q, price, who) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [uid, ...e]);
  if (events.length) await c.query(`DELETE FROM game_shop_events WHERE user_id = $1 AND id < (SELECT min(id) FROM (SELECT id FROM game_shop_events WHERE user_id = $1 ORDER BY id DESC LIMIT 200) x)`, [uid]);
  await c.query(`UPDATE game_shops SET last_sim = $2, cash = cash + $3, sold_total = sold_total + $4 WHERE user_id = $1`, [uid, end, cash, sold]);
  return sh;
}
async function shopView(c, uid, after = 0) {
  await simulateShop(c, uid);
  const { rows: [shop] } = await c.query(`SELECT type, rented_until, cash, sold_total FROM game_shops WHERE user_id = $1`, [uid]);
  const { rows: stock } = await c.query(`SELECT item, q, qty, price FROM game_shop_stock WHERE user_id = $1 ORDER BY item, q`, [uid]);
  const { rows: events } = await c.query(`SELECT id, at, kind, item, q, price, who FROM game_shop_events WHERE user_id = $1 AND id > $2 ORDER BY id DESC LIMIT 40`, [uid, after]);
  return { shop: shop || null, stock, events: events.reverse() };
}
const inShop = uid => at(uid, `shop:${uid}`);

router.get("/shop", handle((req, uid) => tx(uid, async (c, pl) => ({ ...(await shopView(c, uid, parseInt(req.query.after) || 0)), state: await state(c, pl) }))));
router.post("/shop/rent", handle((req, uid) => {
  inShop(uid);
  const days = [1, 3, 7].includes(+req.body.days) ? +req.body.days : 1, type = req.body.type;
  return tx(uid, async (c, pl) => {
    await simulateShop(c, uid);
    const { rows: [sh] } = await c.query(`SELECT * FROM game_shops WHERE user_id = $1`, [uid]);
    const t = sh && new Date(sh.rented_until) > new Date() ? sh.type : type;
    if (!SHOP_TYPES[t]) throw err(400, "Válassz bolttípust.");
    const cost = SHOP_RENT * days;
    if (pl.coins < cost) throw err(400, `A bérleti díj ${moneyText(cost)}.`);
    await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, cost]);
    await c.query(`INSERT INTO game_shops (user_id, type, rented_until, last_sim) VALUES ($1, $2, now() + make_interval(days => $3), now())
                   ON CONFLICT (user_id) DO UPDATE SET type = $2,
                     rented_until = GREATEST(game_shops.rented_until, now()) + make_interval(days => $3),
                     last_sim = CASE WHEN game_shops.rented_until < now() THEN now() ELSE game_shops.last_sim END`, [uid, t, days]);
    pl.coins -= cost;
    return { ...(await shopView(c, uid)), state: await state(c, pl), msg: `A bolt a tiéd még ${days} napig!` };
  });
}));
router.post("/shop/type", handle((req, uid) => {
  inShop(uid);
  const type = req.body.type;
  if (!SHOP_TYPES[type]) throw err(400, "Ismeretlen bolttípus.");
  return tx(uid, async (c, pl) => {
    await simulateShop(c, uid);
    // a polcon maradt áru visszakerül a táskába
    const { rows } = await c.query(`DELETE FROM game_shop_stock WHERE user_id = $1 RETURNING item, q, qty`, [uid]);
    for (const r of rows) await addItem(c, uid, r.item, r.q, r.qty);
    const u = await c.query(`UPDATE game_shops SET type = $2 WHERE user_id = $1`, [uid, type]);
    if (!u.rowCount) throw err(400, "Előbb béreld ki a boltot.");
    return { ...(await shopView(c, uid)), state: await state(c, pl), msg: `Mostantól ${SHOP_TYPES[type].name} vagy!` };
  });
}));
router.post("/shop/stock", handle((req, uid) => {
  inShop(uid);
  const item = String(req.body.item || ""), q = parseInt(req.body.q) || 0, qty = Math.max(1, Math.min(999, parseInt(req.body.qty) || 1));
  return tx(uid, async (c, pl) => {
    await simulateShop(c, uid);
    const { rows: [sh] } = await c.query(`SELECT type, rented_until FROM game_shops WHERE user_id = $1`, [uid]);
    if (!sh || new Date(sh.rented_until) < new Date()) throw err(400, "Előbb béreld ki a boltot.");
    if (!RECIPES[item]) throw err(400, "Csak készített árut lehet kirakni.");
    if (await freeQty(c, uid, item, q) < qty) throw err(400, GEAR[item] ? "Nincs ennyi nálad (a felszerelt darabot nem rakhatod ki)." : "Nincs ennyi nálad.");
    await c.query(`UPDATE game_items SET qty = qty - $4 WHERE user_id = $1 AND item = $2 AND q = $3`, [uid, item, q, qty]);
    await c.query(`DELETE FROM game_items WHERE user_id = $1 AND qty = 0`, [uid]);
    const price = Math.max(1, Math.min(ITEMS[item].value * 5, parseInt(req.body.price) || Math.round(ITEMS[item].value * (1.3 + 0.2 * q))));
    await c.query(`INSERT INTO game_shop_stock (user_id, item, q, qty, price) VALUES ($1,$2,$3,$4,$5)
                   ON CONFLICT (user_id, item, q) DO UPDATE SET qty = game_shop_stock.qty + $4, price = $5`, [uid, item, q, qty, price]);
    return { ...(await shopView(c, uid)), state: await state(c, pl) };
  });
}));
router.post("/shop/unstock", handle((req, uid) => {
  inShop(uid);
  const item = String(req.body.item || ""), q = parseInt(req.body.q) || 0;
  return tx(uid, async (c, pl) => {
    await simulateShop(c, uid);
    const { rows: [r] } = await c.query(`DELETE FROM game_shop_stock WHERE user_id = $1 AND item = $2 AND q = $3 RETURNING qty`, [uid, item, q]);
    if (r?.qty) await addItem(c, uid, item, q, r.qty);
    return { ...(await shopView(c, uid)), state: await state(c, pl) };
  });
}));
router.post("/shop/price", handle((req, uid) => {
  inShop(uid);
  const item = String(req.body.item || ""), q = parseInt(req.body.q) || 0;
  if (!ITEMS[item]) throw err(400, "Ismeretlen áru.");
  const price = Math.max(1, Math.min(ITEMS[item].value * 5, parseInt(req.body.price) || 1));
  return tx(uid, async (c, pl) => {
    await simulateShop(c, uid);
    await c.query(`UPDATE game_shop_stock SET price = $4 WHERE user_id = $1 AND item = $2 AND q = $3`, [uid, item, q, price]);
    return { ...(await shopView(c, uid)), state: await state(c, pl) };
  });
}));
router.post("/shop/collect", handle((req, uid) => {
  inShop(uid);
  return tx(uid, async (c, pl) => {
    await simulateShop(c, uid);
    const { rows: [r] } = await c.query(`SELECT cash FROM game_shops WHERE user_id = $1 FOR UPDATE`, [uid]);
    const got = r?.cash || 0;
    if (got) await c.query(`UPDATE game_shops SET cash = 0 WHERE user_id = $1`, [uid]);
    if (got) { await c.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [uid, got]); pl.coins += got; }
    return { ...(await shopView(c, uid)), state: await state(c, pl), msg: got ? `+${moneyText(got)} a kasszából` : "Üres a kassza." };
  });
}));

/* ── Segéd: fele olyan ügyes, mint te (a mini-játékaid mozgóátlagának fele), és csak a szinted feléig tud készíteni.
   A megadott sort dolgozza le, akkor is, ha nem vagy itt; a hozzávalókat a táskádból veszi, a kész áru oda kerül. ── */
const HELPER_NAMES = [["Bálint", "Boy"], ["Panni", "Woman"], ["Gergő", "Villager3"], ["Zsófi", "Princess"], ["Marci", "Villager5"], ["Lili", "Villager4"]];
const helperLvl = (pl, skill) => Math.max(1, Math.floor(lvl(pl, skill) / 2));
const jobMinutes = r => r.stages.length * 3;
async function helperTick(c, pl) {
  const { rows: [h] } = await c.query(`SELECT * FROM game_helpers WHERE user_id = $1 FOR UPDATE`, [pl.user_id]);
  if (!h) return;
  const now = Date.now(), until = new Date(h.hired_until).getTime();
  let queue = Array.isArray(h.queue) ? h.queue : [], busy = h.busy_recipe, busyUntil = h.busy_until ? new Date(h.busy_until).getTime() : null;
  const made = h.made || {};
  let chainFrom = null;                 // az épp befejezett darab vége: innen folytatja (távollétben is folyamatosan dolgozik)
  for (let n = 0; n < 60; n++) {
    if (busy && busyUntil <= now) {   // kész egy darab
      chainFrom = busyUntil;
      const r = RECIPES[busy], skill = skillOf(busy);
      const score = Math.max(0, Math.min(100, ((pl.skill_avg?.[skill] ?? 60) * 0.5) + (Math.random() * 16 - 8)));
      const q = qualityOf([score]);
      if (q) { await helperOutput(c, pl.user_id, h, busy, q, r.out); made[busy] = (made[busy] || 0) + r.out; }
      busy = null;
    }
    if (busy || !queue.length) break;
    const start = Math.max(chainFrom ?? now, now - 24 * 3600e3);
    if (start >= until) break;                         // lejárt a szerződés
    const job = queue[0], r = RECIPES[job.recipe];
    let ok = !!r && r.lvl <= helperLvl(pl, skillOf(job.recipe));
    if (ok) for (const [it, k] of Object.entries(r.in)) {
      const { rows: [{ s }] } = await c.query(`SELECT COALESCE(sum(qty), 0)::int s FROM game_items WHERE user_id = $1 AND item = $2`, [pl.user_id, it]);
      if (s < k) { ok = false; break; }
    }
    if (!ok) { queue.shift(); continue; }                // nincs hozzávaló: kihagyja
    for (const [it, k] of Object.entries(r.in)) await takeItem(c, pl.user_id, it, k);
    busy = job.recipe; busyUntil = start + jobMinutes(r) * 60e3;
    job.count--; if (job.count <= 0) queue.shift();
  }
  await c.query(`UPDATE game_helpers SET queue = $2, busy_recipe = $3, busy_until = $4, made = $5 WHERE user_id = $1`,
    [pl.user_id, JSON.stringify(queue), busy, busy ? new Date(busyUntil) : null, made]);
}
router.post("/helper/hire", handle((req, uid) => {
  inShop(uid);
  const days = [1, 3, 7].includes(+req.body.days) ? +req.body.days : 1;
  return tx(uid, async (c, pl) => {
    const cost = HELPER_WAGE * days;
    if (pl.coins < cost) throw err(400, `A segéd bére ${moneyText(cost)}.`);
    const [name, sprite] = HELPER_NAMES[crypto.randomInt(HELPER_NAMES.length)];
    await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, cost]);
    await c.query(`INSERT INTO game_helpers (user_id, name, sprite, hired_until) VALUES ($1, $2, $3, now() + make_interval(days => $4))
                   ON CONFLICT (user_id) DO UPDATE SET hired_until = GREATEST(game_helpers.hired_until, now()) + make_interval(days => $4)`, [uid, name, sprite, days]);
    pl.coins -= cost;
    return { ...(await shopView(c, uid)), state: await state(c, pl), msg: `A segéded még ${days} napig dolgozik neked.` };
  });
}));
router.post("/helper/queue", handle((req, uid) => {
  inShop(uid);
  const recipe = String(req.body.recipe || ""), count = Math.max(1, Math.min(50, parseInt(req.body.count) || 1)), r = RECIPES[recipe];
  if (!r) throw err(400, "Ismeretlen recept.");
  return tx(uid, async (c, pl) => {
    const { rows: [h] } = await c.query(`SELECT queue, hired_until FROM game_helpers WHERE user_id = $1 FOR UPDATE`, [uid]);
    if (!h || new Date(h.hired_until) < new Date()) throw err(400, "Nincs segéded.");
    if (r.lvl > helperLvl(pl, skillOf(recipe))) throw err(400, `A segéded ezt még nem tudja (${r.lvl}. szint kell, ő ${helperLvl(pl, skillOf(recipe))}.).`);
    const q = Array.isArray(h.queue) ? h.queue : [];
    if (q.length >= 8) throw err(400, "Legfeljebb 8 tétel lehet a sorban.");
    q.push({ recipe, count });
    await c.query(`UPDATE game_helpers SET queue = $2 WHERE user_id = $1`, [uid, JSON.stringify(q)]);
    return { ...(await shopView(c, uid)), state: await state(c, pl) };
  });
}));
router.post("/helper/autoshelf", handle((req, uid) => {
  inShop(uid);
  return tx(uid, async (c, pl) => {
    await c.query(`UPDATE game_helpers SET autoshelf = $2 WHERE user_id = $1`, [uid, !!req.body.on]);
    return { ...(await shopView(c, uid)), state: await state(c, pl), msg: req.body.on ? "A segéd a kész árut egyből a polcra teszi." : "A segéd a kész árut a táskádba teszi." };
  });
}));
router.post("/helper/clear", handle((req, uid) => {
  inShop(uid);
  return tx(uid, async (c, pl) => {
    await c.query(`UPDATE game_helpers SET queue = '[]' WHERE user_id = $1`, [uid]);
    return { ...(await shopView(c, uid)), state: await state(c, pl) };
  });
}));

/* ── Titkos küldetés: a Holdfény-fenevad (Rejtélyes kalandor, a fogadó emeletén) ──
   0 → elvállal (1) → leadja a felszerelést (2; ekkor megkapja a titkos bolt jelszavát, és megjelenik a szörny)
   → levadássza a mini-játékokkal (3; trófea) → jelentést tesz (4; jutalom). */
async function questStage(c, uid, q) {
  const { rows: [r] } = await c.query(`SELECT stage, data FROM game_quests WHERE user_id = $1 AND quest = $2`, [uid, q]);
  return r || { stage: 0, data: {} };
}
const setQuest = (c, uid, q, stage, data = {}) => c.query(`INSERT INTO game_quests (user_id, quest, stage, data) VALUES ($1,$2,$3,$4)
  ON CONFLICT (user_id, quest) DO UPDATE SET stage = $3, data = game_quests.data || $4, updated_at = now()`, [uid, q, stage, data]);
roomHooks.canEnter = async (target, uid) => {
  const base = String(target).split(":")[0];
  // 12-06 (b): lefelé a következő kazamataszintre csak a főellenségen át (ha él)
  const dn = /^melyseg(\d+)$/.exec(base), cur = wherePlayer(uid)?.map, cm = /^melyseg(\d+)$/.exec(cur || "");
  if (dn && cm && +dn[1] === +cm[1] + 1) { const g = bossGate(uid, cur); if (g) return g; }
  if (dn && cm && +dn[1] === +cm[1] - 1) { const p = playerObj(uid); if (p) p.upPass = base; }   // alulról jön fel: a lépcső körzetéből visszafordulhat
  if (base === "melyseg1" && cur === "town") {   // 12-06: az őrök megállítják (csak a városból lefelé indulót; alulról feljövőt nem), aki fegyver, páncél vagy társ nélkül menne le (ha meghallgatta őket és vállalja, 2 óráig mehet)
    const p = playerObj(uid);
    if (p?.guardOk && Date.now() - p.guardOk < 2 * 3600e3) return null;
    const { rows: [pl] } = await pool.query(`SELECT * FROM game_players WHERE user_id = $1`, [uid]);
    if (!pl) return null;
    const eq = validCombat(pl), { rows: [m] } = await pool.query(`SELECT count(*)::int n FROM game_mercs WHERE user_id = $1 AND hired_until > now()`, [uid]);
    const missing = [!eq.fegyver && "fegyver", !eq.pancel && "páncél", !m.n && partyMembers(uid).length < 2 && "társ"].filter(Boolean);
    return missing.length ? { guard: true, missing } : null;
  }
  if (base === "home") {
    const { rows: [h] } = await pool.query(`SELECT home_bought FROM game_players WHERE user_id = $1`, [uid]);
    return h?.home_bought ? null : `Ez a lakás még eladó (${moneyText(HOME_PRICE)}). Irén, az ingatlanos itt áll a ház mellett — tőle veheted meg.`;
  }
  if (base.startsWith("vendegszoba")) {
    const { rows: [h] } = await pool.query(`SELECT inn_key_until > now() AS ok FROM game_players WHERE user_id = $1`, [uid]);
    return h?.ok ? null : LOCKED[base];
  }
  if (!LOCKED[target]) return null;
  const { rows: [r] } = await pool.query(`SELECT stage FROM game_quests WHERE user_id = $1 AND quest = 'fenevad'`, [uid]);
  return (r?.stage || 0) >= 2 ? null : LOCKED[target];
};
/* 12-06: a kazamata őrei — egyszer ingyen alap fegyver és páncél a kasztodhoz (ha még nincs), és „vállalom” után 2 óráig beengednek */
const GUARDS = MAPS.town.npcs.filter(n => n.talk === "kazamataor");
const atGuards = uid => { const w = at(uid, "town"); if (!GUARDS.some(g => Math.abs(w.x - g.x) + Math.abs(w.y - g.y) <= 3)) throw err(400, "Menj oda a kazamata őreihez."); };
const KIT = { harcos: ["kard", "vasvert"], vadasz: ["vadaszij", "bormelleny"], magus: ["tolgybot", "vaszontalar"], gyogyito: ["gyogykonyv", "vaszontalar"] };
router.post("/guard/kit", handle((req, uid) => { atGuards(uid); return tx(uid, async (c, pl) => {
  const cls = pl.class || "harcos";
  if (pl.guard_kit) throw err(400, "Már kaptál tőlünk felszerelést. Jobbat a Kovácsnál, az Asztalosnál vagy a Bájitalosnál találsz.");
  const { rows: items } = await c.query(`SELECT item FROM game_items WHERE user_id = $1 AND qty > 0`, [uid]);
  const owns = slot => items.some(r => fitsSlot("combat", slot, r.item, cls));
  const eq = { combat: { ...(pl.equip?.combat || {}) }, life: { ...(pl.equip?.life || {}) } }, got = [];
  for (const [slot, item] of [["fegyver", KIT[cls][0]], ["pancel", KIT[cls][1]]]) {
    if (owns(slot)) continue;
    await addItem(c, uid, item, 1, 1); got.push(ITEMS[item].name);
    if (!eq.combat[slot]) eq.combat[slot] = { item, q: 1 };
  }
  if (!got.length) throw err(400, "Van már neked fegyvered és páncélod — csak vedd fel őket (Profil → Felszerelés)!");
  await c.query(`UPDATE game_players SET guard_kit = true, equip = $2 WHERE user_id = $1`, [uid, eq]);
  pl.guard_kit = true; pl.equip = eq;
  return { ...(await state(c, pl)), msg: `🗡️ Az őrök a kezedbe nyomták: ${got.join(" és ")} (★, már rajtad is van). Vigyázz magadra odalent!` };
}); }));
/* 12-06: Gyakorlótér — a mester ingyen meggyógyít (téged és a társaidat) */
const ARENA_MASTER = MAPS.gyakorloter.npcs[0];
router.post("/arena/heal", handle((req, uid) => {
  const w = at(uid, "gyakorloter");
  if (Math.abs(w.x - ARENA_MASTER.x) + Math.abs(w.y - ARENA_MASTER.y) > 3) throw err(400, "Menj oda a gyakorlómesterhez.");
  if (playerObj(uid)?.inBattle) throw err(400, "Harc közben nem.");
  return tx(uid, async (c, pl) => {
    await c.query(`UPDATE game_players SET hp = NULL, mp = NULL, hp_at = now() WHERE user_id = $1`, [uid]);
    await c.query(`UPDATE game_mercs SET hp = NULL, mp = NULL, hp_at = now() WHERE user_id = $1`, [uid]);
    Object.assign(pl, { hp: null, mp: null, hp_at: new Date() });
    return { ...(await state(c, pl)), msg: "❤️ Gábor rád teszi a kezét: teljes életerő és mana — a társaidnak is." };
  });
}));
router.post("/guard/ok", handle((req, uid) => { atGuards(uid); const p = playerObj(uid); if (p) p.guardOk = Date.now(); return { msg: "⚔️ Rendben, a te felelősséged. Mehetsz — lépj az ajtóra!" }; }));
const KALANDOR = MAPS.kalandorszoba.npcs[0];
const atKalandor = uid => { const w = at(uid, "kalandorszoba"); if (Math.abs(w.x - KALANDOR.x) + Math.abs(w.y - KALANDOR.y) > 2) throw err(400, "Menj közelebb a kalandorhoz."); };
router.post("/quest/fenevad/accept", handle((req, uid) => { atKalandor(uid); return tx(uid, async (c, pl) => {
  const q = await questStage(c, uid, "fenevad");
  if (q.stage > 0) throw err(400, "Ezt már elvállaltad.");
  await setQuest(c, uid, "fenevad", 1);
  return { ...(await state(c, pl)), msg: "Elvállaltad a titkos küldetést!" };
}); }));
router.post("/quest/fenevad/deliver", handle((req, uid) => { atKalandor(uid); return tx(uid, async (c, pl) => {
  const q = await questStage(c, uid, "fenevad");
  if (q.stage !== 1) throw err(400, "Most nem ezt kéri.");
  for (const [it, [n, minQ]] of Object.entries(QUEST_FENEVAD.need)) {
    const { rows: [{ s }] } = await c.query(`SELECT COALESCE(sum(qty), 0)::int s FROM game_items WHERE user_id = $1 AND item = $2 AND q >= $3`, [uid, it, minQ]);
    if (s < n) throw err(400, `Még hiányzik: ${n}× ${ITEMS[it].name} (legalább ${"★".repeat(minQ)})`);
  }
  for (const [it, [n, minQ]] of Object.entries(QUEST_FENEVAD.need)) await takeItem(c, uid, it, n, minQ);
  await setQuest(c, uid, "fenevad", 2);
  return { ...(await state(c, pl)), msg: "A kalandor elárulta a fenevad rejtekét és a titkos bolt jelszavát!" };
}); }));
/* A vadászat 12-05 óta igazi harc: server/lib/battle.js („q:fenevad”), győzelemkor ott lép a 3. szakaszba. */
router.post("/quest/fenevad/report", handle((req, uid) => { atKalandor(uid); return tx(uid, async (c, pl) => {
  const q = await questStage(c, uid, "fenevad");
  if (q.stage !== 3) throw err(400, "Még nem végeztél a fenevaddal.");
  await c.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [uid, QUEST_FENEVAD.reward]);
  pl.coins += QUEST_FENEVAD.reward;
  await setQuest(c, uid, "fenevad", 4);
  return { ...(await state(c, pl)), msg: `A kalandor elismerően biccent: +${moneyText(QUEST_FENEVAD.reward)}. A koponyát megtarthatod... vagy eladhatod az Árnyárusnak.` };
}); }));

/* ── A Rejtélyes kalandor vadászatai (sorban nyílnak; a szörny a Mélykazamata 1. szintjének egy zsákutcájában) ── */
/* sorban nyílnak; a 2. szint első vadászata akkor, ha az 1. szint mind kész (az előző a listában az 1. szint utolsója) */
const huntOpen = (st, i) => i === 0 || (HUNTS[i].tier === 2 && HUNTS[i - 1].tier !== 2 ? HUNTS.filter(h => (h.tier || 1) === 1).every(h => (st[h.id] || 0) >= 3) : (st[HUNTS[i - 1].id] || 0) >= 3);
router.post("/quest/hunt/accept", handle((req, uid) => { atKalandor(uid); return tx(uid, async (c, pl) => {
  const i = HUNTS.findIndex(h => h.id === req.body.id), h = HUNTS[i];
  if (!h) throw err(400, "Nincs ilyen megbízás.");
  const { rows } = await c.query(`SELECT quest, stage FROM game_quests WHERE user_id = $1`, [uid]);
  const st = Object.fromEntries(rows.map(r => [r.quest, r.stage]));
  if (!huntOpen(st, i)) throw err(400, h.tier === 2 && HUNTS[i - 1]?.tier !== 2 ? "A 2. szintű vadászatok akkor nyílnak, ha az összes 1. szintűt teljesítetted." : "Előbb az előzőt intézd el.");
  if (st[h.id]) throw err(400, "Ezt már elvállaltad.");
  await setQuest(c, uid, h.id, 1, { acceptedAt: Date.now() });
  return { ...(await state(c, pl)), msg: `🗡️ Elvállaltad: ${h.name}. A térképen (M) a Mélykazamata ${parseInt((h.map || HUNT_MAP).slice(7))}. szintjén 💀 jelöli, hol rejtőzik.` };
}); }));
router.post("/quest/hunt/report", handle((req, uid) => { atKalandor(uid); return tx(uid, async (c, pl) => {
  const h = HUNTS.find(x => x.id === req.body.id);
  if (!h) throw err(400, "Nincs ilyen megbízás.");
  const { stage, data } = await questStage(c, uid, h.id);
  if (stage !== 2) throw err(400, stage === 1 ? "Még él a szörny… a kalandor türelmesen vár." : "Erről nincs mit jelentened.");
  await setQuest(c, uid, h.id, 3, { doneAt: Date.now() });
  const pw = Math.max(1, Math.min(4, Number(data?.power) || 1));   // magasabb szinten legyőzve (erősebb szörny) többet ér
  const R = { ...h.reward, coins: Math.round(h.reward.coins * pw), xp: Math.round(h.reward.xp * pw) };
  await c.query(`UPDATE game_players SET coins = coins + $2, combat_xp = combat_xp + $3 WHERE user_id = $1`, [uid, R.coins, R.xp]);
  pl.coins += R.coins; pl.combat_xp += R.xp;
  for (const [it, n] of Object.entries(R.items || {})) await addItem(c, uid, it, RECIPES[it] && !ITEMS[it].gather ? 1 : 0, n);
  return { ...(await state(c, pl)), msg: `A kalandor bólint${pw > 1 ? ` (az erősebb példányért +${Math.round((pw - 1) * 100)}%)` : ""}: +${moneyText(R.coins)}, +${R.xp} harci XP${Object.entries(R.items || {}).map(([k, n]) => `, ${n}× ${ITEMS[k].name}`).join("")}` };
}); }));

/* ── Fogadó: felszolgálós memóriajáték ──
   A vendég „elmondja” a rendelést (színes tételek sorban felvillannak), a pultnál ugyanabban a sorrendben kell
   visszamondani, aztán kivinni. Minden sikerrel hosszabb a rendelés (3 → legfeljebb 10), 5. szinttől 5-féle, 8.-tól 6-féle tétel.
   A borravaló az erszénybe megy; kilépéskor a Fogadós utánad dobja (g:purse). A legjobb szint megmarad (inn_level). */
const INN_MAPS = new Set(["fogado", "fogado2"]);
const innGuest = (mapId, gid) => MAPS[mapId]?.npcs.find(n => n.id === gid && n.guest);
const near = (w, n, d = 2) => Math.abs(w.x - n.x) + Math.abs(w.y - n.y) <= d;
const innLen = lv => Math.min(10, 2 + lv);
const innColors = lv => lv >= 8 ? 6 : lv >= 5 ? 5 : 4;
async function innPayout(c, uid) {
  const { rows: [sh] } = await c.query(`DELETE FROM game_inn_shift WHERE user_id = $1 RETURNING wallet, served, level`, [uid]);
  if (!sh) return 0;
  if (sh.wallet) await c.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [uid, sh.wallet]);
  return sh.wallet;
}
roomHooks.onLeave = async (from, to, uid) => {
  if (!INN_MAPS.has(from) || to !== "town") return null;   // csak a fogadóból ki az utcára
  const c = await pool.connect();
  try { await c.query("BEGIN"); const purse = await innPayout(c, uid); await c.query("COMMIT"); return purse ? { purse } : null; }
  catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
};
const innView = sh => sh ? { level: sh.level, wallet: sh.wallet, served: sh.served, stage: sh.stage, guest: sh.guest,
  len: sh.seq?.length || innLen(sh.level), ncolors: sh.ncolors || innColors(sh.level) } : null;
const innAt = uid => { const w = at(uid); if (!INN_MAPS.has(w.map)) throw err(409, "Ezt a fogadóban lehet."); return w; };

router.post("/inn/start", handle((req, uid) => {
  const w = innAt(uid);
  const counter = MAPS.fogado.npcs.find(n => n.innCounter);
  if (w.map !== "fogado" || !near(w, counter, 2)) throw err(400, "A Fogadóstól kérj munkát, a pultnál.");
  return tx(uid, async (c, pl) => {
    const lv = Math.max(1, (pl.inn_level || 1) - 1);
    await c.query(`INSERT INTO game_inn_shift (user_id, level) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING`, [uid, lv]);
    const { rows: [sh] } = await c.query(`SELECT * FROM game_inn_shift WHERE user_id = $1`, [uid]);
    return { shift: innView(sh), msg: "Hajrá! Kérdezd meg a vendégeket, mit kérnek." };
  });
}));
router.get("/inn", handle((req, uid) => tx(uid, async c => {
  const { rows: [sh] } = await c.query(`SELECT * FROM game_inn_shift WHERE user_id = $1`, [uid]);
  return { shift: innView(sh) };
})));
// rendelés felvétele a vendégnél: a sorrendet a szerver sorsolja
router.post("/inn/take", handle((req, uid) => {
  const w = innAt(uid), g = innGuest(w.map, String(req.body.guest || ""));
  if (!g || !near(w, g)) throw err(400, "Menj közelebb a vendéghez.");
  return tx(uid, async (c, pl) => {
    const { rows: [sh] } = await c.query(`SELECT * FROM game_inn_shift WHERE user_id = $1 FOR UPDATE`, [uid]);
    if (!sh) throw err(400, "Előbb szólj a Fogadósnak, hogy felszolgálnál.");
    const e = energyNow(pl);   // 12-07: minden vendég energiába kerül
    if (sh.stage !== "carry" && e.now < INN_GUEST_ENERGY) throw err(400, `Elfáradtál: egy vendég ⚡ ${INN_GUEST_ENERGY} energia — most ${e.now}/${e.max}. Pihenj egy kicsit (percenként 2 pont jön vissza).`);
    if (sh.stage === "carry") throw err(400, sh.guest === g.id ? "Ő már várja a rendelését: koppints rá, és tálald!" : "Előbb vidd ki a tálcán lévő rendelést.");
    await setEnergy(c, pl, e.now - INN_GUEST_ENERGY);
    const n = innColors(sh.level), seq = Array.from({ length: innLen(sh.level) }, () => crypto.randomInt(n));
    await c.query(`UPDATE game_inn_shift SET stage = 'taken', guest = $2, seq = $3, ncolors = $4, updated_at = now() WHERE user_id = $1`, [uid, g.id, JSON.stringify(seq), n]);
    return { seq, ncolors: n, speed: Math.max(320, 720 - sh.level * 40), shift: innView({ ...sh, stage: "taken", guest: g.id, seq, ncolors: n }) };
  });
}));
// felmondás a pultnál
router.post("/inn/recite", handle((req, uid) => {
  const w = innAt(uid), counter = MAPS.fogado.npcs.find(n => n.innCounter);
  if (w.map !== "fogado" || !near(w, counter, 2)) throw err(400, "A pultnál mondd fel a rendelést.");
  const answer = Array.isArray(req.body.answer) ? req.body.answer.map(Number) : [];
  return tx(uid, async (c, pl) => {
    const { rows: [sh] } = await c.query(`SELECT * FROM game_inn_shift WHERE user_id = $1 FOR UPDATE`, [uid]);
    if (!sh || sh.stage !== "taken") throw err(400, "Nincs felvett rendelés. Menj egy vendéghez!");
    const ok = answer.length === sh.seq.length && answer.every((v, i) => v === sh.seq[i]);
    if (!ok) {
      const lv = Math.max(1, sh.level - 1);
      await c.query(`UPDATE game_inn_shift SET stage = 'idle', guest = NULL, seq = NULL, level = $2, updated_at = now() WHERE user_id = $1`, [uid, lv]);
      return { ok: false, correct: sh.seq, shift: innView({ ...sh, stage: "idle", guest: null, level: lv }), msg: "Hoppá, ez nem stimmelt. A vendég mást kért..." };
    }
    await c.query(`UPDATE game_inn_shift SET stage = 'carry', updated_at = now() WHERE user_id = $1`, [uid]);
    return { ok: true, shift: innView({ ...sh, stage: "carry" }), msg: "Pontosan! Vidd ki a tálcát a vendégnek." };
  });
}));
// tálalás a vendégnek
router.post("/inn/serve", handle((req, uid) => {
  const w = innAt(uid), g = innGuest(w.map, String(req.body.guest || ""));
  if (!g || !near(w, g)) throw err(400, "Menj közelebb a vendéghez.");
  return tx(uid, async (c, pl) => {
    const { rows: [sh] } = await c.query(`SELECT * FROM game_inn_shift WHERE user_id = $1 FOR UPDATE`, [uid]);
    if (!sh || sh.stage !== "carry") throw err(400, "Nincs nálad tálca.");
    if (sh.guest !== g.id) throw err(400, "Ez nem az ő rendelése!");
    // 12-07: a borravaló a közös alapértékből (Főzés szint): óránként ~30 vendégre van energia; a hosszabb rendelés többet ér
    const len = sh.seq.length, tip = Math.max(1, Math.round(INCOME_BASE(lvl(pl, "cook")) / 30 * len / 7));
    const lv = sh.level + 1;
    await c.query(`UPDATE game_inn_shift SET stage = 'idle', guest = NULL, seq = NULL, wallet = wallet + $2, served = served + 1, level = $3, updated_at = now() WHERE user_id = $1`, [uid, tip, lv]);
    await c.query(`UPDATE game_players SET inn_level = GREATEST(inn_level, $2), cook_xp = cook_xp + $3 WHERE user_id = $1`, [uid, lv, Math.round(len / 2)]);
    return { tip, shift: innView({ ...sh, stage: "idle", guest: null, wallet: sh.wallet + tip, served: sh.served + 1, level: lv }),
             msg: `A vendég elégedett! +${moneyText(tip)} borravaló az erszénybe.` };
  });
}));

/* ── Pékség: reggeli műszak (kemence + pult, kb. 90 mp) ──
   A böngésző játssza; a szerver a műszak hosszát (legalább 80 mp) és a lehetséges számokat ellenőrzi,
   a jutalom kiszolgált vevőnként jár, felső határral. Jó műszak után nő a szint (nagyobb kemence, új pékáru). */
const BAKERY = { duration: 90, minMs: 80e3, perServed: 6, perPerfect: 2, maxServed: 40 };
const bakeryShifts = new Map();   // uid → { token, start, level }
const PEK = MAPS.pekseg.npcs[0];
router.post("/bakery/start", handle((req, uid) => {
  const w = at(uid, "pekseg");
  if (Math.abs(w.x - PEK.x) + Math.abs(w.y - PEK.y) > 2) throw err(400, "Állj a pulthoz, a Pék néni mellé.");
  return tx(uid, async (c, pl) => {
    const e = energyNow(pl);   // 12-07: a műszak energiába kerül (mint a bedolgozás)
    if (e.now < SHIFT_ENERGY) throw err(400, `Egy műszak ⚡ ${SHIFT_ENERGY} energiába kerül — most ${e.now}/${e.max} van. Percenként 2 pont jön vissza.`);
    await setEnergy(c, pl, e.now - SHIFT_ENERGY);
    const token = crypto.randomBytes(12).toString("hex"), level = pl.bakery_level || 1;
    bakeryShifts.set(uid, { token, start: Date.now(), level });
    return { token, level, duration: BAKERY.duration, energy: { now: e.now - SHIFT_ENERGY, max: e.max, cost: SHIFT_ENERGY } };
  });
}));
router.post("/bakery/finish", handle((req, uid) => {
  const sh = bakeryShifts.get(uid);
  if (!sh || sh.token !== req.body.token) throw err(400, "Ez a műszak már lezárult.");
  bakeryShifts.delete(uid);
  if (Date.now() - sh.start < BAKERY.minMs) throw err(400, "A műszak túl hamar véget ért.");
  // ennyi vevő érkezhet legfeljebb a műszak alatt ezen a szinten (ugyanaz az ütem, mint a böngészőben: bakery.js)
  const cap = Math.ceil(BAKERY.duration / (Math.max(3.2, 7 - sh.level * 0.5) * 0.7)) + 4;
  const n = (k, max) => Math.max(0, Math.min(max, parseInt(req.body[k]) || 0));
  const served = n("served", cap), perfect = n("perfect", cap + 5), lost = n("lost", cap), burnt = n("burnt", 99);
  // 12-07: a közös alapértékből (Főzés szint): egy jó műszak az óránkénti alapérték hatoda; a teljesítmény a várható vevőszámhoz mérve (legfeljebb 130%)
  const expServed = 0.6 * BAKERY.duration / Math.max(3.2, 7 - sh.level * 0.5);
  const perfB = Math.min(1.3, (served + 0.3 * perfect) / expServed);
  const levelUp = served >= 6 + sh.level * 2 && lost <= 2;
  return tx(uid, async (c, pl) => {
    const reward = served ? Math.max(1, Math.round(INCOME_BASE(lvl(pl, "cook")) / 6 * perfB)) : 0;
    await c.query(`UPDATE game_players SET coins = coins + $2, cook_xp = cook_xp + $3, bakery_level = bakery_level + $4 WHERE user_id = $1`,
      [uid, reward, served, levelUp ? 1 : 0]);
    if (served > 0) await goal(c, pl, "bake", 1);
    // 12-06: ami a polcon maradt (megsütötted, de nem vitték el), az a Pék néni boltjába kerül — onnan bárki megveheti
    let left = cap; const put = [];
    for (const id of BAKERY_GOODS) { const k = Math.min(left, Math.max(0, parseInt(req.body.shelf?.[id]) || 0)); if (!k) continue; left -= k; put.push([id, k]); }
    if (put.length) { await npcDaily(c); for (const [id, k] of put) await stockAdd(c, "pekseg", id, k, 1); }
    pl.coins += reward;
    return { ...(await state(c, pl)), result: { reward, served, perfect, burnt, lost, levelUp, level: sh.level + (levelUp ? 1 : 0) },
             msg: `A Pék néni megsimogatja a fejed: +${moneyText(reward)}${levelUp ? " — és nagyobb kemencét kapsz!" : ""}${put.length ? ` A megmaradt pékáru (${put.map(([id, k]) => `${k} ${ITEMS[id].name.toLowerCase()}`).join(", ")}) a polcára került.` : ""}` };
  });
}));

/* ══ 12-05 (este): lakhatás, italok bárhol, bérföld, gyártási rend, beszállítók ══ */

/* életerő/mana most (a harcok között percenként 3%-ot töltődik, mint a harcmotorban) */
/* 12-06: a felszerelés (pl. életerő%) és az étel is számít (lib/game-stats.js) */
const vitals = pl => vitalsOf(pl);
const defaultShelfPrice = (item, q) => Math.round(ITEMS[item].value * (1.3 + 0.2 * q));
/* a segéd kész áruja: ha kéri és él a bérlet, egyből a polcra (alapáron), különben a táskába */
async function helperOutput(c, uid, h, item, q, n) {
  if (h.autoshelf !== false) {
    const { rows: [sh] } = await c.query(`SELECT 1 FROM game_shops WHERE user_id = $1 AND rented_until > now()`, [uid]);
    if (sh) {
      await c.query(`INSERT INTO game_shop_stock (user_id, item, q, qty, price) VALUES ($1,$2,$3,$4,$5)
                     ON CONFLICT (user_id, item, q) DO UPDATE SET qty = game_shop_stock.qty + $4`, [uid, item, q, n, defaultShelfPrice(item, q)]);
      return;
    }
  }
  await addItem(c, uid, item, q, n);
}

/* ── Bájitalok bárhol (harcon kívül is): gyógyítás, mana ── */
router.post("/use", handle((req, uid) => {
  const item = String(req.body.item || ""), bi = BATTLE_ITEMS[item];
  if (ITEMS[item]?.energy) return tx(uid, async (c, pl) => {
    const e = energyNow(pl);
    if (e.now >= e.max) throw err(400, "Tele vagy energiával, kár lenne elpazarolni.");
    await takeItem(c, uid, item, 1);
    const v = Math.min(e.max, e.now + ITEMS[item].energy);
    await setEnergy(c, pl, v);
    return { ...(await state(c, pl)), msg: `${ITEMS[item].name}: ⚡ +${v - e.now} energia (${v}/${e.max})` };
  });
  if (ITEMS[item]?.luck) return tx(uid, async (c, pl) => {
    const { rows: [r] } = await c.query(`SELECT q FROM game_items WHERE user_id = $1 AND item = $2 AND qty > 0 ORDER BY q DESC LIMIT 1`, [uid, item]);
    if (!r) throw err(400, "Nincs nálad ilyen.");
    await takeItem(c, uid, item, 1, r.q);
    const mins = luckMinutes(r.q), val = { until: new Date(Date.now() + mins * 60e3), item, q: r.q };
    const { rows: [u] } = await c.query(`UPDATE game_players SET buffs = COALESCE(buffs, '{}'::jsonb) || jsonb_build_object('luck', $2::jsonb) WHERE user_id = $1 RETURNING buffs`, [uid, JSON.stringify(val)]);
    pl.buffs = u.buffs;
    return { ...(await state(c, pl)), msg: `🍀 Szerencsés vagy ${mins} percig: kétszer annyi zsákmány, +10% kritikus találat, jobb csillagú gyűjtés, és 5% eséllyel egy csillaggal jobb, amit készítesz!` };
  });
  if (!bi || ITEMS[item]?.food) throw err(400, "Ezt nem lehet így használni.");
  if (!bi.heal && !bi.mana) throw err(400, "Ez a főzet csak harc közben hat (a harci menü „Tárgy” gombjával).");
  if (playerObj(uid)?.inBattle) throw err(400, "Harc közben a harci menüből használd.");
  return tx(uid, async (c, pl) => {
    const { rows: [r] } = await c.query(`SELECT q FROM game_items WHERE user_id = $1 AND item = $2 AND qty > 0 ORDER BY q DESC LIMIT 1`, [uid, item]);
    if (!r) throw err(400, "Nincs nálad ilyen.");
    const v = vitals(pl), qm = 1 + 0.15 * Math.max(0, r.q - 1);
    const h = bi.heal ? Math.min(v.maxhp - v.hp, healOf(item, r.q)) : 0;
    const m = bi.mana ? Math.min(v.maxmp - v.mp, manaOf(item, r.q)) : 0;
    if (h <= 0 && m <= 0) throw err(400, bi.heal ? "Teljes az életerőd, kár lenne elpazarolni." : "Tele van a manád.");
    await takeItem(c, uid, item, 1, r.q);
    await c.query(`UPDATE game_players SET hp = $2, mp = $3, hp_at = now() WHERE user_id = $1`, [uid, v.hp + h, v.mp + m]);
    Object.assign(pl, { hp: v.hp + h, mp: v.mp + m, hp_at: new Date() });
    return { ...(await state(c, pl)), msg: `${ITEMS[item].name}: ${h ? `❤️ +${h} életerő` : ""}${h && m ? ", " : ""}${m ? `🔷 +${m} mana` : ""} (${v.hp + h}/${v.maxhp})` };
  });
}));

/* ── Saját ház: Irén, az ingatlanos adja el (a Lakóház mellett) ── */
const INGATLANOS = MAPS.town.npcs.find(n => n.id === "ingatlanos");
router.post("/home/buy", handle((req, uid) => {
  const w = at(uid, "town");
  if (Math.abs(w.x - INGATLANOS.x) + Math.abs(w.y - INGATLANOS.y) > 3) throw err(400, "Menj oda Irénhez, az ingatlanoshoz.");
  return tx(uid, async (c, pl) => {
    if (pl.home_bought) throw err(400, "Már a tiéd a lakás.");
    if (pl.coins < HOME_PRICE) throw err(400, `A lakás ára ${moneyText(HOME_PRICE)}. Nálad: ${moneyText(pl.coins)}.`);
    await c.query(`UPDATE game_players SET coins = coins - $2, home_bought = true WHERE user_id = $1`, [uid, HOME_PRICE]);
    pl.coins -= HOME_PRICE; pl.home_bought = true;
    return { ...(await state(c, pl)), msg: "🔑 Gratulálok, a tiéd a lakás! Van benne konyha és egy kényelmes ágy — bármikor kialhatod magad." };
  });
}));

/* ── Fogadói szoba egy éjszakára (a kulcs 12 óráig, egy alvásra jó) ── */
const FOGADOS = MAPS.fogado.npcs.find(n => n.id === "fogados");
router.post("/inn/room", handle((req, uid) => {
  const w = at(uid, "fogado");
  if (Math.abs(w.x - FOGADOS.x) + Math.abs(w.y - FOGADOS.y) > 3) throw err(400, "Állj a pulthoz, a Fogadós elé.");
  return tx(uid, async (c, pl) => {
    if (pl.inn_key_until && new Date(pl.inn_key_until) > new Date()) throw err(400, "Már van kulcsod: fent az emeleten, az első vagy a negyedik ajtó.");
    if (pl.coins < INN_ROOM_PRICE) throw err(400, `Egy éjszaka ${moneyText(INN_ROOM_PRICE)}.`);
    await c.query(`UPDATE game_players SET coins = coins - $2, inn_key_until = now() + interval '12 hours' WHERE user_id = $1`, [uid, INN_ROOM_PRICE]);
    pl.coins -= INN_ROOM_PRICE; pl.inn_key_until = new Date(Date.now() + 12 * 3600e3);
    return { ...(await state(c, pl)), msg: "🗝️ Itt a kulcs! Fent az emeleten az első vagy a negyedik ajtó a tiéd — egy alvás erejéig." };
  });
}));

/* ── Alvás: a saját ágyadban bármikor, a fogadói szobában a kulccsal (egyszer); te és a társaid is teljesen kipihenitek magatokat ── */
router.post("/sleep", handle((req, uid) => {
  const w = at(uid), [base, owner] = String(w.map).split(":");
  const inn = base.startsWith("vendegszoba");
  if (!(inn || base === "home") || +owner !== uid) throw err(400, "Itt nem tudsz aludni.");
  const bed = MAPS[base].spots?.find(sp => sp.action === "sleep");
  if (!bed || Math.abs(w.x - bed.x) + Math.abs(w.y - bed.y) > 1) throw err(400, "Menj az ágyhoz.");
  if (playerObj(uid)?.inBattle) throw err(400, "Harc közben nem lehet aludni!");
  return tx(uid, async (c, pl) => {
    if (inn) {
      const u = await c.query(`UPDATE game_players SET inn_key_until = NULL WHERE user_id = $1 AND inn_key_until > now()`, [uid]);
      if (!u.rowCount) throw err(400, "Lejárt a szobád. A Fogadósnál újra kiveheted.");
      pl.inn_key_until = null;
    } else if (!pl.home_bought) throw err(400, "Ez nem a te házad.");
    await c.query(`UPDATE game_players SET hp = NULL, mp = NULL, hp_at = now() WHERE user_id = $1`, [uid]);
    await c.query(`UPDATE game_mercs SET hp = NULL, mp = NULL, hp_at = now() WHERE user_id = $1`, [uid]);
    pl.hp = null; pl.mp = null;
    return { ...(await state(c, pl)), slept: true,
             msg: inn ? "😴 Jót aludtál a fogadóban: teljes életerő és mana — a társaidnak is. (A szobát visszaadtad.)" : "😴 Kialudtad magad a saját ágyadban: teljes életerő és mana — a társaidnak is." };
  });
}));

/* ── Beszállítók: ki tölti a városi boltok készletét (eladás, céhes kérés, gyártási rend) ── */
async function contrib(c, shop, uid, qty, value) {
  if (!shop || qty <= 0) return;
  await c.query(`INSERT INTO game_npc_contrib (shop, user_id, day, qty, value) VALUES ($1, $2, current_date, $3, $4)
                 ON CONFLICT (shop, user_id, day) DO UPDATE SET qty = game_npc_contrib.qty + $3, value = game_npc_contrib.value + $4`, [shop, uid, qty, value]);
}
router.get("/contrib", handle(async (req, uid) => {
  const shop = String(req.query.shop || "");
  if (!SHOPS[shop]) throw err(400, "Ismeretlen bolt.");
  const { rows } = await pool.query(`SELECT k.user_id, u.username, sum(k.qty)::int qty, sum(k.value)::int value, max(k.day) last_day,
      bool_or(k.day = current_date) today
    FROM game_npc_contrib k JOIN users u ON u.id = k.user_id
    WHERE k.shop = $1 AND k.day > current_date - 7 GROUP BY k.user_id, u.username ORDER BY sum(k.value) DESC LIMIT 20`, [shop]);
  const { rows: jobs } = await pool.query(`SELECT user_id, recipe, total - done AS left FROM game_jobs WHERE status = 'run' AND dest = 'sell'`);
  const active = {};
  for (const j of jobs) if (sellShopFor(j.recipe) === shop) (active[j.user_id] ||= []).push({ recipe: j.recipe, left: j.left });
  const { rows: names } = Object.keys(active).length ? await pool.query(`SELECT id, username FROM users WHERE id = ANY($1)`, [Object.keys(active).map(Number)]) : { rows: [] };
  const list = rows.map(r => ({ id: r.user_id, name: r.username, qty: r.qty, value: r.value, today: r.today, active: active[r.user_id] || null }));
  for (const n of names) if (!list.some(r => r.id === n.id)) list.push({ id: n.id, name: n.username, qty: 0, value: 0, today: false, active: active[n.id] });
  return { list, me: uid };
}));

/* ── Bérföld (Gazdálkodás): Gyuri gazdától bérelt ágyások; 3. szinttől béres (magától arat és újravet, akkor is, ha nem vagy itt),
   5. szinttől víztorony (−25% növekedési idő). A termés a táskádba kerül. ── */
const WORKER_SLOW = 2.5;   // amit a béres vet újra, 2,5-ször lassabban érik — a kézi munka a gyorsabb
const farmLog = (f, text) => { f.log = [{ at: new Date(), text }, ...(Array.isArray(f.log) ? f.log : [])].slice(0, 15); };
const hasItem = async (c, uid, item) => (await c.query(`SELECT 1 FROM game_items WHERE user_id = $1 AND item = $2 AND qty > 0 LIMIT 1`, [uid, item])).rowCount > 0;
/* 12-06: a locsolókanna és a kapa a szakmai szettből számít — can: a növekedési idő ennyi része marad el, hoe: + termés */
async function farmGear(c, uid) {
  const pe = { equip: await equipOf(c, uid) }, can = toolFx(pe, "locsolo"), hoe = toolFx(pe, "kapa");
  return { can: can ? can.grow : 0, hoe: hoe ? hoe.yield : 0, canItem: can?.item || null, hoeItem: hoe?.item || null };
}
const farmLive = f => f && new Date(f.rented_until) > new Date();
/* egy érett ágyás learatása t időpontban; ha újravetés kell, és van rá pénz, rögtön újravet (t-től nő) */
async function harvestBed(c, pl, f, b, t, gear, auto) {
  const L = levelOf(pl.farm_xp || 0), n = cropYield(b.crop, L, gear.hoe), xp = Math.max(1, Math.round((2 + CROPS[b.crop].grow / 5) * (auto ? 0.5 : 1)));
  await addItem(c, pl.user_id, b.crop, gatherQ(L + (gear.hoe ? 2 : 0) + (lucky(pl) ? LUCK.gatherLvl : 0) + lifeBonus(pl).luck), n);
  await c.query(`UPDATE game_players SET farm_xp = farm_xp + $2 WHERE user_id = $1`, [pl.user_id, xp]);
  pl.farm_xp = (pl.farm_xp || 0) + xp;
  const seed = CROPS[b.crop].seed;
  let replanted = false;
  if (f.replant && CROPS[b.crop].lvl <= levelOf(pl.farm_xp) && pl.coins >= seed) {
    const g = cropMinutes(b.crop, { can: gear.can, tower: f.tower && !f.tower_broken }) * (auto ? WORKER_SLOW : 1);   // a béres lassabban gondozza (12-05)
    await c.query(`UPDATE game_farm_beds SET planted_at = $3, grow_min = $4 WHERE user_id = $1 AND bed = $2`, [pl.user_id, b.bed, new Date(t), g]);
    await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [pl.user_id, seed]);
    pl.coins -= seed; b.planted_at = new Date(t); b.grow_min = g; replanted = true;
  } else await c.query(`DELETE FROM game_farm_beds WHERE user_id = $1 AND bed = $2`, [pl.user_id, b.bed]);
  return { n, xp, replanted };
}
/* a béres munkája: ami beérett (amíg tart a bérlet és a szerződése), learatja és újraveti — akár többször is */
async function farmTick(c, pl) {
  const { rows: [f] } = await c.query(`SELECT * FROM game_farms WHERE user_id = $1 FOR UPDATE`, [pl.user_id]);
  if (!f?.worker_until) return;
  const until = Math.min(+new Date(f.worker_until), +new Date(f.rented_until), Date.now());
  const { rows: beds } = await c.query(`SELECT * FROM game_farm_beds WHERE user_id = $1`, [pl.user_id]);
  if (!beds.length) return;
  const gear = await farmGear(c, pl.user_id), got = {};
  // 12-06 (e): a béres naponta ágyásonként legfeljebb WORKER_DAILY-szor arat
  const { rows: [d] } = await c.query(`SELECT worker_day = current_date AS today FROM game_farms WHERE user_id = $1`, [pl.user_id]);
  const budget = WORKER_DAILY * beds.length, done0 = d?.today ? f.worker_done || 0 : 0;
  let done = done0;
  outer: for (const b of beds) for (let k = 0; k < 50; k++) {
    const ripe = +new Date(b.planted_at) + b.grow_min * 60e3;
    if (ripe > until) break;
    if (done >= budget) break outer;
    done++;
    const r = await harvestBed(c, pl, { ...f, replant: true }, b, ripe, gear, true);
    got[b.crop] = (got[b.crop] || 0) + r.n;
    if (!r.replanted) break;
  }
  if (Object.keys(got).length) farmLog(f, `A béres learatott: ${Object.entries(got).map(([k, v]) => `${ITEMS[k].name} ×${v}`).join(", ")}`);
  if (done >= budget && done0 < budget) farmLog(f, `A béres mára végzett (ágyásonként ${WORKER_DAILY} aratás) — holnap folytatja; addig kézzel te is arathatsz.`);
  if (done !== done0 || Object.keys(got).length) await c.query(`UPDATE game_farms SET log = $2, worker_day = current_date, worker_done = $3 WHERE user_id = $1`, [pl.user_id, JSON.stringify(f.log), done]);
}
/* a víztorony néha elromlik (óránként 8% eséllyel, amíg a bérlet él); javításig nem gyorsít */
const TOWER_REPAIR = { fee: 60, in: { vasrud: 2, deszka: 2 } };
async function towerWear(c, uid) {
  const { rows: [f] } = await c.query(`SELECT tower, tower_broken, tower_check_at, rented_until, log FROM game_farms WHERE user_id = $1 FOR UPDATE`, [uid]);
  if (!f?.tower || f.tower_broken) return;
  const last = f.tower_check_at ? +new Date(f.tower_check_at) : Date.now(), end = Math.min(Date.now(), +new Date(f.rented_until));
  const hours = Math.floor((end - last) / 3600e3);
  if (!f.tower_check_at) { await c.query(`UPDATE game_farms SET tower_check_at = now() WHERE user_id = $1`, [uid]); return; }
  if (hours < 1) return;
  let broke = false;
  for (let i = 0; i < Math.min(hours, 48) && !broke; i++) broke = Math.random() < 0.08;
  const log = broke ? [{ at: new Date(), text: "💧💥 Elromlott a víztorony! Javításig nem gyorsítja a növekedést." }, ...(Array.isArray(f.log) ? f.log : [])].slice(0, 15) : f.log;
  await c.query(`UPDATE game_farms SET tower_check_at = $2, tower_broken = $3, log = $4 WHERE user_id = $1`, [uid, new Date(last + hours * 3600e3), broke, JSON.stringify(log)]);
}
async function farmView(c, pl) {
  await towerWear(c, pl.user_id);
  const { rows: [f] } = await c.query(`SELECT rented_until, worker_until, tower, tower_broken, replant, log FROM game_farms WHERE user_id = $1`, [pl.user_id]);
  if (!f) return null;
  const { rows: beds } = await c.query(`SELECT bed, crop, planted_at, grow_min FROM game_farm_beds WHERE user_id = $1 ORDER BY bed`, [pl.user_id]);
  return { ...f, beds, plots: farmBeds(levelOf(pl.farm_xp || 0)), towerRepair: TOWER_REPAIR };
}
const atFarm = uid => at(uid, "tanya");
async function farmOf(c, uid) {
  const { rows: [f] } = await c.query(`SELECT * FROM game_farms WHERE user_id = $1 FOR UPDATE`, [uid]);
  if (!farmLive(f)) throw err(400, "Előbb bérelj földet Gyuri gazdától.");
  return f;
}
router.post("/farm/rent", handle((req, uid) => {
  atFarm(uid);
  const days = [1, 3, 7].includes(+req.body.days) ? +req.body.days : 1;
  return tx(uid, async (c, pl) => {
    const cost = FARM_RENT * farmBeds(levelOf(pl.farm_xp || 0)) * days;   // 12-06 (g): ágyásonként
    if (pl.coins < cost) throw err(400, `A bérleti díj ${moneyText(cost)}.`);
    await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, cost]); pl.coins -= cost;
    await c.query(`INSERT INTO game_farms (user_id, rented_until) VALUES ($1, now() + make_interval(days => $2))
                   ON CONFLICT (user_id) DO UPDATE SET rented_until = GREATEST(game_farms.rented_until, now()) + make_interval(days => $2)`, [uid, days]);
    return { ...(await state(c, pl)), msg: `🧑‍🌾 „Kezet rá!” — a bérföld még ${days} napig a tiéd.` };
  });
}));
router.post("/farm/plant", handle((req, uid) => {
  atFarm(uid);
  const crop = String(req.body.crop || ""), C = CROPS[crop];
  if (!C) throw err(400, "Ilyen vetőmagja nincs Gyurinak.");
  const all = !!req.body.all, one = parseInt(req.body.bed);
  return tx(uid, async (c, pl) => {
    const f = await farmOf(c, uid), L = levelOf(pl.farm_xp || 0);
    if (C.lvl > L) throw err(400, `Ehhez ${C.lvl}. szintű Gazdálkodás kell.`);
    const { rows: used } = await c.query(`SELECT bed FROM game_farm_beds WHERE user_id = $1`, [uid]);
    const taken = new Set(used.map(r => r.bed)), N = farmBeds(L);
    const free = [...Array(N).keys()].filter(i => !taken.has(i));
    const cnt = Math.max(1, Math.min(N, parseInt(req.body.count) || 1));
    const targets = all ? free : [one, ...free.filter(i => i > one), ...free.filter(i => i < one)].slice(0, cnt);   // a koppintott ágyástól előre haladva ennyi üres ágyásba
    if (!all && (one < 0 || one >= N)) throw err(400, `Ez az ágyás még nem a tiéd (most ${N} ágyásod van; szintenként több jár).`);
    if (!all && taken.has(one)) throw err(400, "Ebben már nő valami — előbb gyomláld ki.");
    if (!targets.length) throw err(400, "Nincs üres ágyásod.");
    const k = Math.min(targets.length, Math.floor(pl.coins / C.seed));
    if (k < 1) throw err(400, `A vetőmag ${moneyText(C.seed)}.`);
    const g = cropMinutes(crop, { can: (await farmGear(c, uid)).can, tower: f.tower && !f.tower_broken });
    for (const i of targets.slice(0, k)) await c.query(`INSERT INTO game_farm_beds (user_id, bed, crop, planted_at, grow_min) VALUES ($1,$2,$3,now(),$4)`, [uid, i, crop, g]);
    await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, C.seed * k]); pl.coins -= C.seed * k;
    return { ...(await state(c, pl)), msg: `🌱 Elvetve: ${ITEMS[crop].name} × ${k} ágyás (−${moneyText(C.seed * k)}) · ${Math.round(g)} perc múlva érik.` };
  });
}));
router.post("/farm/harvest", handle((req, uid) => {
  atFarm(uid);
  const all = !!req.body.all, one = parseInt(req.body.bed);
  return tx(uid, async (c, pl) => {
    const f = await farmOf(c, uid), gear = await farmGear(c, uid);
    const { rows: beds } = await c.query(`SELECT * FROM game_farm_beds WHERE user_id = $1 ${all ? "" : "AND bed = $2"}`, all ? [uid] : [uid, one]);
    const now = Date.now(), got = {}; let xp = 0, again = 0;
    for (const b of beds) {
      if (+new Date(b.planted_at) + b.grow_min * 60e3 > now) continue;
      const r = await harvestBed(c, pl, f, b, now, gear, false);
      got[b.crop] = (got[b.crop] || 0) + r.n; xp += r.xp; if (r.replanted) again++;
    }
    if (!Object.keys(got).length) throw err(400, all ? "Még semmi sem érett be." : "Ez még nem érett be.");
    const txt = Object.entries(got).map(([k, v]) => `${ITEMS[k].name} ×${v}`).join(", ");
    farmLog(f, `Arattál: ${txt}`);
    await c.query(`UPDATE game_farms SET log = $2 WHERE user_id = $1`, [uid, JSON.stringify(f.log)]);
    return { ...(await state(c, pl)), msg: `🧺 +${txt} · 🌾 +${xp} XP${again ? ` · ${again} ágyás újravetve` : ""}` };
  });
}));
router.post("/farm/clear", handle((req, uid) => {
  atFarm(uid);
  return tx(uid, async (c, pl) => {
    await farmOf(c, uid);
    const r = await c.query(`DELETE FROM game_farm_beds WHERE user_id = $1 AND bed = $2`, [uid, parseInt(req.body.bed)]);
    if (!r.rowCount) throw err(400, "Ez az ágyás üres.");
    return { ...(await state(c, pl)), msg: "Kigyomláltad az ágyást." };
  });
}));
router.post("/farm/replant", handle((req, uid) => {
  atFarm(uid);
  return tx(uid, async (c, pl) => {
    await farmOf(c, uid);
    await c.query(`UPDATE game_farms SET replant = $2 WHERE user_id = $1`, [uid, !!req.body.on]);
    return { ...(await state(c, pl)), msg: req.body.on ? "Aratás után ugyanazt veted újra." : "Aratás után üresen marad az ágyás." };
  });
}));
router.post("/farm/worker", handle((req, uid) => {
  atFarm(uid);
  const days = [1, 3, 7].includes(+req.body.days) ? +req.body.days : 1;
  return tx(uid, async (c, pl) => {
    const cost = FARM_WORKER_WAGE * farmBeds(levelOf(pl.farm_xp || 0)) * days;   // 12-06 (g): ágyásonként
    await farmOf(c, uid);
    if (levelOf(pl.farm_xp || 0) < FARM_WORKER_LVL) throw err(400, `Béres ${FARM_WORKER_LVL}. szintű Gazdálkodástól fogadható.`);
    if (pl.coins < cost) throw err(400, `A béres bére ${moneyText(cost)}.`);
    await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, cost]); pl.coins -= cost;
    await c.query(`UPDATE game_farms SET worker_until = GREATEST(COALESCE(worker_until, now()), now()) + make_interval(days => $2) WHERE user_id = $1`, [uid, days]);
    return { ...(await state(c, pl)), msg: `👨‍🌾 Feri, a béres még ${days} napig gondozza a földedet: arat és újravet, akkor is, ha nem vagy itt.` };
  });
}));
router.post("/farm/tower/repair", handle((req, uid) => {
  atFarm(uid);
  return tx(uid, async (c, pl) => {
    const f = await farmOf(c, uid);
    if (!f.tower || !f.tower_broken) throw err(400, "A víztorony rendben van.");
    if (pl.coins < TOWER_REPAIR.fee) throw err(400, `A javítás díja ${moneyText(TOWER_REPAIR.fee)}.`);
    for (const [it, n] of Object.entries(TOWER_REPAIR.in)) await takeItem(c, uid, it, n);
    await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, TOWER_REPAIR.fee]); pl.coins -= TOWER_REPAIR.fee;
    await c.query(`UPDATE game_farms SET tower_broken = false, tower_check_at = now() WHERE user_id = $1`, [uid]);
    return { ...(await state(c, pl)), msg: "🔧 Megjavítottad a víztornyot: újra csobog a víz, és minden gyorsabban nő (a következő vetéstől)." };
  });
}));
router.post("/farm/tower", handle((req, uid) => {
  atFarm(uid);
  return tx(uid, async (c, pl) => {
    const f = await farmOf(c, uid);
    if (f.tower) throw err(400, "Már áll a víztornyod.");
    if (levelOf(pl.farm_xp || 0) < FARM_TOWER.lvl) throw err(400, `A víztoronyhoz ${FARM_TOWER.lvl}. szintű Gazdálkodás kell.`);
    if (pl.coins < FARM_TOWER.fee) throw err(400, `Az építés díja ${moneyText(FARM_TOWER.fee)}.`);
    for (const [it, n] of Object.entries(FARM_TOWER.in)) await takeItem(c, uid, it, n);
    await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, FARM_TOWER.fee]); pl.coins -= FARM_TOWER.fee;
    await c.query(`UPDATE game_farms SET tower = true, tower_broken = false, tower_check_at = now() WHERE user_id = $1`, [uid]);
    return { ...(await state(c, pl)), msg: "💧 Felépült a víztorony! Mostantól minden 25%-kal gyorsabban nő (a következő vetéstől)." };
  });
}));

/* ── Gyártási rend: a munkahelyeden beállított, időzíthető tömeggyártás; a kész áru a táskába vagy egyenesen a városi boltba ── */
async function jobTick(c, pl) {
  const { rows: jobs } = await c.query(`SELECT * FROM game_jobs WHERE user_id = $1 AND status = 'run' ORDER BY id FOR UPDATE`, [pl.user_id]);
  if (!jobs.length) return;
  const now = Date.now();
  for (const j of jobs) {
    const r = RECIPES[j.recipe];
    if (!r) { await c.query(`UPDATE game_jobs SET status = 'stopped', note = 'Ismeretlen recept', updated_at = now() WHERE id = $1`, [j.id]); continue; }
    const skill = skillOf(j.recipe), col = XPCOL[skill], dur = jobMins(j.recipe, lvl(pl, skill)) * 60e3 * (workshopActive(pl.workshops, r.station) ? WORKSHOP_FX.speed : 1);   // 12-06 (g): saját műhelysarokban gyorsabb
    let t = j.next_at ? +new Date(j.next_at) : null, done = j.done, status = "run", note = j.note, earned = j.earned, xp = 0, gain = 0;
    const made = j.made || {}, shop = j.dest === "sell" ? sellShopFor(j.recipe) : null;
    for (let k = 0; k < 400; k++) {
      if (t == null) {                                    // új adag indul
        if (done >= j.total) { status = "done"; break; }
        const start = Math.max(+new Date(j.start_at), j.last_end || 0);
        if (start > now) break;
        let ok = true;
        const cm = Number(j.cost_mult) || 1;   // a kicsi segéd kétszer annyi anyagot használ el (saját műhelysarokban másfélszer)
        for (const [it, n] of Object.entries(r.in)) {
          const { rows: [{ s }] } = await c.query(`SELECT COALESCE(sum(qty), 0)::int s FROM game_items WHERE user_id = $1 AND item = $2`, [pl.user_id, it]);
          if (s < Math.ceil(n * cm)) { ok = false; note = `Elfogyott: ${ITEMS[it].name}`; break; }
        }
        if (!ok) { status = "stopped"; break; }
        // 12-06 (f): az egyik adag anyag a munkára megy, a többlet (a „kétszeres költség” fele) a műhely polcára kerül, nem vész el
        j.cap = await takeInputs(c, pl.user_id, r, 1);
        if (cm > 1) {
          const dest = HELPER_STOCK[r.station];
          for (const [it, n] of Object.entries(r.in)) {
            const tk = await takeItem(c, pl.user_id, it, Math.ceil(n * (cm - 1)));
            if (dest) for (const [q, k] of tk) await stockAdd(c, dest, it, k, q);
          }
        }
        t = start + dur;
      }
      if (t > now) break;
      // kész egy adag
      const score = Math.max(0, Math.min(100, (pl.skill_avg?.[skill] ?? 60) + (Math.random() * 16 - 8)));
      const q = Math.min(qualityOf([score]), j.cap || 3);
      if (q) {
        made[q] = (made[q] || 0) + r.out;
        if (shop) {
          const g = sellPrice(j.recipe, q) * r.out; gain += g; earned += g;
          if (STOCKED.includes(shop)) await stockAdd(c, shop, j.recipe, r.out, q);
          await contrib(c, shop, pl.user_id, r.out, g);
        } else await addItem(c, pl.user_id, j.recipe, q, r.out);
      } else made.fail = (made.fail || 0) + 1;
      xp += Math.max(1, Math.round(r.xp * 0.5));
      done++; j.last_end = t; t = null;
      if (done >= j.total) { status = "done"; break; }
    }
    if (xp) { await c.query(`UPDATE game_players SET ${col} = ${col} + $2 WHERE user_id = $1`, [pl.user_id, xp]); pl[col] = (pl[col] || 0) + xp; }
    if (gain) { await c.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [pl.user_id, gain]); pl.coins += gain; }
    await c.query(`UPDATE game_jobs SET done = $2, next_at = $3, status = $4, note = $5, made = $6, earned = $7, cap = $8, updated_at = now() WHERE id = $1`,
      [j.id, done, t == null ? null : new Date(t), status, note, made, earned, j.cap ?? null]);
  }
}
router.post("/jobs/add", handle((req, uid) => {
  const recipe = String(req.body.recipe || ""), r = RECIPES[recipe];
  if (!r) throw err(400, "Ismeretlen recept.");
  if (atStation(uid, r.station).map.startsWith("melyseg")) throw err(400, "A kicsi segéd nem jön le a kazamatába — itt magadnak kell elkészítened.");
  const dest = req.body.dest === "sell" ? "sell" : "bag";
  let start = req.body.start ? new Date(req.body.start) : new Date();
  if (isNaN(start)) throw err(400, "Hibás kezdési idő.");
  if (start < Date.now()) start = new Date();
  if (start - Date.now() > 24 * 3600e3) throw err(400, "Legfeljebb 24 órával előre lehet ütemezni.");
  if (dest === "sell" && !sellShopFor(recipe)) throw err(400, "Ezt egyik városi bolt sem veszi át.");
  return tx(uid, async (c, pl) => {
    const skill = skillOf(recipe), L = lvl(pl, skill);
    if (r.lvl > L) throw err(400, `Ehhez ${r.lvl}. szint kell.`);
    if (!knowsRecipe(pl.recipes, recipe)) throw err(400, "Ezt a receptet még nem ismered — a kicsi segéd sem tudja elkészíteni.");
    const count = Math.max(1, Math.min(jobMax(L), parseInt(req.body.count) || 1));
    const { rows: [busyJob] } = await c.query(`SELECT recipe FROM game_jobs WHERE user_id = $1 AND status = 'run' LIMIT 1`, [uid]);
    if (busyJob) throw err(400, `A kicsi segéd már dolgozik: ${ITEMS[busyJob.recipe]?.name || busyJob.recipe}. Egyszerre csak egy dologra kérheted meg.`);
    const cm = workshopActive(pl.workshops, r.station) ? WORKSHOP_FX.costMult : 2;   // 12-06 (g): saját műhelysarokban csak másfélszeres anyag
    await c.query(`INSERT INTO game_jobs (user_id, recipe, total, start_at, dest, cost_mult) VALUES ($1,$2,$3,$4,$5,$6)`, [uid, recipe, count, start, dest, cm]);
    const mins = Math.round(jobMins(recipe, L) * count);
    return { ...(await state(c, pl)), msg: `🧒 A kicsi segéd munkába állt: ${count} adag ${ITEMS[recipe].name} (${start - Date.now() > 60e3 ? `kezdés ${start.toLocaleTimeString("hu-HU", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Budapest" })}` : "már indul"}, kb. ${mins >= 60 ? `${Math.floor(mins / 60)} óra ${mins % 60} perc` : `${mins} perc`}).` };
  });
}));
router.post("/jobs/cancel", handle((req, uid) => tx(uid, async (c, pl) => {
  const { rows: [j] } = await c.query(`SELECT * FROM game_jobs WHERE id = $1 AND user_id = $2 AND status = 'run' FOR UPDATE`, [parseInt(req.body.id), uid]);
  if (!j) throw err(400, "Ez a gyártás már nem fut.");
  if (j.next_at && new Date(j.next_at) > new Date()) for (const [it, n] of Object.entries(RECIPES[j.recipe]?.in || {})) await addItem(c, uid, it, 0, n);   // a félkész adag anyaga visszajár (12-06: a többlet már a műhely polcán van)
  await c.query(`UPDATE game_jobs SET status = 'stopped', note = 'Leállítottad', next_at = NULL, updated_at = now() WHERE id = $1`, [j.id]);
  return { ...(await state(c, pl)), msg: "Leállítva; a félkész adag hozzávalóit visszakaptad." };
})));
/* percenként: a futó gyártások és a béresek akkor is dolgoznak, ha senki sincs fent */
setInterval(async () => {
  try {
    const { rows } = await pool.query(`SELECT DISTINCT user_id FROM game_jobs WHERE status = 'run' AND COALESCE(next_at, start_at) <= now()
      UNION SELECT user_id FROM game_farms WHERE worker_until > now() AND rented_until > now()`);
    for (const { user_id } of rows) await tx(user_id, async (c, pl) => { await jobTick(c, pl); await farmTick(c, pl); }).catch(e => console.error("[játék] háttérmunka:", e.message));
  } catch (e) { console.error("[játék] háttérmunka:", e.message); }
}, 60e3).unref();


/* ══ 12-07: véletlen események a Nagy vadonban ══
   Csak a vadonban, és csak ha NEM az úton jársz: lépésenként kis eséllyel (játékosonként 4 perc szünettel) felbukkan valami.
   A játékos párbeszédben választ (event/act), a rejtett bolt és a vándorkereskedő árul is (event/buy). Az esemény 3 percig él.
   Felfedezett események: game_discover kind 'event' (később a Naplóba). Tervben: állandó titkos helyek, többrészes történet (elveszett vándor). */
const EV_PENDING = new Map(), EV_COOL = new Map(), EV_CHANCE = 0.008, EV_COOL_MS = 4 * 60e3, EV_TTL = 3 * 60e3;
const VG = () => MAPS.vadon.grid;
const evNear = (p, ch, r = 3) => { const g = VG(); for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (ch.includes(g[p.y + dy]?.[p.x + dx])) return true; return false; };
const evNight = () => { const h = +new Date().toLocaleString("en-GB", { timeZone: "Europe/Budapest", hour: "2-digit", hour12: false }); return h >= 20 || h < 5; };
const pickW = list => { const tot = list.reduce((a, e) => a + e.w, 0); let x = Math.random() * tot; for (const e of list) { x -= e.w; if (x <= 0) return e; } return list.at(-1); };
const RAW_SHOP = ["vaserc", "rezerc", "szen", "fa", "bor", "vaszon", "ezusterc", "fanedv", "farkashus", "gomba", "levendula", "csalan", "mez", "selyem", "aranyrog"];
async function seenEvent(c, uid, id) { const r = await c.query(`INSERT INTO game_discover (user_id, kind, key) VALUES ($1, 'event', $2) ON CONFLICT DO NOTHING`, [uid, id]); return r.rowCount > 0; }
const WILD_EVENTS = [
  { id: "bolt", w: 10, icon: "🧺", title: "Rejtett kis üzlet", cond: p => evNear(p, "t"),
    text: "Egy kapucnis idegen int a fák közül: „Psszt! Nem érdekel egy kis rejtett üzlet? Jó áron adom… és senkinek egy szót se!”",
    choices: [["open", "🛒 Megnézem az áruját"], ["no", "Nem, köszönöm"]],
    shop: () => { const out = [], pool = [...RAW_SHOP].sort(() => Math.random() - 0.5).slice(0, 4 + crypto.randomInt(3));
      for (const it of pool) if (ITEMS[it]) { const q = hasQ(it) ? 2 + (Math.random() < 0.2 ? 1 : 0) : 0; out.push({ item: it, q, qty: 3 + crypto.randomInt(6), price: Math.max(1, Math.round(ITEMS[it].value * (0.55 + Math.random() * 0.2))) }); }
      if (Math.random() < 0.12) { const gs = Object.keys(GEAR).filter(id => GEAR[id].slot !== "eszkoz" && GEAR[id].tier <= 3); const it = gs[crypto.randomInt(gs.length)]; out.push({ item: it, q: 2, qty: 1, price: Math.round(ITEMS[it].value * 0.7) }); }
      return out; } },
  { id: "gomba", w: 9, icon: "🍄", title: "A különleges gomba", cond: p => evNear(p, "t"),
    text: "Egy öreg tölgy tövében halványan dereng valami: világító gomba! Ritka kincs — az alkimisták sokat adnak érte.",
    choices: [["take", "🍄 Óvatosan leszedem"], ["no", "Hagyom, hadd világítson"]],
    act: { take: async (c, pl) => { const n = 1 + (Math.random() < 0.3 ? 1 : 0), q = 2 + (Math.random() < 0.35 ? 1 : 0); await addItem(c, pl.user_id, "fenygomba", q, n); return { msg: `+${n} Világító gomba ${"★".repeat(q)}`, items: [["fenygomba", n]] }; } } },
  { id: "roka", w: 7, icon: "🦊", title: "Bajba jutott róka", cond: () => true,
    text: "Egy kis róka belegabalyodott egy csipkebokorba, és ijedten nyüszít.",
    choices: [["help", "🤲 Kiszabadítom"], ["no", "Továbbmegyek"]],
    act: { help: async (c, pl) => { await c.query(`UPDATE game_players SET farm_xp = farm_xp + 12 WHERE user_id = $1`, [pl.user_id]);
      await c.query(`INSERT INTO game_discover (user_id, kind, key) VALUES ($1, 'event', 'roka_mento') ON CONFLICT DO NOTHING`, [pl.user_id]);
      return { msg: "Óvatosan kibontod a tüskék közül. A róka egy pillanatig rád néz, aztán elszalad. (+12 Gazdálkodás XP) Ki tudja, talán még találkoztok…" }; } } },
  { id: "roka_vissza", w: 3, icon: "🦊", title: "A róka visszatér", cond: (p, f) => f.has("roka_mento"),
    text: "Egy ismerős kis róka bukkan elő a bokorból — az, akit kiszabadítottál! Valamit hoz a szájában, és leteszi eléd.",
    choices: [["take", "🎁 Köszönöm, kis barátom!"]],
    act: { take: async (c, pl) => { const pool = [["fenygomba", 2, 3], ["erositoko", 1, 0], ["rubin", 1, 0], ["selyem", 2, 0], ["terkepdarab", 1, 0]], [it, n, q] = pool[crypto.randomInt(pool.length)];
      await addItem(c, pl.user_id, it, q, n); return { msg: `A róka ajándéka: ${n} × ${ITEMS[it].name}`, items: [[it, n]] }; } } },
  { id: "hatizsak", w: 8, icon: "🎒", title: "Elhagyott hátizsák", cond: () => true,
    text: "Egy mohos, régi hátizsák hever a fűben. Az utazó, akié volt, mintha rég járt volna erre…",
    choices: [["open", "🔍 Átkutatom"], ["no", "Nem az enyém, hagyom"]],
    act: { open: async (c, pl) => { const gold = 10 + crypto.randomInt(31), got = []; await c.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [pl.user_id, gold]);
      for (let k = 0; k < 1 + crypto.randomInt(2); k++) { const it = deepIngredient(2); if (it) { const q = hasQ(it) ? 2 : 0; await addItem(c, pl.user_id, it, q, 1); got.push([it, 1]); } }
      let extra = ""; if (Math.random() < 0.18) { await addItem(c, pl.user_id, "terkepdarab", 0, 1); got.push(["terkepdarab", 1]); extra = " Egy régi térkép szakadt darabja is lapul benne!"; }
      else if (Math.random() < 0.3) extra = " Egy elázott levél is: „…ha ezt olvasod, a nagy fa alatt keresd…” — a többi olvashatatlan.";
      return { msg: `+${gold} bronz és ${got.map(([i, n]) => `${n} ${ITEMS[i].name}`).join(", ") || "semmi más"}.${extra}`, items: got }; } } },
  { id: "kereskedo", w: 2, icon: "🧙", title: "Titokzatos vándorkereskedő", cond: () => true,
    text: "Csilingelés a fák között: egy tarka köpenyes vándorkereskedő tűnik fel. „Ritkán járok erre, kalandor. Holnap már máshol leszek!”",
    choices: [["open", "🛒 Mit árulsz?"], ["no", "Most nem"]],
    shop: () => { const out = []; const rc = deepRecipe(3 + crypto.randomInt(5)); if (rc) out.push({ item: rc, q: 0, qty: 1, price: Math.round(ITEMS[rc].value * 1.2) });
      const gem = ["rubin", "smaragd", "topaz", "ametiszt"][crypto.randomInt(4)]; out.push({ item: gem, q: 0, qty: 2, price: Math.round(ITEMS[gem].value * 1.1) });
      out.push({ item: "erositoko", q: 0, qty: 2, price: Math.round(ITEMS.erositoko.value * 1.1) }, { item: "fenygomba", q: 3, qty: 2, price: 40 }, { item: "lelekkristaly", q: 0, qty: 1, price: Math.round((ITEMS.lelekkristaly.value || 80) * 1.3) });
      return out; } },
  { id: "szentjanos", w: 8, icon: "✨", title: "Szentjánosbogarak", cond: () => evNight(),
    text: "Apró fények táncolnak a fűszálak fölött, és mintha hívnának — egy irányba úsznak a fák közé.",
    choices: [["follow", "✨ Követem őket"], ["no", "Most nem tévedek el"]],
    act: { follow: async (c, pl) => { await addItem(c, pl.user_id, "vadvirag", 3, 3); await addItem(c, pl.user_id, "fenygomba", 3, 1);
      await c.query(`UPDATE game_players SET alch_xp = alch_xp + 15 WHERE user_id = $1`, [pl.user_id]);
      return { msg: "A fények egy eldugott, holdfényes tisztásra vezetnek. Itt minden virág ragyog: +3 Vadvirág ★★★, +1 Világító gomba ★★★, +15 Alkímia XP.", items: [["vadvirag", 3], ["fenygomba", 1]] }; } } },
  { id: "mokus", w: 6, icon: "🐿️", title: "Lopós mókus", cond: p => evNear(p, "t"),
    text: "Egy szemtelen mókus hirtelen a táskádba ugrik, és már szalad is valamivel!",
    choices: [["chase", "🏃 Utána!"], ["let", "Hadd vigye…"]],
    act: { chase: async (c, pl) => mokus(c, pl, Math.random() < 0.5), let: async (c, pl) => mokus(c, pl, false) } },
  { id: "kutya", w: 5, icon: "🐕", title: "Kincset ásó kutya", cond: () => true,
    text: "Egy foltos kutya lelkesen ás egy fa tövében, aztán büszkén eléd teszi, amit talált.",
    choices: [["take", "🐾 Mit találtál, kutyus?"]],
    act: { take: async (c, pl) => { const pool = [["vaserc", 3, 2], ["rezerc", 2, 2], ["ezusterc", 1, 2], ["regi_kalap", 1, 0], ["terkepdarab", 1, 0], ["bor", 1, 2], ["fenygomba", 1, 2]], [it, n, q] = pool[crypto.randomInt(pool.length)];
      const gold = crypto.randomInt(2) ? 5 + crypto.randomInt(16) : 0; await addItem(c, pl.user_id, it, q, n); if (gold) await c.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [pl.user_id, gold]);
      return { msg: `A kutya ajándéka: ${n} × ${ITEMS[it].name}${gold ? ` és ${gold} rozsdás bronz` : ""}. Megvakargatod a füle tövét.`, items: [[it, n]] }; } } },
  { id: "piknik", w: 5, icon: "🧺", title: "Piknikező utazó", cond: () => true,
    text: "Egy idős utazó piknikezik a fűben, és barátságosan int: „Gyere, ülj le, jut neked is!”",
    choices: [["sit", "🥪 Leülök egy kicsit"], ["no", "Köszönöm, sietek"]],
    act: { sit: async (c, pl) => { const e = energyNow(pl); await setEnergy(c, pl, Math.min(e.max, e.now + 20)); await addItem(c, pl.user_id, "kenyer", 2, 1);
      return { msg: "Kenyér, sajt, mesék a régi időkről. Felfrissültél: ⚡ +20, és az útra is kapsz egy kenyeret.", items: [["kenyer", 1]] }; } } },
  { id: "feszek", w: 6, icon: "🪺", title: "Madárfészek", cond: p => evNear(p, "t"),
    text: "Egy lehullott madárfészek a fűben — a madarak már rég elköltöztek belőle.",
    choices: [["look", "🔍 Belenézek"]],
    act: { look: async (c, pl) => { if (Math.random() < 0.5) { await addItem(c, pl.user_id, "tojas", 2, 2); return { msg: "Két ép tojás maradt benne. (+2 Tojás ★★)", items: [["tojas", 2]] }; }
      await addItem(c, pl.user_id, "toll", 0, 2 + crypto.randomInt(3)); return { msg: "Puha, színes tollak bélelik. Elteszed őket.", items: [["toll", 2]] }; } } },
  { id: "torpe", w: 4, icon: "🧔", title: "Gombaszedő törpe", cond: p => evNear(p, "t"),
    text: "Egy pöttöm, szakállas törpe kosárral a karján: „Három közönséges gombáért adok egy világítót. Na, áll az alku?”",
    choices: [["trade", "🍄 Cserélek (3 Gomba → 1 Világító gomba)"], ["no", "Most nincs nálam"]],
    act: { trade: async (c, pl) => { await takeItem(c, pl.user_id, "gomba", 3); await addItem(c, pl.user_id, "fenygomba", 2, 1); return { msg: "„Jó üzlet volt!” — kuncog a törpe, és már el is tűnt a bokrok között.", items: [["fenygomba", 1]] }; } } },
  { id: "kalap", w: 3, icon: "🎩", title: "Elveszett kalap", cond: p => evNear(p, "t"),
    text: "Egy régi, tollas kalap akadt fel egy ágra. Gazdája sehol.",
    choices: [["take", "🎩 Megtartom"], ["no", "Hagyom, hátha visszajön érte"]],
    act: { take: async (c, pl) => { await addItem(c, pl.user_id, "regi_kalap", 0, 1); return { msg: "A kalap a tiéd. Kicsit kopott, de elegáns!", items: [["regi_kalap", 1]] }; } } },
  { id: "szarvas", w: 0.5, once: true, icon: "🦌", title: "Az erdő szelleme", cond: p => evNear(p, "t", 4), legend: true,
    text: "A fák között egy hófehér szarvas áll, és rád néz. Aztán lassan elindul — mintha azt akarná, hogy kövesd.",
    choices: [["follow", "🦌 Követem"], ["no", "Nem merem"]],
    act: { follow: async (c, pl) => { await addItem(c, pl.user_id, "szarvasagancs", 0, 1); for (const col of ["farm_xp", "alch_xp", "wood_xp"]) await c.query(`UPDATE game_players SET ${col} = ${col} + 40 WHERE user_id = $1`, [pl.user_id]);
      return { msg: "Egy titkos, napfényes tisztásra vezet. Ott elhullajtja az agancsát, és eltűnik a fényben. Legendás emléket szereztél! (+40 XP három szakmában)", items: [["szarvasagancs", 1]] }; } } },
  { id: "ezerfa", w: 0.4, once: true, icon: "🌳", title: "Az ezeréves fa", cond: p => evNear(p, "t", 4), legend: true,
    text: "Egy hatalmas, ezüstös lombú fa áll előtted — eddig sosem láttad itt. A törzse lassan lélegzik, és egyetlen mag hull a lábad elé.",
    choices: [["take", "🌱 Elteszem a magot"]],
    act: { take: async (c, pl) => { await addItem(c, pl.user_id, "ezeres_mag", 0, 1); return { msg: "Az Ezeréves mag a tiéd. Mire visszanézel, a fa már nincs ott…", items: [["ezeres_mag", 1]] }; } } },
  /* ── 12-07 (b): egyszeri kalandok (once) — ha megtörtént, a Naplóba kerül (🏅 Kalandok), és nálad többé nem ismétlődik ── */
  { id: "arany_mokus", w: 1.2, once: true, icon: "🐿️", title: "Az arany mókus", cond: p => evNear(p, "t"),
    text: "Egy teljesen aranyszínű mókus szalad át előtted, megáll egy fa tövében, elás valamit — aztán rád kacsint, és eltűnik.",
    choices: [["dig", "🌰 Megnézem, mit ásott el"]],
    act: { dig: async (c, pl) => { await addItem(c, pl.user_id, "aranydio", 0, 1); return { msg: "Egy csillogó aranydió! A mókus a fa tetejéről figyel, mintha azt mondaná: „Megérdemled.”", items: [["aranydio", 1]] }; } } },
  { id: "feher_roka", w: 1, once: true, icon: "🦊", title: "A fehér róka", cond: p => evNear(p, "t"),
    text: "Egy hófehér róka bukkan elő, és csendben követni kezd. Ha megállsz, ő is megáll.",
    choices: [["follow", "🤫 Hagyom, és csendben követem, amerre ő megy"], ["shoo", "Hess!"]],
    act: { follow: async (c, pl) => { await addItem(c, pl.user_id, "fenygomba", 3, 2); await addItem(c, pl.user_id, "vadvirag", 3, 4);
      return { msg: "A róka egy rejtett, napfényes tisztásra vezet, ahol világító gombák és csodaszép virágok nőnek. Aztán eltűnik a fák között.", items: [["fenygomba", 2], ["vadvirag", 4]] }; },
      shoo: async () => ({ msg: "A fehér róka elszalad. Talán egyszer még visszatér…", noSeen: true }) } },
  { id: "sundiszno", w: 1.2, once: true, icon: "🦔", title: "A sündisznó szállítmánya", cond: () => true,
    text: "Egy sündisznó almákat görget maga előtt a tüskéin — de egy alma elgurult, és a sün tanácstalanul néz utána.",
    choices: [["help", "🍎 Visszagurítom neki"]],
    act: { help: async (c, pl) => { await addItem(c, pl.user_id, "alma", 2, 3); return { msg: "A sün hálásan prüszköl, és két almát otthagy neked. Hármat. Jó, négyet nem.", items: [["alma", 3]] }; } } },
  { id: "bagoly", w: 1, once: true, icon: "🦉", title: "Az öreg bagoly", cond: p => evNear(p, "t"),
    text: "Egy öreg bagoly szól le az ágról: „Kérdezek, vándor. Minél többet veszel el belőle, annál nagyobb lesz. Mi az?”",
    choices: [["gödör", "🕳️ A gödör"], ["fa", "🌳 A fa"], ["folyo", "🌊 A folyó"]],
    act: { "gödör": async (c, pl) => { await addItem(c, pl.user_id, "terkepdarab", 0, 1); await c.query(`UPDATE game_players SET coins = coins + 50 WHERE user_id = $1`, [pl.user_id]);
      return { msg: "„Bölcs vagy” — huhogja a bagoly, és egy régi térképdarabot ejt a lábad elé. Alatta egy kis erszény is lapult (+50 bronz).", items: [["terkepdarab", 1]] }; },
      fa: async () => ({ msg: "A bagoly csalódottan elfordítja a fejét. Talán egyszer újra kérdez…", noSeen: true }),
      folyo: async () => ({ msg: "A bagoly csalódottan elfordítja a fejét. Talán egyszer újra kérdez…", noSeen: true }) } },
  { id: "nyul", w: 2, once: true, icon: "🐇", title: "A bokor támadása", cond: p => evNear(p, "n"),
    text: "Ahogy elhaladsz egy bokor mellett, valami hatalmas zörgéssel kiugrik belőle!",
    choices: [["scream", "😱 Aaaa!"]],
    act: { scream: async () => ({ msg: "…egy nyúl volt. Már messze jár. Senki sem látta, igaz? 😅" }) } },
  { id: "rossz_irany", w: 1.5, once: true, icon: "🧭", title: "Rossz irányba!", cond: () => true,
    text: "Egy vándor megállít: „Elnézést, a város merre van?” Mielőtt válaszolnál, rájössz, hogy fogalmad sincs.",
    choices: [["guess", "👉 „Arra… azt hiszem.”"]],
    act: { guess: async (c, pl) => { await addItem(c, pl.user_id, "terkepdarab", 0, 1);
      return { msg: "„Ugyan, ugyan” — nevet a vándor —, „én itt nőttem fel! Tessék, ezzel nem tévedsz el.” — és a kezedbe nyom egy térképdarabot.", items: [["terkepdarab", 1]] }; } } },
  { id: "szarka", w: 1.5, once: true, icon: "🐦‍⬛", title: "A tolvaj szarka", cond: p => evNear(p, "t"),
    text: "Egy szarka lecsap, kikap valamit a táskádból, és felrepül vele egy magas fa tetejére!",
    choices: [["climb", "🧗 Felmászom érte (⚡10)"], ["let", "Hadd legyen az övé"]],
    act: { climb: async (c, pl) => { const e = energyNow(pl); if (e.now < 10) throw err(400, "Ehhez nincs elég energiád (⚡10)."); await setEnergy(c, pl, e.now - 10);
      await addItem(c, pl.user_id, "toll", 0, 3); await c.query(`UPDATE game_players SET coins = coins + 25 WHERE user_id = $1`, [pl.user_id]);
      return { msg: "A fészekben megvan, amit elvitt — és még pár fényes bronz meg toll is (+25 bronz). A szarka sértődötten károg.", items: [["toll", 3]] }; },
      let: async () => ({ msg: "A szarka büszkén kárörög a fa tetején. Hát… jó szórakozást." }) } },
  { id: "mehek", w: 1.5, once: true, icon: "🐝", title: "A méhek bosszúja", cond: p => evNear(p, "t"),
    text: "Véletlenül nekidőlsz egy odvas fának — és az odú hirtelen nagyon hangosan zümmögni kezd.",
    choices: [["run", "🏃 FUSS!"], ["calm", "🍯 Nyugodtan, lassan elveszem a mézet"]],
    act: { run: async () => ({ msg: "Fél perc vágta, három csípés. Legközelebb nem dőlsz neki minden fának." }),
      calm: async (c, pl) => { await addItem(c, pl.user_id, "mez", 3, 2); return { msg: "Pár csípés árán két lép mézet szereztél. Kicsit dagadt az orrod, de megérte.", items: [["mez", 2]] }; } } },
  { id: "kecske", w: 1.2, once: true, icon: "🐐", title: "Az eltévedt kecske", cond: () => true,
    text: "Egy kecske követni kezd. Bárhová mész, ott van. Bégetve.",
    choices: [["pet", "🐐 Megsimogatom"]],
    act: { pet: async (c, pl) => { await addItem(c, pl.user_id, "tej", 2, 2); return { msg: "A kecske végül megunja, és hazaballag — de előtte „hálából” hagy neked egy kis tejet. Ne kérdezd, hogyan.", items: [["tej", 2]] }; } } },
  { id: "gyanus_ko", w: 1.2, once: true, icon: "🪨", title: "A gyanús kő", cond: p => evNear(p, "x"),
    text: "Megvizsgálsz egy követ… ami hirtelen kinyitja a szemét, felpattan, és apró kőlábain elszalad!",
    choices: [["chase", "🏃 Utána!"]],
    act: { chase: async (c, pl) => { await addItem(c, pl.user_id, "erositoko", 0, 1); return { msg: "Egy kőkölyök volt! Menekülés közben elhagyott egy darabot magából — egy Erősítőkövet.", items: [["erositoko", 1]] }; } } },
  { id: "gombahaz", w: 1.2, once: true, icon: "🍄", title: "A túl nagy gomba", cond: p => evNear(p, "t"),
    text: "Egy óriási gomba alól apró ajtó nyílik, és egy aprócska lény néz ki rád: „Vendég! Rég volt vendégem!”",
    choices: [["visit", "🫖 Bekukkantok egy teára"]],
    act: { visit: async (c, pl) => { await addItem(c, pl.user_id, "fenygomba", 2, 1); const e = energyNow(pl); await setEnergy(c, pl, Math.min(e.max, e.now + 15));
      return { msg: "Gombatea, gombasüti, gombamesék. Felfrissültél (⚡ +15), és útravalónak kapsz egy világító gombát.", items: [["fenygomba", 1]] }; } } },
  { id: "nadrag", w: 1.2, once: true, icon: "👖", title: "A leesett nadrág", cond: p => evNear(p, "t"),
    text: "Egy faágon egy nadrág leng a szélben. Pár lépéssel arrébb egy nagyon zavarban lévő vándor bujkál egy bokor mögött.",
    choices: [["help", "🙈 Leszedem, és nem nézek oda"]],
    act: { help: async (c, pl) => { await c.query(`UPDATE game_players SET coins = coins + 40 WHERE user_id = $1`, [pl.user_id]); return { msg: "A vándor hálásan (és gyorsan) felöltözik, és 40 bronzot nyom a kezedbe: „Ez maradjon köztünk!”" }; } } },
  { id: "lampas", w: 1, once: true, icon: "🏮", title: "A lebegő lámpás", cond: () => evNight(),
    text: "Egy pislákoló lámpás lebeg el melletted — senki sem tartja. Lassan úszik a fák közé.",
    choices: [["follow", "🏮 Követem"]],
    act: { follow: async (c, pl) => { const gold = 40 + crypto.randomInt(41), got = []; await c.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [pl.user_id, gold]);
      for (let k = 0; k < 2; k++) { const it = deepIngredient(4); if (it) { await addItem(c, pl.user_id, it, hasQ(it) ? 3 : 0, 1); got.push([it, 1]); } }
      return { msg: `A lámpás egy benőtt kőfal tövéhez vezet, ahol egy régi ládika lapul: ${gold} bronz és ${got.map(([i]) => ITEMS[i].name).join(", ")}. A lámpás kialszik.`, items: got }; } } },
  { id: "tundergyuru", w: 1, once: true, icon: "🍄", title: "A tündérgyűrű", cond: p => evNear(p, "t"),
    text: "Gombák nőnek tökéletes körben, a közepén halvány fény táncol. Mintha zenét hallanál…",
    choices: [["step", "✨ Belépek a körbe"], ["no", "Jobb ezt nem bolygatni"]],
    act: { step: async (c, pl) => { await addItem(c, pl.user_id, "szerencse", 3, 1); return { msg: "Egy pillanatra apró szárnyak suhannak körülötted, nevetés csilingel. Amikor kilépsz, egy Szerencsefőzet van a zsebedben.", items: [["szerencse", 1]] }; },
      no: async () => ({ msg: "Okos döntés — a tündérekkel nem jó tréfálni. A fény lassan elhalványul.", noSeen: true }) } },
  { id: "ido_megall", w: 0.8, once: true, icon: "⏳", title: "Az idő megáll", cond: () => true,
    text: "Egy kis tisztáson minden mozdulatlan: a madarak a levegőben, a lepkék, a fűszálak. Csak egyetlen virág hajladozik a szélben.",
    choices: [["pick", "🌸 Leszakítom a virágot"], ["watch", "Csak nézem"]],
    act: { pick: async (c, pl) => { await addItem(c, pl.user_id, "idotlen_virag", 0, 1); return { msg: "Amint megérinted, minden újra megmozdul. A virág a kezedben marad — és sosem fog elhervadni.", items: [["idotlen_virag", 1]] }; },
      watch: async () => ({ msg: "Egy örökkévalóságig nézed — aztán egy pislantás, és minden újra mozog. Mintha meg sem történt volna." }) } },
  { id: "szellem", w: 1, once: true, icon: "👻", title: "Az elveszett szellem", cond: () => evNight(),
    text: "Egy halvány alak suttog a fák között: „A kalapom… a tollas kalapom… nem láttad?”",
    choices: [["give", "🎩 Odaadom a régi tollas kalapot"], ["no", "Sajnos nem láttam"]],
    act: { give: async (c, pl) => { await takeItem(c, pl.user_id, "regi_kalap", 1); await addItem(c, pl.user_id, "rubin", 0, 1);
      return { msg: "A szellem a fejére teszi a kalapot, és mosolyogva szertefoszlik. Ahol állt, egy rubin csillog a fűben.", items: [["rubin", 1]] }; },
      no: async () => ({ msg: "A szellem szomorúan továbblebeg. Talán ha egyszer megtalálod a kalapot…", noSeen: true }) } },
  { id: "beszelo_fa", w: 1, once: true, icon: "🌳", title: "A beszélő fa", cond: p => evNear(p, "t", 2),
    text: "Egy öreg fa kérge megmozdul, és mély hangon szól: „Ülj le, kis vándor. Mesélek neked a régi időkről, amikor még nem volt város.”",
    choices: [["listen", "👂 Meghallgatom"]],
    act: { listen: async (c, pl) => { for (const col of ["wood_xp", "alch_xp", "farm_xp"]) await c.query(`UPDATE game_players SET ${col} = ${col} + 20 WHERE user_id = $1`, [pl.user_id]);
      return { msg: "Mesél a sárkányokról, akik a kazamata mélyén alszanak, a tengerről nyugaton, és a fürdőházról északon, ahol a hegy szelleme lakik. Okosabb lettél (+20 XP három szakmában)." }; } } },
  { id: "atjaro", w: 0.7, once: true, icon: "🌀", title: "A titkos átjáró", cond: p => evNear(p, "t"),
    text: "Egy vastag fa mögött néhány pillanatra egy fénylő kapu nyílik. A túloldalán… egy másik erdő?",
    choices: [["step", "🌀 Átlépek, gyorsan!"], ["no", "Nem merem"]],
    act: { step: async (c, pl) => { const [it, q] = [["rubin", 0], ["smaragd", 0], ["csillagpor", 0]][crypto.randomInt(3)]; await addItem(c, pl.user_id, it, q, 1);
      return { msg: `Egy pillanatra egy ezüst fákkal teli világban állsz. Felkapsz valamit a földről — ${ITEMS[it].name} —, és a kapu már húz is vissza.`, items: [[it, 1]] }; },
      no: async () => ({ msg: "A kapu bezárul. Talán egyszer újra kinyílik…", noSeen: true }) } },
  { id: "oreg_1", w: 1.2, icon: "👴", title: "A magányos öregember", cond: (p, f) => !f.has("oreg_1"),
    text: "Egy idős ember ül az út mellett: „Fiatalkoromban minden este ezen az úton jártam a feleségemhez. Mindig egy holdvirágot vittem neki… Ha egyszer látsz egyet, hoznád nekem?”",
    choices: [["yes", "🌙 Keresni fogok egyet"]],
    act: { yes: async () => ({ msg: "Az öreg elmosolyodik. (Holdvirágot a Nagy vadon virágai között találhatsz — csak ha szedsz.)" }) } },
  { id: "oreg", w: 3, once: true, icon: "👴", title: "Szép emlékek", cond: (p, f, inv) => f.has("oreg_1") && inv.has("holdvirag"),
    text: "Az öregember újra ott ül. Amikor meglátja a holdvirágot a kezedben, könnyes lesz a szeme.",
    choices: [["give", "🌙 Odaadom a holdvirágot"]],
    act: { give: async (c, pl) => { await takeItem(c, pl.user_id, "holdvirag", 1); await c.query(`UPDATE game_players SET coins = coins + 150 WHERE user_id = $1`, [pl.user_id]);
      const rc = deepRecipe(4); if (rc) await addItem(c, pl.user_id, rc, 0, 1);
      return { msg: `„Pont ilyen volt…” — suttogja. Hálából egy régi erszényt (150 bronz)${rc ? ` és egy megsárgult receptet (${ITEMS[rc].name})` : ""} ad neked.`, items: rc ? [[rc, 1]] : [] }; } } },
  { id: "tanonc", w: 1.2, once: true, icon: "🪓", title: "Az eltévedt tanonc", cond: () => true,
    text: "Egy fiatal favágó-tanonc ül egy farönkön, és tanácstalanul nézi a térképét: „Eltévedtem… a városba kellene visszajutnom.”",
    choices: [["guide", "🧭 Elkísérem az útig (⚡15)"], ["no", "Mondom, merre menjen"]],
    act: { guide: async (c, pl) => { const e = energyNow(pl); if (e.now < 15) throw err(400, "Ehhez nincs elég energiád (⚡15)."); await setEnergy(c, pl, e.now - 15);
      await addItem(c, pl.user_id, "koszonolevel", 0, 1); await c.query(`UPDATE game_players SET coins = coins + 60 WHERE user_id = $1`, [pl.user_id]);
      return { msg: "Kiérve az útra a tanonc megölel, és búcsúzóul egy levelet nyom a kezedbe: „Csak otthon olvasd el!” Benne 60 bronz és egy hálás köszönet.", items: [["koszonolevel", 1]] }; },
      no: async () => ({ msg: "A tanonc bólint, és elindul. Remélhetőleg jó irányba…", noSeen: true }) } },
  { id: "lovag_1", w: 1, icon: "🛡️", title: "Az elfeledett lovag", cond: (p, f) => !f.has("lovag_1"),
    text: "Egy rozsdás páncél áll egy mohos sír mellett, mintha őrködne. A sírkövön csak ennyi: „Hazafelé tartott.” A páncél kesztyűjében egy napló.",
    choices: [["take", "📖 Elveszem a naplót"]],
    act: { take: async (c, pl) => { await addItem(c, pl.user_id, "rozsdas_naplo", 0, 1); return { msg: "A napló egy lovagé, aki a háborúból tartott haza, de sosem érkezett meg. (Tartsd magadnál — hátha egyszer kiderül, mi történt vele.)", items: [["rozsdas_naplo", 1]] }; } } },
  { id: "lovag", w: 3, once: true, icon: "🛡️", title: "Az elfeledett hős", cond: (p, f, inv) => f.has("lovag_1") && inv.has("rozsdas_naplo") && evNight(),
    text: "Éjjel egy áttetsző lovag áll az úton, mintha keresne valamit. Amikor meglátja nálad a naplót, megáll.",
    choices: [["read", "📖 Felolvasom neki az utolsó oldalt"]],
    act: { read: async (c, pl) => { await takeItem(c, pl.user_id, "rozsdas_naplo", 1); await addItem(c, pl.user_id, "lovag_gyuru", 0, 1); await c.query(`UPDATE game_players SET combat_xp = combat_xp + 150 WHERE user_id = $1`, [pl.user_id]);
      return { msg: "„…hazafelé tartottam.” A lovag lehajtja a fejét, majd felnéz — és mosolyog. „Köszönöm. Most már hazamehetek.” A pecsétgyűrűjét hagyja nálad. (+150 harci XP)", items: [["lovag_gyuru", 1]] }; } } },
  { id: "egyszeri", w: 0.7, once: true, icon: "🎭", title: "A soha vissza nem térő kereskedő", cond: () => true,
    text: "Egy maszkos kereskedő áll az út mentén, egyetlen tekerccsel a kezében. „Csak most, csak neked. Holnap már nem leszek itt — soha többé.”",
    choices: [["open", "🎭 Megnézem"], ["no", "Nem kérem"]],
    shop: () => { const rc = deepRecipe(8); return rc ? [{ item: rc, q: 0, qty: 1, price: Math.round(ITEMS[rc].value * 0.9) }] : []; } },
  { id: "fekete_szarvas", w: 0.25, once: true, legend: true, icon: "🦌", title: "Az éjszaka őrzője", cond: () => evNight(),
    text: "Holdfényben egy fekete szarvas lép ki a fák közül, és méltóságteljesen átkel előtted. Egy pillanatra összenéztek.",
    choices: [["bow", "🙇 Fejet hajtok"]],
    act: { bow: async (c, pl) => { await addItem(c, pl.user_id, "fekete_szobor", 0, 1); return { msg: "A szarvas visszabiccent, és eltűnik az éjszakában. Ahol állt, egy kis fekete szobrocska maradt.", items: [["fekete_szobor", 1]] }; } } },
  { id: "palack", w: 0.3, once: true, legend: true, icon: "🍾", title: "Régi üzenet", cond: p => evNear(p, "w", 2),
    text: "A part menti sásban egy régi, viaszpecsétes palack ringatózik. Benne egy megsárgult levél.",
    choices: [["read", "📜 Elolvasom"]],
    act: { read: async (c, pl) => { await addItem(c, pl.user_id, "palackposta", 0, 1); return { msg: "„Aki ezt olvassa: száz éve itt álltam, és azt kívántam, bárcsak valaki egyszer megtalálná. Köszönöm, hogy te voltál az.”", items: [["palackposta", 1]] }; } } },
  { id: "hullocsillag", w: 0.25, once: true, legend: true, icon: "🌠", title: "Csillagvadász", cond: () => evNight(),
    text: "Fényes csík az égen — és egy hullócsillag csapódik a földbe, alig pár lépésre tőled!",
    choices: [["take", "🌠 Odarohanok"]],
    act: { take: async (c, pl) => { await addItem(c, pl.user_id, "csillagdarab", 0, 1); await addItem(c, pl.user_id, "csillagpor", 0, 3); return { msg: "Egy még meleg csillagdarab — és körülötte csillogó por. A kezed napokig világítani fog.", items: [["csillagdarab", 1], ["csillagpor", 3]] }; } } },
  { id: "pillango", w: 0.3, once: true, legend: true, icon: "🦋", title: "Élő virágoskert", cond: (p) => evNear(p, "f", 2),
    text: "Egy hatalmas, szivárványszínű pillangó száll a válladra, és hosszan ott marad, mintha virág lennél.",
    choices: [["still", "🦋 Mozdulatlanul várok"]],
    act: { still: async (c, pl) => { await addItem(c, pl.user_id, "pillango_bross", 0, 1); return { msg: "Amikor végül elrepül, egy pillangószárny-alakú bross marad a válladon.", items: [["pillango_bross", 1]] }; } } },
  { id: "konyvtar_fa", w: 0.25, once: true, legend: true, icon: "📚", title: "A titkos könyvtáros", cond: p => evNear(p, "t", 2),
    text: "Egy odvas fa belsejében apró polcokat látsz, rajtuk parányi könyvekkel. Egy aprócska tábla: „Vigyél egyet, hozz egyet.”",
    choices: [["take", "📚 Elveszek egyet"]],
    act: { take: async (c, pl) => { await addItem(c, pl.user_id, "apro_konyv", 0, 1); const rc = deepRecipe(6); if (rc) await addItem(c, pl.user_id, rc, 0, 1);
      return { msg: `Az apró könyv lapjai között egy recept rejtőzik${rc ? `: ${ITEMS[rc].name}` : ""}. Egyszer majd hozol helyette egyet…`, items: [["apro_konyv", 1], ...(rc ? [[rc, 1]] : [])] }; } } },
  { id: "korona", w: 0.2, once: true, legend: true, icon: "👑", title: "A múlt öröksége", cond: () => evNight(),
    text: "Egy királyi szellem lebeg feléd, kezében egy régi korona. „Nincs már kinek adnom. Legyen a tiéd, aki még emlékszik.”",
    choices: [["take", "👑 Elfogadom"]],
    act: { take: async (c, pl) => { await addItem(c, pl.user_id, "regi_korona", 0, 1); return { msg: "A szellem fejet hajt, és szertefoszlik. A korona meglepően könnyű.", items: [["regi_korona", 1]] }; } } },
];
async function mokus(c, pl, got) {
  const { rows } = await c.query(`SELECT item, q FROM game_items WHERE user_id = $1 AND qty > 0 AND item = ANY($2) LIMIT 5`, [pl.user_id, ["csipkebogyo", "kamilla", "alma", "gomba", "vadvirag", "kenyer"]]);
  if (!rows.length) return { msg: "A mókus csalódottan turkál — nincs nálad semmi finom. Végül otthagy neked egy makkot… amit rögtön elejtesz. 🙂" };
  const r = rows[crypto.randomInt(rows.length)];
  if (got) return { msg: `Utolérted! A mókus sértődötten visszaadja: ${ITEMS[r.item].name}. Legközelebb jobban vigyázz a táskádra!` };
  await c.query(`UPDATE game_items SET qty = qty - 1 WHERE user_id = $1 AND item = $2 AND q = $3`, [pl.user_id, r.item, r.q]); await c.query(`DELETE FROM game_items WHERE user_id = $1 AND qty <= 0`, [pl.user_id]);
  return { msg: `A mókus elinalt egy ${ITEMS[r.item].name.toLowerCase()}val. Hát… jó étvágyat neki!` };
}
const EV_BY_ID = Object.fromEntries(WILD_EVENTS.map(e => [e.id, e]));
async function wildStep(p) {
  if (p.map !== "vadon" || p.inBattle) return;
  const ch = MAPS.vadon.grid[p.y]?.[p.x];
  if (ch === "p" || ch === "B" || ch === "Q") return;                     // az úton nincs esemény
  const now = Date.now();
  if (EV_PENDING.get(p.id)?.exp > now || (EV_COOL.get(p.id) || 0) > now) return;
  if (Math.random() >= (p.id === 4 ? 0.5 : EV_CHANCE)) return;   // a 4-es a tesztjátékos (nem valódi játékos)
  const { rows } = await pool.query(`SELECT key FROM game_discover WHERE user_id = $1 AND kind = 'event'`, [p.id]);
  const flags = new Set(rows.map(r => r.key));
  const { rows: inv0 } = await pool.query(`SELECT DISTINCT item FROM game_items WHERE user_id = $1 AND qty > 0 AND item = ANY($2)`, [p.id, ["holdvirag", "rozsdas_naplo", "regi_kalap", "gomba"]]);
  const inv = new Set(inv0.map(r => r.item));
  const ev = pickW(WILD_EVENTS.filter(e => e.cond(p, flags, inv) && !((e.once || e.legend) && flags.has(e.id))));   // az egyszeri kalandok csak egyszer
  if (!ev) return;
  const shop = ev.shop ? ev.shop() : null, token = crypto.randomBytes(8).toString("hex");
  EV_PENDING.set(p.id, { token, id: ev.id, shop, exp: now + EV_TTL, opened: false }); EV_COOL.set(p.id, now + EV_COOL_MS);
  sendToUser(p.id, { t: "g:event", ev: { token, id: ev.id, icon: ev.icon, title: ev.title, text: ev.text, legend: !!ev.legend, choices: ev.choices } });
}
{ const prev = roomHooks.onMove; roomHooks.onMove = async p => { if (prev) await prev(p); await wildStep(p).catch(e => console.error("[vadon-esemény]", e.message)); }; }
router.post("/event/act", handle((req, uid) => {
  const pe = EV_PENDING.get(uid);
  if (!pe || pe.token !== req.body.token || pe.exp < Date.now()) throw err(400, "Ez a pillanat már elmúlt…");
  const ev = EV_BY_ID[pe.id], choice = String(req.body.choice || "");
  if (!ev.choices.some(([k]) => k === choice)) throw err(400, "Ismeretlen választás.");
  if (ev.shop && choice === "open") { pe.opened = true; return { shop: pe.shop.map((s, i) => ({ ...s, i, name: ITEMS[s.item]?.name })) }; }
  if (!ev.act?.[choice]) { EV_PENDING.delete(uid); return { msg: choice === "no" || choice === "let" ? "Továbbállsz." : "…", done: true }; }
  return tx(uid, async (c, pl) => {
    const r = await ev.act[choice](c, pl);
    EV_PENDING.delete(uid);
    if (r.noSeen) return { ...(await state(c, pl)), ...r, done: true };   // (pl. rossz megfejtés): később újra jöhet
    const fresh = await seenEvent(c, uid, ev.id);
    const ach = fresh && ACH_INFO[ev.id];   // 12-07 (b): egyszeri kaland → Napló, 🏅 Kalandok
    return { ...(await state(c, pl)), ...r, ach: ach ? { id: ev.id, name: ach.name, icon: ach.icon, legend: !!ach.legend } : null, done: true };
  });
}));
router.post("/event/buy", handle((req, uid) => {
  const pe = EV_PENDING.get(uid);
  if (!pe || pe.token !== req.body.token || pe.exp < Date.now() || !pe.opened) throw err(400, "Az árus már továbbállt…");
  const it = pe.shop[parseInt(req.body.i)], n = Math.max(1, Math.min(it?.qty || 0, parseInt(req.body.n) || 1));
  if (!it || it.qty < 1) throw err(400, "Ebből már nincs.");
  return tx(uid, async (c, pl) => {
    const cost = it.price * n;
    if (pl.coins < cost) throw err(400, "Nincs elég pénzed.");
    await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, cost]); pl.coins -= cost;
    await addItem(c, uid, it.item, it.q, n); it.qty -= n;
    const fresh = await seenEvent(c, uid, pe.id), ach = fresh && ACH_INFO[pe.id];
    if (ach) sendToUser(uid, { t: "g:note", text: `🏅 Új kaland a Naplódban: ${ach.icon} ${ach.name}` });
    return { ...(await state(c, pl)), msg: `Megvetted: ${n} × ${ITEMS[it.item].name} (${moneyText(cost)})`, shop: pe.shop.map((s, i) => ({ ...s, i, name: ITEMS[s.item]?.name })) };
  });
}));

export default router;
