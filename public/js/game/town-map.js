/* ── Padlizsán-város térképe — a böngésző és a szerver (game-town.js) is ezt használja ──
   Grafika: Ninja Adventure Asset Pack (Pixel-boy & AAA, CC0) — /assets/game/
   Mezőkódok: g fű, f virágos fű, p földút, w víz, t fa, n bokor, H ház (foglalt), s útjelző tábla,
              b hordó, l cserép, x szikla, c szobor (a szökőkút közepén)
   A házak, fák stb. képeit a town.js rajzolja; itt csak az elrendezés és a járhatóság van. */

const W = 48, H = 36;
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
  { x: 37, y: 6,  sprite: [304, 0, 64, 48], door: 2, name: "Fogadó", id: "fogado" },
  { x: 5,  y: 24, sprite: [368, 0, 48, 48], door: 1, name: "Kovácsműhely", id: "kovacsmuhely" },
  { x: 35, y: 24, sprite: [0, 0, 64, 48],   door: 1, name: "Céhház", id: "cehhaz" },
  { x: 10, y: 23, sprite: [64, 0, 64, 48],  door: 1, name: "Bájitalbolt", id: "bajitalbolt" },
  { x: 19, y: 5,  sprite: [416, 0, 48, 48], door: 1, name: "Borbély", id: "borbely" },
];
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

// tó délen sziklákkal, bokros kert délkeleten
rect(14, 26, 6, 5, "w");
for (const [x, y] of [[13, 28], [20, 29], [16, 32]]) set(x, y, "x");
for (let x = 26; x < 32; x++) { set(x, 27, "n"); set(x, 32, "n"); }
for (let y = 27; y <= 32; y++) { set(26, y, "n"); set(31, y, "n"); }
set(28, 27, "g"); set(29, 27, "g");
rect(27, 28, 4, 4, "f");

// néhány fa a városban
for (const [x, y] of [[12, 10], [35, 12], [42, 15], [8, 14], [12, 21], [41, 21], [21, 26], [7, 31], [39, 31], [44, 28], [18, 9], [27, 9]]) set(x, y, "t");

/* Szereplők (NPC) — sprite: /assets/game/chars/<sprite>.png és faces/<sprite>.png.
   IDEIGLENES szereplők, amíg a valódiak elkészülnek; a párbeszédek a dialogs.js-ben. */
const NPCS = [
  { id: "padli", name: "Padli", x: 24, y: 21, dir: "down", sprite: "MaskFrog", color: "#7c3aed", talk: "padli" },
];

// játékos-kinézetek (a szerver: felhasználó-azonosító % 8)
const LOOKS = ["Boy", "Villager", "Villager3", "Villager4", "Villager5", "Woman", "Princess", "Child"];

const BLOCK = new Set(["t", "w", "H", "n", "b", "l", "s", "c", "x"]);
const npcAt = new Set(NPCS.map(n => `${n.x},${n.y}`));
// ház ajtaja (a ház alsó sorában) → átjáró a szobába
const DOORS = new Map(HOUSES.map(hs => [`${hs.x + hs.door},${hs.y + hs.h - 1}`, hs]));

export const TOWN = {
  id: "town", kind: "town", name: "Padlizsán-város",
  w: W, h: H, grid, houses: HOUSES, npcs: NPCS, looks: LOOKS,
  spawn: [24, 23],
  blocked: (x, y) => x < 0 || y < 0 || x >= W || y >= H || BLOCK.has(grid[y][x]) || npcAt.has(`${x},${y}`),
  portal: (x, y) => { const hs = DOORS.get(`${x},${y}`); return hs ? { map: hs.id, x: 6, y: 7, dir: "up" } : null; },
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
const FLOORS = { brick: [1, 1], tan: [12, 1], green: [12, 7] };
const RW = 13, RH = 9, EXIT = [6, 8];

const ROOM_DEFS = {
  konyvtar: { wall: "brown", floor: "tan", items: [
      [1, 1, E.BIGSHELF], [3, 1, E.BIGSHELF], [8, 1, E.BIGSHELF], [10, 1, E.BIGSHELF], [5, 1, E.SHELF], [7, 1, E.SHELF2],
      [5, 4, E.LONGTABLE], [5, 5, E.CHAIR], [7, 5, E.CHAIR], [11, 6, E.PLANT], [1, 6, E.PLANT]],
    npc: { id: "konyvtaros", name: "Könyvtáros", x: 2, y: 4, sprite: "Master", color: "#0ea5e9" } },
  pekseg: { wall: "light", floor: "brick", items: [
      [1, 1, E.DRESSER], [9, 1, E.WIDESHELF], [4, 3, E.COUNTER], [1, 6, E.POT], [11, 6, E.POT], [11, 1, E.CAB]],
    npc: { id: "pek", name: "Pék néni", x: 5, y: 2, sprite: "OldWoman", color: "#e11d48" } },
  forditomuhely: { wall: "orange", floor: "brick", items: [
      [1, 1, E.DRAWERS], [2, 1, E.CAB], [9, 1, E.BIGSHELF], [11, 1, E.SHELF],
      [3, 4, E.TABLE], [6, 4, E.TABLE], [9, 4, E.TABLE], [3, 5, E.CHAIR], [6, 5, E.CHAIR], [9, 5, E.CHAIR], [11, 6, E.PLANT]],
    npc: { id: "forditomester", name: "Fordítómester", x: 6, y: 2, sprite: "OldMan2", color: "#16a34a" } },
  fogado: { wall: "orange", floor: "tan", items: [
      [3, 1, E.WIDESHELF], [1, 3, E.COUNTER], [7, 4, E.LONGTABLE], [7, 3, E.STOOL], [9, 3, E.STOOL], [7, 5, E.STOOL], [9, 5, E.STOOL],
      [11, 1, E.PLANT], [1, 6, E.CHEST]],
    npc: { id: "fogados", name: "Fogadós", x: 2, y: 2, sprite: "Monk", color: "#f59e0b" } },
  kovacsmuhely: { wall: "brown", floor: "brick", items: [
      [1, 1, E.CRATE], [2, 1, E.CRATE], [1, 2, E.CRATE], [10, 1, E.CRATE], [11, 1, E.CRATE], [11, 2, E.CRATE],
      [11, 5, E.CHEST], [1, 6, E.POT], [5, 4, E.TABLE], [7, 4, E.TABLE]],
    npc: { id: "kovacs", name: "Kovács", x: 6, y: 3, sprite: "Villager2", color: "#78716c" } },
  borbely: { wall: "light", floor: "brick", items: [
      [1, 1, E.DRESSER], [4, 1, E.CAB], [8, 1, E.WIDESHELF], [11, 1, E.PLANT],
      [3, 4, E.CHAIR], [5, 4, E.CHAIR], [9, 4, E.CHAIR], [1, 6, E.PLANT], [11, 6, E.POT]],
    npc: { id: "borbely", name: "Borbély", x: 6, y: 3, sprite: "Noble", color: "#db2777" } },
  bajitalbolt: { wall: "light", floor: "tan", items: [
      [1, 1, E.WIDESHELF], [3, 1, E.WIDESHELF], [9, 1, E.BIGSHELF], [11, 1, E.PLANT], [5, 4, E.LONGTABLE],
      [3, 4, E.POT], [9, 4, E.POT], [1, 6, E.PLANT], [11, 6, E.CHEST]],
    npc: { id: "bajitalos", name: "Bájitalos", x: 6, y: 3, sprite: "SorcererOrange", color: "#c026d3" } },
  cehhaz: { wall: "green", floor: "green", items: [
      [1, 1, E.DRESSER], [10, 1, E.BIGSHELF], [5, 4, E.LONGTABLE], [5, 5, E.CHAIR], [7, 5, E.CHAIR], [1, 6, E.PLANT], [11, 6, E.PLANT]],
    npc: { id: "cehmester", name: "Céhmester", x: 6, y: 3, sprite: "Inspector", color: "#0f766e" } },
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
    wall: WALLS[def.wall], floor: FLOORS[def.floor], items: def.items, exit: EXIT,
    spawn: [EXIT[0], EXIT[1] - 1],
    blocked: (x, y) => x < 0 || y < 0 || x >= RW || y >= RH || blockedSet.has(`${x},${y}`),
    portal: (x, y) => (x === EXIT[0] && y === EXIT[1]) ? { map: "town", x: outside[0], y: outside[1], dir: "down" } : null,
  };
}

export const MAPS = { town: TOWN };
for (const hs of HOUSES) MAPS[hs.id] = makeRoom(hs, ROOM_DEFS[hs.id]);
