/* ── A Mélykazamata: 8 szintes, generált kazamata (a szerver és a böngésző ugyanazt állítja elő) ──
   12-05, 2. változat: óriási szintek, sok terem és 1 mező széles, kanyargós folyosók (a folyosón álló szörny elállja az utat,
   csak legyőzve lehet továbbmenni). Nagyobb főellenség-terem: a lefelé vezető lépcső egy kis fülkében van, amit a főellenség
   őriz. Eldugott pihenőhelyek (zsákutca végén): tűzrakóhely (főzés) és alkimista asztal (bájitalfőzés), pihenés.
   Méretezés: egy irányba a pálya széléig, harcokkal együtt legalább ~20 perc. */

export const DEPTH = 8;
const W = 210, H = 150;

function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }

const POOLS = [
  null,
  [["slime", "slime"], ["gomba", "slime"], ["denever", "denever"], ["slime", "gomba", "slime"], ["gomba"]],
  [["kigyo", "denever"], ["gomba", "gomba"], ["lang"], ["denever", "kigyo"], ["slime", "slime", "slime"]],
  [["lang", "lang"], ["kisertet"], ["kigyo", "kigyo"], ["lang", "denever", "denever"]],
  [["csontvaz", "kisertet"], ["kisertet", "kisertet"], ["csontvaz"], ["lang", "csontvaz"]],
  [["csontvaz", "csontvaz"], ["kuklopsz"], ["kisertet", "csontvaz", "lang"]],
  [["kuklopsz", "csontvaz"], ["kisertet", "kisertet", "lang"], ["kuklopsz"]],
  [["kuklopsz", "kuklopsz"], ["csontvaz", "csontvaz", "kisertet"], ["kuklopsz", "lang", "lang"]],
  [["kuklopsz", "kuklopsz", "kisertet"], ["csontvaz", "csontvaz", "csontvaz"], ["kuklopsz", "kisertet", "kisertet"]],
];
/* 12-06: minden szinten főellenség (2×2 mezős), a terme közepe felé, a lépcső-fülke előtt; 4 mezőről támad, és elállja a lefelé vezető lépcsőt (battle.js bossGate) */
const BOSSES = { 1: ["gombakiraly", "gomba", "slime"], 2: ["oriasslime", "slime", "slime"], 3: ["langur", "lang", "kisertet"], 4: ["oriasbeka", "kigyo"],
  5: ["csonthadur", "csontvaz", "kisertet"], 6: ["tengu", "denever", "denever"], 7: ["demonkuklopsz", "kuklopsz", "kisertet"], 8: ["oriasszellem", "kisertet", "kisertet"] };
/* 12-06: a szintek ereje. A 2. szintre átlagosan 10. szint körül érnek le a kalandozók (harcnapló), addigra a régi szörnyek
   alig sebeztek (harconként 3–15 életerő). Mostantól: rec = ajánlott szint, hp/atk = szorzó a régi értékekre; a jutalom is nagyobb. */
/* 12-06 (c): újratervezve — a 3. szint 20. szinten túl könnyű volt (2–3 kör, ~18% életerő harconként egy 4 fős csapatnak).
   Ajánlott szint és szorzók szintenként; a sima szörnyek is erősödnek, ha az ajánlottnál magasabb szintű vagy (battle.js levelScale).
   Mérve (szimuláció): az ajánlott szintű, a szintjéhez illő felszerelésű egyedüli harcos/vadász ~10–15 szörnyenként szorul italra. */
export const FLOOR_REC = { 2: 9, 3: 13, 4: 16, 5: 19, 6: 22, 7: 25, 8: 28 };
const FLOOR_F = { 2: [1.4, 1.4, 1.5], 3: [2.2, 1.1, 2.0], 4: [2.8, 1.55, 2.5], 5: [3.0, 1.7, 3.0], 6: [3.4, 2.1, 3.6], 7: [3.6, 2.6, 4.2], 8: [3.6, 3.0, 5.0] };
export const floorPower = n => n <= 1 ? { rec: 0, hpF: 0.7, atkF: 0.85, rewardF: 1 } :   // 12-06: az 1. szint szelídebb (egy 1. szintű mágus 3 slime ellen sorra kikapott)
   { rec: FLOOR_REC[n] || 10, hpF: FLOOR_F[n][0], atkF: FLOOR_F[n][1], rewardF: FLOOR_F[n][2] };
export const NODES = {
  o: { name: "Vasérc-ér",    item: "vaserc", skill: "smith" },
  r: { name: "Rézérc-ér",    item: "rezerc", skill: "smith" },
  s: { name: "Széntelep",    item: "szen", skill: "smith" },
  g: { name: "Gombatelep",   item: "gomba", skill: "cook" },
  c: { name: "Csalán",       item: "csalan", skill: "alch" },
  v: { name: "Levendula",    item: "levendula", skill: "alch" },
  f: { name: "Fagyökér",     item: "fa", skill: "wood" },
  k: { name: "Kristálycsokor", item: "ametiszt", skill: "alch", rare: true },
  // 12-06: a felszereléshez — nemesfémek és drágakövek a mélyebb szinteken
  e: { name: "Ezüstér",      item: "ezusterc", skill: "jewel" },
  a: { name: "Aranyér",      item: "aranyrog", skill: "jewel" },
  m: { name: "Mithrilér",    item: "mithrilerc", skill: "smith" },
  z: { name: "Zöld kristály", item: "smaragd", skill: "jewel", rare: true },
  y: { name: "Napkő",        item: "topaz", skill: "jewel", rare: true },
  L: { name: "Régi láda",    chest: true },   // 12-07: kincsesláda — hozzávalók, pénz, kis eséllyel jobb recept (8 óránként tölt újra)
};
const NODE_POOL = n => ["o", "o", "s", "g", "g", "c", "f", ...(n >= 2 ? ["r", "v", "e", "k"] : [])   /* 12-06: ametiszt már a 2. szinttől */, ...(n >= 3 ? ["z"] : []), ...(n >= 4 ? ["r", "s", "k", "a", "e"] : []),
  ...(n >= 5 ? ["y", "a"] : []), ...(n >= 6 ? ["k", "o", "m", "m"] : [])];

export function genFloor(n) {
  const r = rng(7919 * n + 4321);
  const ri = (a, b) => a + Math.floor(r() * (b - a + 1));
  const grid = Array.from({ length: H }, () => Array(W).fill("#"));
  const rooms = [];
  const fits = (x, y, w, h, pad = 3) => x > 1 && y > 1 && x + w < W - 2 && y + h < H - 2 && !rooms.some(o => x < o.x + o.w + pad && x + w + pad > o.x && y < o.y + o.h + pad && y + h + pad > o.y);
  // a bejárat-terem bal oldalon, a főellenség-terem a túlsó végén, nagyobb
  const entry = { x: 3, y: ri(H / 2 - 8, H / 2 + 2), w: 8, h: 7, kind: "entry" }; rooms.push(entry);
  const boss = { x: W - 24, y: ri(10, H - 30), w: 19, h: 15, kind: "boss" }; rooms.push(boss);
  for (let tries = 0; rooms.length < 150 && tries < 12000; tries++) {
    const w = ri(5, 11), h = ri(4, 8), x = ri(2, W - w - 3), y = ri(2, H - h - 3);
    if (fits(x, y, w, h)) rooms.push({ x, y, w, h, kind: "room" });
  }
  for (const o of rooms) { o.cx = o.x + (o.w >> 1); o.cy = o.y + (o.h >> 1); for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) grid[y][x] = "."; }
  // összekötés: minimális feszítőfa (közelségi gráf) + néhány kör, 1 mező széles, kanyargós folyosókkal
  const edges = [], inTree = new Set([0]), dist = (a, b) => Math.abs(a.cx - b.cx) + Math.abs(a.cy - b.cy);
  while (inTree.size < rooms.length) {
    let best = null;
    for (const i of inTree) for (let j = 0; j < rooms.length; j++) if (!inTree.has(j)) { const d = dist(rooms[i], rooms[j]); if (!best || d < best[2]) best = [i, j, d]; }
    edges.push(best); inTree.add(best[1]);
  }
  for (let k = 0; k < 10; k++) { const a = ri(0, rooms.length - 1), b = ri(0, rooms.length - 1); if (a !== b && dist(rooms[a], rooms[b]) < 40) edges.push([a, b, 0]); }
  const corridors = [];
  const door = (o, tx, ty) => {   // a terem szélén egy pont a cél felé
    const x = Math.max(o.x, Math.min(o.x + o.w - 1, tx)), y = Math.max(o.y, Math.min(o.y + o.h - 1, ty));
    return [x, y];
  };
  for (const [i, j] of edges) {
    const a = rooms[i], b = rooms[j];
    let [x, y] = door(a, b.cx, b.cy); const [tx, ty] = door(b, a.cx, a.cy);
    const cells = [];
    const horizFirst = r() < 0.5;
    const carve = (cx, cy) => { if (cx > 0 && cy > 0 && cx < W - 1 && cy < H - 1 && grid[cy][cx] === "#") grid[cy][cx] = ","; };
    const go = (dx, dy) => {   // 3 mező széles folyosó (a szörnyek 2 mezőről észrevesznek, így sem lehet mellettük elosonni)
      x += dx; y += dy;
      if (grid[y][x] === "#") cells.push([x, y]);
      carve(x, y); if (dx) { carve(x, y - 1); carve(x, y + 1); } else { carve(x - 1, y); carve(x + 1, y); }
    };
    const mid = horizFirst ? ri(Math.min(x, tx), Math.max(x, tx)) : ri(Math.min(y, ty), Math.max(y, ty));   // egy plusz kanyar
    if (horizFirst) { while (x !== mid) go(Math.sign(mid - x), 0); while (y !== ty) go(0, Math.sign(ty - y)); while (x !== tx) go(Math.sign(tx - x), 0); }
    else { while (y !== mid) go(0, Math.sign(mid - y)); while (x !== tx) go(Math.sign(tx - x), 0); while (y !== ty) go(0, Math.sign(ty - y)); }
    if (cells.length) corridors.push(cells);
  }
  // a lépcső-fülke a főellenség-terem jobb falában, 1 mező széles bejárattal
  const alcove = [boss.x + boss.w, boss.cy];
  grid[alcove[1]][alcove[0]] = ","; grid[alcove[1]][alcove[0] + 1] = ".";
  const up = [entry.x + 1, entry.y + 1], down = [alcove[0] + 1, alcove[1]];
  for (const [dx, dy] of [[0, -1], [0, 1], [1, 0], [1, -1], [1, 1]]) grid[down[1] + dy][down[0] + dx] = "#";   // a fülke csak a főellenségen át érhető el
  grid[up[1]][up[0]] = "U"; grid[down[1]][down[0]] = "D";

  // eldugott pihenőhelyek: kis termek egy hosszú zsákutca végén
  const rests = [];
  for (let t = 0; t < 900 && rests.length < 5; t++) {
    const x = ri(4, W - 10), y = ri(4, H - 9);
    if (!fits(x, y, 5, 4, 4)) continue;
    // a legközelebbi folyosó- vagy termezőhöz vezető ösvény (legalább 6 hosszú)
    let best = null;
    for (let yy = 1; yy < H - 1; yy++) for (let xx = 1; xx < W - 1; xx++) if (grid[yy][xx] === "," ) { const d = Math.abs(xx - (x + 2)) + Math.abs(yy - (y + 2)); if (d >= 6 && d < 18 && (!best || d < best[2])) best = [xx, yy, d]; }
    if (!best) continue;
    const room = { x, y, w: 5, h: 4, kind: "rest" }; rooms.push(room);
    for (let yy = y; yy < y + 4; yy++) for (let xx = x; xx < x + 5; xx++) grid[yy][xx] = ".";
    let px = x + 2, py = y + 2;
    while (px !== best[0]) { px += Math.sign(best[0] - px); if (grid[py][px] === "#") grid[py][px] = ","; }
    while (py !== best[1]) { py += Math.sign(best[1] - py); if (grid[py][px] === "#") grid[py][px] = ","; }
    rests.push({ x: x + 1, y: y + 1, fire: [x + 1, y + 1], alch: [x + 3, y + 1] });
  }

  const occupied = new Set([`${up}`, `${down}`]);
  const free = (x, y) => (grid[y]?.[x] === "." || grid[y]?.[x] === ",") && !occupied.has(`${x},${y}`);
  const mobs = [], pool = POOLS[n], scale = 1 + 0.22 * (n - 1), fp = floorPower(n);
  const pw = n <= 1 ? { hpF: fp.hpF, atkF: fp.atkF } : { rec: fp.rec, hpF: fp.hpF, atkF: fp.atkF, rewardF: fp.rewardF };
  // folyosó-őrök: minden legalább 5 hosszú folyosó közepén áll egy csapat — elállja az utat
  for (const cells of corridors) {
    if (cells.length < 5) continue;
    const [x, y] = cells[cells.length >> 1];
    if (!free(x, y)) continue;
    const pack = pool[ri(0, pool.length - 1)];
    mobs.push({ id: `m${n}_${mobs.length}`, kind: pack[0], x, y, pack, scale, block: true, respawn: 600, ...pw });
    occupied.add(`${x},${y}`);
  }
  // termekben is akad szörny (ezeket ki lehet kerülni)
  for (const o of rooms) if (o.kind === "room" && r() < 0.45) {
    for (let t = 0; t < 15; t++) {
      const x = ri(o.x + 1, o.x + o.w - 2), y = ri(o.y + 1, o.y + o.h - 2);
      if (!free(x, y)) continue;
      const pack = pool[ri(0, pool.length - 1)];
      mobs.push({ id: `m${n}_${mobs.length}`, kind: pack[0], x, y, pack, scale, respawn: 300, ...pw }); occupied.add(`${x},${y}`); break;
    }
  }
  // a lépcső-fülke előtt a főellenség áll (2×2 mező: x..x+1, y..y+1), 4 mezőről támad, a lépcsőt elállja
  const bossPack = BOSSES[n], bx = boss.x + boss.w - 5, by = boss.cy - 1;   // 12-06 (b): 3 mezővel beljebb (a lépcsőnél felbukkanót ne támadja rögtön)
  mobs.push({ id: `m${n}_boss`, kind: bossPack[0], x: bx, y: by, pack: bossPack, boss: true, big: true, block: true, respawn: 900, scale: 1, escortScale: scale,   // a kísérők a szint erején
              room: { x: boss.x, y: boss.y, w: boss.w, h: boss.h }, ...pw, ...(n > 1 ? { rec: fp.rec + 2 } : {}) });
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) occupied.add(`${bx + dx},${by + dy}`);
  // gyűjtőhelyek: falhoz simuló teremmezőkön
  const nodes = [], np = NODE_POOL(n);
  for (let t = 0; t < 16000 && nodes.length < 130 + n * 6; t++) {
    const x = ri(1, W - 2), y = ri(1, H - 2);
    if (grid[y][x] !== "." || occupied.has(`${x},${y}`)) continue;
    const walls = (grid[y - 1][x] === "#") + (grid[y + 1][x] === "#") + (grid[y][x - 1] === "#") + (grid[y][x + 1] === "#");
    if (walls !== 1) continue;
    nodes.push({ x, y, type: np[ri(0, np.length - 1)] }); occupied.add(`${x},${y}`);
  }
  for (const rs of rests) { occupied.add(`${rs.fire}`); occupied.add(`${rs.alch}`); }
  /* búvóhelyek (12-05) a Rejtélyes kalandor vadászataihoz: zsákutca-termek (egy folyosó vezet beléjük), amelyek nincsenek
     a bejárat → lejárat úton; a bejárattól távolodva sorban (a későbbi küldetés mélyebben). A generálás többi részét nem változtatja. */
  const adj = rooms.map(() => []);
  for (const [i, j] of edges) { adj[i].push(j); adj[j].push(i); }
  const hops = new Map([[0, 0]]), par = new Map([[0, null]]), qq = [0];
  while (qq.length) { const i = qq.shift(); for (const j of adj[i]) if (!hops.has(j)) { hops.set(j, hops.get(i) + 1); par.set(j, i); qq.push(j); } }
  const onPath = new Set(); for (let i = 1; i != null; i = par.get(i)) onPath.add(i);   // rooms[1] = a főellenség terme
  const leaves = rooms.map((o, i) => i).filter(i => rooms[i].kind === "room" && adj[i].length === 1 && !onPath.has(i) && !onPath.has(adj[i][0]) && hops.has(i))
    .sort((a, b) => hops.get(a) - hops.get(b) || a - b);
  const lairs = [];
  for (const k of [0.15, 0.3, 0.45, 0.6, 0.75, 0.9]) {
    const i = leaves[Math.min(leaves.length - 1, Math.floor(leaves.length * k))]; if (i == null || lairs.some(l => l.room === i)) continue;
    const o = rooms[i];
    let spot = null;
    for (let d = 0; d < 6 && !spot; d++) for (let yy = o.cy - d; yy <= o.cy + d && !spot; yy++) for (let xx = o.cx - d; xx <= o.cx + d && !spot; xx++)
      if (grid[yy]?.[xx] === "." && !occupied.has(`${xx},${yy}`)) spot = [xx, yy];
    if (!spot) continue;
    occupied.add(`${spot}`);
    lairs.push({ room: i, x: spot[0], y: spot[1], hops: hops.get(i) });
  }
  /* 12-07: kincsesládák — külön véletlenszám-sorral, hogy a szint többi része ne változzon; falhoz simulva, termekben */
  const r2 = rng(104729 * n + 77), ri2 = (a, b) => a + Math.floor(r2() * (b - a + 1));
  const want = 3 + Math.floor(n / 2);
  for (let t = 0, k = 0; t < 4000 && k < want; t++) {
    const o = rooms[ri2(2, rooms.length - 1)]; if (!o || o.kind !== "room") continue;
    const x = ri2(o.x, o.x + o.w - 1), y = ri2(o.y, o.y + o.h - 1);
    if (grid[y]?.[x] !== "." || occupied.has(`${x},${y}`)) continue;
    const walls = (grid[y - 1][x] === "#") + (grid[y + 1][x] === "#") + (grid[y][x - 1] === "#") + (grid[y][x + 1] === "#");
    if (walls !== 1) continue;
    nodes.push({ x, y, type: "L" }); occupied.add(`${x},${y}`); k++;
  }
  return { n, w: W, h: H, grid, up, down, mobs, nodes, rooms, rests, lairs };
}

/* térkép-objektum a városi rendszerhez (blocked/portal/spawn), és a szörnylista */
export function buildDepth(entrance) {
  const maps = {}, mobs = {};
  const floors = Array.from({ length: DEPTH }, (_, i) => genFloor(i + 1));
  floors.forEach((f, i) => {
    const id = `melyseg${f.n}`;
    const nodeAt = new Map(f.nodes.map(q => [`${q.x},${q.y}`, q]));
    const restAt = new Set(f.rests.flatMap(q => [`${q.fire}`, `${q.alch}`]));
    const prev = floors[i - 1], next = floors[i + 1];
    maps[id] = {
      id, kind: "dungeon", name: `Mélykazamata – ${f.n}. szint`, depth: f.n, w: f.w, h: f.h, grid: f.grid, npcs: [], nodes: f.nodes, rests: f.rests, lairs: f.lairs,
      spots: f.rests.flatMap(q => [{ x: q.fire[0], y: q.fire[1], action: "rest:fire", label: "🔥 Tábortűz" }, { x: q.alch[0], y: q.alch[1], action: "rest:alch", label: "⚗️ Alkimista asztal" }]),
      spawn: [f.up[0] + 1, f.up[1]],
      up: f.up, down: next ? f.down : null,   // a térképhez
      blocked: (x, y) => x < 0 || y < 0 || x >= f.w || y >= f.h || f.grid[y][x] === "#" || nodeAt.has(`${x},${y}`) || restAt.has(`${x},${y}`),
      node: (x, y) => nodeAt.get(`${x},${y}`) || null,
      nearRest: (x, y) => f.rests.some(q => Math.abs(q.fire[0] - x) + Math.abs(q.fire[1] - y) <= 2 || Math.abs(q.alch[0] - x) + Math.abs(q.alch[1] - y) <= 2),
      portal: (x, y) => {
        if (x === f.up[0] && y === f.up[1]) return prev ? { map: `melyseg${prev.n}`, x: prev.down[0] - 1, y: prev.down[1], dir: "left" } : { ...entrance };
        if (x === f.down[0] && y === f.down[1] && next) return { map: `melyseg${next.n}`, x: next.up[0] + 1, y: next.up[1], dir: "right" };
        return null;
      },
    };
    mobs[id] = f.mobs;
  });
  return { maps, mobs, first: floors[0] };
}

/* ── 12-07: kis barlang a Nyugati vadon közepén — gyors harc és gyűjtés; a szörnyek a harcoló szintjéhez igazodnak (adapt) ──
   Kanyargó járatok (véletlen sétákkal kivájva), a bejárat a bal szélen. Speciális húsok: kígyó → gyíkhús, denevér → denevércomb. */
export function buildCave(exitTo) {
  const CW = 64, CH = 44, r = rng(31337), ri = (a, b) => a + Math.floor(r() * (b - a + 1));
  const grid = Array.from({ length: CH }, () => Array(CW).fill("#"));
  const carve = (x, y) => { for (let dy = 0; dy <= 1; dy++) for (let dx = 0; dx <= 1; dx++) if (x + dx > 0 && y + dy > 0 && x + dx < CW - 1 && y + dy < CH - 1) grid[y + dy][x + dx] = "."; };
  const start = [3, Math.floor(CH / 2)];
  for (let w = 0; w < 7; w++) {   // véletlen séták a bejárattól és egymásból
    let x = w ? ri(8, CW - 9) : start[0], y = w ? ri(6, CH - 7) : start[1];
    if (w) { while (grid[y][x] !== ".") { x += Math.sign(start[0] - x + ri(-1, 1) * 6) || 1; if (r() < 0.5) y += Math.sign(start[1] - y) ; carve(x, y); } }
    for (let s = 0; s < 420; s++) { carve(x, y); const d = ri(0, 3); x = Math.max(2, Math.min(CW - 4, x + [1, -1, 0, 0][d] * (d < 2 ? 1 : 0))); y = Math.max(2, Math.min(CH - 4, y + [0, 0, 1, -1][d] * (d >= 2 ? 1 : 0))); }
  }
  for (let y = 0; y < CH; y++) { grid[y][0] = "#"; grid[y][CW - 1] = "#"; }
  grid[start[1]][1] = "U"; grid[start[1]][2] = "."; grid[start[1]][3] = ".";
  const occ = new Set([`1,${start[1]}`, `2,${start[1]}`, `3,${start[1]}`]);
  const free = () => { for (let t = 0; t < 4000; t++) { const x = ri(6, CW - 3), y = ri(2, CH - 3); if (grid[y][x] === "." && !occ.has(`${x},${y}`)) { occ.add(`${x},${y}`); return [x, y]; } } return null; };
  const packs = [["kigyo", "kigyo"], ["denever", "denever", "denever"], ["kigyo", "denever"], ["slime", "kigyo"], ["denever", "denever"], ["kigyo", "kigyo", "denever"], ["gomba", "kigyo"], ["denever", "slime", "denever"], ["kigyo", "denever", "denever"]];
  const drops = { kigyo: { gyikhus: 0.55 }, denever: { denevercomb: 0.5 } };
  const mobs = packs.map((pack, i) => { const [x, y] = free(); return { id: `barlang_${i}`, kind: pack[0], x, y, pack, scale: 1, block: true, respawn: 180, adapt: true, rewardF: 1.2, drops }; });
  const nodes = [];
  for (const type of ["g", "g", "g", "s", "s", "o", "c", "g", "s", "o"]) { const p = free(); if (p) nodes.push({ x: p[0], y: p[1], type }); }
  const nodeAt = new Map(nodes.map(q => [`${q.x},${q.y}`, q]));
  const map = {
    id: "barlang", kind: "dungeon", name: "A vadon barlangja", depth: 1, w: CW, h: CH, grid, npcs: [], nodes, rests: [], lairs: [], spots: [],
    spawn: [start[0] + 1, start[1]], up: [1, start[1]], down: null, cave: true,
    blocked: (x, y) => x < 0 || y < 0 || x >= CW || y >= CH || grid[y][x] === "#" || nodeAt.has(`${x},${y}`),
    node: (x, y) => nodeAt.get(`${x},${y}`) || null,
    portal: (x, y) => (x === 1 && y === start[1]) ? { ...exitTo } : null,
  };
  return { map, mobs };
}
