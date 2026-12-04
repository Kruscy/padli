/* ── Pixeles figura a választott portréhoz: az alap-figura (férfi: Boy, nő: Woman) haj-, bőr- és ruhaszíneit cseréljük
   a portré tulajdonságai (hajszín, bőrszín) és a kaszt ruhaszínei szerint. Ugyanaz a kombináció ugyanazt a fájlt adja. */
import fs from "fs";
import path from "path";
import sharp from "sharp";
import { PIXEL_BASE, CLASSES } from "../../public/js/game/avatar-data.js";

const CHARS = "/opt/padli/public/assets/game/chars";
const OUT = "/opt/padli/public/assets/game/pchars";
fs.mkdirSync(OUT, { recursive: true });

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const shade = (h, f) => hex(h).map(v => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f))));

export async function makeSprite(gender, cls, attrs = {}) {
  const base = PIXEL_BASE[gender] || PIXEL_BASE.ferfi;
  const hair = attrs.hairHex || "#6b4226", skin = attrs.skinHex || "#f1c6a0";
  const outfit = CLASSES[cls]?.outfit || ["#e3f1f5", "#548789"];
  const name = `${gender}-${cls}-${hair.slice(1)}-${skin.slice(1)}.png`;
  const file = path.join(OUT, name);
  if (fs.existsSync(file)) return `/assets/game/pchars/${name}`;
  const map = new Map();
  map.set(base.hair[0], hex(hair)); map.set(base.hair[1], shade(hair, -0.35));
  map.set(base.skin[0], hex(skin)); if (base.skin[1]) map.set(base.skin[1], shade(skin, -0.2));
  map.set(base.outfit[0], hex(outfit[0])); map.set(base.outfit[1], hex(outfit[1]));
  const { data, info } = await sharp(path.join(CHARS, base.file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const k = "#" + [data[i], data[i + 1], data[i + 2]].map(v => v.toString(16).padStart(2, "0")).join("");
    const to = map.get(k);
    if (to) { data[i] = to[0]; data[i + 1] = to[1]; data[i + 2] = to[2]; }
  }
  await sharp(data, { raw: info }).png().toFile(file);
  return `/assets/game/pchars/${name}`;
}
