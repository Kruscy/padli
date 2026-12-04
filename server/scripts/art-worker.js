/* ── Padlizsán-város: portré-generáló (systemd: padli-art-worker.timer, 5 percenként) ──
   Ha az otthoni képkészítő (reForge, REFORGE_URL) elérhető, a game_art sorból sorban generál:
     txt2img (fehér háttér) — vagy saját fotónál img2img → eredeti PNG (/srv/padli-avatar/originals)
     → háttér kivágása (isnet-anime, /srv/padli-avatar/cutout.py) → /srv/padli-avatar/cut/<id>.png
     → webp az oldalnak (public/assets/game/art/<id>.webp; szereplőnél portraits/<ref>-alap.webp is).
   Mindent megtartunk (eredeti, kivágott, seed, leírás), mert később figurák is készülnek belőlük.
   Ha a gép nincs bekapcsolva: csendben kilép. Egy futás legfeljebb ~25 perc (a következő folytatja). */
import dotenv from "dotenv";
dotenv.config({ path: "/opt/padli/.env" });
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import sharp from "sharp";
const { pool } = await import("../db.js");
const { ART_STYLE } = await import("../../public/js/game/avatar-data.js");

const URL = process.env.REFORGE_URL, AUTH = "Basic " + Buffer.from(process.env.REFORGE_AUTH || "").toString("base64");
const ORIG = "/srv/padli-avatar/originals", CUT = "/srv/padli-avatar/cut";
const PUB = "/opt/padli/public/assets/game";
const BUDGET_MS = 25 * 60e3, t0 = Date.now();
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function reachable() {
  try {
    const r = await fetch(`${URL}/sdapi/v1/progress?skip_current_image=true`, { headers: { Authorization: AUTH }, signal: AbortSignal.timeout(5000) });
    return r.ok;
  } catch { return false; }
}

/* a kivágó egyszer töltődik be, utána soronként kap munkát */
function startCutter() {
  const p = spawn("/srv/padli-avatar/venv/bin/python", ["/srv/padli-avatar/cutout.py", "--serve"], { stdio: ["pipe", "pipe", "inherit"] });
  let buf = "", waiters = [];
  p.stdout.on("data", d => {
    buf += d; let i;
    while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); waiters.shift()?.(line); }
  });
  const next = () => new Promise(res => waiters.push(res));
  const ready = next();
  return {
    ready,
    async cut(src, dst) { const w = next(); p.stdin.write(`${src}\t${dst}\n`); const line = await w; if (!line.startsWith("ok")) throw new Error("kivágás: " + line); },
    stop() { p.stdin.end(); },
  };
}

async function generate(job) {
  const body = {
    prompt: `${ART_STYLE}, ${job.prompt}`, negative_prompt: job.negative || "", seed: Number(job.seed) || -1,
    width: 832, height: 1216, steps: 28, cfg_scale: 6, sampler_name: "Euler a", scheduler: "Automatic",
  };
  let ep = "txt2img";
  if (job.init_image) {      // saját fotó → anime-portré
    ep = "img2img";
    body.init_images = [fs.readFileSync(job.init_image).toString("base64")];
    body.denoising_strength = 0.62;
    body.resize_mode = 1;    // kitöltés vágással
  } else {
    Object.assign(body, { enable_hr: true, hr_scale: 1.5, hr_upscaler: "R-ESRGAN 4x+ Anime6B", hr_second_pass_steps: 15, denoising_strength: 0.3 });
  }
  const r = await fetch(`${URL}/sdapi/v1/${ep}`, {
    method: "POST", headers: { Authorization: AUTH, "Content-Type": "application/json" }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(15 * 60e3),
  });
  if (!r.ok) throw new Error(`reForge HTTP ${r.status}`);
  const d = await r.json();
  return { png: Buffer.from(d.images[0], "base64"), seed: JSON.parse(d.info).seed };
}

async function finishRequestIfDone(requestId) {
  const { rows: [r] } = await pool.query(
    `SELECT ar.user_id, count(ga.*) FILTER (WHERE ga.status = 'pending')::int pending, count(ga.*) FILTER (WHERE ga.status = 'done')::int done
     FROM avatar_requests ar JOIN game_art ga ON ga.request_id = ar.id WHERE ar.id = $1 AND ar.status = 'pending' GROUP BY ar.user_id`, [requestId]);
  if (!r || r.pending) return;
  await pool.query(`UPDATE avatar_requests SET status = 'done', done_at = now() WHERE id = $1`, [requestId]);
  await pool.query(`INSERT INTO notifications (user_id, type, message, link) VALUES ($1, 'avatar_ready', $2, '/jatek.html')`,
    [r.user_id, r.done ? `Elkészült a saját avatarod (${r.done} változat)! A Padlizsán-város Borbélyánál választhatsz közülük.` : "Sajnos nem sikerült avatart készíteni a feltöltött képből. Próbáld meg egy másik képpel!"]);
  log(`kérés #${requestId} kész → értesítés`);
}

if (!URL || !(await reachable())) { await pool.end(); process.exit(0); }
const { rows: [{ n }] } = await pool.query(`SELECT count(*)::int n FROM game_art WHERE status = 'pending' AND tries < 3`);
if (!n) { await pool.end(); process.exit(0); }
log(`képkészítő elérhető, ${n} kép vár`);
const cutter = startCutter();
await cutter.ready;
let made = 0;
while (Date.now() - t0 < BUDGET_MS) {
  const { rows: [job] } = await pool.query(
    `UPDATE game_art SET tries = tries + 1 WHERE id = (SELECT id FROM game_art WHERE status = 'pending' AND tries < 3 ORDER BY priority, id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`);
  if (!job) break;
  try {
    const { png, seed } = await generate(job);
    const orig = path.join(ORIG, `${job.id}.png`), cut = path.join(CUT, `${job.id}.png`);
    fs.writeFileSync(orig, png);
    await cutter.cut(orig, cut);
    const webp = await sharp(cut).resize({ height: 900, withoutEnlargement: true }).webp({ quality: 84, alphaQuality: 90 }).toBuffer();
    const file = `art/${job.id}.webp`;
    fs.writeFileSync(path.join(PUB, file), webp);
    if (job.kind === "npc") fs.writeFileSync(path.join(PUB, "portraits", `${job.ref}-alap.webp`), webp);
    await pool.query(`UPDATE game_art SET status = 'done', file = $2, orig_file = $3, used_seed = $4, done_at = now(), error = NULL WHERE id = $1`,
      [job.id, file, orig, seed]);
    made++;
    log(`#${job.id} kész (${job.kind} ${job.ref || [job.race, job.class, job.gender, job.variant].join("/")}) seed ${seed}`);
    if (job.request_id) await finishRequestIfDone(job.request_id);
  } catch (e) {
    log(`#${job.id} hiba:`, e.message);
    await pool.query(`UPDATE game_art SET error = $2, status = CASE WHEN tries >= 3 THEN 'failed' ELSE status END WHERE id = $1`, [job.id, e.message.slice(0, 300)]);
    if (job.request_id) await finishRequestIfDone(job.request_id);
    if (!(await reachable())) { log("a képkészítő elérhetetlenné vált, leállok"); break; }
  }
}
cutter.stop();
log(`kész: ${made} kép ebben a körben`);
await pool.end();
process.exit(0);
