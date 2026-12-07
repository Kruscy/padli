/* 12-07: a meglévő játékosok megtartják, amit eddig tudtak: minden recept, aminek a szintjét elérték, ismert;
   a jelenlegi szintjük alatti vizsgák letettnek számítanak; a tapasztalat-határ a következő vizsgáig. */
import dotenv from "dotenv"; dotenv.config();
const { pool } = await import("../db.js");
const m = await import("../../public/js/game/craft-data.js");
const XPCOL = { smith: "smith_xp", alch: "alch_xp", cook: "cook_xp", wood: "wood_xp", farm: "farm_xp", jewel: "jewel_xp", tailor: "tailor_xp" };
const STS = { smith: ["kovacsmuhely"], alch: ["bajitalbolt"], cook: ["konyha"], wood: ["asztalos"], farm: ["tanya"], jewel: ["ekszeresz"], tailor: ["szabo"] };
const { rows } = await pool.query(`SELECT user_id, smith_xp, alch_xp, cook_xp, wood_xp, farm_xp, jewel_xp, tailor_xp FROM game_players`);
for (const p of rows) {
  const known = [], exams = {}, caps = {};
  for (const [sk, col] of Object.entries(XPCOL)) {
    const L = m.levelOf(p[col] || 0);
    for (const [id, r] of Object.entries(m.RECIPES)) if (STS[sk].includes(r.station) && r.lvl <= L && !m.STARTER_RECIPES.has(id)) known.push(id);
    exams[sk] = m.examGates(sk).filter(G => G < L);
    const cap = m.xpCapFor(sk, exams[sk]); if (cap != null) caps[sk] = cap;
  }
  await pool.query(`UPDATE game_players SET recipes = $2, exams = $3, xp_caps = $4 WHERE user_id = $1`, [p.user_id, known, exams, caps]);
}
console.log("kész:", rows.length, "játékos");
const { rows: s } = await pool.query(`SELECT u.username, cardinality(p.recipes) n, p.exams FROM game_players p JOIN users u ON u.id = p.user_id ORDER BY 2 DESC LIMIT 8`);
for (const r of s) console.log(r.username, r.n, JSON.stringify(r.exams));
process.exit(0);
