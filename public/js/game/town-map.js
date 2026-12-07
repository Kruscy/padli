/* 12-06: a festett portrék verziója — új portré feltöltésekor emeld, különben a böngésző még órákig a korábbi 404-et mutatja */
export const PORTRAIT_V = 3;
import { buildDepth, buildCave } from "./dungeon-gen.js?v=20261210v";
import { FARM_SPOTS, FARM_BEDS, WILD_NODES } from "./craft-data.js?v=20261210v";
/* ── Padlizsán-város térképe — a böngésző és a szerver (game-town.js) is ezt használja ──
   Grafika: Ninja Adventure Asset Pack (Pixel-boy & AAA, CC0) — /assets/game/
   Mezőkódok: g fű, f virágos fű, p földút, w víz, t fa, n bokor, H ház (foglalt), s útjelző tábla,
              b hordó, l cserép, x szikla, c szobor (a szökőkút közepén)
   A házak, fák stb. képeit a town.js rajzolja; itt csak az elrendezés és a járhatóság van. */

const W = 66, H = 36;   // 12-05: keleti negyed (x 46–63): Üzletsor, Lakóház, Asztalosműhely, Piac
const grid = Array.from({ length: H }, () => Array(W).fill("g"));
const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) grid[y][x] = c; };
const rect = (x0, y0, w, h, c) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) set(x, y, c); };

// szegély: erdő (két sor/oszlop)
for (let x = 0; x < W; x++) { set(x, 0, "t"); set(x, 1, "t"); set(x, H - 1, "t"); set(x, H - 2, "t"); }
for (let y = 0; y < H; y++) { set(0, y, "t"); set(1, y, "t"); set(W - 1, y, "t"); set(W - 2, y, "t"); }

// virágos foltok (determinisztikus „véletlen”)
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < 70; i++) set(2 + Math.floor(rnd() * (W - 4)), 2 + Math.floor(rnd() * (H - 4)), "f");

// főutak és főtér
rect(2, 17, W - 4, 2, "p");
rect(23, 2, 2, H - 4, "p");
rect(17, 12, 14, 12, "p");
// szökőkút: víz, közepén szobor (2×2)
rect(22, 15, 4, 4, "w");
rect(23, 16, 2, 2, "c");
for (const [x, y] of [[18, 13], [29, 13], [18, 22], [29, 22]]) set(x, y, "l");
for (const [x, y] of [[20, 13], [27, 13], [20, 22], [27, 22]]) set(x, y, "b");

/* Házak — sprite: [sx, sy, szélesség px, magasság px] a TilesetHouse.png-ben; door: az ajtó oszlopa a házon belül */
const HOUSES = [
  { x: 5,  y: 5,  sprite: [464, 0, 64, 64], door: 1, name: "Könyvtár", id: "konyvtar" },
  { x: 14, y: 6,  sprite: [256, 0, 48, 48], door: 1, name: "Pékség", id: "pekseg" },
  { x: 29, y: 6,  sprite: [192, 0, 64, 48], door: 1, name: "Fordítóműhely", id: "forditomuhely" },
  { x: 37, y: 4,  sprite: [400, 224, 64, 80], door: 1, name: "Fogadó", id: "fogado" },   // 12-05: nagyobb, emeletes
  { x: 5,  y: 24, sprite: [368, 0, 48, 48], door: 1, name: "Kovácsműhely", id: "kovacsmuhely" },
  { x: 35, y: 20, sprite: [400, 112, 64, 112], door: 2, name: "Céhház", id: "cehhaz" },   // 12-05: nagy, magas céhcsarnok
  { x: 10, y: 23, sprite: [64, 0, 64, 48],  door: 1, name: "Bájitalbolt", id: "bajitalbolt" },
  { x: 19, y: 5,  sprite: [416, 0, 48, 48], door: 1, name: "Borbély", id: "borbely" },
  // keleti negyed — a Lakóház és az Üzletsor ajtaja mindenkinek a SAJÁT, privát szobájába visz
  { x: 49, y: 6,  sprite: [128, 0, 64, 48], door: 1, name: "Üzletsor", id: "shop", private: true },
  { x: 57, y: 8,  sprite: [304, 0, 64, 48], door: 2, name: "Lakóház", id: "home", private: true },
  { x: 50, y: 24, sprite: [304, 304, 48, 48], door: 1, name: "Asztalosműhely", id: "asztalos" },
  { x: 42, y: 23, sprite: [0, 0, 64, 48], door: 1, name: "Ékszerész", id: "ekszeresz" },   // 12-06: a Céhház mellett
  { x: 33, y: 2,  sprite: [0, 112, 48, 48], door: 1, name: "Szabó", id: "szabo" },
  { x: 46, y: 2,  sprite: [48, 112, 48, 48], door: 1, name: "Gyakorlótér", id: "gyakorloter" },   // 12-06: a Mélykazamata mellett; bent a gyakorlóárnyak (a városban szaggatták a mozgást)          // 12-06: a Fordítóműhely és a Fogadó között
  { x: 42, y: 2,  sprite: [464, 320, 48, 48], door: 1, name: "Mélykazamata", id: "melyseg1" },
];   // a Mélykazamata: kőboltív a város északi szélén (8 szint). A Tanya (12-05) a keleti kapun túl van, lásd lent.
for (const hs of HOUSES) {
  hs.w = hs.sprite[2] / 16; hs.h = hs.sprite[3] / 16;
  const dx = hs.x + hs.door, fromY = hs.y + hs.h;
  if (fromY < 17) {                       // északi ház: egyenesen le a főútig
    for (let y = fromY; y <= 17; y++) set(dx, y, "p");
  } else {                                // déli ház: az ajtó elől a ház bal oldala mellett fel a főútig
    const sx = hs.x - 1;
    for (let x = sx; x <= dx; x++) set(x, fromY, "p");
    for (let y = 18; y <= fromY; y++) set(sx, y, "p");
  }
  set(dx + 1, fromY, "s");
  rect(hs.x, hs.y, hs.w, hs.h, "H");
}

// keleti kapu: a főút kifut az erdőn át a Tanyára
rect(W - 2, 17, 2, 2, "p");
// 12-07: nyugati kapu: ki a Nagy vadonba
rect(0, 17, 2, 2, "p");
set(W - 3, 16, "s");

// tó délen sziklákkal, bokros kert délkeleten
rect(14, 26, 6, 5, "w");
for (const [x, y] of [[13, 28], [20, 29], [16, 32]]) set(x, y, "x");
for (let x = 26; x < 32; x++) { set(x, 27, "n"); set(x, 32, "n"); }
for (let y = 27; y <= 32; y++) { set(26, y, "n"); set(31, y, "n"); }
set(28, 27, "g"); set(29, 27, "g");
rect(27, 28, 4, 4, "f");

// piac a keleti negyedben: standok hordókkal és ládákkal, előtte kövezett tér
rect(55, 21, 7, 5, "p");
rect(58, 19, 1, 2, "p");   // út a piachoz
for (const [x, y] of [[55, 21], [61, 21], [55, 25], [61, 25]]) set(x, y, "b");
for (const [x, y] of [[57, 21], [59, 21]]) set(x, y, "l");
for (const [x, y] of [[48, 12], [62, 13], [53, 29], [60, 30], [47, 22]]) set(x, y, "t");

// néhány fa a városban
for (const [x, y] of [[12, 10], [35, 12], [42, 15], [8, 14], [12, 21], [21, 26], [7, 31], [39, 31], [44, 28], [18, 9], [27, 9]]) set(x, y, "t");

/* Szereplők (NPC) — sprite: /assets/game/chars/<sprite>.png és faces/<sprite>.png.
   IDEIGLENES szereplők, amíg a valódiak elkészülnek; a párbeszédek a dialogs.js-ben. */
const NPCS = [
  { id: "padli", name: "Padli", x: 24, y: 21, dir: "down", sprite: "Padli", color: "#7c3aed", talk: "padli" },
  { id: "arus", name: "Piaci árus", x: 58, y: 22, dir: "down", sprite: "Villager4", color: "#16a34a", talk: "arus" },
  { id: "ingatlanos", name: "Irén, az ingatlanos", x: 61, y: 12, dir: "down", sprite: "Noble", color: "#0369a1", talk: "ingatlanos" },
  // 12-06: őrök a Mélykazamata bejáratánál — megállítják, aki fegyver, páncél vagy társ nélkül menne le
  { id: "orbalint", name: "Bálint, a kazamata őre", x: 42, y: 6, dir: "right", sprite: "Knight", color: "#b91c1c", talk: "kazamataor" },
  { id: "orvazul", name: "Vazul, a kazamata őre", x: 44, y: 6, dir: "left", sprite: "Knight", color: "#b91c1c", talk: "kazamataor" },
];

// játékos-kinézetek (a szerver: felhasználó-azonosító % 8)
const LOOKS = ["Boy", "Villager", "Villager3", "Villager4", "Villager5", "Woman", "Princess", "Child"];

const BLOCK = new Set(["t", "w", "H", "n", "b", "l", "s", "c", "x"]);
const npcAt = new Set(NPCS.map(n => `${n.x},${n.y}`));
// ház ajtaja (a ház alsó sorában) → átjáró a szobába
const DOORS = new Map(HOUSES.map(hs => [`${hs.x + hs.door},${hs.y + hs.h - 1}`, hs]));

export const TOWN = {
  id: "town", kind: "town", name: "Townia",
  w: W, h: H, grid, houses: HOUSES, npcs: NPCS, looks: LOOKS,
  spots: [{ x: 28, y: 20, action: "view:v_varos", label: "🔭 Kilátó", view: "v_varos" },   // 12-07: kilátópontok (látképek)
          { x: 45, y: 9, action: "view:v_kazkapu", label: "🔭 Kilátó", view: "v_kazkapu" }, { x: 57, y: 15, action: "view:v_kelet", label: "🔭 Kilátó", view: "v_kelet" }],
  spawn: [24, 23],
  blocked: (x, y) => x < 0 || y < 0 || x >= W || y >= H || BLOCK.has(grid[y][x]) || npcAt.has(`${x},${y}`),
  portal: (x, y) => {
    if (x === W - 1 && (y === 17 || y === 18)) return { map: "tanya", x: 1, y: y - 4, dir: "right" };   // keleti kapu → Tanya
    if (x === 0 && (y === 17 || y === 18)) return { map: "vadon", ...WILD_ENTRY, dir: "left" };          // 12-07: nyugati kapu → Nagy vadon
    const hs = DOORS.get(`${x},${y}`); return hs ? { map: hs.id, private: !!hs.private, ...(ROOM_SPAWN[hs.id] || { x: 6, y: 7 }), dir: "up" } : null;
  },
};

/* ── Belső terek (13×9 mező; fal körben, kijárat az alsó fal közepén) ──
   wall: a falkeret bal felső csempéje a TilesetWallSimple.png-ben; floor: padlócsempe a TilesetInteriorFloor.png-ben;
   items: bútorok a TilesetElement.png-ből: [x, y, kép-téglalap, járható?] (a lefedett mezők foglaltak).
   Minden ház gazdájánál indul majd a munka (job); addig a párbeszéd mondja el, mi lesz ott. */
const E = {
  PLANT: [0, 112, 16, 32], CAB: [16, 112, 16, 32], DRAWERS: [32, 112, 16, 32], SHELF: [48, 112, 16, 32], SHELF2: [64, 112, 16, 32],
  STOOL: [80, 112, 16, 16], DRESSER: [96, 112, 32, 32], BIGSHELF: [128, 112, 32, 32], WIDESHELF: [160, 112, 32, 32],
  CHAIR: [0, 144, 16, 16], CHEST: [16, 144, 16, 16], POT: [32, 144, 16, 16], TABLE: [48, 144, 16, 16], CRATE: [64, 144, 16, 16],
  LONGTABLE: [32, 160, 48, 16], RUG: [96, 160, 16, 16], COUNTER: [32, 176, 48, 16],
};
const WALLS = { light: [0, 0], orange: [5, 0], brown: [0, 6], green: [5, 6] };
const STAIRS_UP = [128, 192, 16, 16], STAIRS_DOWN = [128, 176, 16, 16];   // lépcső fel / le (TilesetElement)
const FLOORS = { brick: [1, 1], tan: [12, 1], green: [12, 7] };
const RW = 13, RH = 9, EXIT = [6, 8];
const ROOM_SPAWN = { home: { x: 7, y: 8 }, shop: { x: 6, y: 7 }, fogado: { x: 9, y: 9 }, cehhaz: { x: 10, y: 11 } };

const ROOM_DEFS = {
  konyvtar: { wall: "brown", floor: "tan", items: [
      [1, 1, E.BIGSHELF], [3, 1, E.BIGSHELF], [8, 1, E.BIGSHELF], [10, 1, E.BIGSHELF], [5, 1, E.SHELF], [7, 1, E.SHELF2],
      [5, 4, E.LONGTABLE], [5, 5, E.CHAIR], [7, 5, E.CHAIR], [11, 6, E.PLANT], [1, 6, E.PLANT]],
    npc: { id: "konyvtaros", name: "Könyvtáros", x: 2, y: 4, sprite: "Master", color: "#0ea5e9" } },
  pekseg: { wall: "light", floor: "brick", items: [
      [1, 1, E.DRESSER], [9, 1, E.WIDESHELF], [4, 3, E.COUNTER], [1, 6, E.POT], [11, 6, E.POT], [11, 1, E.CAB],
      [8, 4, E.COUNTER], [11, 4, E.POT]],   // 12-07: konyha a Pékségben (itt is lehet főzni)
    spots: [{ x: 9, y: 5, action: "craft:konyha", label: "🍳 Konyha" }],
    npc: { id: "pek", name: "Pék néni", x: 5, y: 2, sprite: "OldWoman", color: "#e11d48" } },
  forditomuhely: { wall: "orange", floor: "brick", items: [
      [1, 1, E.DRAWERS], [2, 1, E.CAB], [9, 1, E.BIGSHELF], [11, 1, E.SHELF],
      [3, 4, E.TABLE], [6, 4, E.TABLE], [9, 4, E.TABLE], [3, 5, E.CHAIR], [6, 5, E.CHAIR], [9, 5, E.CHAIR], [11, 6, E.PLANT]],
    npc: { id: "forditomester", name: "Fordítómester", x: 6, y: 2, sprite: "OldMan2", color: "#16a34a" } },
  kovacsmuhely: { wall: "brown", floor: "brick", items: [
      [1, 1, E.CRATE], [2, 1, E.CRATE], [1, 2, E.CRATE], [10, 1, E.CRATE], [11, 1, E.CRATE], [11, 2, E.CRATE],
      [11, 5, E.CHEST], [1, 6, E.POT], [5, 4, E.TABLE], [7, 4, E.TABLE], [2, 4, [464, 208, 32, 24], false, "h"]],   // 12-05: kőkohó
    npc: { id: "kovacs", name: "Kovács", x: 6, y: 3, sprite: "Villager2", color: "#78716c" } },
  borbely: { wall: "light", floor: "brick", items: [
      [1, 1, E.DRESSER], [4, 1, E.CAB], [8, 1, E.WIDESHELF], [11, 1, E.PLANT],
      [3, 4, E.CHAIR], [5, 4, E.CHAIR], [9, 4, E.CHAIR], [1, 6, E.PLANT], [11, 6, E.POT]],
    npc: { id: "borbely", name: "Borbély", x: 6, y: 3, sprite: "Noble", color: "#db2777" } },
  bajitalbolt: { wall: "light", floor: "tan", items: [
      [1, 1, E.WIDESHELF], [3, 1, E.WIDESHELF], [9, 1, E.BIGSHELF], [11, 1, E.PLANT], [5, 4, E.LONGTABLE],
      [3, 4, E.POT], [9, 4, E.POT], [1, 6, E.PLANT], [11, 6, E.CHEST]],
    npc: { id: "bajitalos", name: "Bájitalos", x: 6, y: 3, sprite: "SorcererOrange", color: "#c026d3" } },
  asztalos: { wall: "brown", floor: "tan", items: [
      [1, 1, E.WIDESHELF], [3, 1, E.CRATE], [4, 1, E.CRATE], [9, 1, E.CAB], [10, 1, E.DRAWERS], [5, 4, E.LONGTABLE],
      [1, 6, E.CRATE], [11, 5, E.CHEST], [11, 1, E.PLANT]],
    npc: { id: "asztalos", name: "Asztalos", x: 6, y: 3, sprite: "Hunter", color: "#a16207" } },
  ekszeresz: { wall: "green", floor: "brick", items: [
      [1, 1, E.WIDESHELF], [3, 1, E.CAB], [8, 1, E.DRAWERS], [9, 1, E.WIDESHELF], [11, 1, E.PLANT], [4, 4, E.COUNTER],
      [1, 6, E.PLANT], [11, 5, E.CHEST], [9, 4, E.TABLE]],
    npc: { id: "ekszeresz", name: "Ékszerész Edit", x: 5, y: 3, sprite: "Villager4", color: "#0891b2" } },
  gyakorloter: { wall: "brown", floor: "brick", items: [
      [1, 1, E.WIDESHELF], [10, 1, E.WIDESHELF], [4, 1, E.CRATE], [8, 1, E.CRATE], [1, 6, E.CRATE], [11, 6, E.CHEST], [5, 4, E.RUG, true], [7, 4, E.RUG, true]],
    npc: { id: "gyakorlomester", name: "Gábor, a gyakorlómester", x: 6, y: 2, sprite: "Master", color: "#ca8a04" } },
  szabo: { wall: "orange", floor: "tan", items: [
      [1, 1, E.WIDESHELF], [3, 1, E.DRESSER], [8, 1, E.WIDESHELF], [10, 1, E.CAB], [11, 6, E.PLANT], [5, 4, E.LONGTABLE],
      [1, 6, E.CRATE], [11, 4, E.CHEST], [3, 4, E.RUG, true], [9, 4, E.STOOL]],
    npc: { id: "szabo", name: "Teréz, a szabó", x: 6, y: 3, sprite: "Woman", color: "#9333ea" } },
};

function makeRoom(hs, def) {
  const blockedSet = new Set();
  for (let x = 0; x < RW; x++) { blockedSet.add(`${x},0`); blockedSet.add(`${x},${RH - 1}`); }
  for (let y = 0; y < RH; y++) { blockedSet.add(`0,${y}`); blockedSet.add(`${RW - 1},${y}`); }
  blockedSet.delete(`${EXIT[0]},${EXIT[1]}`);
  for (const [x, y, s, walk] of def.items) {
    if (walk) continue;
    for (let dy = 0; dy < s[3] / 16; dy++) for (let dx = 0; dx < s[2] / 16; dx++) blockedSet.add(`${x + dx},${y + dy}`);
  }
  const npcs = [{ ...def.npc, dir: "down", talk: def.npc.id }];
  for (const n of npcs) blockedSet.add(`${n.x},${n.y}`);
  const outside = [hs.x + hs.door, hs.y + hs.h];
  return {
    id: hs.id, kind: "room", name: hs.name, w: RW, h: RH, npcs, looks: LOOKS,
    wall: WALLS[def.wall], floor: FLOORS[def.floor], items: def.items, exit: EXIT, spots: def.spots || [],
    spawn: [EXIT[0], EXIT[1] - 1],
    blocked: (x, y) => x < 0 || y < 0 || x >= RW || y >= RH || blockedSet.has(`${x},${y}`),
    portal: (x, y) => (x === EXIT[0] && y === EXIT[1]) ? { map: "town", x: outside[0], y: outside[1], dir: "down" } : null,
  };
}

export const MAPS = { town: TOWN };
for (const hs of HOUSES) if (ROOM_DEFS[hs.id]) MAPS[hs.id] = makeRoom(hs, ROOM_DEFS[hs.id]);

/* Privát szobák: minden játékosnak saját példánya van („home:<id>”, „shop:<id>”), mások nem látják.
   Az otthonba a saját bútorok kerülnek (a szerver és a kliens a blocked() mellé a bútorokat is nézi). */
function makePrivate(id, { w, h, wall, floor, items, spots, npcs = [] }) {
  const hs = HOUSES.find(x => x.id === id);
  const exit = [Math.floor(w / 2), h - 1];
  const blockedSet = new Set();
  for (let x = 0; x < w; x++) { blockedSet.add(`${x},0`); blockedSet.add(`${x},${h - 1}`); }
  for (let y = 0; y < h; y++) { blockedSet.add(`0,${y}`); blockedSet.add(`${w - 1},${y}`); }
  blockedSet.delete(`${exit[0]},${exit[1]}`);
  for (const [x, y, s] of items) for (let dy = 0; dy < s[3] / 16; dy++) for (let dx = 0; dx < s[2] / 16; dx++) blockedSet.add(`${x + dx},${y + dy}`);
  const outside = [hs.x + hs.door, hs.y + hs.h];
  return {
    id, kind: "room", private: true, name: hs.name, w, h, npcs, looks: LOOKS, wall: WALLS[wall], floor: FLOORS[floor], items, exit, spots,
    spawn: [exit[0], exit[1] - 1],
    blocked: (x, y) => x < 0 || y < 0 || x >= w || y >= h || blockedSet.has(`${x},${y}`),
    portal: (x, y) => (x === exit[0] && y === exit[1]) ? { map: "town", x: outside[0], y: outside[1], dir: "down" } : null,
  };
}
const BED = { red: [0, 48, 32, 48], blue: [112, 48, 32, 48], green: [112, 0, 32, 48], single: [80, 48, 16, 32] };
MAPS.home = makePrivate("home", { w: 15, h: 10, wall: "orange", floor: "tan",
  items: [[1, 1, E.COUNTER], [4, 1, E.POT], [5, 1, E.CAB], [10, 1, BED.blue, false, "b"]],
  spots: [{ x: 2, y: 2, action: "craft:konyha", label: "🍳 Tűzhely" }, { x: 13, y: 2, action: "home:edit", label: "🛋️ Berendezés" },
          { x: 10, y: 4, action: "sleep", label: "🛏️ Alvás" }] });
MAPS.shop = makePrivate("shop", { w: 13, h: 9, wall: "light", floor: "tan",
  items: [[1, 1, E.WIDESHELF], [3, 1, E.WIDESHELF], [8, 1, E.WIDESHELF], [10, 1, E.WIDESHELF], [4, 4, E.COUNTER], [11, 6, E.PLANT], [1, 6, E.PLANT]],
  spots: [{ x: 5, y: 3, action: "shop:manage", label: "📋 Pult" }] });
/* ── Nagy fogadó: földszint + emelet (létrával), vendégekkel — a felszolgálós memóriajáték helyszíne ── */
function makeHall(id, { w, h, wall, floor, items, npcs, spots = [], portals = [], door = true, exitTo = null, house = "fogado" }) {
  const hs = HOUSES.find(x => x.id === house);
  const exit = [Math.floor(w / 2), h - 1];
  const bl = new Set();
  for (let x = 0; x < w; x++) { bl.add(`${x},0`); bl.add(`${x},${h - 1}`); }
  for (let y = 0; y < h; y++) { bl.add(`0,${y}`); bl.add(`${w - 1},${y}`); }
  if (door) bl.delete(`${exit[0]},${exit[1]}`);
  for (const [x, y, sp, walk] of items) if (!walk) for (let dy = 0; dy < sp[3] / 16; dy++) for (let dx = 0; dx < sp[2] / 16; dx++) bl.add(`${x + dx},${y + dy}`);
  for (const n of npcs) bl.add(`${n.x},${n.y}`);
  for (const p of portals) bl.delete(`${p.x},${p.y}`);      // a falba vágott ajtók átjárhatók
  const outside = [hs.x + hs.door, hs.y + hs.h];
  return {
    id, kind: "room", name: hs.name, w, h, npcs, looks: LOOKS, wall: WALLS[wall], floor: FLOORS[floor], items, exit: door ? exit : null, spots,
    spawn: door ? [exit[0], exit[1] - 1] : [portals[0].x - 1, portals[0].y],
    blocked: (x, y) => x < 0 || y < 0 || x >= w || y >= h || bl.has(`${x},${y}`),
    portal: (x, y) => {
      const p = portals.find(q => q.x === x && q.y === y); if (p) return { ...p.to };
      if (!door || x !== exit[0] || y !== exit[1]) return null;
      return exitTo ? { ...exitTo } : { map: "town", x: outside[0], y: outside[1], dir: "down" };
    },
  };
}
const guest = (n, x, y, dir, sprite) => ({ id: `vendeg${n}`, name: "Vendég", x, y, dir, sprite, color: "#b45309", guest: true });
MAPS.fogado = makeHall("fogado", { w: 19, h: 11, wall: "orange", floor: "tan",
  items: [[1, 1, E.CRATE], [3, 1, E.WIDESHELF], [1, 3, E.COUNTER], [11, 1, E.PLANT], [1, 8, E.CHEST],
          [6, 3, E.LONGTABLE], [11, 3, E.LONGTABLE], [6, 7, E.LONGTABLE], [11, 7, E.LONGTABLE],
          [6, 2, E.STOOL], [8, 2, E.STOOL], [11, 2, E.STOOL], [13, 2, E.STOOL], [6, 8, E.STOOL], [8, 8, E.STOOL], [11, 8, E.STOOL], [13, 8, E.STOOL],
          [17, 2, STAIRS_UP, true]],
  npcs: [{ id: "fogados", name: "Fogadós", x: 2, y: 2, dir: "down", sprite: "Monk", color: "#f59e0b", talk: "fogados", innCounter: true },
         guest(1, 7, 2, "down", "Villager"), guest(2, 12, 2, "down", "OldMan2"), guest(3, 7, 8, "up", "Woman"), guest(4, 12, 8, "up", "Villager5")],
  portals: [{ x: 17, y: 2, to: { map: "fogado2", x: 16, y: 2, dir: "left" } }] });
/* Emelet: folyosó négy ajtóval → vendégszobák, a Rejtélyes kalandor szobája, és a (jelszóval nyíló) titkos bolt */
const DOOR = [128, 208, 16, 16];
const ROOM_DOORS = [["vendegszoba1", 3], ["kalandorszoba", 7], ["titkosbolt", 11], ["vendegszoba2", 15]];
MAPS.fogado2 = makeHall("fogado2", { w: 19, h: 8, wall: "orange", floor: "tan", door: false,
  items: [...ROOM_DOORS.map(([, x]) => [x, 0, DOOR, true]), [17, 1, STAIRS_DOWN, true],
          [1, 1, E.PLANT], [5, 1, E.STOOL], [9, 1, E.PLANT], [13, 1, E.STOOL], [6, 5, E.LONGTABLE], [10, 5, E.LONGTABLE], [1, 5, E.CHEST], [16, 5, E.PLANT],
          [3, 3, E.RUG, true], [7, 3, E.RUG, true], [11, 3, E.RUG, true], [15, 3, E.RUG, true]],
  npcs: [],
  portals: [{ x: 17, y: 1, to: { map: "fogado", x: 16, y: 2, dir: "left" } },
            ...ROOM_DOORS.map(([id, x]) => ({ x, y: 0, to: { map: id, x: 4, y: 5, dir: "up", ...(id.startsWith("vendegszoba") ? { private: true } : {}) } }))] });
const room = (id, name, items, npcs, x, spots = []) => { const m = makeHall(id, { w: 9, h: 7, wall: "orange", floor: "tan", items, npcs, spots, exitTo: { map: "fogado2", x, y: 1, dir: "down" } }); m.name = name; return m; };
/* vendégszobák (12-05): a Fogadósnál lehet kivenni egy éjszakára; mindenkinek a sajátja („vendegszoba1:<id>”) */
MAPS.vendegszoba1 = room("vendegszoba1", "Vendégszoba", [[1, 1, BED.red, false, "b"], [4, 1, E.CAB], [7, 1, E.PLANT], [6, 4, E.CHEST]], [], 3,
  [{ x: 2, y: 4, action: "sleep", label: "🛏️ Alvás" }]);
MAPS.kalandorszoba = room("kalandorszoba", "A kalandor szobája", [[6, 1, BED.blue, false, "b"], [1, 1, E.WIDESHELF], [3, 1, E.CRATE], [1, 4, E.CHEST]],
  [{ id: "titkos_kalandor", name: "Rejtélyes kalandor", x: 4, y: 2, dir: "down", sprite: "NinjaDark", color: "#334155", talk: "titkos_kalandor" }], 7);
MAPS.titkosbolt = room("titkosbolt", "Titkos bolt", [[1, 1, E.BIGSHELF], [6, 1, E.BIGSHELF], [3, 3, E.COUNTER], [1, 4, E.CRATE], [7, 4, E.CRATE], [3, 1, E.POT]],
  [{ id: "arnyarus", name: "Árnyárus", x: 4, y: 2, dir: "down", sprite: "SorcererBlack", color: "#581c87", talk: "arnyarus" }], 11);
MAPS.vendegszoba2 = room("vendegszoba2", "Vendégszoba", [[6, 1, BED.green, false, "b"], [1, 1, BED.single, false, "b"], [3, 1, E.DRAWERS], [1, 5, E.PLANT]], [], 15,
  [{ x: 6, y: 4, action: "sleep", label: "🛏️ Alvás" }]);
/* a titkos bolt ajtaja zárva, amíg a kalandor nem árulja el a jelszót (a szerver ellenőrzi: roomHooks.canEnter) */
export const LOCKED = { titkosbolt: "Zárva. Bentről valaki suttog: „Jelszó?”",
  vendegszoba1: "Zárva. Szobát a Fogadósnál, lent a pultnál lehet kivenni.", vendegszoba2: "Zárva. Szobát a Fogadósnál, lent a pultnál lehet kivenni." };
MAPS.fogado2.name = "Fogadó – emelet";
/* a titkos szörny: csak a küldetésen lévő játékosnak látszik, a keleti erdő szélén */
export const FENEVAD = { x: 61, y: 32 };

/* ── Céhcsarnok: a pultnál a Céhmester asszisztense, hirdetőtáblák, felbérelhető kalandorok; lépcső az emeleti irodába ── */
const BOARD = { szorny: [0, 0, 32, 32], megbizas: [32, 0, 32, 32], bolt: [64, 0, 32, 32] };   // TilesetBoards.png (falra akasztott hirdetőtáblák)
const merc = (id, name, x, y, dir) => ({ id: `merc-${id}`, name, x, y, dir, sprite: `merc-${id}`, color: "#1d4ed8", action: `merc:${id}` });
MAPS.cehhaz = makeHall("cehhaz", { w: 21, h: 13, wall: "green", floor: "green", house: "cehhaz",
  items: [[1, 1, E.BIGSHELF], [6, 1, E.DRESSER], [13, 1, E.WIDESHELF], [9, 3, E.LONGTABLE], [16, 1, E.PLANT], [19, 1, STAIRS_UP, true],
          [4, 7, E.LONGTABLE], [13, 7, E.LONGTABLE], [4, 6, E.STOOL], [6, 6, E.STOOL], [13, 6, E.STOOL], [15, 6, E.STOOL],
          [1, 10, E.CHEST], [19, 10, E.PLANT], [1, 6, E.PLANT], [8, 10, E.RUG, true], [12, 10, E.RUG, true],
          [3, 0, BOARD.szorny, false, "n"], [8, 0, BOARD.megbizas, false, "n"], [11, 0, BOARD.bolt, false, "n"], [14, 0, BOARD.megbizas, false, "n"]],
  npcs: [{ id: "cehasszisztens", name: "Ilka, a céh titkára", x: 10, y: 2, dir: "down", sprite: "Woman", color: "#0f766e", talk: "cehasszisztens" },
         merc("brokk", "Brokk", 3, 5, "down"), merc("liora", "Liora", 7, 5, "down"), merc("kael", "Kael", 12, 5, "down"),
         merc("vira", "Vira", 17, 5, "down"), merc("morgana", "Morgana", 4, 9, "right"), merc("drakos", "Drakos", 16, 9, "left")],
  spots: [{ x: 4, y: 1, action: "bounties", label: "🗡️ Szörnytábla", board: true }, { x: 9, y: 1, action: "orders", label: "📜 Megbízások", board: true },
          { x: 12, y: 1, action: "guildreq", label: "🏪 Bolti kérések", board: true }, { x: 15, y: 1, action: "requests", label: "📌 Kalandorok kérései", board: true }],   // 12-06: a játékosok kérései
  portals: [{ x: 19, y: 1, to: { map: "cehhaz2", x: 10, y: 1, dir: "left" } }] });
MAPS.cehhaz.name = "Céhház";
/* Emelet: a Céhmester irodája — különleges megbízások */
MAPS.cehhaz2 = makeHall("cehhaz2", { w: 13, h: 9, wall: "green", floor: "green", door: false, house: "cehhaz",
  items: [[1, 1, E.BIGSHELF], [4, 1, E.WIDESHELF], [5, 3, E.LONGTABLE], [11, 1, STAIRS_DOWN, true], [1, 6, E.CHEST], [10, 6, E.PLANT], [1, 4, E.PLANT],
          [8, 1, E.DRESSER], [5, 6, E.RUG, true]],
  npcs: [{ id: "cehmester", name: "Céhmester", x: 6, y: 2, dir: "down", sprite: "Inspector", color: "#0f766e", talk: "cehmester" }],
  portals: [{ x: 11, y: 1, to: { map: "cehhaz", x: 18, y: 1, dir: "left" } }] });
MAPS.cehhaz2.name = "Céhház – a Céhmester irodája";

/* ── A Mélykazamata 8 szintje (generált, lásd dungeon-gen.js) ── */
const DEPTH = buildDepth({ map: "town", x: 43, y: 5, dir: "down" });
Object.assign(MAPS, DEPTH.maps);
ROOM_SPAWN.melyseg1 = { x: DEPTH.maps.melyseg1.spawn[0], y: DEPTH.maps.melyseg1.spawn[1] };
for (const [id, x, y] of [["v_k1", 8, 78], ["v_k3", 38, 31], ["v_k5", 78, 101], ["v_k8", 190, 68]]) {   // 12-07: kilátópontok a kazamatában
  const mp = DEPTH.maps[`melyseg${id.slice(3)}`]; mp.spots.push({ x, y, action: `view:${id}`, label: "🔭 Kilátó", view: id });
}
export const MOBS = {
  ...DEPTH.mobs,
  // 12-06: Gyakorlótér a főtértől délre (az elkerített kertben) — nem támadnak maguktól (passive), a vereség nem büntet (practice)
  gyakorloter: [
    { id: "arena1", kind: "gyakorlo1", x: 3, y: 4, pack: ["gyakorlo1"], passive: true, practice: true, respawn: 4 },
    { id: "arena2", kind: "gyakorlo2", x: 9, y: 4, pack: ["gyakorlo2", "gyakorlo1"], passive: true, practice: true, respawn: 4 },
    { id: "arena3", kind: "gyakorlo3", x: 6, y: 5, pack: ["gyakorlo3", "gyakorlo2"], passive: true, practice: true, respawn: 4 },
  ],
};

/* ── Tanya (12-05): Gyuri gazda birtoka a keleti kapun túl — szabad ég alatt, a város grafikájával ──
   Közös gyűjtőhelyek (FARM_SPOTS), bérföld 16 ágyással (FARM_BEDS; mindenki a sajátját látja), munkapad, siló, víztorony. */
{
  const FW = 44, FH = 28;
  const g = Array.from({ length: FH }, () => Array(FW).fill("g"));
  const st = (x, y, c) => { if (x >= 0 && y >= 0 && x < FW && y < FH) g[y][x] = c; };
  const rc = (x0, y0, w, h, c) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) st(x, y, c); };
  for (let x = 0; x < FW; x++) { st(x, 0, "t"); st(x, 1, "t"); st(x, FH - 1, "t"); st(x, FH - 2, "t"); }
  for (let y = 0; y < FH; y++) { st(0, y, "t"); st(1, y, "t"); st(FW - 1, y, "t"); st(FW - 2, y, "t"); }
  let sd = 5; const rn = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 30; i++) st(2 + Math.floor(rn() * (FW - 4)), 2 + Math.floor(rn() * (FH - 4)), "f");
  rc(0, 13, 32, 2, "p");                       // út a nyugati kaputól a portáig
  rc(25, 8, 1, 5, "p");                        // a gazda háza elé
  rc(11, 15, 1, 2, "p");                       // le a bérföldre
  rc(7, 17, 9, 9, "d");                        // bérföld (felszántva)
  for (let x = 6; x <= 16; x++) if (x !== 11) st(x, 16, "n");   // sövény a bérföld körül
  for (let y = 17; y <= 25; y++) { st(6, y, "n"); st(16, y, "n"); }
  /* 12-07: a közös veteményes, a kőfejtő és a homokbánya megszűnt (csak a bérföldön lehet termelni) */
  rc(3, 8, 3, 2, "w");                         // kacsaúsztató a kút mellett
  for (const [x, y] of [[4, 4], [7, 4], [3, 6], [21, 10], [40, 13], [20, 23], [30, 24], [39, 23], [22, 18]]) st(x, y, "t");
  for (const [x, y] of [[40, 16], [41, 17], [39, 16]]) st(x, y, "t");   // öreg tölgyes
  const houses = [{ x: 24, y: 5, sprite: [0, 0, 64, 48], door: 1, name: "Gyuri gazda háza", id: "gazdahaz" },
                  { x: 9, y: 3, sprite: [48, 128, 48, 32], door: 1, name: "Tyúkól", id: "tyukol", nodoor: true }];
  const deco = [
    { img: "TilesetHouse", s: [304, 48, 48, 96], x: 33, y: 3, label: "Siló" },
    { img: "TilesetHouse", s: [256, 96, 48, 80], x: 37, y: 4, label: "Víztorony" },
    { img: "TilesetHouse", s: [256, 176, 32, 32], x: 17, y: 4 },               // szénaboglya a legelőn
    { img: "TilesetElement", s: [32, 160, 48, 16], x: 28, y: 9 },              // munkapad
    { img: "TilesetHouse", s: [256, 208, 16, 16], x: 31, y: 9 }, { img: "TilesetHouse", s: [272, 208, 16, 16], x: 32, y: 9 },   // termény-kosarak
    { img: "i:items/honey.png", s: [0, 0, 16, 16], x: 14, y: 5, dw: 16, dh: 16 },
  ];
  for (const hs of houses) { hs.w = hs.sprite[2] / 16; hs.h = hs.sprite[3] / 16; rc(hs.x, hs.y, hs.w, hs.h, "H"); }
  for (const d of deco) { d.w = d.s[2] / 16; d.h = d.s[3] / 16; rc(d.x, d.y, d.w, d.h, "H"); }
  const npcs = [{ id: "gazda", name: "Gyuri gazda", x: 23, y: 9, dir: "down", sprite: "Villager", color: "#65a30d", talk: "gazda" }];
  const npcSet = new Set(npcs.map(n => `${n.x},${n.y}`));
  const spots = [...Object.entries(FARM_SPOTS).map(([id, f]) => ({ x: f.x, y: f.y, action: `farm:${id}`, label: f.label })),
    { x: 29, y: 10, action: "craft:tanya", label: "🌾 Munkapad" },
    { x: 10, y: 15, action: "farmmgr", label: "🧑‍🌾 Bérföld" },
    { x: 38, y: 9, action: "farmtower", label: "💧 Víztorony" },
    { x: 20, y: 12, action: "view:v_tanya", label: "🔭 Kilátó", view: "v_tanya" },   // 12-07: kilátópont
    { x: 17, y: 17, action: "view:v_berfold", label: "🔭 Kilátó", view: "v_berfold" },
    ...FARM_BEDS.map((b, i) => ({ x: b.x, y: b.y, action: `plot:${i}`, label: null, bed: i }))];
  const FBLOCK = new Set(["t", "w", "H", "n", "b", "l", "s", "c", "x"]);
  MAPS.tanya = {
    id: "tanya", kind: "town", name: "Gyuri gazda tanyája", w: FW, h: FH, grid: g, houses, deco, npcs, looks: LOOKS, spots, beds: FARM_BEDS,
    spawn: [2, 13],
    blocked: (x, y) => x < 0 || y < 0 || x >= FW || y >= FH || FBLOCK.has(g[y][x]) || npcSet.has(`${x},${y}`),
    portal: (x, y) => {
      if (x === 0 && (y === 13 || y === 14)) return { map: "town", x: W - 2, y: y + 4, dir: "left" };
      if (x === 25 && y === 7) return { map: "gazdahaz", x: 6, y: 7, dir: "up" };     // Gyuri gazda háza
      return null;
    },
  };
  /* a gazda háza belülről: konyha, kamra, Marika néni */
  MAPS.gazdahaz = makeHall("gazdahaz", { w: 13, h: 9, wall: "brown", floor: "tan", house: "fogado", exitTo: { map: "tanya", x: 25, y: 8, dir: "down" },
    items: [[1, 1, E.COUNTER], [4, 1, E.POT], [5, 1, E.CAB], [8, 1, E.WIDESHELF], [10, 1, BED.single, false, "b"], [5, 4, E.LONGTABLE], [5, 3, E.STOOL], [7, 3, E.STOOL],
            [1, 6, E.CRATE], [2, 6, E.CRATE], [11, 6, E.PLANT], [1, 4, E.CHEST], [9, 6, E.RUG, true]],
    npcs: [{ id: "marika", name: "Marika néni", x: 3, y: 3, dir: "down", sprite: "OldWoman", color: "#be185d", talk: "marika" }] });
  MAPS.gazdahaz.name = "Gyuri gazda háza";
}

/* ── 12-07: a Nagy vadon — nagy, békés, szakmázós vidék a város nyugati kapuján túl ──
   Kanyargós út vezet át rajta keletről nyugatra (a nyugati végén a Kikötő — még lezárva), északra egy mellékút a Fürdőházhoz (lezárva).
   Erdők, patakok (az úton gázló), tavak; elszórva gyűjtőhelyek (WILD_NODES: érc, fa, fanedv, virágok, gomba, farkasok) —
   játékosonként külön visszanövési idővel, így körbe kell járni őket. Középen egy kis barlang a harcosoknak (buildCave). */
const VW = 200, VH = 140;
const WILD_ENTRY = { x: VW - 2, y: 0 };
export const WILD_NODE_LIST = [];
export const VIEW_SPOTS = [{ id: "v_varos", map: "town", x: 28, y: 20 }, { id: "v_tanya", map: "tanya", x: 20, y: 12 },
  { id: "v_kazkapu", map: "town", x: 45, y: 9 }, { id: "v_kelet", map: "town", x: 57, y: 15 }, { id: "v_berfold", map: "tanya", x: 17, y: 17 },
  { id: "v_k1", map: "melyseg1", x: 8, y: 78 }, { id: "v_k3", map: "melyseg3", x: 38, y: 31 }, { id: "v_k5", map: "melyseg5", x: 78, y: 101 }, { id: "v_k8", map: "melyseg8", x: 190, y: 68 }];   // a vadoniakat lent teszi hozzá   // a vadoniakat lent teszi hozzá
{
  const g = Array.from({ length: VH }, () => Array(VW).fill("g"));
  let sd = 424242; const rn = () => (sd = (sd * 16807) % 2147483647) / 2147483647, ri = (a, b) => a + Math.floor(rn() * (b - a + 1));
  const st = (x, y, c) => { if (x >= 0 && y >= 0 && x < VW && y < VH) g[y][x] = c; };
  const road = new Set(), keep = new Set();   // keep: az út és a környéke (ide nem kerül fa, víz)
  const mark = (x, y, c = "p") => { st(x, y, c); road.add(`${x},${y}`); for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) keep.add(`${x + dx},${y + dy}`); };
  // főút: keletről nyugatra kanyarog
  const ry = x => Math.round(70 + 22 * Math.sin(x / 26) + 9 * Math.sin(x / 9.5 + 1.3));
  const caveX = 118, caveY = ry(caveX) + 16;
  // patakok medre előre (12-07 (c): az út a patakok előtt kiegyenesedik, és egyenes híd vezet át)
  const RIVER = new Set();
  let rseed = 9001; const rr = () => (rseed = (rseed * 16807) % 2147483647) / 2147483647;   // külön véletlensor: a térkép többi része nem változik
  for (const [i, sx] of [38, 76, 150, 176].entries()) {
    let x = sx, v = 0, pl = null, pr = null;
    for (let y = 0; y < VH; y++) {
      v = Math.max(-0.55, Math.min(0.55, v + (rr() - 0.5) * 0.28)); x = Math.max(5, Math.min(VW - 9, x + v));
      const w = 3 + Math.round(1 + Math.sin(y / 11 + i * 2.1));   // 3–5 mező
      const L = Math.floor(x), R = L + w - 1, a = pl == null ? L : Math.min(L, pl), b = pr == null ? R : Math.max(R, pr);
      for (let xx = a; xx <= b; xx++) if (!(Math.abs(xx - caveX) < 7 && Math.abs(y - caveY) < 7)) RIVER.add(`${xx},${y}`);
      pl = L; pr = R;
    }
  }
  const nearRiver = (x, y) => { for (let dx = -3; dx <= 3; dx++) for (const yy of [y - 1, y, y + 1, y + 2]) if (RIVER.has(`${x + dx},${yy}`)) return true; return false; };
  let py = ry(VW - 1);
  for (let x = VW - 1; x >= 0; x--) {
    const ny = nearRiver(x, py) ? py : ry(x);   // a patak előtt és fölött nem kanyarodik (egyenes híd)
    for (let y = Math.min(py, ny); y <= Math.max(py, ny); y++) { mark(x, y); mark(x, y + 1); if (ny !== py) { mark(x + 1, y); mark(x + 1, y + 1); } } py = ny;   // a lejtős részen szélesebb (különben a lépcsőfokok csak a sarkukkal érnek össze)
  }
  WILD_ENTRY.y = ry(VW - 1);
  // északi mellékút a Fürdőházhoz (x≈100)
  const bx = y => Math.round(100 + 7 * Math.sin(y / 8));
  let px = bx(ry(100));
  for (let y = ry(100); y >= 0; y--) { const nx = bx(y); for (let x = Math.min(px, nx); x <= Math.max(px, nx); x++) { mark(x, y); mark(x + 1, y); if (nx !== px) { mark(x, y + 1); mark(x + 1, y + 1); } } px = nx; }
  const northX = bx(0);
  // ösvény a barlanghoz (az út alatt, x≈118)
  for (let y = ry(caveX) + 2; y <= caveY + 3; y++) { mark(caveX + 1, y); mark(caveX + 2, y); }
  // tavak
  const lakes = [];
  for (let i = 0, t = 0; i < 6 && t < 400; t++) {
    const cx = ri(15, VW - 16), cy = ri(12, VH - 13), rx = ri(5, 11), ry2 = ri(4, 8);
    let bad = false; for (let y = cy - ry2 - 2; y <= cy + ry2 + 2 && !bad; y++) for (let x = cx - rx - 2; x <= cx + rx + 2; x++) if (keep.has(`${x},${y}`)) { bad = true; break; }
    if (bad || Math.abs(cx - caveX) < 16 && Math.abs(cy - caveY) < 14) continue;
    for (let y = cy - ry2; y <= cy + ry2; y++) for (let x = cx - rx; x <= cx + rx; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry2) ** 2 <= 1) st(x, y, "w");
    lakes.push([cx, cy]); i++;
  }
  // patakok (a medret fent számoltuk): 3–5 mező szélesek, lágyan kanyarognak; az úton fahíd (B: járható, alatta víz)
  for (const k of RIVER) { const [x, y] = k.split(",").map(Number); st(x, y, road.has(k) ? "B" : "w"); }
  // a híd egyenes téglalap: a két útsoron a patak teljes szélességében, és a végei egy mezővel a partra futnak (Q: híd, alatta út)
  { const seenB = new Set();
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) if (g[y][x] === "B" && !seenB.has(`${x},${y}`)) {
      const grp = [], qq = [[x, y]]; seenB.add(`${x},${y}`);
      while (qq.length) { const [a, b] = qq.pop(); grp.push([a, b]); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${a + dx},${b + dy}`; if (g[b + dy]?.[a + dx] === "B" && !seenB.has(k)) { seenB.add(k); qq.push([a + dx, b + dy]); } } }
      if (grp.length < 4) { for (const [a, b] of grp) st(a, b, "p"); continue; }   // ha az út csak súrolja a partot: nincs „híd a semmibe”, ott a parton fut
      const x0 = Math.min(...grp.map(c => c[0])) - 1, x1 = Math.max(...grp.map(c => c[0])) + 1, rows = [...new Set(grp.map(c => c[1]))];
      for (const yy of rows) for (let xx = x0; xx <= x1; xx++) if (road.has(`${xx},${yy}`)) st(xx, yy, g[yy][xx] === "w" || g[yy][xx] === "B" ? "B" : "Q");
    } }
  // erdők: foltokban, az úttól távolabb
  for (let i = 0; i < 95; i++) {
    const cx = ri(3, VW - 4), cy = ri(3, VH - 4), R = ri(3, 9);
    for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++)
      if ((x - cx) ** 2 + (y - cy) ** 2 <= R * R && g[y]?.[x] === "g" && !keep.has(`${x},${y}`) && rn() < 0.72 && !(Math.abs(x - caveX) < 5 && Math.abs(y - caveY) < 5)) st(x, y, "t");
  }
  // szegély: sűrű erdő (a kijáratoknál nyitva)
  for (let x = 0; x < VW; x++) for (const y of [0, 1, VH - 2, VH - 1]) if (!road.has(`${x},${y}`)) st(x, y, "t");
  for (let y = 0; y < VH; y++) for (const x of [0, 1, VW - 2, VW - 1]) if (!road.has(`${x},${y}`)) st(x, y, "t");
  // 12-07 (b): sűrűbb táj — virágos rétfoltok (szedhető vadvirág), bokrok az erdőszéleken, kőzetek
  for (let i = 0; i < 90; i++) { const cx = ri(3, VW - 4), cy = ri(3, VH - 4), R = ri(2, 5);
    for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= R * R && g[y]?.[x] === "g" && !road.has(`${x},${y}`) && rn() < 0.45) st(x, y, "f"); }
  for (let i = 0; i < 700; i++) { const x = ri(2, VW - 3), y = ri(2, VH - 3); if (g[y][x] === "g" && !road.has(`${x},${y}`)) st(x, y, "f"); }
  for (let i = 0, t = 0; i < 520 && t < 20000; t++) { const x = ri(3, VW - 4), y = ri(3, VH - 4);
    if (g[y][x] !== "g" || keep.has(`${x},${y}`)) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => g[y + dy][x + dx] === "t")) { st(x, y, "n"); i++; } }
  // 12-07 (f): a szikla rajza 2 mező széles, középen — vízszintesen 3 mezőt foglal (bal és jobb oldala „Z”), mögé (fölé) be lehet menni
  const rockOk = (x, y) => [-1, 0, 1].every(dx => "gf".includes(g[y]?.[x + dx] || "t") && !keep.has(`${x + dx},${y}`));
  const putRock = (x, y) => { st(x, y, "x"); st(x - 1, y, "Z"); st(x + 1, y, "Z"); };
  for (let i = 0, t = 0; i < 140 && t < 8000; t++) { const x = ri(3, VW - 4), y = ri(3, VH - 4); if (g[y][x] === "g" && rockOk(x, y)) { putRock(x, y); i++; } }
  // 12-07 (c): csonkok (S) és kidőlt farönkök (L) — az erdőszéleken és a tisztásokon (külön véletlensorral)
  let dseed = 777; const dr = () => (dseed = (dseed * 16807) % 2147483647) / 2147483647, dri = (a, b) => a + Math.floor(dr() * (b - a + 1));
  for (const [ch, want] of [["S", 170], ["L", 110]]) for (let i = 0, t = 0; i < want && t < 30000; t++) {
    const x = dri(3, VW - 4), y = dri(3, VH - 5);
    if (g[y][x] !== "g" || keep.has(`${x},${y}`)) continue;
    // a fekvő rönk 2 mező (x, x+1; a második „Z”), és a környezetében nincs semmi, amibe belelógna (fa, szikla, bokor, csonk, másik rönk)
    if (ch === "L") { if (g[y][x + 1] !== "g" || keep.has(`${x + 1},${y}`)) continue;
      let busy = false; for (let dy = -1; dy <= 1 && !busy; dy++) for (let dx = -1; dx <= 2; dx++) if ("tSZLxnsH".includes(g[y + dy]?.[x + dx] || "t")) { busy = true; break; }
      if (busy) continue; }
    // a csonk 2×2 mező (a jobb oldali és a fölötte lévő mezők is foglaltak: Z — rajzolni nem kell, csak járhatatlan)
    if (ch === "S" && [[1, 0], [0, -1], [1, -1]].some(([dx, dy]) => g[y + dy]?.[x + dx] !== "g" || keep.has(`${x + dx},${y + dy}`))) continue;
    const nearT = [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [3, 0], [-2, 1]].some(([dx, dy]) => g[y + dy]?.[x + dx] === "t");
    if (!nearT && dr() < (ch === "L" ? 0.3 : 0.6)) continue;
    st(x, y, ch); i++;
    if (ch === "S") for (const [dx, dy] of [[1, 0], [0, -1], [1, -1]]) st(x + dx, y + dy, "Z");
    if (ch === "L") st(x + 1, y, "Z");
  }
  // lezárt kijáratok: nyugaton a Kikötő, északon a Fürdőház (tábla + kőakadály)
  const westY = ry(0);
  for (const y of [westY, westY + 1]) { st(0, y, "x"); }
  st(2, westY - 1, "s"); st(northX + 3, 2, "s");
  for (const x of [northX, northX + 1]) st(x, 0, "x");
  // a barlang bejárata (kőboltív)
  const houses = [{ x: caveX, y: caveY, sprite: [464, 320, 48, 48], door: 1, name: "Barlang", id: "barlang" }];
  for (const hs of houses) { hs.w = 3; hs.h = 3; for (let y = hs.y; y < hs.y + 3; y++) for (let x = hs.x; x < hs.x + 3; x++) st(x, y, "H"); }
  // elérhetőség (szélességi keresés a keleti bejárattól) — gyűjtőhely csak elérhető helyre kerül
  const WB = new Set(["t", "w", "H", "x", "s", "n", "S", "L", "Z"]), reach = new Set([`${VW - 2},${WILD_ENTRY.y}`]), qq = [[VW - 2, WILD_ENTRY.y]];
  while (qq.length) { const [x, y] = qq.shift(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, k = `${nx},${ny}`; if (nx < 0 || ny < 0 || nx >= VW || ny >= VH || reach.has(k) || WB.has(g[ny][nx])) continue; reach.add(k); qq.push([nx, ny]); } }
  const used = new Set();
  const nearWater = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => g[y + dy]?.[x + dx] === "w");
  const nearTree = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]].some(([dx, dy]) => g[y + dy]?.[x + dx] === "t");
  let nid = 0;
  const nearDeco = (x, y) => [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1], [-2, 0], [2, 0]].some(([dx, dy]) => "LZS".includes(g[y + dy]?.[x + dx] || "."));   // ne lógjon rönkbe, csonkba
  for (const [type, def] of Object.entries(WILD_NODES)) {
    if (def.pack) {   // 12-07 (b): farkasfalkák — 3–4 farkas egymás közelében
      for (let k = 0, t = 0; k < def.n && t < 20000; t++) {
        const x = ri(6, VW - 7), y = ri(6, VH - 7);
        if (!reach.has(`${x},${y}`) || keep.has(`${x},${y}`)) continue;
        if ([...used].some(u => { const [ux, uy] = u.split(",").map(Number); return Math.abs(ux - x) + Math.abs(uy - y) < 12 && WILD_NODE_LIST.find(q => q.x === ux && q.y === uy)?.type === "farkas"; })) continue;
        const size = ri(def.pack[0], def.pack[1]), pack = [];
        for (let tt = 0; tt < 60 && pack.length < size; tt++) { const px = x + ri(-2, 2), py = y + ri(-2, 2), key = `${px},${py}`;
          if (reach.has(key) && !road.has(key) && !used.has(key) && "gf".includes(g[py][px]) && !nearDeco(px, py) && !pack.some(([a, b]) => a === px && b === py)) pack.push([px, py]); }
        if (pack.length < def.pack[0]) continue;
        for (const [px, py] of pack) { used.add(`${px},${py}`); WILD_NODE_LIST.push({ id: `w${nid++}`, type, x: px, y: py }); }
        k++;
      }
      continue;
    }
    const want = def.n;
    for (let k = 0, t = 0; k < want && t < 40000; t++) {
      const x = ri(3, VW - 4), y = ri(3, VH - 4), key = `${x},${y}`;
      if (!reach.has(key) || road.has(key) || used.has(key) || !"gf".includes(g[y][x]) || nearDeco(x, y)) continue;
      if ((type === "fa" || type === "nedv" || type === "gomba") && !nearTree(x, y)) continue;      // az erdőszélen
      if ((type === "vas" || type === "rez" || type === "szen") && rn() < 0.6) continue;            // érc: ritkán
      if ((type === "levendula" || type === "csalan") && !nearWater(x, y) && rn() < 0.7) continue;  // inkább vízparton
      if ([...used].some(u => { const [ux, uy] = u.split(",").map(Number); return Math.abs(ux - x) + Math.abs(uy - y) < 3; })) continue;   // szétszórva (12-07 (b): sűrűbben)
      used.add(key); WILD_NODE_LIST.push({ id: `w${nid++}`, type, x, y }); k++;
      if (type === "vas" || type === "rez" || type === "szen") for (const [dx, dy] of [[1, -1], [-1, 1]]) if (g[y + dy]?.[x + dx] === "g" && !road.has(`${x + dx},${y + dy}`) && !nearDeco(x + dx, y + dy) && rockOk(x + dx, y + dy) && ![-1, 0, 1].some(d => used.has(`${x + dx + d},${y + dy}`)) && rn() < 0.6) putRock(x + dx, y + dy);
    }
  }
  const NODE_AT = new Map(WILD_NODE_LIST.map(q => [`${q.x},${q.y}`, q]));
  let CAVE = null;
  // 12-07 (c): kilátópontok (látképek) — a célhoz legközelebbi szabad, elérhető mezőre
  const freeNear = (tx, ty) => { for (let d = 0; d < 12; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) {
    const x = tx + dx, y = ty + dy, k = `${x},${y}`; if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
    if (reach.has(k) && !NODE_AT.has(k) && !road.has(k) && "gf".includes(g[y]?.[x])) return [x, y]; } return [tx, ty]; };
  const meadow = (() => { let best = null, bn = -1; for (let y = 6; y < VH - 6; y += 2) for (let x = 6; x < VW - 6; x += 2) { let n = 0; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (g[y + dy][x + dx] === "f") n++; if (n > bn) { bn = n; best = [x, y]; } } return best; })();
  const bridge = (() => { for (let x = 60; x < VW; x++) for (let y = 0; y < VH; y++) if (g[y][x] === "Q") return [x, y - 2]; return [60, 60]; })();
  const wolf0 = WILD_NODE_LIST.find(q => q.type === "farkas");
  const L0 = lakes[0] || [50, 30];
  const VIEW_AT = { v_kapu: [VW - 7, WILD_ENTRY.y - 3], v_to: [L0[0], L0[1] + 9], v_hid: bridge, v_tisztas: meadow, v_farkas: [wolf0.x + 4, wolf0.y + 3],
    v_barlang: [caveX + 5, caveY + 3], v_tenger: [5, westY - 3], v_hegyek: [northX + 4, 4] };
  for (const [id, [tx, ty]] of Object.entries(VIEW_AT)) { const [x, y] = freeNear(tx, ty); VIEW_SPOTS.push({ id, map: "vadon", x, y }); }
  const spots = [
    ...WILD_NODE_LIST.map(q => ({ x: q.x, y: q.y, action: `wild:${q.id}`, label: null, wild: q.type })),
    ...VIEW_SPOTS.filter(v => v.map === "vadon").map(v => ({ x: v.x, y: v.y, action: `view:${v.id}`, label: "🔭 Kilátó", view: v.id })),
    { x: 2, y: westY, action: "locked:kikoto", label: "⚓ Kikötő — hamarosan" },
    { x: northX, y: 2, action: "locked:furdohaz", label: "♨️ Fürdőház — hamarosan" },
  ];
  MAPS.vadon = {
    id: "vadon", kind: "town", name: "Nagy vadon", w: VW, h: VH, grid: g, houses, deco: [], npcs: [], looks: LOOKS, spots, wild: true,
    spawn: [VW - 3, WILD_ENTRY.y],
    blocked: (x, y) => x < 0 || y < 0 || x >= VW || y >= VH || WB.has(g[y][x]),
    wildNode: (x, y) => NODE_AT.get(`${x},${y}`) || null,
    flower: (x, y) => g[y]?.[x] === "f",   // 12-07 (b): a vadvirágos mezőkből szedni lehet
    portal: (x, y) => {
      if (x === VW - 1 && (y === WILD_ENTRY.y || y === WILD_ENTRY.y + 1)) return { map: "town", x: 1, y: 17, dir: "right" };
      if (x === caveX + 1 && y === caveY + 3) return { map: "barlang", x: 3, y: CAVE.map.spawn[1], dir: "right" };
      return null;
    },
  };
  WILD_ENTRY.x = VW - 2;
  CAVE = buildCave({ map: "vadon", x: caveX + 1, y: caveY + 4, dir: "down" });
  MAPS.barlang = CAVE.map;
  MOBS.barlang = CAVE.mobs;   // 12-07: a barlang szörnyei (a harcoló szintjéhez igazodnak)
}

/* A kicsi segéd munkahelyei (12-05): ládától a munkahelyig szaladgál, amíg dolgozik (csak a gazdája látja) */
export const WORKSITES = {
  kovacsmuhely: { map: "kovacsmuhely", chest: [10, 5], work: [4, 5], tool: "🔨" },
  bajitalbolt:  { map: "bajitalbolt",  chest: [10, 6], work: [6, 5], tool: "⚗️" },
  asztalos:     { map: "asztalos",     chest: [10, 5], work: [6, 5], tool: "🪚" },
  ekszeresz:    { map: "ekszeresz",    chest: [10, 5], work: [9, 5], tool: "💎" },
  szabo:        { map: "szabo",        chest: [10, 5], work: [8, 5], tool: "🧵" },
  konyha:       { map: "home",         chest: [5, 3],  work: [2, 2], tool: "🍳" },
  tanya:        { map: "tanya",        chest: [32, 10], work: [29, 10], tool: "🌾" },
};

/* „home:5” → a minta (MAPS.home) */
export const mapOf = id => MAPS[String(id).split(":")[0]];
