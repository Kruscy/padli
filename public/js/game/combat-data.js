/* ── Townia harcrendszer: adatok (a szerver harcmotorja és a böngésző is ezt használja) ──
   Körökre osztott csapatharc (ötletek: Spell-Swing, RPGAtlas — saját kód). Minden körben minden csapattag választ
   (csapás / képesség / tárgy / védekezés / menekülés), aztán gyorsaság szerint mindenki cselekszik.
   Elemek kő-papír-olló szerint: víz → tűz → jég → víz · föld → villám → szél → föld · fény ⇄ árnyék. */

export const ELEMENTS = {
  fizikai: { name: "Fizikai", emoji: "⚔️" },
  tuz:    { name: "Tűz",    emoji: "🔥" }, jeg:    { name: "Jég",   emoji: "❄️" }, viz:  { name: "Víz",   emoji: "💧" },
  fold:   { name: "Föld",   emoji: "🪨" }, villam: { name: "Villám", emoji: "⚡" }, szel: { name: "Szél",  emoji: "🌪️" },
  feny:   { name: "Fény",   emoji: "✨" }, arnyek: { name: "Árnyék", emoji: "🌑" },
};
const BEATS = { viz: ["tuz"], tuz: ["jeg"], jeg: ["viz"], fold: ["villam"], villam: ["szel"], szel: ["fold"], feny: ["arnyek"], arnyek: ["feny"] };
/* támadó elem → védekező elem: 1,5 (erős), 0,67 (gyenge), 1 */
export function elemMult(atk, def) {
  if (!atk || atk === "fizikai" || !def) return 1;
  if (BEATS[atk]?.includes(def)) return 1.5;
  if (BEATS[def]?.includes(atk)) return 0.67;
  return 1;
}

/* faj: elemi kötődés (ilyen elemű képesség +15%, ilyen elemű sebzés −15%) */
export const RACE_ELEMENT = { ember: "feny", tunde: "szel", felork: "fold", rokanep: "tuz", demon: "arnyek", felsarkany: "tuz" };

/* kaszt: alapértékek + szintenkénti növekedés */
export const CLASS_STATS = {
  harcos:   { hp: [62, 12], mp: [10, 2], atk: [9, 2.5], mag: [3, 1],   def: [7, 2],   spd: [5, 1],   crit: 0.08 },
  magus:    { hp: [40, 7],  mp: [32, 6], atk: [4, 1],   mag: [10, 3],  def: [3, 1],   spd: [6, 1],   crit: 0.06 },
  vadasz:   { hp: [50, 10],  mp: [16, 3], atk: [8, 2.2], mag: [5, 1.5], def: [4, 1.5], spd: [9, 1.5], crit: 0.18 },
  gyogyito: { hp: [46, 8],  mp: [28, 5], atk: [5, 1.2], mag: [8, 2.5], def: [5, 1.5], spd: [6, 1],   crit: 0.06 },
};
export function statsFor(cls, lvl) {
  const b = CLASS_STATS[cls] || CLASS_STATS.harcos, s = {};
  for (const k of ["hp", "mp", "atk", "mag", "def", "spd"]) s[k] = Math.round(b[k][0] + b[k][1] * (lvl - 1));
  s.crit = b.crit;
  return s;
}

/* Képességek. kind: dmg (ellenségre), all (minden ellenségre), heal (csapattagra), buff (csapatra), revive.
   stat: melyik értékből sebez (atk / mag); pow: szorzó; el: elem ("race" = a faj eleme); status: { id, turns, chance } */
export const SKILLS = {
  pajzstores:  { name: "Pajzstörés",      cls: "harcos",   lvl: 1, mp: 4,  kind: "dmg",  stat: "atk", pow: 1.2, el: "fizikai", status: { id: "sebezheto", turns: 3, chance: 1 }, fx: "slash" },
  csatakialtas:{ name: "Csatakiáltás",    cls: "harcos",   lvl: 3, mp: 6,  kind: "buff", status: { id: "erositett", turns: 3 }, fx: "boost" },
  pajzsdofes:  { name: "Pajzsdöfés",      cls: "harcos",   lvl: 2, mp: 6,  kind: "dmg",  stat: "atk", pow: 0.7, el: "fizikai", status: { id: "kabult", turns: 1, chance: 1 }, stun: true, fx: "slash" },
  orvenycsapas:{ name: "Örvénycsapás",    cls: "harcos",   lvl: 5, mp: 9,  kind: "all",  stat: "atk", pow: 0.9, el: "fizikai", fx: "slash" },
  tuzgolyo:    { name: "Tűzgolyó",        cls: "magus",    lvl: 1, mp: 5,  kind: "dmg",  stat: "mag", pow: 1.5, el: "tuz", status: { id: "eges", turns: 2, chance: 0.3 }, fx: "fire" },
  jegszilank:  { name: "Jégszilánk",      cls: "magus",    lvl: 1, mp: 5,  kind: "dmg",  stat: "mag", pow: 1.4, el: "jeg", status: { id: "fagyott", turns: 1, chance: 0.25 }, fx: "ice" },
  villamcsapas:{ name: "Villámcsapás",    cls: "magus",    lvl: 3, mp: 8,  kind: "dmg",  stat: "mag", pow: 1.9, el: "villam", fx: "thunder" },
  benitovillam:{ name: "Bénító villám",   cls: "magus",    lvl: 4, mp: 8,  kind: "dmg",  stat: "mag", pow: 0.8, el: "villam", status: { id: "kabult", turns: 1, chance: 1 }, stun: true, fx: "thunder" },
  meteor:      { name: "Meteor",          cls: "magus",    lvl: 6, mp: 16, kind: "all",  stat: "mag", pow: 1.3, el: "tuz", fx: "explosion" },
  celzottloves:{ name: "Célzott lövés",   cls: "vadasz",   lvl: 1, mp: 4,  kind: "dmg",  stat: "atk", pow: 1.3, el: "fizikai", crit: 0.5, fx: "cut" },
  meregnyil:   { name: "Méregnyíl",       cls: "vadasz",   lvl: 2, mp: 5,  kind: "dmg",  stat: "atk", pow: 0.9, el: "fold", status: { id: "mergezett", turns: 3, chance: 0.9 }, fx: "plant" },
  kabitonyil:  { name: "Kábító nyíl",     cls: "vadasz",   lvl: 3, mp: 6,  kind: "dmg",  stat: "atk", pow: 0.6, el: "fizikai", status: { id: "kabult", turns: 1, chance: 1 }, stun: true, fx: "cut" },
  nyilzapor:   { name: "Nyílzápor",       cls: "vadasz",   lvl: 4, mp: 9,  kind: "all",  stat: "atk", pow: 0.8, el: "szel", fx: "cut" },
  gyogyitas:   { name: "Gyógyítás",       cls: "gyogyito", lvl: 1, mp: 5,  kind: "heal", stat: "mag", pow: 2.0, fx: "aura" },
  fenyvillanas:{ name: "Fényvillanás",    cls: "gyogyito", lvl: 1, mp: 5,  kind: "dmg",  stat: "mag", pow: 1.3, el: "feny", fx: "spark" },
  vakitofeny:  { name: "Vakító fény",     cls: "gyogyito", lvl: 4, mp: 7,  kind: "dmg",  stat: "mag", pow: 0.6, el: "feny", status: { id: "kabult", turns: 1, chance: 1 }, stun: true, fx: "spark" },
  aldas:       { name: "Áldás",           cls: "gyogyito", lvl: 3, mp: 8,  kind: "buff", status: { id: "aldott", turns: 3 }, fx: "shield" },
  feltamasztas:{ name: "Feltámasztás",    cls: "gyogyito", lvl: 6, mp: 14, kind: "revive", fx: "spirit" },
  fajvarazs:   { name: "Ősi erő",         cls: "*",        lvl: 2, mp: 6,  kind: "dmg",  stat: "mag", pow: 1.4, el: "race", fx: "spark" },
};
export const skillsFor = (cls, lvl) => Object.entries(SKILLS).filter(([, s]) => (s.cls === cls || s.cls === "*") && s.lvl <= lvl).map(([id]) => id);

export const STATUS = {
  mergezett: { name: "Mérgezett", emoji: "☠️" }, eges: { name: "Ég", emoji: "🔥" }, fagyott: { name: "Fagyott", emoji: "🧊" },
  sebezheto: { name: "Sebezhető", emoji: "💔" }, kabult: { name: "Kábult", emoji: "💫" }, erositett: { name: "Erősített", emoji: "💪" }, aldott: { name: "Áldott", emoji: "😇" },
};

/* fegyverek és páncél a táskából (a legjobbat használja), a minőség (csillag) szorzóval */
/* 12-05: százalékos bónusz (az alapérték ennyivel nő), a csillag/fejlesztés szorzójával — így a jobb fegyver mindig számít */
export const WEAPONS = { sarlo: 12, kes: 15, csakany: 20, kalapacs: 20, balta: 25, kard: 35, acelkard: 60, runakard: 100 };
export const ARMOR = { pajzs: 25, vasvert: 40, acelvert: 70 };
export const qualityMult = q => [1, 1, 1.25, 1.5, 1.75, 2, 2.25][q] || 1;   // 4–6: fejlesztett (★★★+1…+3)

/* Harci tárgyak a táskából */
/* 12-05: az italok FIX értéket töltenek (nem százalékot) — minél mélyebbre jutsz, annál jobb (és drágább) ital kell; csillagonként +15% */
export const BATTLE_ITEMS = {
  gyogyital:     { heal: 40,  fx: "aura" },
  eros_gyogyital:{ heal: 120, fx: "aura" },
  nagy_gyogyital:{ heal: 300, fx: "aura" },
  eletelixir:    { heal: 700, fx: "aura" },
  manaital:      { mana: 25,  fx: "spark" },
  eros_manaital: { mana: 70,  fx: "spark" },
  manaelixir:    { mana: 180, fx: "spark" },
  erosito:     { status: "erositett", turns: 3, fx: "boost" },
  tisztanlatas:{ status: "aldott", turns: 3, fx: "shield" },
  gulyas: { heal: 60, fx: "aura" }, farkaspecsenye: { heal: 50, fx: "aura" }, barlangi_porkolt: { heal: 70, fx: "aura" }, lecso: { heal: 45, fx: "aura" }, kenyer: { heal: 25, fx: "aura" }, almaspite: { heal: 60, fx: "aura" },
};
export const potionQ = q => 1 + 0.15 * Math.max(0, (q || 1) - 1);
export const healOf = (id, q) => Math.round((BATTLE_ITEMS[id]?.heal || 0) * potionQ(q));
export const manaOf = (id, q) => Math.round((BATTLE_ITEMS[id]?.mana || 0) * potionQ(q));

/* ── A Rejtélyes kalandor vadászatai (12-05): sorban nyílnak, nehézség szerint (a felerősített Mocsárkirály a végén); a szörny a Mélykazamata 1. szintjének egy zsákutcájában (lair: a búvóhely sorszáma,
   lásd dungeon-gen.js lairs), a térkép mutatja, hol. Szakaszok: 1 elvállalva (vadászat) → 2 legyőzve → 3 jelentve (jutalom). ── */
export const HUNTS = [
  { id: "h_spora", foe: "sporaanya", pack: ["sporaanya", "gomba"], lair: 1, rec: 2, name: "A Spóraanya",
    story: "A mérges gombák egy anyagombából sarjadnak. Amíg él, újra és újra kinőnek. Vigyél gyógyitalt: a spórái mérgeznek.",
    reward: { coins: 80, xp: 55, items: { manaital: 2 } } },
  { id: "h_verszivo", foe: "verszivo", pack: ["verszivo", "denever", "denever"], lair: 2, rec: 3, name: "A Vérszívó",
    story: "Egy denevérraj vezére a vándorokra vadászik. Gyors és kegyetlen — és sosem jár egyedül.",
    reward: { coins: 110, xp: 75, items: { erosito: 1, gyogyital: 1 } } },
  { id: "h_kigyo", foe: "kiralykigyo", pack: ["kiralykigyo", "kigyo"], lair: 3, rec: 3, name: "A Királykígyó",
    story: "Mélyen, egy eldugott üregben alszik a Királykígyó. Ha felébred, az egész szint kígyói vele tartanak. Előzd meg!",
    reward: { coins: 140, xp: 90, items: { erositoko: 1 } } },
  { id: "h_liderc", foe: "liderckiraly", pack: ["liderckiraly", "lang"], lair: 4, rec: 4, name: "A Lidérckirály",
    story: "Lángoló fény táncol a kazamata távoli zugában. Aki követi, nem tér vissza. A víz és a jég az ellensége.",
    reward: { coins: 200, xp: 120, items: { visszateres: 2, erositoko: 1 } } },
  { id: "h_csontlovag", foe: "csontlovag", pack: ["csontlovag", "csontvaz"], lair: 5, rec: 5, name: "A Csontlovag",
    story: "Egy rég elesett lovag csontjai nem nyugszanak. A szint legtávolabbi zugában őrzi a kincsét. A fény sebzi a legjobban.",
    reward: { coins: 300, xp: 170, items: { erositoko: 2, ametiszt: 1 } } },
  { id: "h_mocsar", foe: "mocsarkiraly", pack: ["mocsarkiraly", "slime"], lair: 0, rec: 7, name: "A Mocsárkirály",
    story: "Egy szokatlanul nagy slime telepedett meg a kazamata egyik nyirkos zsákutcájában. A többi slime mind neki engedelmeskedik. Vess véget az uralmának!",
    reward: { coins: 350, xp: 220, items: { erositoko: 2, gyogyital: 3 } } },
  // ── 2. szintű vadászatok: a Mélykazamata 2. szintjének zsákutcáiban; akkor nyílnak, ha az első hatot mind teljesítetted
  { id: "h2_denever", tier: 2, map: "melyseg2", foe: "denevervezer", pack: ["denevervezer", "denever", "denever"], lair: 0, rec: 9, name: "A Denevérvezér",
    story: "A második szint denevérrajainak vezére. Ha megsebesül, az egész raj a segítségére siet.", reward: { coins: 700, xp: 350, items: { eros_gyogyital: 2, erositoko: 1 } } },
  { id: "h2_kigyo", tier: 2, map: "melyseg2", foe: "kigyoanya", pack: ["kigyoanya", "kigyo"], lair: 1, rec: 10, name: "A Kígyóanya",
    story: "A Királykígyó anyja. Mérges, lassú, de ha valakit elkap, nem ereszti — és a fészkéből újabb kígyók bújnak elő.", reward: { coins: 900, xp: 420, items: { eros_manaital: 2, erositoko: 2 } } },
  { id: "h2_kisertet", tier: 2, map: "melyseg2", foe: "kisertetur", pack: ["kisertetur", "kisertet"], lair: 2, rec: 11, name: "A Kísértetúr",
    story: "Egy rég elfeledett úr szelleme. Jajveszékelése a csontig hatol: aki hallja, sebezhetővé válik.", reward: { coins: 1100, xp: 500, items: { nagy_gyogyital: 1, ametiszt: 1, erositoko: 2 } } },
  { id: "h2_csont", tier: 2, map: "melyseg2", foe: "csontkiraly", pack: ["csontkiraly", "csontvaz"], lair: 3, rec: 13, name: "A Csontkirály",
    story: "A csontvázak királya. Ha baj van, a halottait hívja — és egyetlen csapása is halálos lehet.", reward: { coins: 1500, xp: 650, items: { nagy_gyogyital: 2, erositoko: 3, rubin: 1 } } },
];
export const HUNT_MAP = "melyseg1";

/* Ellenségek. sheet: 64×64-es lap (16×16 kockák, mint a figuráké) vagy boss: idle csík (frames × size) */
export const ENEMIES = {
  // 12-06: a Gyakorlótér árnyai — a gyakorlómester idézi meg őket; a vereség nem büntet, a tapasztalat 5. szintig teljes
  gyakorlo1:{ name: "Gyakorlóárny I.",   sheet: "kisertet.png", tint: "hue-rotate(80deg) saturate(.6) brightness(1.3)", el: "fizikai", lvl: 1, hp: 22, atk: 4, mag: 3, def: 1, spd: 3, xp: 6,  gold: 0, practice: true },
  gyakorlo2:{ name: "Gyakorlóárny II.",  sheet: "kisertet.png", tint: "hue-rotate(180deg) saturate(1.4)", el: "fizikai", lvl: 3, hp: 34, atk: 6, mag: 4, def: 3, spd: 5, xp: 12, gold: 0, practice: true },
  gyakorlo3:{ name: "Gyakorlóárny III.", sheet: "kisertet.png", tint: "hue-rotate(-40deg) saturate(1.8)", el: "fizikai", lvl: 5, hp: 50, atk: 9, mag: 6, def: 5, spd: 6, xp: 20, gold: 0, practice: true },
  slime:    { name: "Slime",          sheet: "slime.png",    el: "viz",    lvl: 1, hp: 26,  atk: 6,  mag: 4,  def: 2,  spd: 4,  xp: 8,   gold: 4,  drops: { kamilla: 0.3 } },
  gomba:    { name: "Mérges gomba",   sheet: "gomba.png",    el: "fold",   lvl: 1, hp: 30,  atk: 7,  mag: 5,  def: 3,  spd: 3,  xp: 9,   gold: 5,  drops: { gomba: 0.5 }, status: { id: "mergezett", turns: 2, chance: 0.25 } },
  denever:  { name: "Denevér",        sheet: "denever.png",  el: "szel",   lvl: 2, hp: 24,  atk: 9,  mag: 3,  def: 2,  spd: 10, xp: 10,  gold: 5,  drops: {} },
  kigyo:    { name: "Kígyó",          sheet: "kigyo.png",    el: "fold",   lvl: 2, hp: 34,  atk: 9,  mag: 4,  def: 4,  spd: 7,  xp: 12,  gold: 6,  drops: {}, status: { id: "mergezett", turns: 3, chance: 0.35 } },
  lang:     { name: "Lánglidérc",     sheet: "lang.png",     el: "tuz",    lvl: 3, hp: 36,  atk: 6,  mag: 11, def: 3,  spd: 8,  xp: 15,  gold: 8,  drops: { szen: 0.5 }, magic: true, status: { id: "eges", turns: 2, chance: 0.3 } },
  kisertet: { name: "Kísértet",       sheet: "kisertet.png", el: "arnyek", lvl: 3, hp: 40,  atk: 5,  mag: 12, def: 5,  spd: 7,  xp: 16,  gold: 9,  drops: { ametiszt: 0.08 }, magic: true },   // 12-06: 3% volt
  csontvaz: { name: "Csontváz",       sheet: "csontvaz.png", el: "arnyek", lvl: 4, hp: 52,  atk: 13, mag: 4,  def: 7,  spd: 6,  xp: 20,  gold: 11, drops: { vaserc: 0.5 } },
  kuklopsz: { name: "Küklopsz",       sheet: "kuklopsz.png", el: "fold",   lvl: 5, hp: 70,  atk: 15, mag: 6,  def: 8,  spd: 5,  xp: 26,  gold: 14, drops: { rezerc: 0.5 } },
  oriasslime:   { name: "Óriásslime",   boss: { file: "boss-oriasslime.png", frames: 5, size: 62, h: 52 }, el: "viz", lvl: 3, hp: 220, atk: 13, mag: 12, def: 6, spd: 4, xp: 90, gold: 60,
                  drops: { gyogyital: 0.6, kamilla: 0.8 }, magic: true, status: { id: "sebezheto", turns: 2, chance: 0.25 } },
  oriasbeka:    { name: "Óriásbéka",    boss: { file: "boss-oriasbeka.png", frames: 5, size: 40 }, el: "fold", lvl: 5, hp: 340, atk: 19, mag: 12, def: 9, spd: 6, xp: 160, gold: 110,
                  drops: { erosito: 0.5, rubin: 0.15 }, status: { id: "mergezett", turns: 3, chance: 0.35 } },
  tengu:        { name: "Tengu",        boss: { file: "boss-tengu.png", frames: 6, size: 82 }, el: "szel", lvl: 7, hp: 460, atk: 24, mag: 20, def: 11, spd: 13, xp: 260, gold: 180,
                  drops: { tuztekercs: 0.4, szerencse: 0.3 }, magic: true, status: { id: "sebezheto", turns: 2, chance: 0.35 } },
  oriasszellem: { name: "Óriás szellem", boss: { file: "boss-oriasszellem.png", frames: 5, size: 50 }, el: "arnyek", lvl: 9, hp: 640, atk: 22, mag: 30, def: 12, spd: 10, xp: 420, gold: 320,
                  drops: { ametiszt: 0.6, aranykehely: 0.25, szobor: 0.1 }, magic: true, status: { id: "fagyott", turns: 1, chance: 0.25 } },
  fenevad:  { name: "Holdfény-fenevad", sheet: "fenevad.png", el: "arnyek", lvl: 4, hp: 150, atk: 14, mag: 11, def: 6, spd: 9, xp: 70, gold: 0, drops: {},
              magic: true, quest: true, status: { id: "sebezheto", turns: 2, chance: 0.35 } },
  // a Rejtélyes kalandor vadászatai (12-05): a Mélykazamata 1. szintjének zsákutcáiban, csak a küldetésen lévőnek látszanak
  // 12-05: Ascyra kérésére 2× életerő, 4× sebzés (a 13. szintű csapat 6 kör alatt, alig sérülve győzte le)
  mocsarkiraly: { name: "Mocsárkirály",  sheet: "slime.png",  el: "viz",  lvl: 6, hp: 190, atk: 36, mag: 28, def: 3, spd: 4,  xp: 90, gold: 0, drops: {}, quest: true, hunt: true, abil: "💦 Osztódás (2/3 és 1/3 életerőnél kis slime-ok válnak le róla) · 🫧 Elnyelés (visszaszívja őket, és gyógyul — öld meg előbb a kicsiket!) · 🌊 Mocsárhullám (minden 3. körben az egész csapatra)", status: { id: "fagyott", turns: 1, chance: 0.2 } },
  sporaanya:    { name: "Spóraanya",     sheet: "gomba.png",  el: "fold", lvl: 2, hp: 110, atk: 10, mag: 8,  def: 4, spd: 3,  xp: 50, gold: 0, drops: {}, quest: true, hunt: true, abil: "🍄 Spórafelhő: minden 3. körben az egész csapatot megmérgezi", status: { id: "mergezett", turns: 3, chance: 0.4 } },
  verszivo:     { name: "Vérszívó",      sheet: "denever.png",el: "szel", lvl: 3, hp: 120, atk: 13, mag: 5,  def: 3, spd: 12, xp: 60, gold: 0, drops: {}, quest: true, hunt: true, abil: "🩸 Vérszívás: harap, és a sebzéssel gyógyul", status: { id: "sebezheto", turns: 2, chance: 0.3 } },
  kiralykigyo:  { name: "Királykígyó",   sheet: "kigyo.png",  el: "fold", lvl: 3, hp: 150, atk: 14, mag: 5,  def: 6, spd: 7,  xp: 70, gold: 0, drops: {}, quest: true, hunt: true, abil: "🐍 Szorítás: rátekeredik valakire, aki egy körig nem tud mozdulni", status: { id: "mergezett", turns: 3, chance: 0.35 } },
  liderckiraly: { name: "Lidérckirály",  sheet: "lang.png",   el: "tuz",  lvl: 4, hp: 160, atk: 10, mag: 17, def: 4, spd: 9,  xp: 90, gold: 0, drops: {}, quest: true, hunt: true, abil: "🔥 Lángeső: minden 3. körben tűz az egész csapatra, égést okozhat", magic: true, status: { id: "eges", turns: 2, chance: 0.35 } },
  csontlovag:   { name: "Csontlovag",    sheet: "csontvaz.png",el: "arnyek", lvl: 5, hp: 190, atk: 17, mag: 6, def: 8, spd: 6,  xp: 120, gold: 0, drops: {}, quest: true, hunt: true, abil: "🛡️ Pajzsfal fél életerőnél · ⚔️ Halálos csapás minden 4. körben a legerősebbre", status: { id: "sebezheto", turns: 2, chance: 0.3 } },
  // 2. szintű vadászatok (Mélykazamata 2. szint) és céhmesteri megbízások (5–8. szint) — 12-05
  denevervezer: { name: "Denevérvezér", sheet: "denever.png", el: "szel", lvl: 8, hp: 200, atk: 30, mag: 10, def: 8, spd: 14, xp: 220, gold: 0, drops: {}, quest: true, hunt: true,
                  abil: "🩸 Vérszívás · 📯 fél életerőnél denevéreket hív" },
  kigyoanya:    { name: "Kígyóanya", sheet: "kigyo.png", el: "fold", lvl: 9, hp: 240, atk: 32, mag: 8, def: 10, spd: 8, xp: 260, gold: 0, drops: {}, quest: true, hunt: true,
                  status: { id: "mergezett", turns: 3, chance: 0.4 }, abil: "🐍 Szorítás (egy kör bénulás) · 📯 fél életerőnél kígyókat hív" },
  kisertetur:   { name: "Kísértetúr", sheet: "kisertet.png", el: "arnyek", lvl: 10, hp: 230, atk: 18, mag: 38, def: 9, spd: 9, xp: 300, gold: 0, drops: {}, quest: true, hunt: true, magic: true,
                  abil: "👻 Jajveszékelés minden 3. körben az egész csapatra (sebezhetővé tesz)" },
  csontkiraly:  { name: "Csontkirály", sheet: "csontvaz.png", el: "arnyek", lvl: 12, hp: 300, atk: 38, mag: 12, def: 14, spd: 7, xp: 380, gold: 0, drops: {}, quest: true, hunt: true,
                  abil: "📯 2/3 és 1/3 életerőnél csontvázakat hív · 🛡️ Pajzsfal · ⚔️ Halálos csapás minden 4. körben" },
  pokolkuklopsz:{ name: "Pokoli küklopsz", boss: { file: "boss-demonkuklopsz.png", frames: 5, size: 50 }, el: "fold", lvl: 13, hp: 340, atk: 34, mag: 20, def: 14, spd: 6, xp: 600, gold: 0,
                  drops: {}, quest: true, hunt: true, status: { id: "sebezheto", turns: 2, chance: 0.3 }, abil: "🌋 Földrengés minden 3. körben az egész csapatra" },
  osbeka:       { name: "Ősbéka", boss: { file: "boss-oriasbeka.png", frames: 5, size: 40 }, el: "fold", lvl: 14, hp: 380, atk: 36, mag: 24, def: 15, spd: 6, xp: 700, gold: 0,
                  drops: {}, quest: true, hunt: true, status: { id: "mergezett", turns: 3, chance: 0.4 }, abil: "☠️ Mocsárgőz minden 3. körben (méreg az egész csapatra) · 🐍 Nyelvcsapás (bénít)" },
  viharkiraly:  { name: "Viharkirály", boss: { file: "boss-tengu.png", frames: 6, size: 82 }, el: "szel", lvl: 15, hp: 360, atk: 28, mag: 40, def: 13, spd: 13, xp: 820, gold: 0,
                  drops: {}, quest: true, hunt: true, magic: true, abil: "🌪️ Vihar minden 3. körben az egész csapatra · 📯 fél életerőnél szélszellemeket hív" },
  arnyakura:    { name: "Az Árnyak Ura", boss: { file: "boss-oriasszellem.png", frames: 5, size: 50 }, el: "arnyek", lvl: 17, hp: 460, atk: 30, mag: 46, def: 15, spd: 10, xp: 1100, gold: 0,
                  drops: {}, quest: true, hunt: true, magic: true, status: { id: "fagyott", turns: 1, chance: 0.2 }, abil: "🌑 Árnyhullám minden 3. körben · 📯 2/3 és 1/3 életerőnél kísérteteket hív" },
  // 12-06: a 7. szint főellensége (eddig nem volt használva)
  demonkuklopsz: { name: "Démon-küklopsz", boss: { file: "boss-demonkuklopsz.png", frames: 5, size: 50 }, el: "arnyek", lvl: 8,
              hp: 540, atk: 26, mag: 18, def: 12, spd: 6, xp: 330, gold: 240, drops: { rubin: 0.5, aranykehely: 0.15, erositoko: 0.5 }, magic: true, status: { id: "sebezheto", turns: 2, chance: 0.3 },
              abil: "🌋 Pokoli dobbantás minden 3. körben az egész csapatra" },
  // 12-06: főellenség minden szinten — az eddig őrcsapattal védett (páratlan) szinteken is; nagyított sima figura, saját színnel
  gombakiraly:  { name: "Gombakirály", sheet: "gomba.png", tint: "hue-rotate(250deg) saturate(1.8)", bigSprite: true, el: "fold", lvl: 2, hp: 160, atk: 10, mag: 8, def: 4, spd: 3, xp: 70, gold: 45,
                  drops: { gomba: 1, gyogyital: 0.4 }, status: { id: "mergezett", turns: 2, chance: 0.3 }, abil: "🍄 Spórafelhő minden 3. körben (méreg az egész csapatra)" },
  langur:       { name: "Lángúr", sheet: "lang.png", tint: "hue-rotate(-25deg) saturate(2.2) brightness(1.1)", bigSprite: true, el: "tuz", lvl: 4, hp: 280, atk: 12, mag: 17, def: 7, spd: 9, xp: 130, gold: 90,
                  drops: { szen: 1, erosito: 0.4 }, magic: true, status: { id: "eges", turns: 2, chance: 0.35 }, abil: "🔥 Lángeső minden 3. körben az egész csapatra" },
  csonthadur:   { name: "Csonthadúr", sheet: "csontvaz.png", tint: "sepia(.6) hue-rotate(-30deg) saturate(2)", bigSprite: true, el: "arnyek", lvl: 6, hp: 400, atk: 21, mag: 8, def: 10, spd: 6, xp: 210, gold: 150,
                  drops: { vaserc: 1, erositoko: 0.35 }, abil: "🛡️ Pajzsfal fél életerőnél · ⚔️ Halálos csapás minden 4. körben · 📯 csontvázakat hív" },
};

/* Effekt-csíkok (vízszintes képkockák): fájl, képkocka-szélesség, darab */
export const FX = {
  explosion: ["explosion.png", 40, 9], fire: ["fire.png", 25, 8], ice: ["ice.png", 32, 10], plant: ["plant.png", 30, 8],
  rock: ["rock.png", 30, 14], thunder: ["thunder.png", 20, 8], water: ["water.png", 44, 10], aura: ["aura.png", 25, 5],
  boost: ["boost.png", 53, 8], spark: ["spark.png", 27, 10], shield: ["shield.png", 24, 6], spirit: ["spirit.png", 32, 5],
  cut: ["cut.png", 32, 4], claw: ["claw.png", 32, 4], slash: ["slash.png", 32, 4],
};
export const ELEMENT_FX = { tuz: "fire", jeg: "ice", viz: "water", fold: "rock", villam: "thunder", szel: "cut", feny: "spark", arnyek: "spirit", fizikai: "claw" };

/* ajánlott harci szint egy ellenséghez (a pakk legerősebb tagja + a mélység) */
export const recommendedLevel = (kind, scale = 1) => Math.max(1, Math.round((ENEMIES[kind]?.lvl || 1) * (0.8 + scale * 0.4)) + (ENEMIES[kind]?.boss || ENEMIES[kind]?.bigSprite || ENEMIES[kind]?.quest ? 1 : 0));

/* ── Profil: tulajdonságpontok (szintenként 3) és képességfokozatok (szintenként 1, fokozatonként +15%, legfeljebb 5) ── */
export const STAT_POINTS_PER_LEVEL = 3, SKILL_POINTS_PER_LEVEL = 1, MAX_SKILL_RANK = 5;
export const ATTRS = {
  ero:       { name: "Erő",       desc: "+2 támadás (csapás, fizikai képességek)", apply: s => { s.atk += 2; } },
  esz:       { name: "Ész",       desc: "+2 varázserő és +3 mana", apply: s => { s.mag += 2; s.mp += 3; } },
  kitartas:  { name: "Kitartás",  desc: "+9 életerő", apply: s => { s.hp += 9; } },
  ugyesseg:  { name: "Ügyesség",  desc: "+1 gyorsaság és +0,5% kritikus esély", apply: s => { s.spd += 1; s.crit += 0.005; } },   // 12-06: +1% volt — 20. szinten 50% kritikus is kijött
  vedelem:   { name: "Védelem",   desc: "+1,5 védekezés", apply: s => { s.def += 1.5; } },
};
/* 12-06: a kritikus esély 25% fölött csak félig számít, legfeljebb 45% (kaszt + Ügyesség + felszerelés + szerencse együtt) */
export const critCap = c => Math.min(0.45, c <= 0.25 ? c : 0.25 + (c - 0.25) * 0.5);
export function applyAlloc(st, alloc = {}) {
  for (const [k, n] of Object.entries(alloc)) for (let i = 0; i < (n | 0); i++) ATTRS[k]?.apply(st);
  st.def = Math.round(st.def); return st;
}
export const pointsFree = (lvl, alloc = {}, ranks = {}) => ({
  stat: STAT_POINTS_PER_LEVEL * (lvl - 1) - Object.values(alloc).reduce((a, b) => a + (b | 0), 0),
  skill: SKILL_POINTS_PER_LEVEL * (lvl - 1) - Object.values(ranks).reduce((a, b) => a + Math.max(0, (b | 0) - 1), 0),
});
export const rankMult = r => 1 + 0.15 * (Math.max(1, r | 0) - 1);

/* harci szint a harci tapasztalatból (a szakmák görbéje) */
export const combatLevel = xp => Math.floor((1 + Math.sqrt(1 + (xp || 0) / 5)) / 2);

/* ── Felbérelhető társak (Céhház): a csapatodban harcolnak, a te harci szinteden; legfeljebb 3 (egy harcban 4 fő) ── */
export const MAX_MERCS = 3;
export const MERCS = {
  brokk:   { name: "Brokk",   race: "felork",     cls: "harcos",   gender: "ferfi", desc: "Félork harcos. Ahol ő áll, ott a többieknek nem esik bajuk.",
             px: { tpl: "rovid", hair: "#2b2b33", skin: "#6fa253", o1: "#8a9aae", o2: "#4a5274", extra: "nincs" } },
  liora:   { name: "Liora",   race: "tunde",      cls: "gyogyito", gender: "no",    desc: "Tünde gyógyító. Csendes, de a csatában mindenkire figyel.",
             px: { tpl: "hosszu", hair: "#e8c76a", skin: "#f6dcc8", o1: "#eee8d6", o2: "#c9a24a", extra: "tundeful" } },
  kael:    { name: "Kael",    race: "ember",      cls: "magus",    gender: "ferfi", desc: "Ember mágus. Elemek mestere: mindig a gyenge pontot keresi.",
             px: { tpl: "frufru", hair: "#6b4226", skin: "#f1c6a0", o1: "#8f63d2", o2: "#4c2f86", extra: "nincs" } },
  vira:    { name: "Vira",    race: "rokanep",    cls: "vadasz",   gender: "no",    desc: "Rókanép vadász. Fürge, ravasz, és ritkán hibáz.",
             px: { tpl: "kendos", hair: "#e07a2a", skin: "#f1c6a0", o1: "#6f9a4e", o2: "#3e5f32", extra: "rokaful" } },
  morgana: { name: "Morgana", race: "demon",      cls: "magus",    gender: "no",    desc: "Démon mágus. Árnyékmágiája félelmetes — a barátainak is.",
             px: { tpl: "viragos", hair: "#2b2b33", skin: "#a8a4b0", o1: "#7b3fb0", o2: "#2b2b33", extra: "szarv" } },
  drakos:  { name: "Drakos",  race: "felsarkany", cls: "harcos",   gender: "ferfi", desc: "Félsárkány harcos. Tűzálló, büszke, és sosem hátrál.",
             px: { tpl: "pancelos", hair: "#b8322a", skin: "#c98e5f", o1: "#c0392b", o2: "#2b2b33", extra: "szarv" } },
};
export const mercPrice = lvl => 20 + 6 * lvl;   // bronz / nap

/* ── A Céhmester különleges megbízásai (Céhház, emelet): a Mélykazamata főellenségei, kemény előfeltételekkel ──
   req: harci szint, teljesített szörnyvadász-megbízások, teljesített városi megbízások, az előző különleges megbízás,
   és egy nem visszajáró előleg (a céh felszerelésére). A győzelmet a harcmotor jegyzi (game_quests: 1 → 2), a Céhmester fizet (→ 3). */
export const SPECIAL = [
  { id: "ceh1", boss: "oriasslime", floor: 2, name: "A Nyálkakirály", desc: "A Mélykazamata 2. szintjén egy óriási nyálkalény fojtja el a lefelé vezető utat. Tisztítsd meg a lépcsőt!",
    req: { level: 10, bounties: 5, orders: 10, fee: 100 }, reward: { coins: 1500, xp: 250, items: { ametiszt: 2 } } },
  { id: "ceh2", boss: "oriasbeka", floor: 4, name: "A mocsár ura", desc: "A 4. szinten a föld mérgező mocsárrá vált. Az Óriásbéka uralja. Ölj meg, mielőtt feljebb húzódik!",
    req: { level: 13, bounties: 12, orders: 20, fee: 300, prev: "ceh1" }, reward: { coins: 4000, xp: 500, items: { ametiszt: 4 } } },
  { id: "ceh3", boss: "tengu", floor: 6, name: "A szélvész-tengu", desc: "A 6. szint vihart kavaró démona már két céhes csapatot szórt szét. Te leszel a harmadik — a sikeres.",
    req: { level: 16, bounties: 25, orders: 35, fee: 800, prev: "ceh2" }, reward: { coins: 10000, xp: 900, items: { ametiszt: 6 } } },
  { id: "ceh4", boss: "oriasszellem", floor: 8, name: "A Mélység szelleme", desc: "A legalsó szinten egy ősi szellem várja, hogy valaki elég bátor legyen. A céh legnagyobb megbízása.",
    req: { level: 19, bounties: 40, orders: 50, fee: 2000, prev: "ceh3" }, reward: { coins: 25000, xp: 1600, items: { ametiszt: 10 } } },
  // ── 2. szintű megbízások (12-05): az első négy után; a célpont egy zsákutcában lapul (a térkép jelöli), csak a megbízásnak látszik
  { id: "ceh5", tier: 2, boss: "pokolkuklopsz", floor: 5, lair: 0, name: "A pokoli küklopsz", desc: "Az 5. szint mélyén egy lángoló szemű küklopsz rengeti meg a falakat. A bányászok már nem mernek lemenni.",
    req: { level: 14, bounties: 50, orders: 60, fee: 3000, prev: "ceh4" }, reward: { coins: 35000, xp: 2200, items: { erositoko: 3, rubin: 2 } } },
  { id: "ceh6", tier: 2, boss: "osbeka", floor: 6, lair: 0, name: "Az Ősbéka", desc: "Az Óriásbéka ősanyja. A 6. szint egy eldugott mocsarában gőzölög a mérge.",
    req: { level: 15, bounties: 60, orders: 70, fee: 4000, prev: "ceh5" }, reward: { coins: 45000, xp: 2600, items: { erositoko: 4, ametiszt: 4 } } },
  { id: "ceh7", tier: 2, boss: "viharkiraly", floor: 7, lair: 0, name: "A Viharkirály", desc: "A 7. szinten szelek tombolnak, ahol szél nem is fújhatna. Valaki uralja őket.",
    req: { level: 16, bounties: 70, orders: 80, fee: 5000, prev: "ceh6" }, reward: { coins: 60000, xp: 3200, items: { erositoko: 5, rubin: 3 } } },
  { id: "ceh8", tier: 2, boss: "arnyakura", floor: 8, lair: 0, name: "Az Árnyak Ura", desc: "Ami a Mélység szelleme mögött rejtőzött. A céh legrégebbi feljegyzései is csak suttogva említik.",
    req: { level: 18, bounties: 80, orders: 100, fee: 8000, prev: "ceh7" }, reward: { coins: 100000, xp: 5000, items: { erositoko: 8, rubin: 4, ametiszt: 6 } } },
];
