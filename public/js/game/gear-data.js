/* ── 12-06: Felszerelés — kasztonként külön fegyver és páncél, négy fokozat, ékszerek, harci és szakmai szett ──
   A szerver és a böngésző is ezt használja (a craft-data.js beolvasztja az ITEMS és a RECIPES közé).
   Felszerelés (game_players.equip): { combat: { hely: {item, q} }, life: { hely: {item, q} } }.
   A felszerelt darab a táskában marad, de le van foglalva: nem adható el, nem használható el alapanyagnak.

   Fokozatok — szándékosan lassú út a legjobbakig (egy nap alatt 12. szintre jutott kovács se csinálhassa meg rögtön):
     I.  „vas”     — 4–6. szakmai szint, hétköznapi anyagból
     II. „acél”    — 9–11. szint, ezüst, ametiszt (a Mélykazamata 2. szintjétől)
     III.„rúna”    — 15–17. szint, + Lélekkristály (a szintek főellenségeitől) és arany (4. szinttől)
     IV. „sárkány” — 21–23. szint, + mithril (6. szinttől), Napkő-topáz (5. szinttől) és több Lélekkristály
   A harci darabot a harci szinted engedi felvenni: I. bárki, II. 8., III. 13., IV. 18. szinttől. */

export const TIERS = [null,
  { name: "I.",   lvl: 4,  wl: 1,  xp: 30,  dur: 60 },
  { name: "II.",  lvl: 9,  wl: 8,  xp: 60,  dur: 90 },
  { name: "III.", lvl: 15, wl: 13, xp: 110, dur: 140 },
  { name: "IV.",  lvl: 21, wl: 18, xp: 180, dur: 200 },
];

/* Felszerelési helyek. A gyűrűből két kézre egy-egy jut. */
export const SLOTS = {
  fegyver: { name: "Fegyver", icon: "⚔️" }, masod: { name: "Másodlagos fegyver", icon: "🗡️" },   // 12-06: harcos pajzs, vadász tőr, mágus pálca, gyógyító amulett
  sisak: { name: "Fej", icon: "⛑️" }, pancel: { name: "Test", icon: "🥋" }, kesztyu: { name: "Kesztyű", icon: "🧤" }, csizma: { name: "Láb", icon: "🥾" },
  gyuru1: { name: "Gyűrű (bal kéz)", icon: "💍", base: "gyuru" }, gyuru2: { name: "Gyűrű (jobb kéz)", icon: "💍", base: "gyuru" },
  fulbevalo1: { name: "Fülbevaló (bal fül)", icon: "✨", base: "fulbevalo" }, fulbevalo2: { name: "Fülbevaló (jobb fül)", icon: "✨", base: "fulbevalo" }, nyaklanc: { name: "Nyaklánc", icon: "📿" }, karkoto: { name: "Karkötő", icon: "⭕" },
};
/* Szakmai eszközök: minden mini-játékhoz a hozzá illő (a „t_” helyekre) */
export const TOOL_KINDS = {
  kosar:    { name: "Kosár",      use: "szedés (gyümölcs, zöldség, tojás, virág)" },
  sarlo:    { name: "Sarló",      use: "aratás (búza, csalán, levendula)" },
  aso:      { name: "Ásó",        use: "ásás (krumpli, répa, homok)" },
  balta:    { name: "Balta",      use: "favágás" },
  csakany:  { name: "Csákány",    use: "bányászás (a kőfejtőben kötelező)" },
  vodor:    { name: "Vödör",      use: "fejés, vízhúzás" },
  kes:      { name: "Kés",        use: "gomba, méz, és a konyhai munka (főzés)" },
  kapa:     { name: "Kapa",       use: "bérföld: több termés" },
  locsolo:  { name: "Locsolókanna", use: "bérföld: gyorsabb növekedés" },
  kalapacs: { name: "Kalapács",   use: "kovácsolás" },
  ust:      { name: "Üst",        use: "bájitalfőzés" },
  furesz:   { name: "Fűrész",     use: "asztalosmunka" },
  csipesz:  { name: "Ékszerészcsipesz", use: "ékszerkészítés" },
  tu:       { name: "Szabótű",    use: "szabómunka" },   // 12-06: Szabó
};
export const COMBAT_SLOTS = Object.keys(SLOTS);
/* a tárgy fajtája szövegesen (a leírásokhoz) */
export const PIECE_NAMES = { fegyver: "fegyver", masod: "másodlagos fegyver", sisak: "fej", pancel: "test", kesztyu: "kesztyű", csizma: "láb",
  gyuru: "gyűrű (kezenként egy)", fulbevalo: "fülbevaló (fülenként egy)", nyaklanc: "nyaklánc", karkoto: "karkötő", eszkoz: "eszköz" };
export const LIFE_SLOTS = ["sisak", "pancel", "kesztyu", "csizma", "gyuru1", "gyuru2", "fulbevalo1", "fulbevalo2", "nyaklanc", "karkoto", ...Object.keys(TOOL_KINDS).map(k => "t_" + k)];
/* melyik munkahelyen melyik eszköz segít (mini-játék pontokat ad) */
export const STATION_TOOL = { kovacsmuhely: "kalapacs", bajitalbolt: "ust", konyha: "kes", asztalos: "furesz", ekszeresz: "csipesz", szabo: "tu" };
/* eszköz-fokozat hatása: gyűjtésnél +hozam, készítésnél + pont minden mini-játékra, locsolókanna: −% növekedési idő */
export const TOOL_FX = { yield: [0, 1, 2, 3], pts: [0, 3, 6, 10], grow: [0, 0.2, 0.25, 0.3] };

/* Értékek magyarázata (a kiírásokhoz) */
export const STAT_NAMES = {
  atk: ["támadás", "%"], mag: ["varázserő", "%"], def: ["védelem", "%"], hp: ["életerő", "%"], mp: ["mana", "%"], crit: ["kritikus esély", "%"], spd: ["gyorsaság", ""],
  xp: ["szakmai tapasztalat", "%"], pts: ["pont minden mini-játékra", ""], emax: ["max. energia", ""], eregen: ["energia-töltődés", "%"], luck: ["jobb csillagú gyűjtés", " szint"],
};

export const GEAR = {};          // tárgy → { slot, set, cls, tier, st, tool? }
export const GEAR_ITEMS = {};    // új tárgyak (ITEMS-be)
export const GEAR_RECIPES = {};  // új receptek (RECIPES-be)

const STAGES = {
  smith: [null, ["heat", "hammer", "quench"], ["heat", "hammer", "hammer", "quench"], ["heat", "hammer", "hammer", "hammer", "quench"], ["heat", "heat", "hammer", "hammer", "hammer", "quench"]],
  wood:  [null, ["saw", "plane", "sand"], ["saw", "saw", "plane", "sand"], ["saw", "saw", "plane", "plane", "sand"], ["saw", "saw", "saw", "plane", "plane", "sand"]],
  alch:  [null, ["grind", "dry", "distill"], ["grind", "grind", "dry", "distill"], ["grind", "grind", "dry", "distill", "distill"], ["grind", "grind", "dry", "dry", "distill", "distill"]],
  jewel: [null, ["heat", "hammer", "sand"], ["heat", "hammer", "grind", "sand"], ["heat", "hammer", "grind", "grind", "sand"], ["heat", "heat", "hammer", "grind", "grind", "sand"]],
  tailor: [null, ["chop", "knead", "sand"], ["chop", "knead", "knead", "sand"], ["chop", "chop", "knead", "knead", "sand"], ["chop", "chop", "knead", "knead", "sand", "sand"]],
  farm:  [null, ["chop", "knead", "sand"], ["chop", "knead", "knead", "sand"], ["chop", "chop", "knead", "knead", "sand"], ["chop", "chop", "knead", "knead", "sand", "sand"]],
};
const STATION = { smith: "kovacsmuhely", wood: "asztalos", alch: "bajitalbolt", jewel: "ekszeresz", farm: "tanya", tailor: "szabo" };
const RARE = new Set(["lelekkristaly", "ametiszt", "rubin", "smaragd", "topaz", "erositoko"]);
/* darabonkénti anyagszorzó: a test (páncél, talár) a legnagyobb */
const PIECE = { fegyver: 1, masod: 1, pancel: 1, sisak: 0.6, kesztyu: 0.5, csizma: 0.5, gyuru: 1, fulbevalo: 0.8, nyaklanc: 1, karkoto: 1, eszkoz: 1 };
const scaleIn = (inp, f) => Object.fromEntries(Object.entries(inp).map(([k, n]) => [k, RARE.has(k) ? n : Math.max(1, Math.round(n * f))]));

/* egy család: négy fokozat egy helyre. items: [[id, név, ikon, szűrő] ×4] — null: már létező tárgy (csak a GEAR-adat kell) */
function family({ skill, slot, set = "combat", cls = null, items, st, mat, lvlOff = 0, keep = [] }) {
  items.forEach((spec, i) => {
    const t = i + 1, [id, name, icon, filter] = spec;
    const stats = Object.fromEntries(Object.entries(st).map(([k, v]) => [k, v[i]]).filter(([, v]) => v));
    GEAR[id] = { slot, set, cls, tier: t, st: stats };
    if (keep.includes(id)) return;
    GEAR_ITEMS[id] = { name, icon, ...(filter ? { filter } : {}) };
    GEAR_RECIPES[id] = { station: STATION[skill], in: scaleIn(mat[i], PIECE[slot] || 1), out: 1, stages: STAGES[skill][t],
      lvl: TIERS[t].lvl + lvlOff, xp: Math.round(TIERS[t].xp * (slot === "pancel" || slot === "fegyver" ? 1 : 0.7)) };
  });
}

/* ── Fegyverek kasztonként ── */
family({ skill: "smith", slot: "fegyver", cls: ["harcos"], keep: ["kard", "acelkard", "runakard"],
  items: [["kard"], ["acelkard"], ["runakard"], ["sarkanypenge", "Sárkánypenge", "sword-magic.png", "hue-rotate(-60deg) saturate(2.2)"]],
  st: { atk: [35, 60, 100, 150] }, mat: [null, null, null, { mithrilrud: 4, acelrud: 2, deszka: 1, rubin: 1, lelekkristaly: 3 }] });
family({ skill: "wood", slot: "fegyver", cls: ["vadasz"],
  items: [["vadaszij", "Vadászíj", "bow.png"], ["visszacsapoij", "Visszacsapó íj", "bow2.png"],
          ["szelij", "Szélíj", "bow2.png", "hue-rotate(120deg) saturate(2) brightness(1.15)"], ["fonixij", "Főnixíj", "bow2.png", "hue-rotate(-40deg) saturate(3) brightness(1.2)"]],
  st: { atk: [30, 52, 88, 135], crit: [0.03, 0.05, 0.07, 0.10] },
  mat: [{ deszka: 3, bor: 1, csalan: 3 }, { deszka: 4, bor: 2, acelrud: 1, csalan: 3 }, { deszka: 4, selyem: 2, ezustrud: 2, lelekkristaly: 1 }, { deszka: 4, selyem: 3, mithrilrud: 2, topaz: 1, lelekkristaly: 2 }] });
family({ skill: "wood", slot: "fegyver", cls: ["magus"],
  items: [["tolgybot", "Tölgybot", "staff.png"], ["kristalybot", "Kristálybot", "staff.png", "hue-rotate(250deg) saturate(2.5) brightness(1.3)"],
          ["holdbot", "Holdbot", "staff.png", "saturate(0) brightness(1.8)"], ["csillagbot", "Csillagbot", "staff.png", "sepia(1) saturate(6) hue-rotate(5deg) brightness(1.4)"]],
  st: { mag: [35, 60, 100, 150], mp: [0, 5, 10, 15] },
  mat: [{ deszka: 2, fa: 2, levendulaparlat: 1 }, { deszka: 3, levendulaparlat: 2, ametiszt: 1 }, { deszka: 3, ezustrud: 2, smaragd: 1, lelekkristaly: 1 }, { deszka: 3, mithrilrud: 2, topaz: 1, lelekkristaly: 2 }] });
family({ skill: "alch", slot: "fegyver", cls: ["gyogyito"],
  items: [["gyogykonyv", "Gyógyítók kézikönyve", "book-plant.png"], ["fenykonyv", "Fénykönyv", "book-light.png"],
          ["szentkodex", "Szent kódex", "book-ice.png"], ["eletfakonyv", "Az Életfa könyve", "book-fire.png", "hue-rotate(80deg) saturate(1.6)"]],
  st: { mag: [25, 45, 80, 120], mp: [10, 15, 25, 35] },
  mat: [{ vaszon: 2, deszka: 1, szaritott_kamilla: 3 }, { vaszon: 3, levendulaparlat: 2, ametiszt: 1 }, { selyem: 2, aranyrud: 1, smaragd: 1, lelekkristaly: 1 }, { selyem: 3, aranyrud: 2, topaz: 1, lelekkristaly: 2 }] });

/* ── Pajzs (harcos, gyógyító) ── */
family({ skill: "smith", slot: "masod", cls: ["harcos"], keep: ["pajzs"],
  items: [["pajzs"], ["acelpajzs", "Acélpajzs", "shield.png", "saturate(0) brightness(1.3) contrast(1.15)"],
          ["runapajzs", "Rúnapajzs", "shield.png", "hue-rotate(200deg) saturate(3)"], ["sarkanypajzs", "Sárkánypajzs", "shield.png", "hue-rotate(-30deg) saturate(3) brightness(.9)"]],
  st: { def: [20, 32, 48, 68] },
  mat: [null, { acelrud: 4, deszka: 2, rezrud: 1 }, { acelrud: 4, ezustrud: 2, erositoko: 2, lelekkristaly: 1 }, { mithrilrud: 3, erositoko: 2, rubin: 1, lelekkristaly: 2 }] });

/* ── Másodlagos fegyverek: vadász tőr (Kovács), mágus pálca (Asztalos), gyógyító amulett (Ékszerész) ── */
family({ skill: "smith", slot: "masod", cls: ["vadasz"],
  items: [["tor", "Tőr", "kunai.png"], ["aceltor", "Acéltőr", "kunai.png", "saturate(0) brightness(1.4) contrast(1.2)"],
          ["arnytor", "Árnytőr", "kunai.png", "hue-rotate(250deg) saturate(2.5) brightness(.9)"], ["fonixtor", "Főnixtőr", "kunai.png", "sepia(1) saturate(6) hue-rotate(-20deg) brightness(1.2)"]],
  st: { atk: [8, 14, 22, 32], crit: [0.02, 0.03, 0.04, 0.06], spd: [1, 1, 2, 2] },
  mat: [{ vasrud: 2, bor: 1 }, { acelrud: 2, bor: 1 }, { acelrud: 2, ezustrud: 1, lelekkristaly: 1 }, { mithrilrud: 2, topaz: 1, lelekkristaly: 1 }] });
family({ skill: "wood", slot: "masod", cls: ["magus"],
  items: [["varazspalca", "Varázspálca", "wand.png"], ["kristalypalca", "Kristálypálca", "wand.png", "hue-rotate(250deg) saturate(2)"],
          ["holdpalca", "Holdpálca", "wand.png", "hue-rotate(160deg) saturate(2) brightness(1.2)"], ["csillagpalca", "Csillagpálca", "wand.png", "hue-rotate(-150deg) saturate(3) brightness(1.3)"]],
  st: { mag: [10, 17, 27, 40], mp: [5, 8, 12, 18] },
  mat: [{ deszka: 1, fa: 1, levendulaparlat: 1 }, { deszka: 2, ametiszt: 1 }, { deszka: 2, ezustrud: 1, smaragd: 1, lelekkristaly: 1 }, { deszka: 2, mithrilrud: 1, topaz: 1, lelekkristaly: 1 }] });
family({ skill: "jewel", slot: "masod", cls: ["gyogyito"],
  items: [["fuzamulett", "Fűzfa amulett", "j-pendantblue.png", "hue-rotate(-100deg) saturate(1.5)"], ["fenyamulett", "A Fény amulettje", "j-pendantblue.png", "sepia(1) saturate(4) hue-rotate(10deg) brightness(1.3)"],
          ["szentamulett", "Szent amulett", "j-pendantblue.png", "saturate(0) brightness(1.9)"], ["eletfaamulett", "Életfa-amulett", "j-pendantblue.png", "hue-rotate(-60deg) saturate(3) brightness(1.2)"]],
  st: { mag: [8, 14, 22, 32], hp: [3, 5, 8, 12], mp: [4, 7, 10, 15] },
  mat: [{ rezrud: 1, szaritott_kamilla: 2 }, { ezustrud: 1, ametiszt: 1 }, { aranyrud: 1, smaragd: 1, lelekkristaly: 1 }, { mithrilrud: 1, topaz: 1, lelekkristaly: 1 }] });

/* ── Páncélok: nehéz (harcos), bőr (vadász), szövet (mágus, gyógyító) — fej, test, kesztyű, láb ── */
const HEAVY_MAT = [{ vasrud: 5, bor: 1 }, { acelrud: 5, bor: 2 }, { acelrud: 6, ezustrud: 2, erositoko: 2, lelekkristaly: 1 }, { mithrilrud: 4, acelrud: 3, erositoko: 2, lelekkristaly: 2 }];
const LEATHER_MAT = [{ bor: 3, csalan: 2 }, { bor: 4, acelrud: 1, csalan: 2 }, { bor: 4, selyem: 2, ezustrud: 1, lelekkristaly: 1 }, { bor: 5, selyem: 2, mithrilrud: 2, lelekkristaly: 2 }];
const CLOTH_MAT = [{ vaszon: 3, szaritott_kamilla: 2 }, { vaszon: 4, levendulaparlat: 2, ametiszt: 1 }, { vaszon: 3, selyem: 3, smaragd: 1, lelekkristaly: 1 }, { selyem: 5, mithrilrud: 1, topaz: 1, lelekkristaly: 2 }];
const T4 = ["Vas", "Acél", "Rúna", "Sárkány"];
family({ skill: "smith", slot: "pancel", cls: ["harcos"], keep: ["vasvert", "acelvert"],
  items: [["vasvert"], ["acelvert"], ["runavert", "Rúnavért", "a-armordark.png"], ["sarkanyvert", "Sárkányvért", "a-armorgold.png"]],
  st: { def: [30, 50, 75, 110] }, mat: [null, null, HEAVY_MAT[2], HEAVY_MAT[3]] });
family({ skill: "smith", slot: "sisak", cls: ["harcos"], lvlOff: 1,
  items: ["helmetroundiron", "helmetknightiron", "helmetspikedark", "helmethorngold"].map((f, i) => [["vassisak", "acelsisak", "runasisak", "sarkanysisak"][i], `${T4[i]}sisak`, `h-${f}.png`]),
  st: { def: [6, 10, 16, 24], hp: [3, 5, 8, 12] }, mat: HEAVY_MAT });
family({ skill: "smith", slot: "kesztyu", cls: ["harcos"], lvlOff: 1,
  items: ["gauntletknightiron", "gauntletspikeiron", "gauntletspikedark", "gauntletknightgold"].map((f, i) => [["vaskesztyu", "acelkesztyu", "runakesztyu", "sarkanykesztyu"][i], `${T4[i]}kesztyű`, `g-${f}.png`]),
  st: { def: [4, 7, 11, 16], atk: [3, 5, 8, 12] }, mat: HEAVY_MAT });
family({ skill: "smith", slot: "csizma", cls: ["harcos"], lvlOff: 2,
  items: ["shoesiron", "bootsiron", "shoesblack", "shoesgold"].map((f, i) => [["vascsizma", "acelcsizma", "runacsizma", "sarkanycsizma"][i], `${T4[i]}csizma`, `s-${f}.png`]),
  st: { def: [5, 8, 13, 19], spd: [0, 1, 1, 2] }, mat: HEAVY_MAT });
const L4 = ["Bőr", "Edzett bőr", "Árnybőr", "Főnixbőr"];
family({ skill: "tailor", slot: "pancel", cls: ["vadasz"],
  items: ["armorninja", "armorninjacopper", "armorninjadark", "armorninjagold"].map((f, i) => [["bormelleny", "edzettmelleny", "arnymelleny", "fonixmelleny"][i], `${L4[i]} mellény`, `a-${f}.png`]),
  st: { def: [26, 45, 70, 100], spd: [1, 1, 2, 3] }, mat: LEATHER_MAT });
family({ skill: "tailor", slot: "sisak", cls: ["vadasz"], lvlOff: 1,
  items: ["hoodleather", "hoodninjaleather", "hoodshinobidark", "hoodsnowred"].map((f, i) => [["borcsuklya", "edzettcsuklya", "arnycsuklya", "fonixcsuklya"][i], `${L4[i]} csuklya`, `h-${f}.png`]),
  st: { def: [5, 9, 14, 20], crit: [0.01, 0.02, 0.03, 0.04] }, mat: LEATHER_MAT });
family({ skill: "tailor", slot: "kesztyu", cls: ["vadasz"], lvlOff: 1,
  items: ["glovesleather", "gloves", "glovesyellow", "glovesiron"].map((f, i) => [["borkesztyu", "edzettkesztyu", "arnykesztyu", "fonixkesztyu"][i], `${L4[i]} kesztyű`, `g-${f}.png`]),
  st: { atk: [5, 8, 12, 18], crit: [0.01, 0.01, 0.02, 0.03] }, mat: LEATHER_MAT });
family({ skill: "tailor", slot: "csizma", cls: ["vadasz"], lvlOff: 2,
  items: ["bootsleather", "boots", "shoesninjaleather", "bootswinged"].map((f, i) => [["borcsizma", "edzettcsizma", "arnycsizma", "fonixcsizma"][i], `${L4[i]} csizma`, `s-${f}.png`]),
  st: { def: [4, 8, 12, 17], spd: [1, 2, 3, 4] }, mat: LEATHER_MAT });
const C4 = ["Vászon", "Bűvös", "Holdselyem", "Csillagszövet"];
family({ skill: "tailor", slot: "pancel", cls: ["magus", "gyogyito"],
  items: ["kimonoblue", "kimonopurple", "kimonodark", "kimonoyellow"].map((f, i) => [["vaszontalar", "buvostalar", "holdtalar", "csillagtalar"][i], `${C4[i]} talár`, `a-${f}.png`]),
  st: { def: [12, 20, 32, 46], mag: [5, 8, 12, 18], mp: [5, 8, 12, 18] }, mat: CLOTH_MAT });
family({ skill: "tailor", slot: "sisak", cls: ["magus", "gyogyito"], lvlOff: 1,
  items: ["hatwitchgray", "hatwitchblue", "hatwitch", "hatwitchred"].map((f, i) => [["vaszonsuveg", "buvossuveg", "holdsuveg", "csillagsuveg"][i], `${C4[i]} süveg`, `h-${f}.png`]),
  st: { mag: [4, 7, 11, 16], mp: [5, 8, 12, 18] }, mat: CLOTH_MAT });
family({ skill: "tailor", slot: "kesztyu", cls: ["magus", "gyogyito"], lvlOff: 1,
  items: ["mittenblue", "mitten", "mittengray", "mittenleather"].map((f, i) => [["vaszonkesztyu", "buvoskesztyu", "holdkesztyu", "csillagkesztyu"][i], `${C4[i]} kesztyű`, `g-${f}.png`, i === 3 ? "hue-rotate(200deg) saturate(2) brightness(1.2)" : null]),
  st: { mag: [4, 7, 11, 16] }, mat: CLOTH_MAT });
family({ skill: "tailor", slot: "csizma", cls: ["magus", "gyogyito"], lvlOff: 2,
  items: ["shoesninjablue", "shoesninja", "shoesninjagreen", "shoesninjayellow"].map((f, i) => [["vaszoncipo", "buvoscipo", "holdcipo", "csillagcipo"][i], `${C4[i]} cipő`, `s-${f}.png`]),
  st: { def: [3, 5, 8, 12], spd: [1, 1, 2, 3], mp: [3, 5, 8, 12] }, mat: CLOTH_MAT });

/* ── Ékszerek (Ékszerész): harci (fém szerint) és szakmai (inas → nagymester) ── */
const JEWEL_MAT = [{ rezrud: 2 }, { ezustrud: 2, ametiszt: 1 }, { aranyrud: 2, rubin: 1, lelekkristaly: 1 }, { mithrilrud: 2, topaz: 1, rubin: 1, lelekkristaly: 2 }];
const LJEWEL_MAT = [{ rezrud: 2, mez: 1 }, { ezustrud: 2, ametiszt: 1 }, { aranyrud: 2, smaragd: 1, lelekkristaly: 1 }, { mithrilrud: 2, topaz: 1, smaragd: 1, lelekkristaly: 1 }];
const M4 = ["Réz", "Ezüst", "Arany", "Mithril"], R4 = ["Inas", "Legény", "Mester", "Nagymester"];
const JF = ["", "", "", "hue-rotate(160deg) saturate(1.6) brightness(1.2)"];
family({ skill: "jewel", slot: "gyuru", items: ["copper", "iron", "gold", "purple"].map((f, i) => [["rezgyuru", "ezustgyuru", "aranygyuru", "mithrilgyuru"][i], `${M4[i]}gyűrű`, `r-ringjewel${f}.png`]),
  st: { atk: [3, 5, 8, 12], mag: [3, 5, 8, 12] }, mat: JEWEL_MAT });
family({ skill: "jewel", slot: "fulbevalo", lvlOff: 1, items: ["earringpearlred", "earringpearlreddouble", "earringpearlreddouble", "earringpearlreddouble"].map((f, i) => [["rezfulbevalo", "ezustfulbevalo", "aranyfulbevalo", "mithrilfulbevalo"][i], `${M4[i]} fülbevaló`, `j-${f}.png`, ["", "", "sepia(1) saturate(4) hue-rotate(5deg)", JF[3]][i]]),
  st: { mp: [5, 8, 12, 18], crit: [0.01, 0.015, 0.02, 0.03] }, mat: JEWEL_MAT });
family({ skill: "jewel", slot: "nyaklanc", lvlOff: 1, items: ["copper", "iron", "gold", "purple"].map((f, i) => [["reznyaklanc", "ezustnyaklanc", "aranynyaklanc", "mithrilnyaklanc"][i], `${M4[i]} nyaklánc`, `j-pendantjewel${f}.png`]),
  st: { hp: [4, 7, 11, 16] }, mat: JEWEL_MAT });
family({ skill: "jewel", slot: "karkoto", lvlOff: 2, items: ["copper", "iron", "gold", "purple"].map((f, i) => [["rezkarkoto", "ezustkarkoto", "aranykarkoto", "mithrilkarkoto"][i], `${M4[i]} karkötő`, `j-bracelet${f}.png`]),
  st: { def: [3, 5, 8, 12], spd: [0, 1, 1, 2] }, mat: JEWEL_MAT });
family({ skill: "jewel", slot: "gyuru", set: "life", items: ["copper", "iron", "gold", "purple"].map((f, i) => [["inasgyuru", "legenygyuru", "mestergyuru", "nagymestergyuru"][i], `${R4[i]}gyűrű`, `r-ringpearl${f}.png`]),
  st: { xp: [3, 5, 8, 12] }, mat: LJEWEL_MAT });
family({ skill: "jewel", slot: "fulbevalo", set: "life", lvlOff: 1, items: ["earringpearlblue", "earringpearlbluedouble", "earringpearlbluedouble", "earringpearlbluedouble"].map((f, i) => [["inasfulbevalo", "legenyfulbevalo", "mesterfulbevalo", "nagymesterfulbevalo"][i], `${R4[i]} fülbevaló`, `j-${f}.png`, ["", "", "hue-rotate(-60deg) saturate(2)", JF[3]][i]]),
  st: { pts: [1, 2, 3, 4] }, mat: LJEWEL_MAT });
family({ skill: "jewel", slot: "nyaklanc", set: "life", lvlOff: 1, items: ["pendantwater", "pendantblue", "pendantkunai", "pendantjeweldark"].map((f, i) => [["inasmedal", "legenymedal", "mestermedal", "nagymestermedal"][i], `${R4[i]} medál`, `j-${f}.png`]),
  st: { emax: [10, 20, 30, 45], eregen: [5, 10, 15, 20] }, mat: LJEWEL_MAT });
family({ skill: "jewel", slot: "karkoto", set: "life", lvlOff: 2, items: ["dark", "dark", "dark", "dark"].map((f, i) => [["inaskarkoto", "legenykarkoto", "mesterkarkoto", "nagymesterkarkoto"][i], `${R4[i]} karkötő`, `j-bracelet${f}.png`,
    ["sepia(1) saturate(2)", "saturate(0) brightness(1.6)", "sepia(1) saturate(5) hue-rotate(5deg) brightness(1.4)", "hue-rotate(160deg) saturate(2) brightness(1.5)"][i]]),
  st: { luck: [1, 2, 3, 5] }, mat: LJEWEL_MAT });

/* ── Szakmai ruha (12-06: a Szabónál): kalap, kötény, munkáskesztyű, csizma ── */
const WORK_MAT = [{ vaszon: 2, bor: 1 }, { vaszon: 3, bor: 2, ezustrud: 1 }, { selyem: 2, bor: 2, aranyrud: 1, lelekkristaly: 1 }, { selyem: 3, mithrilrud: 1, smaragd: 1, lelekkristaly: 1 }];
family({ skill: "tailor", slot: "sisak", set: "life", items: [["szalmakalap", "Szalmakalap", "h-hatdouli.png"], ["vaszonkalap", "Vászonkalap", "h-hatdoulidotted.png"],
    ["mesterkalap", "Mesterkalap", "h-hatroundcopper.png"], ["nagymesterkalap", "Nagymester-kalap", "h-hatroundgold.png"]],
  st: { eregen: [5, 10, 15, 25] }, mat: WORK_MAT });
family({ skill: "tailor", slot: "pancel", set: "life", items: ["tunic", "tunicyellow", "tunicred", "tunicpurple"].map((f, i) => [["koteny", "borkoteny", "mesterkoteny", "nagymesterkoteny"][i], ["Kötény", "Bőrkötény", "Mesterkötény", "Nagymester-kötény"][i], `a-${f}.png`]),
  st: { xp: [4, 7, 11, 16] }, mat: WORK_MAT });
family({ skill: "tailor", slot: "kesztyu", set: "life", lvlOff: 1, items: ["mittenleather", "glovesleather", "glovesleather", "glovesleather"].map((f, i) => [["munkaskesztyu", "bormunkaskesztyu", "mesterkesztyu", "nagymesterkesztyu"][i], ["Munkáskesztyű", "Bőr munkáskesztyű", "Mesterkesztyű", "Nagymester-kesztyű"][i], `g-${f}.png`,
    [null, null, "sepia(1) saturate(4) hue-rotate(5deg) brightness(1.2)", "hue-rotate(160deg) saturate(2) brightness(1.3)"][i]]),
  st: { pts: [1, 2, 3, 4] }, mat: WORK_MAT });
family({ skill: "tailor", slot: "csizma", set: "life", lvlOff: 2, items: ["getawood", "getawoodclear", "shoescopper", "getadark"].map((f, i) => [["facipo", "munkacsizma", "mestercsizma", "nagymestercsizma"][i], ["Facipő", "Munkacsizma", "Mestercsizma", "Nagymester-csizma"][i], `s-${f}.png`]),
  st: { emax: [10, 15, 25, 35] }, mat: WORK_MAT });

/* ── Szakmai eszközök: I. a meglévő (kosár, sarló…), II. acél, III. mithril ── */
const TOOL_ICON = { kosar: "bag.png", sarlo: "sickle.png", aso: "shovel.png", balta: "axe.png", csakany: "pickaxe.png", vodor: "bucket.png", kes: "knife.png",
  kapa: "hoe.png", locsolo: "wateringcan.png", kalapacs: "hammer.png", ust: "cauldron.png", furesz: "tool-repair.png", csipesz: "tool-hook.png", tu: "nail.png" };
export const TOOL_IDS = {};   // fajta → [I., II., III.]
for (const kind of Object.keys(TOOL_KINDS)) {
  const ids = [kind === "ust" ? "ust" : kind, `acel_${kind}`, `mithril_${kind}`];
  TOOL_IDS[kind] = ids;
  ids.forEach((id, i) => { GEAR[id] = { slot: "eszkoz", set: "life", tool: kind, tier: i + 1, st: {} }; });
  const nm = TOOL_KINDS[kind].name, low = nm.charAt(0).toLowerCase() + nm.slice(1);
  const wood = kind === "kosar";
  GEAR_ITEMS[ids[1]] = { name: kind === "kosar" ? "Megerősített kosár" : `Acél${low}`, icon: TOOL_ICON[kind], filter: "saturate(0) brightness(1.35) contrast(1.2)" };
  GEAR_ITEMS[ids[2]] = { name: kind === "kosar" ? "Tündérkosár" : `Mithril ${low}`, icon: TOOL_ICON[kind], filter: "hue-rotate(170deg) saturate(2.5) brightness(1.3)" };
  GEAR_RECIPES[ids[1]] = { station: wood ? "asztalos" : "kovacsmuhely", in: wood ? { fa: 3, bor: 1 } : { acelrud: 2, deszka: 1 }, out: 1, stages: STAGES[wood ? "wood" : "smith"][2], lvl: 9, xp: 40 };
  GEAR_RECIPES[ids[2]] = { station: wood ? "asztalos" : "kovacsmuhely", in: wood ? { fa: 3, selyem: 1, ezustrud: 1 } : { mithrilrud: 1, acelrud: 2, deszka: 1, erositoko: 1 }, out: 1, stages: STAGES[wood ? "wood" : "smith"][3], lvl: 16, xp: 80 };
}
GEAR_ITEMS.furesz = { name: "Fűrész", icon: "tool-repair.png" };
GEAR_ITEMS.csipesz = { name: "Ékszerészcsipesz", icon: "tool-hook.png" };
GEAR_RECIPES.furesz = { station: "kovacsmuhely", in: { vasrud: 2, fa: 1 }, out: 1, stages: ["heat", "hammer", "quench"], lvl: 2, xp: 11 };
GEAR_RECIPES.csipesz = { station: "kovacsmuhely", in: { vasrud: 1, rezrud: 1 }, out: 1, stages: ["heat", "hammer"], lvl: 3, xp: 10 };
GEAR_ITEMS.tu = { name: "Szabótű", icon: "nail.png", filter: "saturate(0) brightness(1.5)" };
GEAR_RECIPES.tu = { station: "kovacsmuhely", in: { vasrud: 1 }, out: 1, stages: ["heat", "hammer"], lvl: 2, xp: 8 };

/* ── Új alapanyagok és lelőhelyük ── */
export const MATERIALS = {
  ezusterc:   { name: "Ezüstérc",      icon: "rock.png", filter: "saturate(0) brightness(1.7)", value: 9 },
  aranyrog:   { name: "Aranyrög",      icon: "rock.png", filter: "sepia(1) saturate(6) hue-rotate(5deg) brightness(1.35)", value: 20 },
  mithrilerc: { name: "Mithrilérc",    icon: "rock.png", filter: "hue-rotate(170deg) saturate(3) brightness(1.5)", value: 38 },
  ezustrud:   { name: "Ezüstrúd",      icon: "bar-silver.png", value: 28 },
  aranyrud:   { name: "Aranyrúd",      icon: "bar-gold.png", value: 60 },
  mithrilrud: { name: "Mithrilrúd",    icon: "bar-mithril.png", value: 120 },
  bor:        { name: "Bőr",           icon: "leather.png", value: 10 },
  vaszon:     { name: "Vászon",        icon: "paper.png", filter: "sepia(.6) brightness(1.05)", value: 9 },
  selyem:     { name: "Holdselyem",    icon: "scarf.png", filter: "saturate(0) brightness(2.2)", value: 45 },
  smaragd:    { name: "Smaragd",       icon: "gem-green.png", value: 220 },
  topaz:      { name: "Napkő-topáz",   icon: "gem-yellow.png", value: 340 },
  lelekkristaly: { name: "Lélekkristály", icon: "gem-purple.png", filter: "hue-rotate(-90deg) saturate(2) brightness(1.3)", value: 150 },
};
export const MATERIAL_RECIPES = {
  ezustrud:   { station: "ekszeresz", in: { ezusterc: 2, szen: 1 }, out: 1, stages: ["heat"], lvl: 1, xp: 5, title: "Ezüst olvasztása" },
  aranyrud:   { station: "ekszeresz", in: { aranyrog: 2, szen: 1 }, out: 1, stages: ["heat", "hammer"], lvl: 8, xp: 14, title: "Arany olvasztása" },
  mithrilrud: { station: "kovacsmuhely", in: { mithrilerc: 3, szen: 2, acelrud: 1 }, out: 1, stages: ["heat", "hammer", "hammer"], lvl: 14, xp: 32, title: "Mithril kovácsolása" },
  bor:        { station: "tanya", in: { hus: 2, fa: 1 }, out: 1, stages: ["chop", "dry"], lvl: 2, xp: 6, title: "Bőr cserzése" },
  vaszon:     { station: "szabo", in: { csalan: 4 }, out: 1, stages: ["knead"], lvl: 1, xp: 4, title: "Vászon szövése" },   // 12-06: a Szabónál
};
/* honnan: a kiírásokhoz */
export const MATERIAL_SOURCE = {
  fanedv: "Nyugati vadon — nedvdús juharfák (késsel csapolható)", vadvirag: "Nyugati vadon — a virágos réteken (bárhol szedhető)", farkashus: "Nyugati vadon — farkasvadászat (a bőrük is jár)",
  gyikhus: "a Nyugati vadon barlangja — a kígyóktól", denevercomb: "a Nyugati vadon barlangja — a denevérektől",
  ezusterc: "Mélykazamata 2. szintjétől (ezüstér)", aranyrog: "Mélykazamata 4. szintjétől (aranyér)", mithrilerc: "Mélykazamata 6. szintjétől (mithrilér)",
  smaragd: "Mélykazamata 3. szintjétől (ritka zöld kristály)", topaz: "Mélykazamata 5. szintjétől (ritka napkő)",
  lelekkristaly: "a kazamata szintjeinek főellenségei és a kalandor vadászatainak szörnyei hagyják hátra",
  selyem: "a Mélykazamata 3. szintjétől a szörnyektől (néha a Titkos boltban is)",
  kigyohus: "a Mélykazamata kígyóitól", deneverszarny: "a Mélykazamata denevéreitől", langmag: "a Lánglidércektől, a Mélykazamata 2. szintjétől",
  kisertetfeny: "a Kísértetektől, a Mélykazamata 2. szintjétől", csontvelo: "a Csontvázaktól, a Mélykazamata 3. szintjétől", oriascomb: "a Küklopszoktól, a Mélykazamata 4. szintjétől", bor: "Gyuri gazda munkapadján cserzed, és a kazamatai szörnyektől is akad",
};

/* ── Számolás ── */
export const gearQMult = q => [1, 1, 1.25, 1.5, 1.75, 2, 2.25][q] || 1;
export const slotBase = slot => SLOTS[slot]?.base || slot;
/* elfér-e a tárgy ezen a helyen (és a kasztod viselheti-e) */
export function fitsSlot(set, slot, item, cls) {
  const g = GEAR[item]; if (!g) return false;
  if (slot.startsWith("t_")) return set === "life" && g.tool === slot.slice(2);
  if (g.set !== set || g.slot !== slotBase(slot)) return false;
  return !(set === "combat" && g.cls && cls && !g.cls.includes(cls));
}
/* egy tárgy értékei a csillagával */
export function gearStats(item, q) {
  const g = GEAR[item]; if (!g) return {};
  const m = gearQMult(q), out = {};
  for (const [k, v] of Object.entries(g.st)) out[k] = k === "crit" ? Math.round(v * m * 1000) / 1000 : k === "spd" || k === "pts" || k === "emax" || k === "luck" ? Math.round(v * m) : Math.round(v * m);
  return out;
}
/* a szett összesített bónusza: { atk: %, def: %, …, crit: +, spd: + } */
export function setBonus(equip, set) {
  const out = {};
  for (const [slot, e] of Object.entries(equip?.[set] || {})) {
    if (!e?.item || slot.startsWith("t_")) continue;
    for (const [k, v] of Object.entries(gearStats(e.item, e.q))) out[k] = Math.round(((out[k] || 0) + v) * 1000) / 1000;
  }
  return out;
}
/* a felszerelt eszköz egy fajtából: { item, q, tier } vagy null */
export function toolOf(equip, kind) {
  const e = equip?.life?.["t_" + kind];
  return e?.item && GEAR[e.item]?.tool === kind ? { item: e.item, q: e.q, tier: GEAR[e.item].tier } : null;
}
/* hány darab van lefoglalva tárgyanként és csillagonként: "item|q" → db */
export function reservedOf(equip) {
  const m = new Map();
  for (const set of ["combat", "life"]) for (const e of Object.values(equip?.[set] || {})) if (e?.item) { const k = `${e.item}|${e.q}`; m.set(k, (m.get(k) || 0) + 1); }
  return m;
}
/* harci szint, amitől viselhető */
export const wearLevel = item => GEAR[item]?.set === "combat" && GEAR[item].slot !== "eszkoz" ? TIERS[GEAR[item].tier].wl : 1;
/* kategória a boltokhoz és a táskához */
export function gearCat(item) {
  const g = GEAR[item]; if (!g) return null;
  if (g.slot === "eszkoz") return "eszkoz";
  if (g.set === "life") return "szakmai";
  if (g.slot === "fegyver" || g.slot === "masod") return "fegyver";
  if (["gyuru", "fulbevalo", "nyaklanc", "karkoto"].includes(g.slot)) return "ekszer";
  return "pancel";
}
export const CLASS_HU = { harcos: "harcos", magus: "mágus", vadasz: "vadász", gyogyito: "gyógyító" };
