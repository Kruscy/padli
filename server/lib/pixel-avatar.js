/* ── Pixeles figura: a választott alap (PIXEL_TEMPLATES) haj-, bőr- és ruhaszíneinek cseréje + kiegészítő (szarv, fül).
   A számolás a közös avatar-data.js recolorSprite()-ja, így a böngésző előnézete és a mentett kép ugyanaz.
   Ugyanaz a beállítás ugyanazt a fájlt adja (a beállítások lenyomata a fájlnév). */
import fs from "fs";
import path from "path";
import crypto from "crypto";
import sharp from "sharp";
import { PIXEL_TEMPLATES, recolorSprite, defaultPixelOpts, cleanPixelOpts } from "../../public/js/game/avatar-data.js";

const CHARS = "/opt/padli/public/assets/game/chars";
const OUT = "/opt/padli/public/assets/game/pchars";
fs.mkdirSync(OUT, { recursive: true });

export async function makeSpriteFromOpts(raw) {
  const opts = cleanPixelOpts(raw);
  if (!opts) throw Object.assign(new Error("Érvénytelen figura-beállítás."), { status: 400 });
  const name = "px-" + crypto.createHash("sha1").update(JSON.stringify(opts)).digest("hex").slice(0, 16) + ".png";
  const file = path.join(OUT, name);
  if (!fs.existsSync(file)) {
    const { data, info } = await sharp(path.join(CHARS, PIXEL_TEMPLATES[opts.tpl].file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    recolorSprite(data, info.width, info.height, opts);
    await sharp(data, { raw: info }).png().toFile(file);
  }
  return { url: `/assets/game/pchars/${name}`, opts };
}

/* a portré alapján (amíg a játékos nem alakította maga) */
export async function makeSprite(gender, cls, attrs = {}, race = null) {
  return (await makeSpriteFromOpts(defaultPixelOpts(gender, cls, race, attrs))).url;
}
