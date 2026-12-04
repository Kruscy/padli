/* ── Padlizsán-város: táska, pénz (tallér), bolt, gyűjtés, kovácsolás/főzés, céhes megbízások (2026-12-04) ──
   Minden pénz- és tárgymozgás itt, tranzakcióban történik (a játékos sorát zárolva), a böngésző csak kér.
   Helyhez kötött: bolt/készítés csak a megfelelő házban, gyűjtés csak a növény mellett (game-town.js tudja, ki hol áll).
   A mini-játékok a böngészőben futnak; a szerver az eredményt 0–100 közé szorítja, és a készítés kezdete óta eltelt
   időt is nézi (nem lehet azonnal „kész” jelentést küldeni). Csak játékbeli pénz, az oldal pontjait nem érinti. */
import express from "express";
import crypto from "crypto";
import fs from "fs";
import { pool } from "../db.js";
import { requireLogin } from "../middleware/auth.js";
import { gameAllowed, wherePlayer, setLook } from "../lib/game-town.js";
import multer from "multer";
import sharp from "sharp";
import { makeSprite } from "../lib/pixel-avatar.js";
import { GENDERS, RACES, CLASSES, avatarPrompt, ART_NEG, BG } from "../../public/js/game/avatar-data.js";
import { MAPS } from "../../public/js/game/town-map.js";
import { ITEMS, RECIPES, SHOPS, GIVERS, buyPrice, sellPrice, levelOf, skillOf, qualityOf } from "../../public/js/game/craft-data.js";

const router = express.Router();
const START_KIT = { vaserc: 4, szen: 2, fa: 1, kamilla: 3, forrasviz: 1, uvegcse: 1 };
const GATHER = { f: "kamilla", n: "csipkebogyo" };
const GATHER_COOLDOWN_MIN = 15;
const MAX_OFFERS = 5, MAX_ACCEPTED = 3;
const crafts = new Map();   // token → { uid, recipe, start }

const err = (status, message) => Object.assign(new Error(message), { status });
const SMITH_RAW = new Set(SHOPS.kovacsmuhely.buy);
const shopTakes = (shopId, item) => shopId === "kovacsmuhely"
  ? (SMITH_RAW.has(item) || RECIPES[item]?.station === "kovacsmuhely")
  : !(SMITH_RAW.has(item) || RECIPES[item]?.station === "kovacsmuhely");

router.use(requireLogin, (req, res, next) => gameAllowed(req.session.user) ? next() : res.status(403).json({ error: "A város még épül." }));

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
  await c.query(`INSERT INTO game_items (user_id, item, q, qty) VALUES ($1, $2, $3, $4)
                 ON CONFLICT (user_id, item, q) DO UPDATE SET qty = game_items.qty + EXCLUDED.qty`, [uid, item, q, qty]);
}
/* Elvesz qty darabot (a legalacsonyabb, de legalább minQ minőségűből kezdve); ha nincs elég: hiba */
async function takeItem(c, uid, item, qty, minQ = 0) {
  const { rows } = await c.query(`SELECT q, qty FROM game_items WHERE user_id = $1 AND item = $2 AND q >= $3 AND qty > 0 ORDER BY q`, [uid, item, minQ]);
  if (rows.reduce((a, r) => a + r.qty, 0) < qty) throw err(400, `Nincs elég: ${ITEMS[item]?.name || item}`);
  let left = qty;
  for (const r of rows) {
    if (!left) break;
    const n = Math.min(left, r.qty);
    await c.query(`UPDATE game_items SET qty = qty - $4 WHERE user_id = $1 AND item = $2 AND q = $3`, [uid, item, r.q, n]);
    left -= n;
  }
  await c.query(`DELETE FROM game_items WHERE user_id = $1 AND qty = 0`, [uid]);
}
const lvl = (pl, skill) => levelOf(skill === "alch" ? pl.alch_xp : pl.smith_xp);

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
  await refillOrders(c, pl);
  const { rows: items } = await c.query(`SELECT item, q, qty FROM game_items WHERE user_id = $1 AND qty > 0 ORDER BY item, q`, [pl.user_id]);
  const { rows: orders } = await c.query(`SELECT id, giver, item, qty, min_q, reward, xp, status, expires_at FROM game_orders
                                          WHERE user_id = $1 AND status IN ('offer','accepted') ORDER BY status DESC, id`, [pl.user_id]);
  const { rows: cool } = await c.query(`SELECT spot FROM game_gather WHERE user_id = $1 AND at > now() - make_interval(mins => $2)`, [pl.user_id, GATHER_COOLDOWN_MIN]);
  const { rows: [{ done }] } = await c.query(`SELECT count(*)::int done FROM game_orders WHERE user_id = $1 AND status = 'done'`, [pl.user_id]);
  let avatar = null;
  if (pl.avatar_art_id) {
    const { rows: [a] } = await c.query(`SELECT id, file FROM game_art WHERE id = $1`, [pl.avatar_art_id]);
    avatar = { race: pl.race, class: pl.class, gender: pl.gender, art_id: pl.avatar_art_id, file: a?.file || null, sprite: pl.sprite_file, changes: pl.looks_changed };
  }
  const { rows: [{ pend }] } = await c.query(`SELECT count(*)::int pend FROM avatar_requests WHERE user_id = $1 AND status = 'pending'`, [pl.user_id]);
  return { coins: pl.coins, avatar, avatarRequestPending: pend > 0, smith: { xp: pl.smith_xp, lvl: levelOf(pl.smith_xp) }, alch: { xp: pl.alch_xp, lvl: levelOf(pl.alch_xp) },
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
  const w = at(uid), shop = SHOPS[w.map];
  if (!shop || !shop.buy.includes(item)) throw err(400, "Ezt itt nem árulják.");
  return tx(uid, async (c, pl) => {
    const cost = buyPrice(w.map, item) * qty;
    if (pl.coins < cost) throw err(400, "Nincs elég talléród.");
    await c.query(`UPDATE game_players SET coins = coins - $2 WHERE user_id = $1`, [uid, cost]);
    // a boltban vett kész bájital 1 csillagos
    await addItem(c, uid, item, RECIPES[item] && !ITEMS[item].gather ? 1 : 0, qty);
    pl.coins -= cost;
    return state(c, pl);
  });
}));

router.post("/sell", handle((req, uid) => {
  const { item } = req.body, q = Math.min(3, Math.max(0, parseInt(req.body.q) || 0));
  const qty = Math.min(500, Math.max(1, parseInt(req.body.qty) || 1));
  const w = at(uid);
  if (!SHOPS[w.map] || !ITEMS[item] || !shopTakes(w.map, item)) throw err(400, "Ezt itt nem veszik meg.");
  return tx(uid, async (c, pl) => {
    const { rows: [r] } = await c.query(`SELECT qty FROM game_items WHERE user_id = $1 AND item = $2 AND q = $3`, [uid, item, q]);
    if (!r || r.qty < qty) throw err(400, "Nincs ennyi.");
    await c.query(`UPDATE game_items SET qty = qty - $4 WHERE user_id = $1 AND item = $2 AND q = $3`, [uid, item, q, qty]);
    await c.query(`DELETE FROM game_items WHERE user_id = $1 AND qty = 0`, [uid]);
    const gain = sellPrice(item, q) * qty;
    await c.query(`UPDATE game_players SET coins = coins + $2 WHERE user_id = $1`, [uid, gain]);
    pl.coins += gain;
    return { ...(await state(c, pl)), msg: `+${gain} tallér` };
  });
}));

router.post("/gather", handle((req, uid) => {
  const x = parseInt(req.body.x), y = parseInt(req.body.y);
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
    const n = 1 + crypto.randomInt(2);
    await addItem(c, uid, item, 0, n);
    return { ...(await state(c, pl)), msg: `+${n} ${ITEMS[item].name}` };
  });
}));

/* Készítés: start → (mini-játékok a böngészőben) → finish */
router.post("/craft/start", handle((req, uid) => {
  const id = req.body.recipe, r = RECIPES[id];
  if (!r) throw err(400, "Ismeretlen recept.");
  at(uid, r.station);
  return tx(uid, async (c, pl) => {
    if (lvl(pl, skillOf(id)) < r.lvl) throw err(400, `Ehhez ${r.lvl}. szint kell.`);
    for (const [it, n] of Object.entries(r.in)) {
      const { rows: [{ s }] } = await c.query(`SELECT COALESCE(sum(qty), 0)::int s FROM game_items WHERE user_id = $1 AND item = $2`, [uid, it]);
      if (s < n) throw err(400, `Nincs elég: ${ITEMS[it].name}`);
    }
    for (const [t, v] of crafts) if (v.uid === uid || Date.now() - v.start > 15 * 60e3) crafts.delete(t);
    const token = crypto.randomBytes(12).toString("hex");
    crafts.set(token, { uid, recipe: id, start: Date.now() });
    return { token, stages: r.stages };
  });
}));

router.post("/craft/finish", handle((req, uid) => {
  const job = crafts.get(String(req.body.token || ""));
  if (!job || job.uid !== uid) throw err(400, "Ez a munka már lezárult.");
  crafts.delete(req.body.token);
  const r = RECIPES[job.recipe];
  at(uid, r.station);
  const scores = (Array.isArray(req.body.scores) ? req.body.scores : []).slice(0, r.stages.length).map(v => Math.max(0, Math.min(100, Number(v) || 0)));
  if (scores.length !== r.stages.length) throw err(400, "Hiányos eredmény.");
  if (Date.now() - job.start < r.stages.length * 2500) throw err(400, "Túl gyors volt, próbáld újra.");
  const q = qualityOf(scores);
  return tx(uid, async (c, pl) => {
    for (const [it, n] of Object.entries(r.in)) await takeItem(c, uid, it, n);
    const skill = skillOf(job.recipe), col = skill === "alch" ? "alch_xp" : "smith_xp";
    const xp = q ? Math.round(r.xp * (0.7 + 0.2 * q)) : 1;
    await c.query(`UPDATE game_players SET ${col} = ${col} + $2 WHERE user_id = $1`, [uid, xp]);
    pl[col] += xp;
    if (q) await addItem(c, uid, job.recipe, q, r.out);
    const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    return { ...(await state(c, pl)), result: { item: job.recipe, q, qty: q ? r.out : 0, xp, avg } };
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
    const col = skillOf(o.item) === "alch" ? "alch_xp" : "smith_xp";
    await c.query(`UPDATE game_players SET coins = coins + $2, ${col} = ${col} + $3 WHERE user_id = $1`, [uid, o.reward, o.xp]);
    await c.query(`UPDATE game_orders SET status = 'done', done_at = now() WHERE id = $1`, [o.id]);
    pl.coins += o.reward; pl[col] += o.xp;
    return { ...(await state(c, pl)), msg: `${GIVERS[o.giver]?.name || "A megbízó"} hálás! +${o.reward} tallér, +${o.xp} XP` };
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
      if (pl.coins < LOOK_PRICE) throw err(400, `A megjelenés váltása ${LOOK_PRICE} tallér.`);
    }
    const sprite = await makeSprite(gender, cls, art.attrs);
    await c.query(`UPDATE game_players SET race = $2, class = $3, gender = $4, avatar_art_id = $5, sprite_file = $6,
                   coins = coins - $7, looks_changed = looks_changed + $8 WHERE user_id = $1`,
      [uid, race, cls, gender, art.id, sprite, first ? 0 : LOOK_PRICE, first ? 0 : 1]);
    await c.query(`INSERT INTO avatar_history (user_id, art_id, race, class, gender) VALUES ($1, $2, $3, $4, $5)`, [uid, art.id, race, cls, gender]);
    Object.assign(pl, { race, class: cls, gender, avatar_art_id: art.id, sprite_file: sprite, coins: pl.coins - (first ? 0 : LOOK_PRICE) });
    setLook(uid, sprite);
    return { ...(await state(c, pl)), msg: first ? "Üdv Padlizsán-városban!" : "Új külső, új élet!" };
  });
}));

// saját fotó → avatar (a képkészítő gépen, amikor be van kapcsolva); Ascyra értesítést kap
const photoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });
router.post("/avatar/request", photoUpload.single("photo"), handle(async (req, uid) => {
  at(uid, "borbely");
  const { race, class: cls, gender } = req.body;
  if (!validCombo(race, cls, gender)) throw err(400, "Válassz fajt, kasztot és nemet.");
  if (req.body.consent !== "1") throw err(400, "Erősítsd meg, hogy a képet használhatjuk.");
  if (!req.file) throw err(400, "Nincs kép kiválasztva.");
  const { rows: [{ n }] } = await pool.query(`SELECT count(*)::int n FROM avatar_requests WHERE user_id = $1 AND status = 'pending'`, [uid]);
  if (n) throw err(400, "Már van egy készülő kérésed. Ha elkészült, kérhetsz újat.");
  let jpg;
  try {   // újrakódolás: csak valódi kép mehet át, metaadatok (pl. GPS) nélkül
    jpg = await sharp(req.file.buffer, { limitInputPixels: 50e6 }).rotate().resize({ width: 1216, height: 1216, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
  } catch { throw err(400, "Ez nem értelmezhető kép."); }
  const photo = `/srv/padli-avatar/uploads/${uid}-${Date.now()}.jpg`;
  fs.writeFileSync(photo, jpg, { mode: 0o600 });
  const note = String(req.body.note || "").slice(0, 200);
  const { rows: [r] } = await pool.query(`INSERT INTO avatar_requests (user_id, photo, race, class, gender, note) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [uid, photo, race, cls, gender, note]);
  const prompt = [GENDERS[gender].tag, RACES[race].tag, CLASSES[cls].tag, "anime style portrait", BG].join(", ");
  for (let i = 0; i < 4; i++) {
    await pool.query(`INSERT INTO game_art (kind, race, class, gender, prompt, negative, seed, init_image, owner_user_id, request_id, priority, attrs)
                      VALUES ('custom',$1,$2,$3,$4,$5,-1,$6,$7,$8,5,'{}')`, [race, cls, gender, prompt, ART_NEG, photo, uid, r.id]);
  }
  const who = req.session.user.username;
  await pool.query(`INSERT INTO notifications (user_id, type, message, link) VALUES (5, 'avatar_request', $1, '/jatek.html')`,
    [`Új avatar vár elkészítésre: ${who} feltöltött egy képet (${RACES[race].name}, ${CLASSES[cls].name}, ${GENDERS[gender].name}). Kapcsold be a képkészítő gépet!`]);
  console.log(`[avatar] új fotós kérés #${r.id}: ${who}`);
  return tx(uid, async (c, pl) => ({ ...(await state(c, pl)), msg: "Megkaptuk! Amint elkészül, értesítünk." }));
}));

export default router;
