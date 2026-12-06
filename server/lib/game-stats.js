/* ── 12-06: a játékos értékei egy helyen — kaszt + szint + elosztott pontok + FELSZERELÉS + étel-erősítések ──
   A harcmotor (battle.js), a profil, az életerő/mana-töltődés, az energia és a gyűjtés/készítés is ezt használja,
   így mindenhol ugyanannyi a támadás, az életerő, a szakmai bónusz. */
import { statsFor, applyAlloc, combatLevel, critCap } from "../../public/js/game/combat-data.js";
import { setBonus, fitsSlot, wearLevel, energyMax, ENERGY_PER_MIN, levelOf, toolOf, reservedOf, GEAR, TOOL_FX } from "../../public/js/game/craft-data.js";

/* érvényes étel-erősítések: { combat, life, luck, snack } */
export function activeBuffs(pl) {
  const out = {};
  for (const [k, b] of Object.entries(pl?.buffs || {})) if (b?.until && new Date(b.until) > new Date()) out[k] = b;
  return out;
}
/* a harci szett azon darabjai, amiket a kasztod és a szinted enged viselni */
export function validCombat(pl, L = combatLevel(pl.combat_xp), cls = pl.class || "harcos") {
  const out = {};
  for (const [slot, e] of Object.entries(pl?.equip?.combat || {})) if (e?.item && fitsSlot("combat", slot, e.item, cls) && wearLevel(e.item) <= L) out[slot] = e;
  return out;
}
/* teljes harci értékek: st = { hp, mp, atk, mag, def, spd, crit }, gear = a felszerelés %-ai, regen = töltődési szorzók */
export function fullStats(pl) {
  const L = combatLevel(pl.combat_xp), cls = pl.class || "harcos";
  const base = applyAlloc(statsFor(cls, L), pl.stat_alloc || {});
  const combat = validCombat(pl, L, cls), gb = setBonus({ combat }, "combat");
  const B = activeBuffs(pl), fb = 1 + (B.combat?.pct || 0) / 100, sn = B.snack?.eff || {};
  const pct = (k, extra = 0) => 1 + ((gb[k] || 0) + (sn[k] || 0) + extra) / 100;
  const st = {
    hp: Math.round(base.hp * pct("hp")), mp: Math.round(base.mp * pct("mp")),
    atk: Math.round(base.atk * pct("atk") * fb), mag: Math.round(base.mag * pct("mag")), def: Math.round(base.def * pct("def") * fb),
    spd: base.spd + (gb.spd || 0) + (sn.spd || 0), crit: Math.round(critCap(base.crit + (gb.crit || 0)) * 1000) / 1000, critRaw: base.crit + (gb.crit || 0),
  };
  const regen = { hp: 1 + (sn.hpRegen || 0) / 100, mp: 1 + ((B.combat?.mpRegen || 0) + (sn.mpRegen || 0)) / 100 };
  return { L, cls, base, st, gear: gb, combat, regen };
}
/* életerő és mana most (a harcok között percenként 3%-ot töltődik, ételtől gyorsabban) */
export function vitalsOf(pl) {
  const { st, regen } = fullStats(pl);
  const mins = pl.hp_at ? (Date.now() - new Date(pl.hp_at)) / 60e3 : 999;
  return { hp: pl.hp == null ? st.hp : Math.min(st.hp, Math.round(pl.hp + st.hp * 0.03 * regen.hp * mins)),
           mp: pl.mp == null ? st.mp : Math.min(st.mp, Math.round(pl.mp + st.mp * 0.03 * regen.mp * mins)), maxhp: st.hp, maxmp: st.mp };
}
/* szakmai bónusz: szakmai szett + szakmai étel + kis falat. xp: %, pts: pont minden mini-játékra, emax: + energia, eregen: % gyorsabb töltődés, luck: + szint a csillag-esélyre */
export function lifeBonus(pl) {
  const gb = setBonus(pl?.equip || {}, "life"), B = activeBuffs(pl), sn = B.snack?.eff || {};
  return { xp: (gb.xp || 0) + (B.life?.pct || 0) + (sn.xp || 0), pts: (gb.pts || 0) + (B.life?.pts || 0) + (sn.pts || 0),
           emax: (gb.emax || 0) + (sn.emax || 0), eregen: (gb.eregen || 0) + (B.life?.eregen || 0) + (sn.eregen || 0), luck: gb.luck || 0 };
}
/* energia most: a maximum a Gazdálkodás-szinttel és a szakmai szettel nő, a töltődés étellel/szettel gyorsabb */
export function energyOf(pl) {
  const lb = lifeBonus(pl), max = energyMax(levelOf(pl.farm_xp || 0)) + lb.emax, rate = ENERGY_PER_MIN * (1 + lb.eregen / 100);
  if (pl.energy == null) return { now: max, max, rate };
  const mins = pl.energy_at ? (Date.now() - new Date(pl.energy_at)) / 60e3 : 0;
  return { now: Math.min(max, Math.floor(pl.energy + mins * rate)), max, rate: Math.round(rate * 100) / 100 };
}
/* felszerelt eszköz egy fajtából, és a hatása */
export function toolFx(pl, kind) {
  const t = toolOf(pl?.equip, kind);
  return t ? { ...t, yield: TOOL_FX.yield[t.tier] || 0, pts: TOOL_FX.pts[t.tier] || 0, grow: TOOL_FX.grow[t.tier] || 0 } : null;
}

/* ── foglalás: a felszerelt darab nem vehető el (eladás, alapanyag, átadás) ── */
export async function equipOf(db, uid) {
  const { rows: [r] } = await db.query(`SELECT equip FROM game_players WHERE user_id = $1`, [uid]);
  return r?.equip || {};
}
/* hány darab van lefoglalva ebből (item, q) */
export const reservedCount = (equip, item, q) => reservedOf(equip).get(`${item}|${q}`) || 0;
/* ami már nincs meg (eltört, elfogyott), azt leveszi; visszaadja a (javított) felszerelést */
export async function pruneEquip(db, uid, equip) {
  if (!equip) equip = await equipOf(db, uid);
  const ids = [...new Set(["combat", "life"].flatMap(s => Object.values(equip[s] || {}).map(e => e?.item).filter(Boolean)))];
  if (!ids.length) return equip;
  const { rows } = await db.query(`SELECT item, q, qty FROM game_items WHERE user_id = $1 AND item = ANY($2)`, [uid, ids]);
  const have = new Map(rows.map(r => [`${r.item}|${r.q}`, r.qty])), used = new Map();
  let changed = false;
  const out = { combat: { ...(equip.combat || {}) }, life: { ...(equip.life || {}) } };
  for (const set of ["combat", "life"]) for (const [slot, e] of Object.entries(out[set])) {
    const k = `${e?.item}|${e?.q}`, n = (used.get(k) || 0) + 1;
    if (!e?.item || !GEAR[e.item] || n > (have.get(k) || 0)) { delete out[set][slot]; changed = true; continue; }
    used.set(k, n);
  }
  if (changed) await db.query(`UPDATE game_players SET equip = $2 WHERE user_id = $1`, [uid, out]);
  return out;
}
