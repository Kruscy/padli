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
