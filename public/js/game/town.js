/* ── Padlizsán-város — böngészős kliens (web, később az Android-appban és a Studióban is) ──
   Mozgás: nyilak / WASD, vagy koppintás a célra (útkereséssel). Beszélgetés: koppintás a
   szereplőre, vagy szóköz/E előtte állva. Chat: Enter. */
import { TOWN, MAPS, mapOf, FENEVAD, WORKSITES, PORTRAIT_V } from "./town-map.js?v=20261210v";
import { DIALOGS } from "./dialogs.js?v=20261210v";
import { openWildEvent, runAction, openPlayerCard, panel, setMapHandler, panelOpen, gather, ensureCharacter, myAvatar, setAvatarChangeHandler, gameState, pollShop, resetShopEvents, setPlaceHandler, placeFurniture, toast, loadState, openShopManager, farmState } from "./ui.js?v=20261210v";
import { FURNITURE, ITEMS, RECIPES, WILD_NODES } from "./craft-data.js?v=20261210v";
import { guestTap, recite, loadShift, hud as innHud, innShift, startShift } from "./inn.js?v=20261210v";
import { initBattle, handleBattleMsg, battleOpen } from "./battle-ui.js?v=20261210v";
import { ENEMIES, recommendedLevel, HUNTS, HUNT_MAP, SPECIAL } from "./combat-data.js?v=20261210v";
import { MOBS as FLOOR_MOBS } from "./town-map.js?v=20261210v";
/* Küldetés-célpontok (1. szakasz): a kalandor vadászatai és a Céhmester megbízásai. lair: hol lapul; markOnly: a szint saját
   főellensége (az amúgy is ott áll) — csak a térképen jelöljük. */
function questTargets() {
  const q = gameState()?.quests || {}, out = [];
  for (const h of HUNTS) if (q[h.id]?.stage === 1) { const map = h.map || HUNT_MAP, lair = MAPS[map]?.lairs?.[h.lair]; if (lair) out.push({ id: h.id, foe: h.foe, rec: h.rec, map, lair, icon: "💀" }); }
  for (const sp of SPECIAL) if (q[sp.id]?.stage === 1) {
    const map = `melyseg${sp.floor}`;
    if (sp.lair != null) { const lair = MAPS[map]?.lairs?.[sp.lair]; if (lair) out.push({ id: sp.id, foe: sp.boss, rec: sp.req.level, map, lair, icon: "👑" }); }
    else { const bm = (FLOOR_MOBS[map] || []).find(m => m.boss && m.kind === sp.boss); if (bm) out.push({ id: sp.id, foe: sp.boss, rec: sp.req.level, map, lair: { x: bm.x, y: bm.y }, icon: "👑", markOnly: true }); }
  }
  return out;
}
const activeHunts = map => questTargets().filter(t => t.map === map);

const T = 16, STEP_MS = 150;
const cv = document.getElementById("game");
const ctx = cv.getContext("2d");
const $ = id => document.getElementById(id);

/* ── Grafika: Ninja Adventure Asset Pack (Pixel-boy & AAA, CC0) ── */
const A = "/assets/game/";
const IMG = {};
const loadImg = (key, src) => new Promise(res => { const i = new Image(); i.onload = () => { IMG[key] = i; res(); }; i.onerror = () => res(); i.src = src; });
const SPRITES = new Set([...TOWN.looks, ...Object.values(MAPS).flatMap(m => m.npcs.map(n => n.sprite))]);
const ready = Promise.all([
  ...["TilesetFloor", "TilesetWater", "TilesetHouse", "TilesetNature", "TilesetElement", "TilesetWallSimple", "TilesetInteriorFloor", "TilesetBed", "TilesetCamp", "TilesetBoards"].map(n => loadImg(n, `${A}tiles/${n}.png`)),
  ...[...SPRITES].map(n => loadImg("c:" + n, `${A}chars/${n}.png`)),
]);

/* Illeszkedő szélű csempék: 4-szomszéd maszk (É=1, K=2, D=4, Ny=8) → [oszlop, sor].
   o: a 3×3-as blokk bal felső csempéje, a függőleges és vízszintes 1 széles csík, és az önálló darab */
const FLOOR = { x: 0, y: 7, v: [3, 7], h: [0, 10], iso: [3, 10] };
const WATER = { x: 0, y: 6, v: [3, 6], h: [0, 9], iso: [1, 7] };
function autoTile(mask, o) {
  const N = mask & 1, E = mask & 2, S = mask & 4, Wm = mask & 8;
  if (!E && !Wm) {                                  // függőleges csík vagy önálló
    if (!N && !S) return o.iso;
    return [o.v[0], o.v[1] + (N && S ? 1 : N ? 2 : 0)];
  }
  if (!N && !S) return [o.h[0] + (E && Wm ? 1 : Wm ? 2 : 0), o.h[1]];   // vízszintes csík
  const cx = !Wm ? 0 : !E ? 2 : 1, cy = !N ? 0 : !S ? 2 : 1;
  return [o.x + cx, o.y + cy];
}
const groundOf = c => (c === "p" || c === "l" || c === "b" || c === "d" || c === "Q") ? "p" : (c === "w" || c === "c" || c === "B") ? "w" : "g";   // B: híd (alatta víz)   // d: felszántott föld (a tanyán)

/* ── Talaj előrenderelése (16 px / mező) + állandó tárgyak listája (mélységi rendezéshez) ── */
// helyszínenként egyszer: { cv, objects }; objects: { img, s: [sx, sy, sw, sh], x, y (px), base (mező-sor), label? }
const BUILT = {};
function built(map) {
  if (BUILT[map.id]) return BUILT[map.id];
  const c = document.createElement("canvas");
  c.width = map.w * T; c.height = map.h * T;
  const objects = [];
  (map.kind === "town" ? buildTown : map.kind === "dungeon" ? buildDungeon : buildRoom)(c.getContext("2d"), objects, map);
  // 12-07: soronkénti csoportosítás — képkockánként csak a látható sorok tárgyait nézzük (a vadonban ~6000 tárgy van;
  // eddig minden képkockán új tömbbe másoltuk mindet, és a szemétgyűjtés szaggatta a mozgást)
  const rows = [];
  for (const o of objects) { const r = Math.max(0, Math.floor(o.y / T)); (rows[r] ||= []).push(o); }
  return (BUILT[map.id] = { cv: c, objects, rows });
}
function buildTown(g, OBJECTS, map) {
  g.imageSmoothingEnabled = false;
  let sd = 11;
  const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const tile = (img, cx, cy, x, y) => g.drawImage(IMG[img], cx * T, cy * T, T, T, x * T, y * T, T, T);
  const kind = (x, y) => (x < 0 || y < 0 || x >= map.w || y >= map.h) ? null : groundOf(map.grid[y][x]);
  const GRASS_DETAIL = [[2, 11], [3, 11], [1, 12], [2, 12], [3, 12], [4, 12]];
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    const c = map.grid[y][x], k = groundOf(c);
    const roll = r();
    tile("TilesetFloor", ...(roll < .14 ? GRASS_DETAIL[Math.floor(roll * 100) % GRASS_DETAIL.length] : [0, 12]), x, y);
    if (k !== "g") {
      const same = (xx, yy) => { const q = kind(xx, yy); return q === null || q === k; };
      const mask = (same(x, y - 1) ? 1 : 0) | (same(x + 1, y) ? 2 : 0) | (same(x, y + 1) ? 4 : 0) | (same(x - 1, y) ? 8 : 0);
      tile(k === "p" ? "TilesetFloor" : "TilesetWater", ...autoTile(mask, k === "p" ? FLOOR : WATER), x, y);
      // 12-07: belső sarkok a víznél — ha a két oldalszomszéd víz, de az átlós nem, az a negyed a „sziget”-csempék sarkából jön
      // (eddig a lépcsős partoknál kilógott a víz-textúra sarka). Csempék a TilesetWater-ben: NW (6,8), NE (5,8), SW (6,7), SE (5,7).
      if (c === "B" || c === "Q") {   // 12-07: fahíd a patakon (Q: a parton futó vége) — deszkapalló a TilesetWater stég-csempéiből
        const br = (xx, yy) => map.grid[yy]?.[xx] === "B" || map.grid[yy]?.[xx] === "Q";
        const row = !br(x, y - 1) ? 12 : !br(x, y + 1) ? 14 : 13, col = !br(x - 1, y) ? 0 : !br(x + 1, y) ? 2 : 1;
        tile("TilesetWater", col, row, x, y);
      }
      else {   // belső sarkok a víznél és az útnál is (a ferde, lépcsős útnál ugyanúgy kilógtak a sarkok)
        const o = k === "p" ? FLOOR : WATER, im = IMG[k === "p" ? "TilesetFloor" : "TilesetWater"];
        const same = (xx, yy) => { const q = kind(xx, yy); return q === null || q === k; };
        const N = same(x, y - 1), E = same(x + 1, y), S = same(x, y + 1), Wd = same(x - 1, y), h = T / 2;
        for (const [ok, dx, dy, tx, ty] of [[N && Wd && !same(x - 1, y - 1), 0, 0, 6, o.y + 2], [N && E && !same(x + 1, y - 1), 1, 0, 5, o.y + 2],
                                            [S && Wd && !same(x - 1, y + 1), 0, 1, 6, o.y + 1], [S && E && !same(x + 1, y + 1), 1, 1, 5, o.y + 1]])
          if (ok) g.drawImage(im, tx * T + dx * h, ty * T + dy * h, h, h, x * T + dx * h, y * T + dy * h, h, h);
      }
    }
    if (c === "f") {
      const fl = [[0, 176], [16, 176], [48, 176], [32, 176]][Math.floor(r() * 4)];
      g.drawImage(IMG.TilesetNature, fl[0], fl[1], 16, 16, x * T, y * T, T, T);
    }
  }
  // állandó tárgyak
  const add = (img, s, px, py, base, extra) => OBJECTS.push({ img, s, x: px, y: py, base, ...extra });
  let statue = false;
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    const c = map.grid[y][x], X = x * T, Y = y * T;
    const border = x < 2 || y < 2 || x >= map.w - 2 || y >= map.h - 2;
    if (c === "t") {
      if (border || map.wild) {                          // 12-07: a vadon erdeje is sűrű, kis fákból (kevesebb rajzolás)
        if ((x + y) % 2) continue;                       // a szegélyen minden második mezőre (sűrű erdő)
        const s = (x * 7 + y * 3) % 3 === 0 ? [32, 0, 32, 32] : [0, 0, 32, 32];
        add("TilesetNature", s, X - 8, Y - 16, y);
      } else add("TilesetNature", [48, 288, 48, 48], X - 16, Y - 32, y);
    }
    else if (c === "n") add("TilesetNature", [16, 160, 16, 16], X, Y, y);
    else if (c === "S") add("TilesetNature", (x + y) % 2 ? [0, 128, 32, 32] : [32, 128, 32, 32], X, Y - 16, y);   // 12-07: csonk — 2×2 mező, mind a négy foglalt (a többit „Z” jelöli)
    else if (c === "L") { if (!("i:tiles/FallenLog.v2.png" in IMG)) { IMG["i:tiles/FallenLog.v2.png"] = null; loadImg("i:tiles/FallenLog.v2.png", `${A}tiles/FallenLog.v2.png`); }
      add("i:tiles/FallenLog.v2.png", [(x * 3 + y) % 2 ? 0 : 32, 0, 32, 16], X, Y, y); }   // 12-07: kidőlt (fekvő) farönk — pontosan 2 mező (x és x+1), mindkettő foglalt
    else if (c === "x") add("TilesetNature", [240, 160, 32, 32], X - 8, Y - 16, y);
    else if (c === "s") add("TilesetElement", [96, 48, 16, 32], X, Y - 16, y);
    else if (c === "b") add("TilesetElement", [0, 0, 16, 16], X, Y, y);
    else if (c === "l") add("TilesetElement", [64, 0, 16, 16], X, Y, y);
    else if (c === "c" && !statue) { statue = true; add("TilesetHouse", [48, 240, 32, 32], X, Y, y + 1); }
  }
  for (const hs of map.houses) add(hs.img || "TilesetHouse", hs.sprite, hs.x * T, hs.y * T, hs.y + hs.h - 1, { label: hs.name, lw: hs.w });
  // 12-07: a vadon gyűjtőhelyei (érc, fa, juhar, virágok, gomba, farkasnyom)
  if (map.wild) for (const sp of map.spots) if (sp.wild) {
    const X = sp.x * T, Y = sp.y * T, t = sp.wild, ii = img => { if (!(img in IMG)) { IMG[img] = null; loadImg(img, `${A}${img.slice(2)}`); } return img; };
    if (t === "vas") add("TilesetNature", [64, 224, 16, 16], X, Y, sp.y);
    else if (t === "rez") add("TilesetNature", [64, 240, 16, 16], X, Y, sp.y);
    else if (t === "szen") add("TilesetNature", [96, 224, 16, 16], X, Y, sp.y);
    // 12-07 (c): a kivágható fa gyökeres öreg tölgy fejszejellel, a nedvdús juhar őszi narancs fa mézcseppel — elüt a sima erdőtől
    else if (t === "fa") { add("TilesetNature", [96, 0, 32, 32], X - 8, Y - 16, sp.y); add(ii("i:items/axe.png"), [0, 0, 16, 16], X + 4, Y + 5, sp.y + 0.01, { dw: 9, dh: 9 }); }
    else if (t === "nedv") { add("TilesetNature", [144, 288, 48, 48], X - 16, Y - 32, sp.y); add(ii("i:items/honey.png"), [0, 0, 16, 16], X + 3, Y + 4, sp.y + 0.01, { dw: 10, dh: 10 }); }
    else if (t === "farkas") ii("i:chars/Farkas.png");   // 12-07: a farkasokat a rajzolás teszi ki (eltűnnek, ha levadászták — wolfGone)
    // 12-07 (d): a csipkebogyó bokron terem; a vadkamilla ikonja 24 px (eddig levágva rajzoltuk)
    else if (t === "csalan") { add("TilesetNature", [128, 160, 16, 16], X, Y, sp.y); add("TilesetNature", [144, 160, 16, 16], X + 6, Y + 5, sp.y + 0.01, { dw: 11, dh: 11 }); }   // 12-07 (d): csalán-csomó (nem egy elhagyott levél)
    else if (t === "csipke") { add("TilesetNature", [16, 160, 16, 16], X, Y, sp.y); for (const [bx, by] of [[3, 4], [9, 6], [6, 9]]) add(ii("i:items/berry.png"), [0, 0, 8, 8], X + bx, Y + by, sp.y + 0.01, { dw: 5, dh: 5 }); }
    else { const ic = ITEMS[WILD_NODES[t]?.item]?.icon, sz = { "clover.png": 24, "log.png": 24, "berry.png": 8 }[ic] || 16; if (ic) add(ii(`i:items/${ic}`), [0, 0, sz, sz], X + 1, Y + 1, sp.y, { dw: 14, dh: 14 }); }
  }
  for (const d of map.deco || []) {                 // díszek (siló, víztorony, munkapad…); „i:” = tárgyikon
    if (d.img.startsWith("i:") && !(d.img in IMG)) { IMG[d.img] = null; loadImg(d.img, `${A}${d.img.slice(2)}`); }
    add(d.img, d.s, d.x * T, d.y * T, d.y + d.h - 1, d.label ? { label: d.label, lw: d.w } : { dw: d.dw, dh: d.dh });
  }
}

/* Mélykazamata: kőpadló, sötét kőfal (padló felé téglasávval), lépcsők, gyűjtőhelyek */
const NODE_SPRITES = { o: ["TilesetNature", [64, 224, 16, 16]], r: ["TilesetNature", [64, 240, 16, 16]], s: ["TilesetNature", [96, 224, 16, 16]],
  k: ["TilesetNature", [32, 224, 16, 16]], c: ["TilesetNature", [48, 160, 16, 16]], v: ["TilesetNature", [16, 160, 16, 16]], f: ["TilesetNature", [0, 128, 32, 32]],
  g: ["i:items/mushroom.png", [0, 0, 16, 16]] };
NODE_SPRITES.L = ["i:items/f-chest.png", [0, 0, 32, 32]];   // 12-07: kincsesláda
Object.assign(NODE_SPRITES, { e: NODE_SPRITES.o, a: NODE_SPRITES.r, m: NODE_SPRITES.s, z: NODE_SPRITES.k, y: NODE_SPRITES.k });   // 12-06: ezüst, arany, mithril, smaragd, topáz
function buildDungeon(g, OBJECTS, map) {
  g.imageSmoothingEnabled = false;
  let sd = map.depth * 97;
  const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const tile = (img, cx, cy, x, y) => g.drawImage(IMG[img], cx * T, cy * T, T, T, x * T, y * T, T, T);
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    const c = map.grid[y][x];
    if (c === "#") {
      g.fillStyle = "#16110f"; g.fillRect(x * T, y * T, T, T);
      for (let i = 0; i < 3; i++) { g.fillStyle = r() < 0.5 ? "#221a17" : "#0d0908"; g.fillRect(x * T + Math.floor(r() * 14), y * T + Math.floor(r() * 14), 2, 2); }
      if (map.grid[y + 1]?.[x] && map.grid[y + 1][x] !== "#") tile("TilesetWallSimple", 3, 6, x, y);   // fal alja: téglasáv
    } else {
      tile("TilesetInteriorFloor", 12, 7, x, y);
      if (r() < 0.08) { g.fillStyle = "rgba(0,0,0,.18)"; g.fillRect(x * T + 3, y * T + 5, 6, 3); }
    }
  }
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    if (map.grid[y][x] === "U") g.drawImage(IMG.TilesetElement, 128, 192, 16, 16, x * T, y * T, T, T);
    if (map.grid[y][x] === "D") g.drawImage(IMG.TilesetElement, 128, 176, 16, 16, x * T, y * T, T, T);
  }
  for (const q of map.rests || []) {   // eldugott pihenőhely: tábortűz nyárssal és üst az alkímiához
    OBJECTS.push({ img: "TilesetCamp", s: [128, 48, 32, 32], x: q.fire[0] * T - 8, y: q.fire[1] * T - 14, base: q.fire[1] });
    OBJECTS.push({ img: "TilesetCamp", s: [96, 48, 16, 16], x: q.alch[0] * T, y: q.alch[1] * T, base: q.alch[1] });
  }
  for (const q of map.nodes) {
    let [img, sp] = NODE_SPRITES[q.type] || NODE_SPRITES.o;
    if (img.startsWith("i:") && !(img in IMG)) { IMG[img] = null; loadImg(img, `${A}${img.slice(2)}`); }
    OBJECTS.push({ img, s: sp, x: q.x * T, y: q.y * T, base: q.y, dw: 16, dh: 16 });
  }
}

/* Belső tér: padló, falkeret (kijárattal), bútorok */
function buildRoom(g, OBJECTS, room) {
  g.imageSmoothingEnabled = false;
  const tile = (img, cx, cy, x, y) => g.drawImage(IMG[img], cx * T, cy * T, T, T, x * T, y * T, T, T);
  const [wx, wy] = room.wall, [ex, ey] = room.exit || [-9, -9];   // az emeletnek nincs utcai ajtaja
  for (let y = 0; y < room.h; y++) for (let x = 0; x < room.w; x++) tile("TilesetInteriorFloor", ...room.floor, x, y);
  for (let y = 0; y < room.h; y++) for (let x = 0; x < room.w; x++) {
    const L = x === 0, R = x === room.w - 1, Tp = y === 0, B = y === room.h - 1;
    if (!(L || R || Tp || B)) continue;
    if (B && x === ex) continue;                                         // kijárat
    const cx = L ? 0 : R ? 4 : (B && x === ex - 1) ? 1 : (B && x === ex + 1) ? 2 : 3;
    const cy = Tp ? 0 : B ? 4 : 2;
    tile("TilesetWallSimple", wx + cx, wy + cy, x, y);
  }
  if (room.exit) g.drawImage(IMG.TilesetElement, 96, 160, 16, 16, ex * T, (ey - 1) * T, T, T);   // lábtörlő a kijárat előtt
  for (const [x, y, sp, walk, src] of room.items) OBJECTS.push({ img: src === "h" ? "TilesetHouse" : src === "b" ? "TilesetBed" : src === "n" ? "TilesetBoards" : "TilesetElement", s: sp, x: x * T, y: y * T, base: walk ? y - 0.5 : y + sp[3] / 16 - 1 });
}

/* Színszűrős tárgyikon (pl. búza): egyszer előre megfestjük egy kis vászonra — a képkockánkénti ctx.filter nagyon lassú */
function tinted(src, filter) {
  const key = `t:${src}|${filter || ""}`;
  if (key in IMG) return key;
  IMG[key] = null;
  const base = () => {
    const im = IMG[src]; if (!im) return false;
    const c = document.createElement("canvas"); c.width = 16; c.height = 16;
    const g = c.getContext("2d"); g.imageSmoothingEnabled = false;
    if (filter) g.filter = filter;
    g.drawImage(im, 0, 0, im.width, im.height, 0, 0, 16, 16);
    IMG[key] = c; return true;
  };
  if (!base()) { if (!(src in IMG)) { IMG[src] = null; loadImg(src, `${A}${src.slice(2)}`).then(base); } else setTimeout(() => { delete IMG[key]; }, 500); }
  return key;
}

/* ── Alak: 16×16-os kockák a karakterlapon; oszlop = irány, sor = járás-fázis (0–3) ── */
const DIR_COL = { down: 0, up: 1, left: 2, right: 3 };
/* 12-06: színezett figura (gyakorlóárny, főellenség, Panni, futár): a színszűrőt EGYSZER festjük rá egy vászonra, és azt rajzoljuk —
   a képkockánkénti ctx.filter nagyon lassú (szaggatott tőle a mozgás, főleg telefonon) */
const tintCache = new Map();
function tintedImg(im, key, tint) {
  if (!tint || !im) return im;
  const k = key + "|" + tint;
  let c = tintCache.get(k);
  if (!c) { c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const g = c.getContext("2d"); g.imageSmoothingEnabled = false; g.filter = tint; g.drawImage(im, 0, 0); tintCache.set(k, c); }
  return c;
}
function drawChar(g, X, Y, k, sprite, dir, frame, tint) {
  // sprite: a csomag figurájának neve, vagy a karakterkészítőben készült figura útvonala ("/assets/game/pchars/…")
  const key = sprite.startsWith("/") ? "u:" + sprite : "c:" + sprite;
  const im = IMG[key];
  if (!im) { if (!(key in IMG)) { IMG[key] = null; loadImg(key, key.startsWith("u:") ? sprite : `${A}chars/${sprite}.png`); } return; }
  g.fillStyle = "rgba(0,0,0,.22)"; g.beginPath(); g.ellipse(X + 8 * k, Y + 15 * k, 5 * k, 2 * k, 0, 0, 7); g.fill();
  g.drawImage(tintedImg(im, key, tint), DIR_COL[dir] * 16, (frame % 4) * 16, 16, 16, X, Y, 16 * k, 16 * k);
}
const lookOf = n => TOWN.looks[((n % TOWN.looks.length) + TOWN.looks.length) % TOWN.looks.length];

/* ── Állapot ── */
let me = null;                 // { id, name, x, y, dir, look }
const others = new Map();      // id → { name, x, y, dir, look, fx, fy, from, to, t0, bubble, bubbleUntil }
let myAnim = null;             // { fromX, fromY, t0 }
let path = [], talkAfter = null;
const keys = [];
let dialogOpen = false, ws = null, stopReconnect = false;
let scale = 3, camX = 0, camY = 0, myBubble = null, mapReady = false;
let wolfGone = new Set(), wolfPoll = null;   // 12-07: a vadon levadászott farkasai
const loadWolves = () => fetch("/api/game/wolves").then(r => r.json()).then(j => { wolfGone = new Set(j.gone || []); }).catch(() => {});
let cur = TOWN, curId = "town", portalAfter = null, waitPortal = 0, gatherAfter = null, spotAfter = null, placing = null;
let farmPoll = null;         // a tanyán 20 mp-enként frissül az állapot (a béres arat, a vetés érik)
let playerAfter = null;      // másik játékos: odamegyünk, és megnyitjuk a karakterlapját
let customers = [], shopPoll = null, purse = null, mobs = [], mobAfter = null;   // purse: a Fogadós utánunk dobja az erszényt
setPlaceHandler(item => { placing = item; });
ready.then(() => { mapReady = true; });
setAvatarChangeHandler(() => { const f = myAvatar()?.file; if (f) $("vnMe").src = `${A}${f}`; });

/* ── Méretezés ── */
function resize() {
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.floor(innerWidth * dpr); cv.height = Math.floor(innerHeight * dpr);
  cv.style.width = innerWidth + "px"; cv.style.height = innerHeight + "px";
  scale = Math.max(2, Math.min(4, Math.round(Math.min(innerWidth, innerHeight) / 230))) * dpr;
}
addEventListener("resize", resize); resize();

/* ── Kapcsolat ── */
function connect() {
  const url = location.protocol === "https:" ? `wss://${location.hostname}/ws` : `ws://${location.hostname}:${parseInt(location.port) + 1}/`;
  ws = new WebSocket(url);
  clearInterval(connect.ping);
  connect.ping = setInterval(() => { if (ws?.readyState === 1) ws.send('{"t":"g:ping"}'); }, 25000);
  ws.onopen = () => { status(""); ws.send(JSON.stringify({ t: "g:join" })); };
  // életjel 25 mp-enként: különben csendes helyen (pl. egy műhelyben) a kapcsolat ~100 mp után megszakad
  ws.onclose = () => { if (!stopReconnect) { status("Kapcsolat megszakadt, újracsatlakozás…"); setTimeout(connect, 3000); } };
  ws.onmessage = ev => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (!m.t?.startsWith("g:")) return;
    if (m.t === "g:denied") { stopReconnect = true; status("A város még épül: egyelőre csak a csapat próbálhatja ki."); ws.close(); }
    else if (m.t === "g:full") { stopReconnect = true; status("Most tele van a város, próbáld újra kicsit később."); }
    else if (m.t === "g:kicked") { stopReconnect = true; status("Egy másik ablakban beléptél a városba."); }
    else if (m.t === "g:welcome" || m.t === "g:room") {
      explSave();
      cur = mapOf(m.map) || TOWN; curId = m.map; visKey = ""; placing = null;
      if (cur.kind === "dungeon" || cur.kind === "town") explLoad(curId); customers = []; mobs = m.mobs || []; mobAfter = null;
      me = { ...m.you }; myAnim = null; path = []; talkAfter = null; playerAfter = null; portalAfter = null; waitPortal = 0;
      others.clear(); for (const p of m.players) addOther(p);
      $("gPlace").textContent = curId === "tanya" ? "🌾 Gyuri gazda tanyája" : curId === "vadon" ? "🌲 Nagy vadon" : curId === "barlang" ? "🦇 A vadon barlangja" : cur.kind === "town" ? "🏘️ Townia" : cur.kind === "dungeon" ? `🕳️ ${cur.name}` : curId.startsWith("home:") ? "🏠 Otthonod" : curId.startsWith("shop:") ? "🏪 Boltod" : `🏠 ${cur.name}`;
      clearInterval(shopPoll); shopPoll = null;
      clearInterval(wolfPoll); wolfPoll = null; if (curId === "vadon") { loadWolves(); wolfPoll = setInterval(loadWolves, 60e3); }
      if (curId === "fogado" || curId === "fogado2") loadShift().then(() => innHud(true)); else innHud(false);
      clearInterval(farmPoll); farmPoll = null;
      if (curId === "tanya" || Object.values(WORKSITES).some(w => w.map === curId.split(":")[0])) { loadState(); farmPoll = setInterval(loadState, 15000); }
      if (curId.startsWith("shop:")) { resetShopEvents(); pollShop(); shopPoll = setInterval(async () => { for (const e of await pollShop()) spawnCustomer(e); }, 4000); }
      if (m.t === "g:welcome") { ensureCharacter(); initBattle(o => ws?.readyState === 1 && ws.send(JSON.stringify(o)), m.you.id); wsSend({ t: "g:p_state" }); }
      updateCount();
    }
    else if (m.t === "g:join") { addOther(m.p); updateCount(); log(`${m.p.name} ${cur.kind === "town" ? "megérkezett" : "bejött"}.`, true); }
    else if (m.t === "g:leave") { const o = others.get(m.id); if (o) log(`${o.name} elment.`, true); others.delete(m.id); updateCount(); }
    else if (m.t.startsWith("g:b_")) handleBattleMsg(m);
    else if (m.t === "g:mobs") { if (m.map === curId) mobs = m.mobs; }
    else if (m.t === "g:toast") { toast(m.text, true); waitPortal = 0; }
    else if (m.t === "g:note") toast(m.text);
    else if (m.t === "g:wolves") wolfGone = new Set(m.gone || []);
    else if (m.t === "g:event") openWildEvent(m.ev);   // 12-07: véletlen esemény a vadonban   // 12-07: levadászott farkasok (5–10 perc múlva visszajönnek)
    else if (m.t === "g:courier" && me) {   // 12-06: a kis futár a Céhház ajtajától hozzád szalad
      courier = { t0: performance.now(), ms: m.ms || 6000, from: [37, 26], to: [me.x, me.y], items: m.items || [] };
      toast(`📦 Csomagod jött${m.from ? ` (${m.from})` : ""} — a futár már szalad hozzád!`);
    }
    else if (m.t === "g:courier_done") { toast(m.text); courier = null; loadState(); }
    else if (m.t === "g:guard") {   // 12-06: a kazamata őrei megállítanak
      const g = cur.npcs.find(n => n.talk === "kazamataor");
      toast(`🛡️ Az őrök megállítanak — nincs ${(m.missing || []).join(", ")}.`, true);
      if (g) { me.dir = "down"; openDialog(g); }
    }
    else if (m.t === "g:fstep" && me) {   // 12-06: csapat — a vezető után lépünk
      myAnim = { fromX: me.x, fromY: me.y, t0: performance.now() }; me.x = m.x; me.y = m.y; me.dir = m.dir; path = []; talkAfter = null; playerAfter = null; portalAfter = null;
    }
    else if (m.t === "g:party") { party = m.party; renderParty(); }
    else if (m.t === "g:p_invite") pInvite(m);
    else if (m.t === "g:herald") startHerald(m);
    else if (m.t === "g:purse") { purse = { x: m.x, y: m.y, amount: m.amount, t0: performance.now() + 250 }; }
    else if (m.t === "g:look") {
      if (me && m.id === me.id) me.sprite = m.sprite;
      else { const o = others.get(m.id); if (o) o.sprite = m.sprite; }
    }
    else if (m.t === "g:pos" && me) { me.x = m.x; me.y = m.y; myAnim = null; path = []; waitPortal = 0; }
    else if (m.t === "g:upd") {
      for (const u of m.ups) {
        const o = others.get(u.id); if (!o) continue;
        o.from = [o.fx, o.fy]; o.to = [u.x, u.y]; o.t0 = performance.now(); o.x = u.x; o.y = u.y; o.dir = u.dir;
      }
    }
    else if (m.t === "g:say") {
      const until = performance.now() + 5000 + m.text.length * 60;
      if (me && m.id === me.id) myBubble = { text: m.text, until };
      else { const o = others.get(m.id); if (o) { o.bubble = m.text; o.bubbleUntil = until; } }
      const name = me && m.id === me.id ? me.name : others.get(m.id)?.name || "?";
      log(`<b>${esc(name)}:</b> ${esc(m.text)}`);
    }
  };
}
const playerNear = (x, y) => [...others.values()].find(o => o.x === x && o.y === y);
function addOther(p) { others.set(p.id, { ...p, fx: p.x, fy: p.y, from: [p.x, p.y], to: [p.x, p.y], t0: 0 }); }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function status(t) { $("gStatus").textContent = t; $("gStatus").hidden = !t; }
/* Hányan vannak itt: a város (házakkal, tanyával) egy terület, a kazamata szintenként — a szerver számolja (/who) */
let whoData = null, whoTimer = null;
async function fetchWho() {
  try { const r = await fetch("/api/game/who"); if (r.ok) whoData = await r.json(); } catch {}
  const n = whoData?.count ?? (others.size + (me ? 1 : 0));
  $("gCount").textContent = `👥 ${n} fő ${whoData?.area?.startsWith("melyseg") ? "ezen a szinten" : "a városban"}`;
  return whoData;
}
function updateCount() { clearTimeout(whoTimer); whoTimer = setTimeout(fetchWho, 400); }
setInterval(() => { if (me) fetchWho(); }, 15000);
$("gCount").addEventListener("click", async () => {
  const d = await fetchWho(); if (!d) return;
  const body = panel(`👥 Ki van itt? · ${d.count} fő`, `<p class="gmuted">${esc(d.title)} · összesen ${d.online} játékos van fent.</p>` +
    d.list.map(p => `<div class="grow ${p.me ? "me" : ""}"><div class="gname"><b>${esc(p.name)}</b>${p.me ? " (te)" : ""}${p.battle ? " ⚔️" : ""}<small>📍 ${esc(p.place)}${p.here && !p.me ? " · itt melletted" : ""}</small></div>
      ${p.me ? "" : `<button type="button" data-inv="${p.id}" title="Csapatba hívom: követ, és a harcaidba beszáll">🤝</button>`}${p.me || !p.here ? "" : `<button type="button" data-card="${p.id}">Karakterlap</button>`}</div>`).join(""));
  body.onclick = e => {
    const iv = e.target.closest("button[data-inv]"); if (iv) { wsSend({ t: "g:p_invite", id: +iv.dataset.inv }); return; }
    const b = e.target.closest("button[data-card]"); if (b) openPlayerCard(+b.dataset.card);
  };
});
/* 12-06: csapat — a tagok a vezetőt követik, a harcaiba magunktól beszállnak; bármikor le lehet válni */
let party = null;
const following = () => !!(party && me && party.leader !== me.id);
export const wsSend = o => ws?.readyState === 1 && ws.send(JSON.stringify(o));
window.__gWs = wsSend;
function renderParty() {
  const el = $("gParty");
  if (!party) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<div>🤝 <b>Csapat</b> (${party.members.length})</div>${party.members.map(m => `<div>${m.id === party.leader ? "👑" : "·"} ${esc(m.name)}${me && m.id === me.id ? " (te)" : ""}</div>`).join("")}
    <button type="button" id="gPartyLeave">${me && party.leader === me.id ? "Feloszlatom / kilépek" : "Leválok"}</button>`;
  $("gPartyLeave").onclick = () => { wsSend({ t: "g:p_leave" }); party = null; renderParty(); };
}
function pInvite(m) {
  const el = $("gPInvite");
  el.innerHTML = `🤝 <b>${esc(m.name)}</b> a csapatába hív: követnéd, és a harcaiba magadtól beszállnál. <button type="button" id="gPAcc">Megyek</button><button type="button" id="gPDec">Most nem</button>`;
  el.hidden = false;
  $("gPAcc").onclick = () => { wsSend({ t: "g:p_accept", from: m.from }); el.hidden = true; };
  $("gPDec").onclick = () => { wsSend({ t: "g:p_decline", from: m.from }); el.hidden = true; };
  clearTimeout(pInvite.t); pInvite.t = setTimeout(() => { el.hidden = true; }, 60000);
}

/* 12-06: Panni, a hírvivő — útvonal a Céhház ajtajától: a főúton nyugatra a Könyvtárig, vissza keletre, fel a kazamata bejáratáig,
   ki a keleti kapun Gyuri tanyájára (a háza elé, a földekhez), majd vissza a céhhez. Nem siet: ~2,4 mező/mp. */
const HERALD_ROUTE = [
  { map: "town", pts: [[37, 26], [34, 26], [34, 18], [6, 18], [6, 10], [6, 18], [43, 18], [43, 6], [43, 17], [65, 17]] },
  { map: "tanya", pts: [[0, 13], [25, 13], [25, 9], [25, 14], [26, 14], [26, 18], [26, 14], [11, 14], [11, 16], [11, 14], [0, 14]] },
  { map: "town", pts: [[65, 18], [34, 18], [34, 26], [37, 26]] },
];
const HERALD_SPEED = 2.4;
let heraldS = null, courier = null;
function startHerald(m) {
  const fresh = !heraldS;
  heraldS = { t0: performance.now() - Math.max(0, (m.now || 0) - (m.start || 0)), text: m.text, short: (m.text || "").replace(/^Új kérés a céhnél! /, "").slice(0, 46) };
  if (m.text) log(`📣 <b>Panni:</b> ${esc(m.text)}`, true);
  if (fresh && m.text && !m.quiet) toast("📣 " + m.text);
}
function heraldPos(now) {
  let d = (now - heraldS.t0) / 1000 * HERALD_SPEED;
  for (const seg of HERALD_ROUTE) for (let i = 1; i < seg.pts.length; i++) {
    const [x0, y0] = seg.pts[i - 1], [x1, y1] = seg.pts[i], len = Math.abs(x1 - x0) + Math.abs(y1 - y0);
    if (d <= len) { const t = len ? d / len : 0; return { map: seg.map, x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, dir: x1 > x0 ? "right" : x1 < x0 ? "left" : y1 > y0 ? "down" : "up" }; }
    d -= len;
  }
  return null;
}
fetch("/api/game/herald").then(r => r.ok ? r.json() : null).then(j => { if (j?.herald) startHerald({ ...j.herald, quiet: true }); }).catch(() => {});

/* 12-06: chat két csatornával — Beszélgetés (alap) és Rendszer (érkezések, a szerver üzenetei, hírek) —, visszagörgethető előzményekkel */
const CHAT = { chat: [], sys: [] }, chatUI = { ch: "chat", open: false, unread: { chat: 0, sys: 0 } };
const hhmm = d => d.toLocaleTimeString("hu-HU", { hour: "2-digit", minute: "2-digit" });
function chatRow(m, ch) { return `<div class="${ch === "sys" ? "sys" : ""}"><time>${hhmm(m.at)}</time>${m.html}</div>`; }
function chatBadges() {
  for (const ch of ["chat", "sys"]) { const b = document.querySelector(`#gChat [data-ch="${ch}"] .gchat-new`); if (b) { b.hidden = !chatUI.unread[ch]; b.textContent = chatUI.unread[ch]; } }
  const tot = chatUI.open ? 0 : chatUI.unread.chat, bb = document.querySelector("#gChatBtn .gchat-new");
  if (bb) { bb.hidden = !tot; bb.textContent = tot > 99 ? "99+" : tot; }
}
function renderChat() {
  document.querySelectorAll("#gChat [data-ch]").forEach(b => b.classList.toggle("on", b.dataset.ch === chatUI.ch));
  const list = $("gChatList"), arr = CHAT[chatUI.ch];
  list.innerHTML = arr.length ? arr.map(m => chatRow(m, chatUI.ch)).join("") : `<div class="sys">${chatUI.ch === "chat" ? "Még senki nem írt. Írj te elsőnek!" : "Még nincs rendszerüzenet."}</div>`;
  list.scrollTop = list.scrollHeight;
  chatUI.unread[chatUI.ch] = 0; chatBadges();
}
function log(html, sys) {
  const ch = sys ? "sys" : "chat", m = { html, at: new Date() };
  CHAT[ch].push(m); if (CHAT[ch].length > 300) CHAT[ch].shift();
  if (chatUI.open && chatUI.ch === ch) {
    const list = $("gChatList"), atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    list.insertAdjacentHTML("beforeend", chatRow(m, ch));
    while (list.children.length > 300) list.firstChild.remove();
    if (atEnd) list.scrollTop = list.scrollHeight;
    return;
  }
  chatUI.unread[ch]++; chatBadges();
  if (chatUI.open || ch !== "chat") return;   // a képernyőn csak a beszélgetés villan fel; a rendszerüzenet a Rendszer fülön olvasható
  const d = document.createElement("div"); d.className = sys ? "sys" : ""; d.innerHTML = html;
  const box = $("gLog"); box.appendChild(d); while (box.children.length > 6) box.firstChild.remove();
  clearTimeout(log.t); box.classList.add("show"); log.t = setTimeout(() => box.classList.remove("show"), 9000);
}
$("gChatBtn").addEventListener("click", () => { chatUI.open = $("gChat").hidden; $("gChat").hidden = !chatUI.open; $("gLog").classList.remove("show"); if (chatUI.open) renderChat(); else chatBadges(); });
$("gChat").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.chx) { chatUI.open = false; $("gChat").hidden = true; chatBadges(); return; }
  if (b.dataset.ch) { chatUI.ch = b.dataset.ch; renderChat(); }
});
window.__gSys = text => log(esc(text), true);   // a felület üzenetei (toast) is bekerülnek a Rendszer fülre

/* ── Mozgás ── */
const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
function homeTiles() {
  const set = new Set();
  if (!curId.startsWith("home:")) return set;
  for (const r of gameState()?.home || []) { const f = FURNITURE[r.item]; if (!f || f.walk) continue; for (let dy = 0; dy < f.s[3] / 16; dy++) for (let dx = 0; dx < f.s[2] / 16; dx++) set.add(`${r.x + dx},${r.y + dy}`); }
  return set;
}
const HELPER_POS = [8, 3];   // a segéd helye a saját boltban
const helperHere = () => { const h = curId.startsWith("shop:") && gameState()?.helper; return !!h && new Date(h.hired_until) > new Date(); };
const onMob = (q, x, y) => q.big ? x >= q.x && x <= q.x + 1 && y >= q.y && y <= q.y + 1 : q.x === x && q.y === y;
const blocked = (x, y) => cur.blocked(x, y) || (curId.startsWith("home:") && homeTiles().has(`${x},${y}`)) || (x === HELPER_POS[0] && y === HELPER_POS[1] && helperHere()) || (cur.kind === "dungeon" && mobs.some(q => onMob(q, x, y)));   // élő szörny elállja az utat (a főellenség 2×2 mezőt)
const viewDone = id => (gameState()?.views || []).includes(id);   // 12-07: a már megszerzett kilátópont eltűnik
const spotAt = (x, y) => (cur.spots || []).find(p => p.x === x && p.y === y && !(p.view && viewDone(p.view)));
function tryStep(dir) {
  if (following()) { if (performance.now() - (tryStep.hint || 0) > 4000) { tryStep.hint = performance.now(); toast(`Követed a csapatod vezetőjét. Ha magad mennél, nyomd meg felül: „Leválok”.`); } return false; }
  const [dx, dy] = DIRS[dir];
  me.dir = dir;
  const nx = me.x + dx, ny = me.y + dy;
  if (cur.portal(nx, ny)) {                       // ajtó: a szerver tesz át a másik helyszínre (g:room)
    if (performance.now() - waitPortal > 1500) { waitPortal = performance.now(); ws?.readyState === 1 && ws.send(JSON.stringify({ t: "g:move", x: nx, y: ny })); }
    return false;
  }
  if (blocked(nx, ny)) return false;
  myAnim = { fromX: me.x, fromY: me.y, t0: performance.now() };
  me.x = nx; me.y = ny;
  ws?.readyState === 1 && ws.send(JSON.stringify({ t: "g:move", x: nx, y: ny }));
  return true;
}
function findPath(tx, ty) {   // szélességi keresés; a cél lehet foglalt is (akkor mellé megy)
  const key = (x, y) => y * cur.w + x;
  const prev = new Map([[key(me.x, me.y), null]]);
  const q = [[me.x, me.y]];
  while (q.length) {
    const [x, y] = q.shift();
    if (x === tx && y === ty) break;
    for (const [dx, dy] of Object.values(DIRS)) {
      const nx = x + dx, ny = y + dy, k = key(nx, ny);
      if (prev.has(k) || (blocked(nx, ny) && !(nx === tx && ny === ty))) continue;
      if (nx < 0 || ny < 0 || nx >= cur.w || ny >= cur.h) continue;
      prev.set(k, [x, y]); q.push([nx, ny]);
    }
    if (prev.size > (cur.kind === "dungeon" ? 40000 : 4000)) break;
  }
  if (!prev.has(key(tx, ty))) return [];
  const out = [];
  for (let c = [tx, ty]; c && !(c[0] === me.x && c[1] === me.y); c = prev.get(key(c[0], c[1]))) out.unshift(c);
  if (out.length && blocked(tx, ty)) out.pop();   // foglalt célnál csak mellé
  return out;
}
function dirTo(x, y) { return x > me.x ? "right" : x < me.x ? "left" : y > me.y ? "down" : "up"; }
const npcAtTile = (x, y) => cur.npcs.find(n => n.x === x && n.y === y);
// beszélni szomszédból lehet, vagy pulton/asztalon át (2 mező egyenesen, köztük foglalt mező)
function canTalk(n) {
  const dx = n.x - me.x, dy = n.y - me.y, d = Math.abs(dx) + Math.abs(dy);
  if (d === 1) return true;
  return d === 2 && (dx === 0 || dy === 0) && blocked(me.x + dx / 2, me.y + dy / 2);
}
// a koppintott mezőhöz tartozó ajtó (a város házainál a ház bármely része → az ajtaja)
function portalFor(tx, ty) {
  if (cur.portal(tx, ty)) return [tx, ty];
  if (cur.kind === "town") {
    const hs = cur.houses.find(h => !h.nodoor && tx >= h.x && tx < h.x + h.w && ty >= h.y && ty < h.y + h.h);
    if (hs) return [hs.x + hs.door, hs.y + hs.h - 1];
  }
  return null;
}

function update(now) {
  if (!me || dialogOpen || panelOpen() || battleOpen()) { keys.length = 0; return; }
  if (myAnim && now - myAnim.t0 < STEP_MS) return;
  myAnim = null;
  const k = keys[keys.length - 1];
  if (k) { path = []; talkAfter = null; portalAfter = null; playerAfter = null; tryStep(k); return; }
  if (path.length) {
    const [nx, ny] = path[0];
    if (Math.abs(nx - me.x) + Math.abs(ny - me.y) !== 1 || !tryStep(dirTo(nx, ny))) { path = []; return; }
    path.shift();
    return;
  }
  if (playerAfter) {
    const o = others.get(playerAfter); playerAfter = null;
    if (o && Math.abs(o.x - me.x) + Math.abs(o.y - me.y) <= 3) { if (o.x !== me.x || o.y !== me.y) me.dir = dirTo(o.x, o.y); openPlayerCard(o.id); }
  }
  if (talkAfter) {
    const n = talkAfter; talkAfter = null;
    if (canTalk(n)) { me.dir = dirTo(n.x, n.y); openDialog(n); }
  }
  if (mobAfter) {
    const mb = mobAfter; mobAfter = null;
    if (Math.abs(mb.x - me.x) + Math.abs(mb.y - me.y) <= 2) ws?.readyState === 1 && ws.send(JSON.stringify({ t: "g:b_start", mob: mb.id }));
  }
  if (spotAfter) {
    const sp = spotAfter; spotAfter = null;
    if (Math.abs(sp.x - me.x) + Math.abs(sp.y - me.y) <= 1) runAction(sp.action);
  }
  if (gatherAfter) {
    const [gx, gy] = gatherAfter; gatherAfter = null;
    if (Math.abs(gx - me.x) + Math.abs(gy - me.y) <= 1) gather(gx, gy);
  }
  if (portalAfter) {
    const [px, py] = portalAfter; portalAfter = null;
    if (Math.abs(px - me.x) + Math.abs(py - me.y) === 1) tryStep(dirTo(px, py));
  }
}

/* ── Bevitel ── */
const KEYMAP = { ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right" };
addEventListener("keydown", e => {
  if (document.activeElement === $("gSay") || panelOpen()) return;
  if (dialogOpen) { if (e.code === "Space" || e.code === "Enter" || e.code === "KeyE") { e.preventDefault(); advance(); } return; }
  const d = KEYMAP[e.code];
  if (d) { e.preventDefault(); if (!keys.includes(d)) keys.push(d); return; }
  if ((e.code === "Space" || e.code === "KeyE") && me) {
    e.preventDefault();
    const [dx, dy] = DIRS[me.dir];
    const n = npcAtTile(me.x + dx, me.y + dy) || npcAtTile(me.x + 2 * dx, me.y + 2 * dy);
    if (n && canTalk(n)) openDialog(n);
    else { const o = playerNear(me.x + dx, me.y + dy) || playerNear(me.x + 2 * dx, me.y + 2 * dy); if (o) openPlayerCard(o.id); }
  }
  if (e.code === "Enter") { e.preventDefault(); $("gSay").focus(); }
});
addEventListener("keyup", e => { const d = KEYMAP[e.code]; if (d) keys.splice(keys.indexOf(d), 1); });
addEventListener("blur", () => { keys.length = 0; });

cv.addEventListener("pointerdown", e => {
  if (!me || dialogOpen) return;
  const dpr = window.devicePixelRatio || 1;
  const tx = Math.floor((e.clientX * dpr + camX) / (T * scale)), ty = Math.floor((e.clientY * dpr + camY) / (T * scale));
  playerAfter = null;
  // szörny a kazamatában: harc (ha nem állsz mellette, előbb odamegy)
  const mb = mobs.find(q => onMob(q, tx, ty) && canSee(q.x, q.y));
  if (mb && !battleOpen()) {
    if (Math.abs(tx - me.x) + Math.abs(ty - me.y) <= 2) { ws?.readyState === 1 && ws.send(JSON.stringify({ t: "g:b_start", mob: mb.id })); return; }
    path = findPath(tx, ty); mobAfter = mb; talkAfter = null; portalAfter = null; spotAfter = null; return;
  }
  // másik játékos: karakterlap (ha messzebb van, előbb odamegy)
  const op = !placing && canSee(tx, ty) && playerNear(tx, ty);
  if (op) {
    playerAfter = null;
    if (Math.abs(op.x - me.x) + Math.abs(op.y - me.y) <= 2) { if (op.x !== me.x || op.y !== me.y) me.dir = dirTo(op.x, op.y); openPlayerCard(op.id); return; }
    path = findPath(op.x, op.y); playerAfter = op.id; talkAfter = null; portalAfter = null; spotAfter = null; mobAfter = null; gatherAfter = null; return;
  }
  // berendezés: a kiválasztott bútor lerakása
  if (placing && curId.startsWith("home:")) { const it = placing; placing = null; placeFurniture(it, tx, ty); return; }
  // munkahely (tűzhely, pult, berendezés)
  const sp = spotAt(tx, ty);
  if (sp) {
    if (Math.abs(sp.x - me.x) + Math.abs(sp.y - me.y) <= 1) { runAction(sp.action); return; }
    path = findPath(sp.x, sp.y); spotAfter = sp; talkAfter = null; portalAfter = null; return;
  }
  // a fenevad (küldetésen): ha elég közel vagy, indul a vadászat
  const hm = activeHunts(curId).find(x => !x.markOnly && x.lair.x === tx && x.lair.y === ty && canSee(tx, ty));
  if (hm) {
    if (Math.abs(tx - me.x) + Math.abs(ty - me.y) <= 2) { ws?.readyState === 1 && ws.send(JSON.stringify({ t: "g:b_start", mob: `q:${hm.id}` })); return; }
    path = findPath(tx, ty); mobAfter = { id: `q:${hm.id}`, x: tx, y: ty }; talkAfter = null; portalAfter = null; return;
  }
  if (curId === "town" && gameState()?.quests?.fenevad?.stage === 2 && tx === FENEVAD.x && ty === FENEVAD.y) {
    if (Math.abs(tx - me.x) + Math.abs(ty - me.y) <= 2) { ws?.readyState === 1 && ws.send(JSON.stringify({ t: "g:b_start", mob: "q:fenevad" })); return; }
    path = findPath(tx, ty); mobAfter = { id: "q:fenevad", x: tx, y: ty }; talkAfter = null; portalAfter = null; return;
  }
  const n = npcAtTile(tx, ty);
  if (n && canTalk(n)) { me.dir = dirTo(n.x, n.y); openDialog(n); return; }
  if (curId.startsWith("shop:") && tx === HELPER_POS[0] && ty === HELPER_POS[1] && gameState()?.helper && new Date(gameState().helper.hired_until) > new Date()) { openShopManager("seged"); return; }
  // virág / bokor a városban: szedés (mellette állva azonnal, különben odamegy)
  if (cur.kind === "dungeon" && cur.node?.(tx, ty)) {
    if (Math.abs(tx - me.x) + Math.abs(ty - me.y) <= 1) { me.dir = dirTo(tx, ty); gather(tx, ty); path = []; return; }
    path = findPath(tx, ty); gatherAfter = [tx, ty]; talkAfter = null; portalAfter = null; return;
  }
  const gc = (curId === "town" || curId === "vadon") && cur.grid[ty]?.[tx];   // 12-07 (b): a vadon vadvirágai is szedhetők
  if (gc === "f" || (gc === "n" && curId === "town")) {
    gatherAfter = [tx, ty]; talkAfter = null; portalAfter = null;
    if (Math.abs(tx - me.x) + Math.abs(ty - me.y) <= 1) { gatherAfter = null; me.dir = tx === me.x && ty === me.y ? me.dir : dirTo(tx, ty); gather(tx, ty); path = []; return; }
    path = gc === "f" ? findPath(tx, ty) : findPath(tx, ty);
    return;
  }
  const pt = !n && portalFor(tx, ty);
  if (pt) {
    path = findPath(pt[0], pt[1]);
    if (cur.kind === "room") { portalAfter = null; }         // a szoba kijárata járható: az útvonal rávezet
    else portalAfter = pt;
    talkAfter = null;
  } else {
    path = findPath(tx, ty);
    talkAfter = n || null; portalAfter = null;
    if (n && !path.length) {                              // pult mögötti gazda: a pult elé megyünk
      for (const [dx, dy] of Object.values(DIRS)) {
        const fx = n.x + 2 * dx, fy = n.y + 2 * dy;
        if (!blocked(fx, fy) && blocked(n.x + dx, n.y + dy)) { const p2 = findPath(fx, fy); if (p2.length) { path = p2; break; } }
      }
    }
  }
  $("gSay").blur();
});

$("gSayForm").addEventListener("submit", e => {
  e.preventDefault();
  const v = $("gSay").value.trim();
  if (v && ws?.readyState === 1) ws.send(JSON.stringify({ t: "g:say", text: v }));
  $("gSay").value = ""; $("gSay").blur();
});

/* ── Visual novel párbeszéd ── */
let dlg = null;   // { npc, tree, node, shown, full, typing }
function openDialog(npc) {
  if (npc.id && !npc.guest) fetch("/api/game/discover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "npc", key: npc.id }) }).catch(() => {});   // Napló
  if (npc.action) return runAction(npc.action);   // pl. felbérelhető kalandor: toborzó panel
  if (npc.guest) return guestTap(npc);                                   // vendég: rendelés / tálalás
  if (npc.innCounter && innShift()?.stage === "taken" && recite()) return;   // Fogadós: a rendelés felmondása
  const tree = DIALOGS[npc.talk]; if (!tree) return;
  dialogOpen = true; path = []; keys.length = 0;
  dlg = { npc, tree };
  const mine = myAvatar()?.file;
  $("vnMe").hidden = !mine;
  if (mine && !$("vnMe").src.endsWith(mine)) $("vnMe").src = `${A}${mine}`;
  $("vn").hidden = false;
  showNode(tree.start);
}
/* Ki beszél: a beszélő éles és elöl, a másik halványabb; a névtábla is az övé */
function speaker(who) {
  const meSpeaks = who === "me";
  $("vn").classList.toggle("me-speaks", meSpeaks);
  $("vnName").textContent = meSpeaks ? (me?.name || "Te") : dlg.npc.name;
  $("vnName").style.background = meSpeaks ? "#7c3aed" : dlg.npc.color;
  $("vnName").classList.toggle("right", !meSpeaks);
}
function typeText(text) {
  dlg.full = text.replace(/\{nev\}/g, me?.name || "vándor");
  dlg.shown = 0; dlg.typing = true;
  $("vnChoices").innerHTML = ""; $("vnMore").hidden = true;
  clearInterval(dlg.timer);
  dlg.timer = setInterval(() => {
    dlg.shown += 2;
    $("vnText").textContent = dlg.full.slice(0, dlg.shown);
    if (dlg.shown >= dlg.full.length) finishTyping();
  }, 30);
}
function showNode(id) {
  const node = dlg.tree.nodes[id];
  if (!node) return closeDialog();
  dlg.node = node; dlg.mine = null;
  if (node.who === "me") speaker("me"); else { speaker("npc"); setPortrait(dlg.npc, node.mood); }
  typeText(node.text);
}
/* a választott válaszunkat a mi figuránk mondja ki, aztán jön a felelet */
function sayMine(label, next) {
  dlg.node = { next }; dlg.mine = true;
  speaker("me");
  typeText(label.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, ""));
}
function finishTyping() {
  clearInterval(dlg.timer); dlg.typing = false;
  $("vnText").textContent = dlg.full;
  const ch = dlg.node.choices;
  if (ch) {
    for (const c of ch) {
      const b = document.createElement("button"); b.type = "button"; b.textContent = c.label;
      b.addEventListener("click", ev => { ev.stopPropagation(); if (c.action) { closeDialog(); runAction(c.action); } else sayMine(c.label, c.next); });
      $("vnChoices").appendChild(b);
    }
  } else $("vnMore").hidden = false;
}
function advance() {
  if (!dlg) return;
  if (dlg.typing) return finishTyping();
  if (dlg.node.choices) return;
  dlg.node.next ? showNode(dlg.node.next) : closeDialog();
}
function closeDialog() { clearInterval(dlg?.timer); dlg = null; dialogOpen = false; $("vn").hidden = true; }
$("vn").addEventListener("click", advance);

function setPortrait(npc, mood) {
  // festett portré: /assets/game/portraits/<id>-<hangulat>.webp → <id>-alap.webp → a pixeles csomag arcképe
  const img = $("vnImg"), box = img.parentElement;
  const hv = `?h=${Math.floor(Date.now() / 3.6e6)}&p=${PORTRAIT_V}`;   // óránként változik: a később elkészülő portré is megjelenik; PORTRAIT_V: új portrénál emeld (a Cloudflare 4 órára a böngészőben tartja a 404-et)
  const tries = [...new Set([`${A}portraits/${npc.id}-${mood || "alap"}.webp${hv}`, `${A}portraits/${npc.id}-alap.webp${hv}`]), `${A}faces/${npc.sprite}.png`];
  let i = 0;
  img.onload = () => { img.hidden = false; box.classList.toggle("pixel", img.src.includes("/faces/")); };
  img.onerror = () => { if (++i < tries.length) img.src = tries[i]; else img.hidden = true; };
  if (img.src.endsWith(tries[0])) return;          // ugyanaz marad: ne villogjon
  img.hidden = true; img.src = tries[0];
}

/* ── Rajzolás ── */
/* ── Kazamata: csak azt látod, amit a karakter is látna (látótávolság + falak takarása) ── */
const SIGHT = 7;
/* Bejárt mezők helyszínenként (bitkészlet), a szerveren is mentve: a térkép és a kazamata emléke frissítés után is megmarad */
const EXPL = new Map();          // pálya → { bits: Uint8Array, dirty, loaded }
function expl(id) {
  let e = EXPL.get(id);
  if (!e) { const m = mapOf(id); if (!m) return null; EXPL.set(id, e = { bits: new Uint8Array(Math.ceil(m.w * m.h / 8)), dirty: false, loaded: false }); }
  return e;
}
const explHas = (id, i) => { const e = EXPL.get(id); return !!e && (e.bits[i >> 3] & (1 << (i & 7))) !== 0; };
function explMark(e, i) { const b = 1 << (i & 7); if (!(e.bits[i >> 3] & b)) { e.bits[i >> 3] |= b; e.dirty = true; } }
const b64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 4096) s += String.fromCharCode.apply(null, u8.subarray(i, i + 4096)); return btoa(s); };
function explMerge(id, str) {
  const e = expl(id); if (!e || !str) return;
  const raw = atob(str); if (raw.length !== e.bits.length) return;
  for (let i = 0; i < raw.length; i++) e.bits[i] |= raw.charCodeAt(i);
}
async function explLoad(id) {
  const e = expl(id); if (!e || e.loaded) return;
  e.loaded = true;
  try { const j = await fetch(`/api/game/explore?map=${encodeURIComponent(id)}`).then(r => r.json()); explMerge(id, j.bits); visKey = ""; } catch { e.loaded = false; }
}
function explSave(keepalive = false) {
  for (const [id, e] of EXPL) if (e.dirty) {
    e.dirty = false;
    fetch("/api/game/explore", { method: "POST", keepalive, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ map: id, bits: b64(e.bits) }) }).catch(() => { e.dirty = true; });
  }
}
setInterval(explSave, 15000);
addEventListener("pagehide", () => explSave(true));
let vis = null, visKey = "";
const opaque = (x, y) => cur.grid?.[y]?.[x] === "#" || x < 0 || y < 0 || x >= cur.w || y >= cur.h;
function lineClear(x0, y0, x1, y1) {           // a két mező között nincs fal (a célmező lehet fal)
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2;
  for (let i = 1; i < n; i++) {
    const x = Math.round(x0 + (x1 - x0) * i / n), y = Math.round(y0 + (y1 - y0) * i / n);
    if ((x !== x1 || y !== y1) && opaque(x, y)) return false;
  }
  return true;
}
function updateVision() {
  if ((cur.kind !== "dungeon" && cur.kind !== "town") || !me) { vis = null; return; }
  const key = `${curId}:${me.x},${me.y}`;
  if (key === visKey) return;
  visKey = key;
  const seen = expl(curId), dungeon = cur.kind === "dungeon", R = dungeon ? SIGHT : 8;
  vis = dungeon ? new Set() : null;           // a városban nincs köd, csak a térképre jegyezzük fel
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    if (dx * dx + dy * dy > R * R + 1) continue;
    const x = me.x + dx, y = me.y + dy;
    if (x < 0 || y < 0 || x >= cur.w || y >= cur.h) continue;
    if (!dungeon || lineClear(me.x, me.y, x, y)) { vis?.add(y * cur.w + x); if (seen) explMark(seen, y * cur.w + x); }
  }
}
/* ── Térkép: csak a bejárt részek (a város és a kazamata szintjei) ── */
let explAllLoaded = false;
async function openMap(sel) {
  if (!explAllLoaded) {
    try {
      const j = await fetch("/api/game/explore/all").then(r => r.json());
      for (const [id, str] of Object.entries(j.maps || {})) { explMerge(id, str); const e = expl(id); if (e) e.loaded = true; }
      explAllLoaded = true;
    } catch {}
  }
  updateVision();
  const any = id => !!EXPL.get(id)?.bits.some(b => b);
  const floors = Object.keys(MAPS).filter(k => k.startsWith("melyseg")).sort((a, b) => parseInt(a.slice(7)) - parseInt(b.slice(7)));
  const ids = ["town", "tanya", ...floors].filter(id => id === "town" || any(id) || id === curId || activeHunts(id).length);
  const id = ids.includes(sel) ? sel : (cur.kind === "dungeon" || cur.kind === "town") ? curId : "town";
  const m = MAPS[id], B = built(m), ps = Math.max(3, Math.floor(2400 / m.w)), k = ps / T;
  const c = document.createElement("canvas"); c.width = m.w * ps; c.height = m.h * ps; c.className = "gmap";
  const g = c.getContext("2d"); g.imageSmoothingEnabled = false;
  g.drawImage(B.cv, 0, 0, c.width, c.height);
  for (const o of B.objects) if (IMG[o.img]) g.drawImage(IMG[o.img], o.s[0], o.s[1], o.s[2], o.s[3], o.x * k, o.y * k, (o.dw || o.s[2]) * k, (o.dh || o.s[3]) * k);
  let open = 0, seenN = 0;
  g.fillStyle = "#0b0710";
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    const i = y * m.w + x, has = explHas(id, i);
    if (m.kind === "dungeon" && m.grid[y][x] !== "#") { open++; if (has) seenN++; }
    if (!has) g.fillRect(x * ps, y * ps, ps, ps);
  }
  const mark = (x, y, txt, size) => { if (!explHas(id, y * m.w + x)) return; g.font = `${size}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(txt, (x + .5) * ps, (y + .5) * ps); };
  if (m.kind === "dungeon") {
    if (m.up) mark(m.up[0], m.up[1], "⬆️", ps * 5);
    if (m.down) mark(m.down[0], m.down[1], "⬇️", ps * 5);
    for (const r of m.rests || []) mark(r.fire[0], r.fire[1], "🔥", ps * 5);
    for (const t of activeHunts(id)) {     // a küldetés célpontja: akkor is látszik, ha még nem jártál arra
      const x = (t.lair.x + .5) * ps, y = (t.lair.y + .5) * ps, gold = t.icon === "👑";
      g.beginPath(); g.arc(x, y, ps * 4.5, 0, Math.PI * 2); g.fillStyle = gold ? "rgba(234,179,8,.35)" : "rgba(220,38,38,.35)"; g.fill(); g.lineWidth = Math.max(2, ps * .6); g.strokeStyle = gold ? "#eab308" : "#ef4444"; g.stroke();
      g.font = `${ps * 6}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t.icon, x, y);
      g.font = `700 ${ps * 3}px system-ui`; g.fillStyle = gold ? "#fef08a" : "#fecaca"; g.textBaseline = "top"; g.fillText(ENEMIES[t.foe].name, x, y + ps * 4.5);
    }
  } else {
    g.font = `600 ${Math.round(ps * 0.9)}px system-ui`; g.textAlign = "center"; g.textBaseline = "bottom";
    for (const hs of m.houses || []) {
      if (!hs.name || !explHas(id, (hs.y + hs.h - 1) * m.w + hs.x + (hs.door || 0))) continue;
      const tx = (hs.x + hs.w / 2) * ps, ty = hs.y * ps, w = g.measureText(hs.name).width + ps * .6;
      g.fillStyle = "rgba(59,36,22,.85)"; g.fillRect(tx - w / 2, ty - ps * 1.1, w, ps * 1.1);
      g.fillStyle = "#fde68a"; g.fillText(hs.name, tx, ty - ps * .1);
    }
  }
  const here = id === curId ? me : null;
  if (here) {
    const x = (here.x + .5) * ps, y = (here.y + .5) * ps, r = Math.max(4, ps * (m.kind === "dungeon" ? 1.6 : .45));
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = "#ef4444"; g.fill(); g.lineWidth = Math.max(2, r / 3); g.strokeStyle = "#fff"; g.stroke();
  }
  const tabs = ids.map(t => `<button type="button" data-map="${t}" class="${t === id ? "on" : ""}">${t === "town" ? "🏘️ Townia" : t === "tanya" ? "🌾 Tanya" : `🕳️ ${parseInt(t.slice(7))}. szint`}</button>`).join("");
  const body = panel("🗺️ Térkép", `<div class="gtabs gmap-tabs">${tabs}</div><div id="gMapWrap"></div>
    <p class="gmuted">${m.kind === "dungeon" ? `Bejárva: ${open ? Math.round(seenN / open * 100) : 0}% · ⬆️ feljáró · ⬇️ lejárat · 🔥 pihenőhely${activeHunts(id).length ? " · 💀 / 👑 a küldetésed célpontja" : ""}` : "Csak azt mutatja, amerre már jártál."}${id === curId ? " · 🔴 itt vagy" : ""}</p>`);
  const wrap = body.querySelector("#gMapWrap");
  wrap.className = "gmap-view"; wrap.appendChild(c);
  wrap.insertAdjacentHTML("beforeend", `<div class="gmap-zoom"><button type="button" data-z="1.4">＋</button><button type="button" data-z="0.7">－</button><button type="button" data-z="0">⟲</button></div>`);
  const huntFocus = !here && activeHunts(id)[0]?.lair;
  mapZoom(wrap, c, here ? [(here.x + .5) / m.w, (here.y + .5) / m.h] : huntFocus ? [(huntFocus.x + .5) / m.w, (huntFocus.y + .5) / m.h] : null);
  body.onclick = e => { const b = e.target.closest("button[data-map]"); if (b) openMap(b.dataset.map); };
}
/* nagyítás (görgő, csípés, gombok) és húzogatás, mint egy képen */
function mapZoom(wrap, c, focus) {
  let k = 1, x = 0, y = 0;
  const W = () => wrap.clientWidth, H = () => wrap.clientHeight;
  const baseW = () => W(), baseH = () => W() * c.height / c.width;     // k = 1: a térkép kitölti a szélességet
  const clamp = () => {
    k = Math.max(1, Math.min(12, k));
    const w = baseW() * k, h = baseH() * k;
    x = w <= W() ? (W() - w) / 2 : Math.min(0, Math.max(W() - w, x));
    y = h <= H() ? (H() - h) / 2 : Math.min(0, Math.max(H() - h, y));
    c.style.width = `${baseW()}px`; c.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
  };
  const zoomAt = (f, px, py) => { const nk = Math.max(1, Math.min(12, k * f)); x = px - (px - x) * nk / k; y = py - (py - y) * nk / k; k = nk; clamp(); };
  if (focus) { k = 3; x = W() / 2 - focus[0] * baseW() * k; y = H() / 2 - focus[1] * baseH() * k; }
  clamp();
  wrap.addEventListener("wheel", e => { e.preventDefault(); const r = wrap.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  const pts = new Map(); let last = null;
  wrap.addEventListener("pointerdown", e => { if (e.target.closest("button")) return; wrap.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); last = null; });
  wrap.addEventListener("pointermove", e => {
    if (!pts.has(e.pointerId)) return;
    const prev = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) { x += e.clientX - prev[0]; y += e.clientY - prev[1]; clamp(); }
    else if (pts.size === 2) {            // két ujj: csípéssel nagyítás
      const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = wrap.getBoundingClientRect();
      if (last) zoomAt(d / last, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top);
      last = d;
    }
  });
  const up = e => { pts.delete(e.pointerId); last = null; };
  wrap.addEventListener("pointerup", up); wrap.addEventListener("pointercancel", up);
  wrap.querySelector(".gmap-zoom").addEventListener("click", e => {
    const z = +e.target.closest("button")?.dataset.z; if (isNaN(z)) return;
    if (!z) { k = 1; x = 0; y = 0; clamp(); } else zoomAt(z, W() / 2, H() / 2);
  });
}
setMapHandler(openMap);
const canSee = (x, y) => !vis || vis.has(Math.round(y) * cur.w + Math.round(x));

function render(now) {
  const W = cv.width, H = cv.height, S = scale;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = cur.kind === "town" ? "#2d5a27" : "#140d0a"; ctx.fillRect(0, 0, W, H);
  if (!me || !mapReady) return;
  const B = built(cur);

  const a = myAnim ? Math.min(1, (now - myAnim.t0) / STEP_MS) : 1;
  const mfx = myAnim ? myAnim.fromX + (me.x - myAnim.fromX) * a : me.x;
  const mfy = myAnim ? myAnim.fromY + (me.y - myAnim.fromY) * a : me.y;
  const mapW = cur.w * T * S, mapH = cur.h * T * S;
  camX = Math.round(Math.max(0, Math.min(mapW - W, (mfx + .5) * T * S - W / 2)));
  camY = Math.round(Math.max(0, Math.min(mapH - H, (mfy + .5) * T * S - H / 2)));
  if (mapW < W) camX = -Math.round((W - mapW) / 2);
  if (mapH < H) camY = -Math.round((H - mapH) / 2);
  {   // 12-07: csak a látható szeletet rajzoljuk (a vadon alapja 3200×2240 px — eddig minden képkockán egészben, felnagyítva)
    const sx = Math.max(0, camX / S), sy = Math.max(0, camY / S), sw = Math.min(B.cv.width - sx, W / S + 1), sh = Math.min(B.cv.height - sy, H / S + 1);
    if (sw > 0 && sh > 0) ctx.drawImage(B.cv, sx, sy, sw, sh, Math.round(sx * S - camX), Math.round(sy * S - camY), sw * S, sh * S);
  }

  if (path.length) {   // célpont jelölése
    const [tx, ty] = path[path.length - 1];
    ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = S;
    ctx.strokeRect(tx * T * S - camX + S, ty * T * S - camY + S, (T - 2) * S, (T - 2) * S);
  }

  // tárgyak és alakok mélység (alsó mező-sor) szerint
  const list = [];
  const vx0 = camX / S - 64, vy0 = camY / S - 64, vx1 = (camX + W) / S + 64, vy1 = (camY + H) / S + 64;
  const dyn = [];
  if (curId === "vadon") for (const sp of cur.spots) if (sp.wild === "farkas" && !wolfGone.has(sp.action.slice(5)))   // 12-07: élő farkasok
    dyn.push({ img: "i:chars/Farkas.png", s: [(sp.x + sp.y) % 2 ? 16 : 0, 0, 16, 16], x: sp.x * T, y: sp.y * T - 1, base: sp.y });
  if (curId.startsWith("home:")) for (const r of gameState()?.home || []) {
    const f = FURNITURE[r.item]; if (!f) continue;
    let img = f.src === "h" ? "TilesetHouse" : "TilesetElement", s = f.s;
    if (f.img) { img = "i:" + f.img; if (!(img in IMG)) { IMG[img] = null; loadImg(img, `${A}${f.img}`); } s = [0, 0, f.draw[0], f.draw[1]]; }
    dyn.push({ img, s, x: r.x * T, y: r.y * T, base: f.walk ? r.y - 0.5 : r.y + f.s[3] / 16 - 1, dw: f.s[2], dh: f.s[3] });
  }
  // a bérföld ágyásai (mindenki a saját vetését látja)
  if (curId === "tanya" && cur.beds) {
    const f = farmState(), live = f && new Date(f.rented_until) > new Date();
    cur.beds.forEach((bd, i) => {
      const X = bd.x * T * S - camX, Y = bd.y * T * S - camY;
      ctx.fillStyle = live && i < f.plots ? "rgba(70,38,18,.55)" : "rgba(70,38,18,.25)";
      ctx.fillRect(X + S, Y + 2 * S, (T - 2) * S, (T - 3) * S);
      const b = live && f.beds.find(x => x.bed === i);
      if (!b) return;
      const prog = 1 - (new Date(b.planted_at).getTime() + b.grow_min * 60e3 - Date.now()) / (b.grow_min * 60e3);
      if (prog >= 1) { const key = tinted("i:items/" + ITEMS[b.crop].icon, ITEMS[b.crop].filter); dyn.push({ img: key, s: [0, 0, 16, 16], x: bd.x * T, y: bd.y * T - 2, base: bd.y }); }
      else dyn.push({ img: "TilesetNature", s: prog < 0.4 ? [208, 176, 16, 16] : prog < 0.75 ? [48, 160, 16, 16] : [128, 176, 16, 16], x: bd.x * T, y: bd.y * T, base: bd.y });
    });

  }
  // a kicsi segéd: a ládától a munkahelyig szaladgál, amíg dolgozik (csak a gazdája látja)
  const kj = (gameState()?.jobs || []).find(j => j.status === "run" && new Date(j.start_at) <= Date.now());
  const ks = kj && WORKSITES[RECIPES[kj.recipe]?.station];
  if (ks && ks.map === curId.split(":")[0] && (ks.map !== "home" || curId === `home:${me.id}`)) {
    const t = now % 8000, [cx, cy] = ks.chest, [wx, wy] = ks.work;
    const lerp = k => [cx + (wx - cx) * k, cy + (wy - cy) * k];
    let pos, dir, moving = false, bubble = null;
    if (t < 1500) { pos = lerp(t / 1500); dir = wx < cx ? "left" : "right"; moving = true; }
    else if (t < 5000) { pos = [wx, wy]; dir = "up"; bubble = t < 3600 ? `${ks.tool} ${kj.done}/${kj.total}` : null; }
    else if (t < 6500) { pos = lerp(1 - (t - 5000) / 1500); dir = wx < cx ? "right" : "left"; moving = true; }
    else { pos = [cx, cy]; dir = "right"; bubble = "📦"; }
    list.push({ base: pos[1] + .01, x: pos[0], y: pos[1], sprite: "Child", dir, name: "🧒 Kicsi segéd", npc: { name: "Kicsi segéd" },
                frame: moving ? Math.floor(now / 140) % 2 : (t >= 1500 && t < 5000 ? Math.floor(now / 250) % 2 : 0), bubble });
  }
  // a víztorony: ha a tiéd elromlott, sötét-rozsdás, megrepedt változat (csak te látod így)
  const tw = curId === "tanya" && farmState(), towerDeco = tw?.tower && tw.tower_broken && cur.deco?.find(d => d.label === "Víztorony");
  if (towerDeco) {
    const key = brokenTower(towerDeco.s);
    if (key) dyn.push({ img: key, s: [0, 0, towerDeco.s[2], towerDeco.s[3]], x: towerDeco.x * T, y: towerDeco.y * T, base: towerDeco.y + towerDeco.h - 1 + .001 });
  }
  // a segéd (pl. Zsófi) a saját boltodban: ott áll a polcok előtt, és mutatja, min dolgozik
  const hp = curId.startsWith("shop:") && gameState()?.helper;
  if (hp && new Date(hp.hired_until) > new Date()) {
    const busy = hp.busy_recipe && ITEMS[hp.busy_recipe];
    list.push({ base: HELPER_POS[1] + .01, x: HELPER_POS[0], y: HELPER_POS[1], sprite: hp.sprite, dir: "down", name: `${hp.name} (segéd)`, npc: { name: hp.name }, frame: busy ? Math.floor(now / 300) % 2 : 0,
                bubble: busy && Math.floor(now / 6000) % 3 === 0 ? `${busy.name} készül…` : null });
  }
  // a titkos szörny: csak a küldetésen lévőnek, a keleti erdő szélén
  if (curId === "town" && gameState()?.quests?.fenevad?.stage === 2) list.push({ base: FENEVAD.y + .01, x: FENEVAD.x, y: FENEVAD.y, sprite: "Fenevad", dir: "down", name: `Holdfény-fenevad (${recommendedLevel("fenevad")}+)`, npc: { name: "Holdfény-fenevad" }, frame: Math.floor(now / 400) % 2 });
  const inView = o => o.x < vx1 && o.x + (o.dw || o.s[2]) > vx0 && o.y < vy1 && o.y + (o.dh || o.s[3]) > vy0;
  for (let r = Math.max(0, Math.floor(vy0 / T)), r1 = Math.floor(vy1 / T); r <= r1; r++) for (const o of B.rows[r] || []) if (inView(o)) list.push({ base: o.base, obj: o });
  for (const o of dyn) if (inView(o)) list.push({ base: o.base, obj: o });
  const walkFrame = Math.floor(now / 110) % 4;
  for (const n of cur.npcs) list.push({ base: n.y + .01, x: n.x, y: n.y, sprite: n.sprite, dir: n.dir, name: n.name, npc: n, frame: 0 });
  for (const o of others.values()) {
    const t = Math.min(1, (now - o.t0) / STEP_MS);
    o.fx = o.from[0] + (o.to[0] - o.from[0]) * t; o.fy = o.from[1] + (o.to[1] - o.from[1]) * t;
    if (cur.kind === "dungeon" && (updateVision(), !canSee(o.x, o.y))) continue;
    list.push({ base: o.fy + .01, x: o.fx, y: o.fy, sprite: o.sprite || lookOf(o.look), dir: o.dir, name: o.name, frame: t < 1 ? walkFrame : 0,
                bubble: o.bubbleUntil > now ? o.bubble : null });
  }
  list.push({ base: mfy + .02, x: mfx, y: mfy, sprite: me.sprite || lookOf(me.look), dir: me.dir, name: me.name, mine: true,
              frame: myAnim ? walkFrame : 0, bubble: myBubble?.until > now ? myBubble.text : null });
  updateVision();
  for (const t of activeHunts(curId)) {
    if (t.markOnly) continue;
    const e = ENEMIES[t.foe], lair = t.lair; if (!canSee(lair.x, lair.y)) continue;
    list.push({ base: lair.y + .01, x: lair.x, y: lair.y, mob: { kind: t.foe }, sprite: e.boss ? null : `${A}mobs/${e.sheet}`, dir: "down", name: `${t.icon} ${e.name} (${t.rec}+)`,
                npc: { name: e.name }, frame: Math.floor(now / 200) % 4 });
  }
  for (const q of mobs) {
    const e = ENEMIES[q.kind]; if (!e || !canSee(q.x, q.y)) continue;
    list.push({ base: q.y + (q.big ? 1 : 0) + .01, x: q.x, y: q.y, mob: q, sprite: e.boss ? null : `${A}mobs/${e.sheet}`, dir: "down", name: `${q.boss ? "👹 " : ""}${e.name} (${q.adapt ? "⚖️ a szintedhez igazodik" : `${q.rec || 1}+`})${q.busy ? " ⚔️" : ""}`,
                npc: { name: e.name }, frame: Math.floor(now / 250) % 4 });
  }
  for (const c of customers) {
    const st = custPos(c, now);
    if (!st) continue;
    list.push({ base: st.y + .01, x: st.x, y: st.y, sprite: c.sprite, dir: st.dir, name: "", cust: true, frame: st.moving ? walkFrame : 0, bubble: st.bubble });
  }
  customers = customers.filter(c => now - c.t0 < c.total);
  if (purse && curId === "town") {          // a Fogadós kiszalad az ajtón
    const t = now - purse.t0;
    if (t > 0 && t < 2600) list.push({ base: purse.y + .01, x: purse.x, y: purse.y + Math.min(1, t / 300) * 0.3, sprite: "Monk", dir: "down", name: "Fogadós", npc: { name: "Fogadós" }, frame: 0,
      bubble: t < 1500 ? "Hé! A borravalód!" : "Viszlát!" });
  }
  if (courier && curId === "town") {   // a futár: előbb vízszintesen, aztán függőlegesen (a célnál vár, amíg átadja)
    const tt = Math.min(1, (now - courier.t0) / (courier.ms * 0.85)), [fx, fy] = courier.from, tx = me.x, ty = me.y;
    const dx = Math.abs(tx - fx), dy = Math.abs(ty - fy), d = (dx + dy) * tt;
    const cx = d <= dx ? fx + Math.sign(tx - fx) * d : tx, cy = d <= dx ? fy : fy + Math.sign(ty - fy) * (d - dx);
    const ax = tt >= 1 ? tx + (tx > 2 ? -1 : 1) : cx;
    list.push({ base: cy + .01, x: ax, y: cy, sprite: "Boy", tint: "hue-rotate(160deg) saturate(1.3)", dir: d <= dx ? (tx > fx ? "right" : "left") : (ty > fy ? "down" : "up"),
      name: "📦 Futár", npc: { name: "Futár" }, frame: tt < 1 ? walkFrame : 0, bubble: tt >= 1 ? "Csomagod jött!" : "📦" });
  }
  const hz = heraldS && heraldPos(now);   // 12-06: Panni, a céh hírvivője — új kérésnél végigszalad a városon és Gyuri tanyáján
  if (hz && hz.map === curId && (cur.kind !== "dungeon")) list.push({ base: hz.y + .01, x: hz.x, y: hz.y, sprite: "Child", tint: "hue-rotate(290deg) saturate(1.5)", dir: hz.dir,
    name: "📣 Panni, a céh hírvivője", npc: { name: "Panni" }, frame: walkFrame, bubble: Math.floor(now / 3000) % 3 < 2 ? "Új kérés érkezett a céhhez!" : heraldS.short });
  else if (heraldS && !hz) heraldS = null;
  list.sort((p, q) => p.base - q.base);

  const tags = [];
  for (const c of list) {
    if (c.obj) {
      const o = c.obj;
      if (!IMG[o.img]) continue;
      ctx.drawImage(IMG[o.img], o.s[0], o.s[1], o.s[2], o.s[3], Math.round(o.x * S - camX), Math.round(o.y * S - camY), (o.dw || o.s[2]) * S, (o.dh || o.s[3]) * S);
      if (o.label) tags.push({ house: true, text: o.label === "Víztorony" && towerDeco ? "🔧 Víztorony — elromlott!" : o.label, cx: (o.x + o.lw * T / 2) * S - camX, y: o.y * S - camY });
      continue;
    }
    const X = Math.round(c.x * T * S - camX), Y = Math.round(c.y * T * S - camY);
    const big = c.mob?.big, en = c.mob && ENEMIES[c.mob.kind];
    const tint = en?.tint || c.tint || null;   // 12-06: előre megfestve (tintedImg), nem ctx.filter-rel
    if (c.mob && en.boss) {        // főellenség: nagyobb, animált csík (12-06: a 2×2 mezős főellenség 3 mező magas)
      const bo = en.boss, key = "u:boss:" + bo.file;
      if (!(key in IMG)) { IMG[key] = null; loadImg(key, `${A}mobs/${bo.file}`); }
      const bim = tintedImg(IMG[key], key, tint);
      if (bim) big ? ctx.drawImage(bim, (Math.floor(now / 160) % bo.frames) * bo.size, 0, bo.size, bo.size, X - 8 * S, Y - 16 * S, 48 * S, 48 * S)
                   : ctx.drawImage(bim, (Math.floor(now / 160) % bo.frames) * bo.size, 0, bo.size, bo.size, X - 8 * S, Y - 16 * S, 32 * S, 32 * S);
    } else if (big) drawChar(ctx, X, Y, 2 * S, c.sprite, c.dir, c.frame, tint);   // nagyított sima figura, 2×2 mezőn
    else drawChar(ctx, X, Y, S, c.sprite, c.dir, c.frame, tint);
    tags.push({ c, cx: X + (big ? T * S : T * S / 2), y: big ? Y - 16 * S : Y });
  }
  if (cur.kind === "dungeon" && vis) {   // köd: amit még nem láttál, fekete; amit már igen, de most nem, sötét
    const TS = T * S;
    const x0 = Math.max(0, Math.floor(camX / TS)), y0 = Math.max(0, Math.floor(camY / TS));
    const x1 = Math.min(cur.w - 1, Math.ceil((camX + W) / TS)), y1 = Math.min(cur.h - 1, Math.ceil((camY + H) / TS));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * cur.w + x;
      if (vis.has(i)) continue;
      ctx.fillStyle = explHas(curId, i) ? "rgba(5,3,8,.72)" : "#050308";
      ctx.fillRect(Math.floor(x * TS - camX), Math.floor(y * TS - camY), Math.ceil(TS) + 1, Math.ceil(TS) + 1);
    }
  }
  if (cur.kind === "dungeon") {   // fáklyafény: a játékos körül világos, távolabb sötét
    const px = (mfx + .5) * T * S - camX, py = (mfy + .5) * T * S - camY, R = Math.min(W, H) * 0.55;
    const gr = ctx.createRadialGradient(px, py, R * 0.25, px, py, R);
    gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(5,3,8,.82)");
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  }
  if (towerDeco) {   // csöpög a víz a megrepedt tartályból
    const bx = (towerDeco.x + 1.5) * T * S - camX, by = (towerDeco.y + 2.2) * T * S - camY;
    ctx.fillStyle = "rgba(96,165,250,.85)";
    for (let i = 0; i < 3; i++) { const t = ((now / 900) + i / 3) % 1; ctx.beginPath(); ctx.arc(bx + (i - 1) * 5 * S, by + t * 2.2 * T * S, 1.3 * S, 0, 7); ctx.fill(); }
  }
  // feliratok mindig felül
  const fs = Math.round(5 * S);
  ctx.font = `600 ${fs}px system-ui, sans-serif`; ctx.textAlign = "center";
  for (const sp of cur.spots || []) {
    if (sp.view) {   // 12-07: kilátópont — lüktető lila aura, fölötte „Kilátó”; ha már megszerezted, eltűnik
      if (viewDone(sp.view)) continue;
      if (cur.kind === "dungeon" && vis && !explHas(curId, sp.y * cur.w + sp.x)) continue;   // a kazamatában csak a már bejárt részen látszik
      const cx = (sp.x + .5) * T * S - camX, cy = (sp.y + .6) * T * S - camY, pulse = 0.5 + 0.5 * Math.sin(now / 420), R = (10 + 3 * pulse) * S;
      const gr = ctx.createRadialGradient(cx, cy, 1, cx, cy, R);
      gr.addColorStop(0, `rgba(216,180,254,${0.85 - 0.25 * pulse})`); gr.addColorStop(0.45, `rgba(168,85,247,${0.55 - 0.15 * pulse})`); gr.addColorStop(1, "rgba(126,34,206,0)");
      ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(cx, cy, R, R * 0.75, 0, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 4; i++) { const a = now / 700 + i * Math.PI / 2, rr = R * 0.7; ctx.fillStyle = "rgba(243,232,255,.9)"; ctx.fillRect(cx + Math.cos(a) * rr - S / 2, cy + Math.sin(a) * rr * 0.75 - S * 2 - ((now / 30 + i * 9) % (6 * S)), S, S); }
      const ty = sp.y * T * S - camY - 4 * S + Math.sin(now / 300) * S;
      ctx.font = `700 ${fs}px system-ui, sans-serif`; ctx.lineWidth = Math.max(2, S); ctx.strokeStyle = "rgba(59,7,100,.9)"; ctx.strokeText("Kilátó", cx, ty); ctx.fillStyle = "#f3e8ff"; ctx.fillText("Kilátó", cx, ty);
      ctx.font = `600 ${fs}px system-ui, sans-serif`;
      continue;
    }
    if (!sp.label) continue;
    if (cur.kind === "dungeon" && vis && !explHas(curId, sp.y * cur.w + sp.x)) continue;
    const cx = (sp.x + .5) * T * S - camX, y = sp.y * T * S - camY + Math.sin(now / 300) * S;
    const w = ctx.measureText(sp.label).width + fs;
    ctx.fillStyle = "rgba(124,58,237,.85)"; rrect(cx - w / 2, y - fs * .2, w, fs * 1.4);
    ctx.fillStyle = "#fff"; ctx.fillText(sp.label, cx, y + fs * .9);
    if (!sp.board) ctx.strokeStyle = "rgba(250,204,21,.7)", ctx.lineWidth = S, ctx.strokeRect(sp.x * T * S - camX + S, sp.y * T * S - camY + fs * 1.4, (T - 2) * S, (T - 2) * S - fs * 1.4);
  }
  if (purse && curId === "town") {          // az erszény ívben repül felénk
    const t = now - purse.t0 - 500, D = 900;
    if (t > 0 && t < D) {
      const k = t / D, sx = (purse.x + .5) * T * S - camX, sy = (purse.y + .3) * T * S - camY;
      const ex = (mfx + .5) * T * S - camX, ey = (mfy + .4) * T * S - camY;
      const x = sx + (ex - sx) * k, y = sy + (ey - sy) * k - Math.sin(Math.PI * k) * 40 * S;
      if (!IMG.purse) loadImg("purse", `${A}items/purse.png`);
      if (IMG.purse) ctx.drawImage(IMG.purse, x - 8 * S, y - 8 * S, 16 * S, 16 * S);
    } else if (t >= D && !purse.shown) { purse.shown = true; toast(`💰 A Fogadós utánad dobta az erszényt: +${purse.amount} bronz!`); loadState(); }
    if (t > 2200) purse = null;
  }
  if (placing) { ctx.fillStyle = "rgba(0,0,0,.6)"; const msg = "🛋️ Koppints a padlóra, ahová a bútor kerüljön"; const w = ctx.measureText(msg).width + fs * 2; rrect(W / 2 - w / 2, fs * 8, w, fs * 2); ctx.fillStyle = "#fde68a"; ctx.fillText(msg, W / 2, fs * 9.4); }
  for (const t of tags) {
    if (t.house) {
      const w = ctx.measureText(t.text).width + fs;
      ctx.fillStyle = "rgba(59,36,22,.85)"; rrect(t.cx - w / 2, t.y - fs * 1.5, w, fs * 1.35);
      ctx.fillStyle = "#fde68a"; ctx.fillText(t.text, t.cx, t.y - fs * .45);
      continue;
    }
    const c = t.c;
    if (c.cust) { if (c.bubble) drawBubble(t.cx, t.y - fs * .5, c.bubble, fs); continue; }
    const label = c.npc ? `💬 ${c.name}` : c.name;
    const tw = ctx.measureText(label).width + fs;
    ctx.fillStyle = c.mine ? "rgba(124,58,237,.85)" : c.npc ? "rgba(180,83,9,.85)" : "rgba(0,0,0,.55)";
    rrect(t.cx - tw / 2, t.y - fs * 1.6, tw, fs * 1.4);
    ctx.fillStyle = "#fff"; ctx.fillText(label, t.cx, t.y - fs * .5);
    if (c.bubble) drawBubble(t.cx, t.y - fs * 2, c.bubble, fs);
  }
}
/* az elromlott víztorony képe: elszürkült, rozsdás, repedésekkel (egyszer festjük meg) */
function brokenTower(s) {
  const key = `broken:${s.join(",")}`;
  if (IMG[key]) return key;
  if (!IMG.TilesetHouse) return null;
  const c = document.createElement("canvas"); c.width = s[2]; c.height = s[3];
  const g = c.getContext("2d"); g.imageSmoothingEnabled = false;
  g.filter = "grayscale(.55) sepia(.7) brightness(.62) contrast(1.1)";
  g.drawImage(IMG.TilesetHouse, s[0], s[1], s[2], s[3], 0, 0, s[2], s[3]);
  g.filter = "none";
  g.strokeStyle = "#1c1917"; g.lineWidth = 1;
  for (const [x0, y0, pts] of [[14, 8, [[17, 14], [15, 19], [19, 26]]], [32, 12, [[30, 18], [33, 23]]], [22, 30, [[25, 34], [23, 39], [27, 44]]]]) {
    g.beginPath(); g.moveTo(x0, y0); for (const [x, y] of pts) g.lineTo(x, y); g.stroke();
  }
  g.fillStyle = "rgba(120,53,15,.55)"; g.fillRect(9, 36, 30, 3);   // rozsdacsík
  IMG[key] = c; return key;
}
/* lekerekített címke-háttér (12-05: a nevek mögötti dobozok ne legyenek szögletesek) */
function rrect(x, y, w, h, r = h * 0.45) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); }
  ctx.fill();
}
function drawBubble(cx, bottom, text, fs) {
  const maxW = fs * 18, words = text.split(" "), lines = [];
  let line = "";
  for (const w of words) { const t = line ? line + " " + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  lines.push(line);
  const lh = fs * 1.25, w = Math.min(maxW, Math.max(...lines.map(l => ctx.measureText(l).width))) + fs, h = lines.length * lh + fs * .6;
  const x = cx - w / 2, y = bottom - h - fs * .4;
  ctx.fillStyle = "rgba(255,255,255,.95)"; ctx.fillRect(x, y, w, h);
  ctx.beginPath(); ctx.moveTo(cx - fs * .4, y + h); ctx.lineTo(cx, y + h + fs * .4); ctx.lineTo(cx + fs * .4, y + h); ctx.fill();
  ctx.fillStyle = "#111"; lines.forEach((l, i) => ctx.fillText(l, cx, y + fs * .3 + lh * (i + .8)));
}

/* Vevő a saját boltban: be az ajtón, a pult elé, jelzés (💰 / 😞 / 💸), ki */
const CUST_PATH = [[6, 8], [6, 6], [5, 5]];
function spawnCustomer(e) {
  if (customers.length > 4) return;
  const bubble = e.kind === "vett" ? "💰 Megveszem!" : e.kind === "draga" ? "💸 Ez drága…" : "😞 Nincs, amit keresek";
  customers.push({ sprite: e.who || "Villager", bubble, t0: performance.now() + customers.length * 900, total: 1600 + 1800 + 1600 + customers.length * 900 });
}
function custPos(c, now) {
  const t = now - c.t0; if (t < 0) return null;
  const seg = (a, b, k) => ({ x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k });
  const walk = (pts, k) => { const n = pts.length - 1, i = Math.min(n - 1, Math.floor(k * n)), kk = k * n - i; return seg(pts[i], pts[i + 1], Math.min(1, kk)); };
  if (t < 1600) { const p = walk(CUST_PATH, t / 1600); return { ...p, dir: "up", moving: true }; }
  if (t < 3400) return { x: 5, y: 5, dir: "up", bubble: c.bubble };
  if (t < 5000) { const p = walk([...CUST_PATH].reverse(), (t - 3400) / 1600); return { ...p, dir: "down", moving: true }; }
  return null;
}

function loop(now) { update(now); render(now); requestAnimationFrame(loop); }

/* ── Indulás: belépés ellenőrzése ── */
fetch("/api/user/me", { credentials: "same-origin" }).then(r => {
  if (r.status === 401) {
    status(""); $("gStatus").hidden = false;
    $("gStatus").innerHTML = 'A városba belépve lehet bemenni.<br><a style="color:#c4b5fd" href="/login.html?redirect=/jatek.html">Belépés</a>';
    return;
  }
  connect();
}).catch(() => status("Nem sikerült kapcsolódni."));
requestAnimationFrame(loop);
