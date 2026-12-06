/* 12-06: egyszeri átállás — eddig a táskában lévő legjobb fegyver/páncél/szerszám számított, mostantól a felszerelt.
   Mindenkinek felveszi, ami eddig is hatott: a kasztjához illő legjobb fegyvert, pajzsot, vértet, és fajtánként a legjobb szerszámot.
   Akinek már van felszerelése, azt nem bántja. Futtatás: node server/scripts/auto-equip-1206.mjs [--dry] */
import { pool } from "../db.js";
import { GEAR, fitsSlot, wearLevel, gearStats, TOOL_KINDS } from "../../public/js/game/craft-data.js";
import { combatLevel } from "../../public/js/game/combat-data.js";

const dry = process.argv.includes("--dry");
const { rows: players } = await pool.query(`SELECT user_id, class, combat_xp, equip FROM game_players`);
let n = 0;
for (const p of players) {
  if (p.equip && (Object.keys(p.equip.combat || {}).length || Object.keys(p.equip.life || {}).length)) continue;
  const cls = p.class || "harcos", L = combatLevel(p.combat_xp);
  const { rows: items } = await pool.query(`SELECT item, q, qty FROM game_items WHERE user_id = $1 AND qty > 0`, [p.user_id]);
  // nem harcos, de kardja/vértje van: a legjobbat átcseréljük a kasztjához illő, ugyanolyan fokozatú és csillagú darabra
  if (cls !== "harcos") {
    const SW = { vadasz: ["vadaszij", "visszacsapoij", "szelij"], magus: ["tolgybot", "kristalybot", "holdbot"], gyogyito: ["gyogykonyv", "fenykonyv", "szentkodex"] }[cls];
    const AR = { vadasz: ["bormelleny", "edzettmelleny"], magus: ["vaszontalar", "buvostalar"], gyogyito: ["vaszontalar", "buvostalar"] }[cls];
    const swap = async (from, to) => {
      const best = items.filter(r => from.includes(r.item)).sort((a, b) => from.indexOf(b.item) - from.indexOf(a.item) || b.q - a.q)[0];
      if (!best) return;
      const nu = to[from.indexOf(best.item)];
      console.log("  csere:", best.item, best.q, "→", nu);
      if (dry) { items.push({ item: nu, q: best.q, qty: 1 }); return; }
      await pool.query(`UPDATE game_items SET qty = qty - 1 WHERE user_id = $1 AND item = $2 AND q = $3`, [p.user_id, best.item, best.q]);
      await pool.query(`DELETE FROM game_items WHERE user_id = $1 AND qty <= 0`, [p.user_id]);
      await pool.query(`INSERT INTO game_items (user_id, item, q, qty) VALUES ($1, $2, $3, 1) ON CONFLICT (user_id, item, q) DO UPDATE SET qty = game_items.qty + 1`, [p.user_id, nu, best.q]);
      best.qty--; items.push({ item: nu, q: best.q, qty: 1 });
    };
    await swap(["kard", "acelkard", "runakard"], SW);
    await swap(["vasvert", "acelvert"], AR);
  }
  const gear = items.filter(r => GEAR[r.item] && r.qty > 0);
  const score = r => { const s = gearStats(r.item, r.q); return (s.atk || 0) + (s.mag || 0) + (s.def || 0) + (s.hp || 0) + GEAR[r.item].tier * 0.1 + r.q * 0.01; };
  const eq = { combat: {}, life: {} };
  for (const slot of ["fegyver", "masod", "pancel", "sisak", "kesztyu", "csizma"]) {
    const best = gear.filter(r => fitsSlot("combat", slot, r.item, cls) && wearLevel(r.item) <= L).sort((a, b) => score(b) - score(a))[0];
    if (best) eq.combat[slot] = { item: best.item, q: best.q };
  }
  for (const kind of Object.keys(TOOL_KINDS)) {
    const best = gear.filter(r => GEAR[r.item].tool === kind).sort((a, b) => GEAR[b.item].tier - GEAR[a.item].tier || b.q - a.q)[0];
    if (best) eq.life["t_" + kind] = { item: best.item, q: best.q };
  }
  if (!Object.keys(eq.combat).length && !Object.keys(eq.life).length) continue;
  n++;
  console.log(p.user_id, cls, L, JSON.stringify(eq));
  if (!dry) await pool.query(`UPDATE game_players SET equip = $2 WHERE user_id = $1`, [p.user_id, eq]);
}
console.log(dry ? "(próba)" : "kész", n, "játékos");
await pool.end();
