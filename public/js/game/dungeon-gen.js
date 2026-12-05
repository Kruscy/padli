/* ── A Mélykazamata: 8 szintes, generált kazamata (a szerver és a böngésző ugyanazt állítja elő) ──
   Szintenként 60×44 mező: 10–14 terem folyosókkal; lépcső fel (első terem) és le (utolsó terem).
   Szörnyek a termekben (mélyebben erősebbek), a 2., 4., 6. és 8. szinten főellenség a lefelé vezető lépcső előtt.
   Gyűjtőhelyek a falak mentén (érc, szén, gomba, csalán, levendula, gyökér, ritkán kristály) — a szakmák hasznára. */

export const DEPTH = 8;
const W = 60, H = 44;

function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }

/* szörnycsapatok szintenként (a combat-data.js ENEMIES-ből) */
const POOLS = [
  null,
  [["slime", "slime"], ["gomba", "slime"], ["denever", "denever"], ["slime", "gomba", "slime"]],
  [["kigyo", "denever"], ["gomba", "gomba"], ["lang"], ["denever", "kigyo"]],
  [["lang", "lang"], ["kisertet"], ["kigyo", "kigyo"], ["lang", "denever", "denever"]],
  [["csontvaz", "kisertet"], ["kisertet", "kisertet"], ["csontvaz"], ["lang", "csontvaz"]],
  [["csontvaz", "csontvaz"], ["kuklopsz"], ["kisertet", "csontvaz", "lang"]],
  [["kuklopsz", "csontvaz"], ["kisertet", "kisertet", "lang"], ["kuklopsz"]],
  [["kuklopsz", "kuklopsz"], ["csontvaz", "csontvaz", "kisertet"], ["kuklopsz", "lang", "lang"]],
  [["kuklopsz", "kuklopsz", "kisertet"], ["csontvaz", "csontvaz", "csontvaz"], ["kuklopsz", "kisertet", "kisertet"]],
];
const BOSSES = { 2: ["oriasslime", "slime", "slime"], 4: ["oriasbeka", "kigyo"], 6: ["tengu", "denever", "denever"], 8: ["oriasszellem", "kisertet", "kisertet"] };
/* gyűjtőhelyek: kód → mi teremhet ott (a mélyebb szinteken bővebb) */
export const NODES = {
  o: { name: "Vasérc-ér",    item: "vaserc", skill: "smith" },
  r: { name: "Rézérc-ér",    item: "rezerc", skill: "smith" },
  s: { name: "Széntelep",    item: "szen", skill: "smith" },
  g: { name: "Gombatelep",   item: "gomba", skill: "cook" },
  c: { name: "Csalán",       item: "csalan", skill: "alch" },
  v: { name: "Levendula",    item: "levendula", skill: "alch" },
  f: { name: "Fagyökér",     item: "fa", skill: "wood" },
  k: { name: "Kristálycsokor", item: "ametiszt", skill: "alch", rare: true },
};
const NODE_POOL = n => ["o", "o", "s", "g", "g", "c", "f", ...(n >= 2 ? ["r", "v"] : []), ...(n >= 4 ? ["r", "s", "k"] : []), ...(n >= 6 ? ["k", "o"] : [])];

export function genFloor(n) {
  const r = rng(7919 * n + 1234);
  const ri = (a, b) => a + Math.floor(r() * (b - a + 1));
  const grid = Array.from({ length: H }, () => Array(W).fill("#"));
  const rooms = [];
  for (let tries = 0; rooms.length < 10 + (n % 5) && tries < 400; tries++) {
    const w = ri(6, 13), h = ri(5, 9), x = ri(2, W - w - 3), y = ri(2, H - h - 3);
    if (rooms.some(o => x < o.x + o.w + 2 && x + w + 2 > o.x && y < o.y + o.h + 2 && y + h + 2 > o.y)) continue;
    rooms.push({ x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1) });
  }
  rooms.sort((a, b) => (a.cx + a.cy * 0.7) - (b.cx + b.cy * 0.7));          // nagyjából bal-fentről jobb-lentre
  for (const o of rooms) for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) grid[y][x] = ".";
  const corridor = (a, b) => {                                              // L alakú, 2 széles folyosó
    let x = a.cx, y = a.cy;
    const horizFirst = r() < 0.5;
    const stepX = () => { while (x !== b.cx) { x += Math.sign(b.cx - x); grid[y][x] = "."; if (grid[y + 1]) grid[y + 1][x] = "."; } };
    const stepY = () => { while (y !== b.cy) { y += Math.sign(b.cy - y); grid[y][x] = "."; grid[y][x + 1] = "."; } };
    if (horizFirst) { stepX(); stepY(); } else { stepY(); stepX(); }
  };
  for (let i = 1; i < rooms.length; i++) corridor(rooms[i - 1], rooms[i]);
  for (let i = 0; i < 3; i++) corridor(rooms[ri(0, rooms.length - 1)], rooms[ri(0, rooms.length - 1)]);   // pár kerülőút
  const first = rooms[0], last = rooms[rooms.length - 1];
  const up = [first.x + 1, first.y + 1], down = [last.x + last.w - 2, last.y + last.h - 2];
  grid[up[1]][up[0]] = "U"; grid[down[1]][down[0]] = "D";

  const occupied = new Set([`${up}`, `${down}`]);
  const free = (x, y) => grid[y]?.[x] === "." && !occupied.has(`${x},${y}`);
  // szörnyek: a második teremtől, termenként 1–2
  const mobs = [];
  const pool = POOLS[n];
  rooms.slice(1).forEach((o, i) => {
    for (let k = 0; k < (o.w * o.h > 60 ? 2 : 1); k++) {
      for (let t = 0; t < 20; t++) {
        const x = ri(o.x + 1, o.x + o.w - 2), y = ri(o.y + 1, o.y + o.h - 2);
        if (!free(x, y) || Math.abs(x - down[0]) + Math.abs(y - down[1]) < 3) continue;
        const pack = pool[ri(0, pool.length - 1)];
        mobs.push({ id: `m${n}_${mobs.length}`, kind: pack[0], x, y, pack, scale: 1 + 0.22 * (n - 1) });
        occupied.add(`${x},${y}`); break;
      }
    }
  });
  if (BOSSES[n]) {   // főellenség a lefelé vezető lépcső előtt
    const bx = Math.max(last.x, down[0] - 2), by = down[1];
    occupied.add(`${bx},${by}`);
    mobs.push({ id: `m${n}_boss`, kind: BOSSES[n][0], x: bx, y: by, pack: BOSSES[n], boss: true, respawn: 900, scale: 1 });
  }
  // gyűjtőhelyek: falhoz simuló padló-mezőkön
  const nodes = [];
  const np = NODE_POOL(n);
  for (let t = 0; t < 900 && nodes.length < 26 + n * 2; t++) {
    const x = ri(1, W - 2), y = ri(1, H - 2);
    if (!free(x, y)) continue;
    const walls = ["#"].includes(grid[y - 1][x]) + ["#"].includes(grid[y + 1][x]) + ["#"].includes(grid[y][x - 1]) + ["#"].includes(grid[y][x + 1]);
    if (walls < 1 || walls > 2) continue;
    const type = np[ri(0, np.length - 1)];
    nodes.push({ x, y, type }); occupied.add(`${x},${y}`);
  }
  return { n, w: W, h: H, grid, up, down, mobs, nodes, rooms };
}

/* térkép-objektum a városi rendszerhez (blocked/portal/spawn), és a szörnylista */
export function buildDepth(entrance) {
  const maps = {}, mobs = {};
  const floors = Array.from({ length: DEPTH }, (_, i) => genFloor(i + 1));
  floors.forEach((f, i) => {
    const id = `melyseg${f.n}`;
    const nodeAt = new Map(f.nodes.map(q => [`${q.x},${q.y}`, q]));
    const prev = floors[i - 1], next = floors[i + 1];
    maps[id] = {
      id, kind: "dungeon", name: `Mélykazamata – ${f.n}. szint`, depth: f.n, w: f.w, h: f.h, grid: f.grid, npcs: [], nodes: f.nodes,
      spawn: [f.up[0] + 1, f.up[1]],
      blocked: (x, y) => x < 0 || y < 0 || x >= f.w || y >= f.h || f.grid[y][x] === "#" || nodeAt.has(`${x},${y}`),
      node: (x, y) => nodeAt.get(`${x},${y}`) || null,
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
