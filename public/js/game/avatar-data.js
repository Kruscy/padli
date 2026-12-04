/* ── Karakterkészítő: fajok, kasztok, nemek, és fajonként–kasztonként–nemenként 20 megjelenés-változat ──
   A változatok tulajdonságai (haj, szem, bőr, frizura, arckifejezés) determinisztikusak: ugyanabból az indexből mindig
   ugyanaz lesz, így a generált képek és a pixeles figura színei összeillenek. A szerver (art-worker, game.js) és a
   böngésző is ezt használja. Képszabályok: csak felnőtt kinézet, nincs meztelenség, minden színes. */

export const GENDERS = {
  ferfi: { name: "Férfi", tag: "1boy, solo, adult male, mature" },
  no:    { name: "Nő",    tag: "1girl, solo, adult woman, mature" },
};
export const RACES = {
  ember:   { name: "Ember",   desc: "Sokoldalú és kitartó. Bárhol otthon érzi magát.", tag: "human" },
  tunde:   { name: "Tünde",   desc: "Hegyes fülű, kecses és hosszú életű. A mágia és az íj mestere.", tag: "elf, pointy ears, elegant" },
  felork:  { name: "Félork",  desc: "Zöld bőrű, erős és büszke. Nem ijed meg semmitől.", tag: "half-orc, orc, green skin, small tusks, muscular" },
  rokanep: { name: "Rókanép", desc: "Rókafülű, ravasz és fürge. A szerencse gyakran mellé szegődik.", tag: "fox ears, fox tail, animal ears, kitsune" },
  demon:   { name: "Démon",   desc: "Szarvas és rejtélyes. A sötét mágia nem idegen tőle, de a szíve a városé.", tag: "demon, demon horns, demon tail, pointy ears" },
  felsarkany: { name: "Félsárkány", desc: "Sárkányvér folyik az ereiben: pikkelyes, büszke és tűzálló.", tag: "half-dragon, dragon horns, dragon tail, scales on cheeks, slit pupils" },
};
export const CLASSES = {
  harcos:   { name: "Harcos",   desc: "Páncél és kard: az első sorban áll.", tag: "warrior, steel armor, pauldrons, sword, cape",
              outfit: ["#8a9aae", "#4a5a74"] },
  magus:    { name: "Mágus",    desc: "Bot és varázslat: a tudás a fegyvere.", tag: "mage, wizard robe, holding magic staff, glowing runes",
              outfit: ["#8f63d2", "#4c2f86"] },
  vadasz:   { name: "Vadász",   desc: "Íj és csuklya: senki sem lő nála pontosabban.", tag: "ranger, hooded cloak, leather armor, bow, quiver",
              outfit: ["#6f9a4e", "#3e5f32"] },
  gyogyito: { name: "Gyógyító", desc: "Fény és gyógyítás: nélküle senki sem tér haza.", tag: "cleric, healer, white and gold robes, holy symbol pendant",
              outfit: ["#eee8d6", "#c9a24a"] },
};

const HAIR = {
  fekete: ["black hair", "#2b2b33"], barna: ["brown hair", "#6b4226"], szoke: ["blonde hair", "#e8c76a"], voros: ["red hair", "#b8322a"],
  ezust: ["silver hair", "#d9dde3"], kek: ["blue hair", "#3a6fd8"], lila: ["purple hair", "#7b3fb0"], rozsaszin: ["pink hair", "#e886b5"],
  zold: ["green hair", "#3f9a4a"], narancs: ["orange hair", "#e07a2a"],
};
const HAIR_BY_RACE = {
  ember:   ["fekete", "barna", "szoke", "voros", "ezust", "kek", "lila", "rozsaszin", "barna", "fekete"],
  tunde:   ["szoke", "ezust", "zold", "kek", "lila", "fekete", "rozsaszin", "barna", "szoke", "ezust"],
  felork:  ["fekete", "barna", "ezust", "voros", "fekete", "barna", "narancs", "szoke", "lila", "kek"],
  rokanep: ["narancs", "ezust", "fekete", "szoke", "voros", "barna", "rozsaszin", "narancs", "ezust", "kek"],
  demon:   ["fekete", "ezust", "voros", "lila", "fekete", "rozsaszin", "kek", "ezust", "voros", "szoke"],
  felsarkany: ["voros", "fekete", "ezust", "narancs", "zold", "kek", "szoke", "lila", "barna", "voros"],
};
const STYLES = {
  ferfi: ["(short hair:1.3)", "(short hair:1.3), undercut", "ponytail", "long hair, low ponytail", "(short hair:1.3), spiky hair", "medium hair, swept bangs", "(short hair:1.3), side part"],
  no:    ["long hair", "ponytail", "twin braids", "bob cut", "(short hair:1.2)", "long wavy hair", "side braid", "hair bun"],
};
const EYES = ["blue eyes", "green eyes", "brown eyes", "amber eyes", "red eyes", "purple eyes", "grey eyes"];
const SKIN = {
  normal: [["pale skin", "#f6dcc8"], ["fair skin", "#f1c6a0"], ["tan skin", "#c98e5f"], ["dark skin", "#7a4b2e"]],
  felork: [["light green skin", "#8fbf6a"], ["green skin", "#6fa253"], ["dark green skin", "#4f7d3b"], ["grey-green skin", "#8a9a7a"]],
  demon:  [["pale skin", "#f6dcc8"], ["fair skin", "#f1c6a0"], ["ashen grey skin", "#a8a4b0"], ["red skin", "#c4554a"]],
};
const MOODS = ["smile", "confident smirk", "gentle smile", "serious expression", "grin"];
const BEARD = ["", "", "stubble", "short beard", ""];

export const VARIANTS = 20;

/* i. változat (0–19) tulajdonságai — determinisztikus keverés */
export function variantAttrs(race, cls, gender, i) {
  const h = (k, n) => { let x = (i + 1) * 2654435761 ^ (k * 40503 + race.length * 131 + cls.length * 17 + gender.length); x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) % n; };
  const hairKey = HAIR_BY_RACE[race][i % 10];
  const skins = SKIN[race] || SKIN.normal;
  const skin = skins[h(1, skins.length)];
  return {
    hair: hairKey, hairTag: HAIR[hairKey][0], hairHex: HAIR[hairKey][1],
    style: STYLES[gender][h(2, STYLES[gender].length)],
    eyes: EYES[h(3, EYES.length)],
    skinTag: skin[0], skinHex: skin[1],
    mood: MOODS[h(4, MOODS.length)],
    beard: gender === "ferfi" ? BEARD[h(5, BEARD.length)] : "",
  };
}

/* Generálási szöveg (fehér, egyszínű háttér → utána a háttér kivágása) */
export const ART_STYLE = "masterpiece, best quality, amazing quality, cozy fantasy, soft lighting, vibrant colors, beautiful detailed eyes, detailed face";
export const ART_NEG = "nsfw, nude, nipples, explicit, cleavage, child, loli, shota, young, teen, petite, monochrome, greyscale, " +
  "bad quality, worst quality, worst detail, lowres, bad anatomy, bad hands, extra fingers, missing fingers, watermark, signature, text, speech bubble, " +
  "multiple views, 2people, 3people, crowd, scenery, landscape, background objects";
export const BG = "(simple background:1.4), (white background:1.4), upper body, looking at viewer, standing";
export function avatarPrompt(race, cls, gender, a) {
  return [GENDERS[gender].tag, RACES[race].tag, CLASSES[cls].tag, a.hairTag, a.style, a.eyes, a.skinTag, a.beard, a.mood, BG].filter(Boolean).join(", ");
}

/* Pixeles figura színei: alap-figura (férfi: Boy, nő: Woman) → haj, bőr, ruha átszínezése */
export const PIXEL_BASE = {
  ferfi: { file: "Boy.png", hair: ["#d14b34", "#965340"], skin: ["#ef914f"], outfit: ["#e3f1f5", "#548789"] },
  no:    { file: "Woman.png", hair: ["#f1c471", "#d78b4a"], skin: ["#ef914f", "#cf736d"], outfit: ["#79b8ce", "#548789"] },
};

/* ── Pixelfigura-szerkesztő (12-05) ──
   Alapok a Ninja Adventure csomagból; minden alapnál megadjuk, melyik eredeti szín melyik szerep (világostól a sötétig).
   A szerkesztő a szerepeket színezi át (az árnyalatokat a választott szín sötétítésével képzi), és kiegészítőt rajzol
   (szarv, rókafül, tündefül). A böngésző (élő előnézet) és a szerver (mentés) is a recolorSprite()-ot használja. */
export const PIXEL_TEMPLATES = {
  rovid:    { name: "Rövid haj",        file: "Boy.png",       hair: ["#d14b34", "#965340"], skin: ["#ef914f"], o1: ["#e3f1f5"], o2: ["#548789"] },
  hosszu:   { name: "Hosszú haj",       file: "Woman.png",     hair: ["#f1c471", "#d78b4a"], skin: ["#ef914f", "#cf736d"], o1: ["#79b8ce"], o2: ["#548789"] },
  frufru:   { name: "Frufrus",          file: "Villager3.png", hair: ["#4e484a", "#3b3643"], skin: ["#a3754e", "#965340"], o1: ["#56864c"], o2: ["#a8a129"] },
  viragos:  { name: "Virágos hosszú haj", file: "Princess.png", hair: ["#4e484a", "#3b3643"], skin: ["#a3754e", "#965340"], o1: ["#f1c471", "#d78b4a"], o2: ["#8d977f", "#abc2bc"] },
  kendos:   { name: "Fejkendős",        file: "Hunter.png",    hair: ["#d14b34", "#8f3e56"], skin: ["#ef914f", "#c8966b"], o1: ["#4a5270"], o2: ["#548789", "#79b8ce"] },
  kontyos:  { name: "Kontyos",          file: "Monk.png",      hair: ["#4e484a", "#3b3643"], skin: ["#ef914f", "#d14b34"], o1: ["#56864c", "#345a52"], o2: ["#d3a2c0"] },
  pancelos: { name: "Páncélos (sisak)", file: "Knight.png",    hair: [], skin: ["#ef914f"], o1: ["#8d977f", "#5f7160"], o2: ["#4e484a", "#3b3643"] },
};
export const PIXEL_EXTRAS = { nincs: "Nincs", szarv: "Szarvak", rokaful: "Rókafül", tundeful: "Tündefül" };
export const PIXEL_SWATCHES = {
  hair: Object.values(HAIR).map(h => h[1]),
  skin: ["#f6dcc8", "#f1c6a0", "#c98e5f", "#7a4b2e", "#8fbf6a", "#6fa253", "#a8a4b0", "#c4554a"],
  cloth: ["#e3f1f5", "#8a9aae", "#4a5274", "#8f63d2", "#4c2f86", "#6f9a4e", "#3e5f32", "#eee8d6", "#c9a24a", "#c0392b", "#2b2b33", "#e886b5", "#e07a2a", "#3a6fd8"],
};
export const HEX_RE = /^#[0-9a-f]{6}$/i;
const toRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const darker = (rgb, f) => rgb.map(v => Math.max(0, Math.round(v * (1 - f))));
const lighter = (rgb, f) => rgb.map(v => Math.min(255, Math.round(v + (255 - v) * f)));

/* Alapbeállítás a portré tulajdonságaiból */
export function defaultPixelOpts(gender, cls, race, attrs = {}) {
  const outfit = CLASSES[cls]?.outfit || ["#e3f1f5", "#548789"];
  return {
    tpl: gender === "no" ? "hosszu" : "rovid", hair: attrs.hairHex || "#6b4226", skin: attrs.skinHex || "#f1c6a0",
    o1: outfit[0], o2: outfit[1],
    extra: race === "demon" || race === "felsarkany" ? "szarv" : race === "rokanep" ? "rokaful" : race === "tunde" ? "tundeful" : "nincs",
  };
}
export function cleanPixelOpts(o = {}) {
  const ok = h => typeof h === "string" && HEX_RE.test(h);
  if (!PIXEL_TEMPLATES[o.tpl] || !ok(o.hair) || !ok(o.skin) || !ok(o.o1) || !ok(o.o2) || !PIXEL_EXTRAS[o.extra]) return null;
  return { tpl: o.tpl, hair: o.hair.toLowerCase(), skin: o.skin.toLowerCase(), o1: o.o1.toLowerCase(), o2: o.o2.toLowerCase(), extra: o.extra };
}

/* RGBA tömb (a karakterlap, 64×112, 16×16-os kockák) átszínezése helyben */
export function recolorSprite(data, width, height, opts) {
  const t = PIXEL_TEMPLATES[opts.tpl];
  const map = new Map();
  const role = (src, hex) => { const base = toRgb(hex); src.forEach((c, i) => map.set(c, i === 0 ? base : darker(base, 0.18 + 0.14 * i))); };
  role(t.hair, opts.hair); role(t.skin, opts.skin); role(t.o1, opts.o1); role(t.o2, opts.o2);
  const key = i => "#" + [data[i], data[i + 1], data[i + 2]].map(v => v.toString(16).padStart(2, "0")).join("");
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const to = map.get(key(i));
    if (to) { data[i] = to[0]; data[i + 1] = to[1]; data[i + 2] = to[2]; }
  }
  if (opts.extra && opts.extra !== "nincs") drawExtras(data, width, height, opts);
}

/* Kiegészítők: minden 16×16-os kockában megkeressük a fej tetejét és szélét, és a KOCKÁN BELÜL rajzolunk
   (a figurák haja a kocka tetejéig ér, fölé nem lehet: az a szomszéd képkocka lenne) */
function drawExtras(data, width, height, opts) {
  const OUT = [20, 27, 27];
  const horn = [240, 228, 205], hornD = [176, 156, 130];
  const hairC = toRgb(opts.hair), hairL = lighter(hairC, 0.35), inner = [240, 170, 180], skinC = toRgb(opts.skin);
  for (let fy = 0; fy < height; fy += 16) for (let fx = 0; fx < width; fx += 16) {
    const put = (x, y, rgb) => { if (x < fx || y < fy || x >= fx + 16 || y >= fy + 16) return; const i = (y * width + x) * 4; data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = 255; };
    const opaque = (x, y) => x >= fx && y >= fy && x < fx + 16 && y < fy + 16 && data[(y * width + x) * 4 + 3] > 0;
    const col = fx / 16;                              // 0 le, 1 fel, 2 balra, 3 jobbra
    let top = -1;
    for (let y = fy; y < fy + 16 && top < 0; y++) for (let x = fx; x < fx + 16; x++) if (opaque(x, y)) { top = y; break; }
    if (top < 0) continue;
    const edge = r => { let L = -1, R = -1; for (let x = fx; x < fx + 16; x++) if (opaque(x, r)) { if (L < 0) L = x; R = x; } return [L, R]; };
    const [L, R] = edge(top + 2);
    if (L < 0) continue;
    const sides = col === 2 ? [R] : col === 3 ? [L] : [L, R];   // oldalnézetben a tarkó felőli oldal
    for (const sx of sides) {
      const d = sx === L ? 1 : -1;
      if (opts.extra === "szarv") {          // hajlott szarv a fej két felső sarkában
        put(sx + d, top + 2, OUT); put(sx + d, top + 1, horn); put(sx + d, top, horn); put(sx + 2 * d, top + 2, hornD);
        put(sx + 2 * d, top + 1, OUT); put(sx, top + 1, OUT); put(sx, top, OUT); put(sx + 2 * d, top, OUT); put(sx + d, top + 3, OUT);
      } else if (opts.extra === "rokaful") { // hegyes fül a haj színében, belül rózsaszín
        put(sx + d, top, OUT); put(sx + d, top + 1, hairL); put(sx + 2 * d, top + 1, inner); put(sx + 2 * d, top, OUT);
        put(sx + d, top + 2, hairC); put(sx + 2 * d, top + 2, hairC); put(sx + 3 * d, top + 1, OUT); put(sx, top + 1, OUT);
      } else if (opts.extra === "tundeful" && col !== 1) {
        const ey = top + 5, ex = sx - d;
        put(ex, ey, skinC); put(ex - d, ey - 1, skinC); put(ex, ey - 1, OUT); put(ex - d, ey - 2, OUT); put(ex - d * 2, ey - 1, OUT); put(ex, ey + 1, OUT);
      }
    }
  }
}
