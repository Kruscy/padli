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
  { x: 5,  y: 5,  sprite: [464, 0, 64, 64], door: 1, name: "Könyvtár" },
  { x: 14, y: 6,  sprite: [256, 0, 48, 48], door: 1, name: "Pékség" },
  { x: 29, y: 6,  sprite: [192, 0, 64, 48], door: 1, name: "Fordítóműhely" },
  { x: 37, y: 6,  sprite: [304, 0, 64, 48], door: 2, name: "Fogadó" },
  { x: 5,  y: 24, sprite: [368, 0, 48, 48], door: 1, name: "Kovácsműhely" },
  { x: 35, y: 24, sprite: [0, 0, 64, 48],   door: 1, name: "Céhház" },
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
rect(14, 27, 6, 4, "w"); rect(15, 26, 4, 1, "w"); rect(15, 31, 4, 1, "w");
for (const [x, y] of [[13, 28], [20, 29], [16, 32]]) set(x, y, "x");
for (let x = 26; x < 32; x++) { set(x, 27, "n"); set(x, 32, "n"); }
for (let y = 27; y <= 32; y++) { set(26, y, "n"); set(31, y, "n"); }
set(28, 27, "g"); set(29, 27, "g");
rect(27, 28, 4, 4, "f");

// néhány fa a városban
for (const [x, y] of [[12, 10], [35, 12], [42, 15], [8, 14], [12, 21], [41, 21], [21, 26], [7, 31], [39, 31], [44, 28], [20, 8], [27, 9]]) set(x, y, "t");

/* Szereplők (NPC) — sprite: /assets/game/chars/<sprite>.png és faces/<sprite>.png.
   IDEIGLENES szereplők, amíg a valódiak elkészülnek; a párbeszédek a dialogs.js-ben. */
const NPCS = [
  { id: "padli",      name: "Padli",      x: 24, y: 21, dir: "down", sprite: "MaskFrog", color: "#7c3aed", talk: "padli" },
  { id: "konyvtaros", name: "Könyvtáros", x: 8,  y: 11, dir: "down", sprite: "Master",   color: "#0ea5e9", talk: "konyvtaros" },
  { id: "fogados",    name: "Fogadós",    x: 41, y: 11, dir: "down", sprite: "Monk",     color: "#f59e0b", talk: "fogados" },
];

// játékos-kinézetek (a szerver: felhasználó-azonosító % 8)
const LOOKS = ["Boy", "Villager", "Villager3", "Villager4", "Villager5", "Woman", "Princess", "Child"];

const BLOCK = new Set(["t", "w", "H", "n", "b", "l", "s", "c", "x"]);
const npcAt = new Set(NPCS.map(n => `${n.x},${n.y}`));

export const TOWN = {
  w: W, h: H, grid, houses: HOUSES, npcs: NPCS, looks: LOOKS,
  spawn: [24, 23],
  blocked: (x, y) => x < 0 || y < 0 || x >= W || y >= H || BLOCK.has(grid[y][x]) || npcAt.has(`${x},${y}`),
};
