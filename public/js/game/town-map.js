/* ── Padlizsán-város térképe — a böngésző és a szerver (game-town.js) is ezt használja ──
   Mezőkódok: g fű, f virágos fű, p kőút, t fa, w víz, h házfal, r tető, d ajtó, n kerítés,
              b pad, l lámpa, s tábla, c szökőkút (a víz része), x szikla
   Ideiglenes, rajzolt helykitöltő grafika: a végleges pixel-art később jön. */

const W = 48, H = 36;
const grid = Array.from({ length: H }, () => Array(W).fill("g"));
const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) grid[y][x] = c; };
const rect = (x0, y0, w, h, c) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) set(x, y, c); };

// szegély: erdő
for (let x = 0; x < W; x++) { set(x, 0, "t"); set(x, 1, "t"); set(x, H - 1, "t"); set(x, H - 2, "t"); }
for (let y = 0; y < H; y++) { set(0, y, "t"); set(1, y, "t"); set(W - 1, y, "t"); set(W - 2, y, "t"); }

// virágos foltok (determinisztikus „véletlen”)
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < 90; i++) set(2 + Math.floor(rnd() * (W - 4)), 2 + Math.floor(rnd() * (H - 4)), "f");

// főutak: kereszt a tér felé
rect(2, 17, W - 4, 2, "p");
rect(23, 2, 2, H - 4, "p");

// főtér
rect(17, 12, 14, 12, "p");
rect(22, 16, 4, 4, "w");
set(23, 17, "c"); set(24, 17, "c"); set(23, 18, "c"); set(24, 18, "c");
for (const [x, y] of [[18, 13], [29, 13], [18, 22], [29, 22]]) set(x, y, "l");
for (const [x, y] of [[20, 13], [27, 13], [20, 22], [27, 22]]) set(x, y, "b");

// házak: [x, y, szélesség, magasság (tetővel), ajtó x-eltolás]
const HOUSES = [
  { x: 4,  y: 4,  w: 8,  h: 6, door: 3, name: "Könyvtár" },
  { x: 14, y: 3,  w: 6,  h: 5, door: 2, name: "Pékség" },
  { x: 28, y: 3,  w: 7,  h: 6, door: 3, name: "Fordítóműhely" },
  { x: 37, y: 5,  w: 7,  h: 5, door: 3, name: "Fogadó" },
  { x: 4,  y: 23, w: 7,  h: 5, door: 3, name: "Kovácsműhely" },
  { x: 33, y: 23, w: 9,  h: 6, door: 4, name: "Céhház" },
];
for (const hs of HOUSES) {
  const roofH = Math.ceil(hs.h / 2);
  rect(hs.x, hs.y, hs.w, roofH, "r");
  rect(hs.x, hs.y + roofH, hs.w, hs.h - roofH, "h");
  set(hs.x + hs.door, hs.y + hs.h - 1, "d");
  // ösvény az ajtótól a legközelebbi főútig
  const dx = hs.x + hs.door, fromY = hs.y + hs.h;
  if (fromY < 17) {                       // északi ház: egyenesen le a főútig
    for (let y = fromY; y <= 17; y++) set(dx, y, "p");
  } else {                                // déli ház: az ajtó elől a ház bal oldala mellett fel a főútig
    const sx = hs.x - 1;
    for (let x = sx; x <= dx; x++) set(x, fromY, "p");
    for (let y = 18; y <= fromY; y++) set(sx, y, "p");
  }
  set(dx + 1, fromY, "s");
}

// tó délkeleten sziklákkal, kerítéses kert délnyugaton
rect(14, 27, 6, 4, "w"); rect(15, 26, 4, 1, "w"); rect(15, 31, 4, 1, "w");
for (const [x, y] of [[13, 28], [20, 29], [16, 32]]) set(x, y, "x");
for (let x = 26; x < 32; x++) { set(x, 27, "n"); set(x, 32, "n"); }
for (let y = 27; y <= 32; y++) { set(26, y, "n"); set(31, y, "n"); }
set(28, 27, "g"); set(29, 27, "g");
rect(27, 28, 4, 4, "f");

// néhány fa a városban
for (const [x, y] of [[13, 10], [35, 12], [40, 15], [8, 14], [12, 20], [40, 20], [21, 26], [6, 31], [38, 31], [44, 28]]) set(x, y, "t");

/* Szereplők (NPC) — IDEIGLENES helykitöltők, amíg a valódi karakterek elkészülnek.
   A párbeszédek a dialogs.js-ben vannak, a „talk” kulcs alapján. */
const NPCS = [
  { id: "padli",   name: "Padli",        x: 24, y: 21, dir: "down", color: "#8b5cf6", talk: "padli" },
  { id: "konyvtaros", name: "Könyvtáros", x: 9, y: 11, dir: "down", color: "#0ea5e9", talk: "konyvtaros" },
  { id: "fogados", name: "Fogadós",      x: 41, y: 11, dir: "down", color: "#f59e0b", talk: "fogados" },
];

const BLOCK = new Set(["t", "w", "h", "r", "d", "n", "b", "l", "s", "c", "x"]);
const npcAt = new Set(NPCS.map(n => `${n.x},${n.y}`));

export const TOWN = {
  w: W, h: H, grid, houses: HOUSES, npcs: NPCS,
  spawn: [24, 23],
  blocked: (x, y) => x < 0 || y < 0 || x >= W || y >= H || BLOCK.has(grid[y][x]) || npcAt.has(`${x},${y}`),
};
