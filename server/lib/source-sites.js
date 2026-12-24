/* Fordítási források figyelése oldalanként (2026-12-22).
   Csak a nyilvános sorozat- / részlistát olvassa (cím + részszám), képet / tartalmat NEM tölt le.
   Ha egy oldal letilt (403/429/503 vagy Cloudflare-ellenőrzés), nem próbálja megkerülni: az az oldal kimarad.
   Csak az ingyen elérhető részek számítanak (a prémium / zárolt / korai hozzáférésű nem).
   A lekérési módokat az FMD2 nyílt moduljai alapján néztem ki; a kód saját. */
import fetch from "node-fetch";

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const normTitle = s => String(s || "").toLowerCase().replace(/[’'`]/g, "").normalize("NFKD").replace(/[^a-z0-9]/g, "");
export class Blocked extends Error {}

async function req(url, { json = false, headers = {}, ua = UA } = {}) {
  const r = await fetch(url, { headers: { "User-Agent": ua, Accept: json ? "application/json" : "text/html", ...headers }, timeout: 25000, redirect: "follow" });
  const body = await r.text();
  if ([403, 429, 503].includes(r.status) || /<title>Just a moment/i.test(body)) throw new Blocked(`${r.status} ${url}`);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return json ? JSON.parse(body) : body;
}
const maxFree = (list, isFree, num) => { const n = (list || []).filter(isFree).map(num).filter(x => x > 0); return n.length ? Math.max(...n) : null; };
const add = (out, title, v) => { const k = normTitle(title); if (k && !out.has(k)) out.set(k, v); };
const notNovel = t => String(t || "").toUpperCase() !== "NOVEL";

/* ── Egy listában a legutolsó részekkel („bulk”): egy futás néhány tucat kérés ── */
const ASURA = {
  key: "asura", name: "Asura Scans", base: "https://asurascans.com",
  async list() {
    const out = new Map(), now = Date.now();
    for (let p = 0; p < 60; p++) {
      const j = await req(`https://api.asurascans.com/api/series?sort=newest&order=desc&limit=20&offset=${p * 20}`, { json: true });
      for (const x of j.data || []) {
        if (!notNovel(x.type)) continue;
        const latest = maxFree(x.latest_chapters, c => !c.is_premium && !(c.early_access_until && new Date(c.early_access_until) > now), c => Number(c.number));
        add(out, x.title, { title: x.title, url: this.base + (x.public_url || `/comics/${x.slug}`), latest });
      }
      if (!j.meta?.has_more || !(j.data || []).length) break;
      await sleep(1200);
    }
    return out;
  },
};

/* Hive Toons, Vortex Scans: közös motor (api.<oldal>/api/query) */
const vtheme = (key, name, base) => ({
  key, name, base,
  async list() {
    const out = new Map(), api = base.replace("://", "://api.");
    for (let p = 1; p <= 30; p++) {
      const j = await req(`${api}/api/query?perPage=100&orderBy=createdAt&page=${p}`, { json: true });
      for (const x of j.posts || []) {
        if (x.isNovel || !notNovel(x.seriesType)) continue;
        add(out, x.postTitle, { title: x.postTitle, url: `${base}/series/${x.slug}`, latest: maxFree(x.chapters, c => !c.isLocked, c => Number(c.number)) });
      }
      if (!(j.posts || []).length || p * 100 >= (j.totalCount || 0)) break;
      await sleep(1200);
    }
    return out;
  },
});

/* Drake Scans, Elf Toon (12-24): közös motor — a /series lap beágyazott adataiból (initialSeries) */
const dtheme = (key, name, base) => ({
  key, name, base,
  async list() {
    const out = new Map();
    for (let p = 1; p <= 30; p++) {
      const html = (await req(`${this.base}/series?sort=newest&page=${p}`, { headers: { Cookie: "content-mode=comics" } })).replace(/\\"/g, '"');
      const i = html.indexOf('"initialSeries":');
      if (i < 0) break;
      const seg = html.slice(i + 16, i + 16 + 600000);
      let d = 0, k = 0;
      for (; k < seg.length; k++) { if (seg[k] === "[") d++; else if (seg[k] === "]" && --d === 0) break; }
      let data; try { data = JSON.parse(seg.slice(0, k + 1)); } catch { break; }
      if (!data.length) break;
      for (const x of data) {
        if (!notNovel(x.type)) continue;
        add(out, x.title, { title: x.title, url: `${this.base}/series/comic/${x.urlSlug || x.slug}`, latest: maxFree(x.chapters, c => !c.isLocked && c.isFree !== false, c => Number(c.number)) });
      }
      const total = parseInt((html.match(/"initialTotal":(\d+)/) || [])[1]) || 0;
      if (p * data.length >= total) break;
      await sleep(1500);
    }
    return out;
  },
});

export const BULK_SITES = [ASURA, vtheme("hive", "Hive Toons", "https://hivetoons.org"), vtheme("vortex", "Vortex Scans", "https://vortexscans.org"),
  dtheme("drake", "Drake Scans", "https://drakecomic.net"), dtheme("elf", "Elf Toon", "https://elftoon.net")];

/* ── Flame Comics: a lista nem tartalmaz részszámot → csak a nálunk is meglévő műveknél kér sorozatlapot ── */
const nextData = html => { const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/); return m ? JSON.parse(m[1]) : null; };
export const FLAME = {
  key: "flame", name: "Flame Comics", base: "https://flamecomics.xyz",
  async list() {   // Map normTitle → { id, title, url }
    const out = new Map(), d = nextData(await req(`${this.base}/browse`));
    for (const x of d?.props?.pageProps?.series || []) if (x.series_id && !/novel/i.test(x.type || "")) add(out, x.title, { id: x.series_id, title: x.title, url: `${this.base}/series/${x.series_id}` });
    return out;
  },
  async latest(id) {
    const d = nextData(await req(`${this.base}/series/${id}`));
    return maxFree(d?.props?.pageProps?.chapters, () => true, c => parseFloat(c.chapter));
  },
};

/* ── MangaDex: hivatalos nyilvános API; sok fordítócsoport angol részeit gyűjti ── */
const MD_UA = "PadliSourceWatch/1.0";   // a MangaDex API nem kér böngészős azonosítót (azzal bot-ellenőrzésre irányít)
export const MANGADEX = {
  key: "mangadex", name: "MangaDex", base: "https://mangadex.org",
  async find(titles) {   // azonosító: cím / alternatív cím pontos egyezéssel
    const want = new Set(titles.map(normTitle).filter(Boolean));
    for (const t of titles.slice(0, 2)) {
      const j = await req(`https://api.mangadex.org/manga?title=${encodeURIComponent(t)}&limit=10&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&contentRating[]=pornographic`, { json: true, ua: MD_UA });
      for (const m of j.data || []) {
        const names = [...Object.values(m.attributes.title || {}), ...(m.attributes.altTitles || []).flatMap(o => Object.values(o))];
        if (names.some(n => want.has(normTitle(n)))) return m.id;
      }
      await sleep(400);
    }
    return null;
  },
  url(id) { return `${this.base}/title/${id}`; },
  async latest(id) {
    const j = await req(`https://api.mangadex.org/manga/${id}/aggregate?translatedLanguage[]=en`, { json: true, ua: MD_UA });
    let max = null;
    for (const v of Object.values(j.volumes || {})) for (const c of Object.values(v.chapters || {})) { const n = parseFloat(c.chapter); if (n > 0 && (max === null || n > max)) max = n; }
    return max;
  },
};

/* ── 12-24 (Stukker „Honnan töltesz” listája alapján): további oldalak ──
   (a MangaFire nem: az oldala csak böngészőben, Cloudflare-ellenőrzés után töltődik be — azt nem kerüljük meg) */
const ent = s => String(s || "").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
const stripTag = s => String(s || "").replace(/\s*\((?:reupload(?:ed)?|official|remake|webtoon|manhwa|manhua)\)\s*$/i, "");

/* Thunderscans (WordPress MangaReader-téma): a lista a zárolt (érmés) részt is mutatja → mint a Flame-nél, sorozatlapból (zárolt nélkül) */
export const THUNDER = {
  key: "thunder", name: "Thunderscans", base: "https://en-thunderscans.com",
  async list() {
    const out = new Map();
    for (let p = 1; p <= 80; p++) {
      const html = await req(`${this.base}/comics/?page=${p}&order=update`);
      const items = [...html.matchAll(/<div class="bsx">\s*<a href="([^"]+)" title="([^"]*)"/g)];
      if (!items.length) break;
      for (const [, url, t] of items) if (!/\/novel/i.test(url)) add(out, ent(t), { id: url, title: ent(t), url });
      if (!/next page-numbers/.test(html)) break;
      await sleep(1500);
    }
    return out;
  },
  async latest(url) {
    const html = await req(url);
    let max = null;
    for (const m of html.matchAll(/<li data-num="([^"]*)"([\s\S]*?)<\/li>/g)) {
      if (/lock|coin/i.test(m[2])) continue;   // érmés / zárolt rész
      const n = parseFloat(m[1]); if (n > 0 && (max === null || n > max)) max = n;
    }
    return max;
  },
};

/* Kereséssel (műveként) figyelt oldalak — mint a MangaDex: find(címek) → azonosító, latest(azonosító) */
const exactHit = (titles, cands) => { const want = new Set(titles.map(normTitle).filter(Boolean)); return cands.find(c => want.has(normTitle(c.title)) || want.has(normTitle(stripTag(c.title)))) || null; };
export const MANHUATOP = {
  key: "manhuatop", name: "Manhua Top", base: "https://manhuatop.org",
  async find(titles) {
    for (const t of titles.slice(0, 2)) {
      const j = await req(`${this.base}/api/search/suggest?q=${encodeURIComponent(t)}`, { json: true });
      const hit = exactHit(titles, (j.items || []).map(x => ({ title: x.title, id: x.path })));
      if (hit) return hit.id;
      await sleep(700);
    }
    return null;
  },
  url(id) { return this.base + id; },
  async latest(id) {
    const html = (await req(this.base + id)).replace(/\\"/g, '"');
    const m = html.match(/"latest":\{[^}]*?"title":"Chapter ([0-9.]+)"/);
    return m ? parseFloat(m[1]) : null;
  },
};
export const MANHUAPLUS = {
  key: "manhuaplus", name: "Manhuaplus", base: "https://manhuaplus.org",
  async find(titles) {
    for (const t of titles.slice(0, 2)) {
      const html = await req(`${this.base}/search?keyword=${encodeURIComponent(t)}`);
      const cands = [...html.matchAll(/title="([^"]+)"[^>]*href="https:\/\/manhuaplus\.org\/manga\/([^"\/]+)"/g)].map(([, tt, slug]) => ({ title: ent(tt), id: slug }));
      const hit = exactHit(titles, cands);
      if (hit) return hit.id;
      await sleep(700);
    }
    return null;
  },
  url(id) { return `${this.base}/manga/${id}`; },
  async latest(id) {
    const html = await req(this.url(id)), re = new RegExp(`/manga/${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/chapter-([0-9]+(?:[.-][0-9]+)?)"`, "gi");
    let max = null;
    for (const m of html.matchAll(re)) { const n = parseFloat(m[1].replace("-", ".")); if (n > 0 && (max === null || n > max)) max = n; }
    return max;
  },
};
export const MGEKO = {
  key: "mgeko", name: "Mgeko", base: "https://www.mgeko.cc",
  async find(titles) {
    for (const t of titles.slice(0, 2)) {
      const html = await req(`${this.base}/search/?search=${encodeURIComponent(t)}`);
      const cands = [...html.matchAll(/href="\/manga\/([^"\/]+)\/"[^>]*title="([^"]+)"/g)].map(([, slug, tt]) => ({ title: ent(tt), id: slug }));
      const hit = exactHit(titles, cands);
      if (hit) return hit.id;
      await sleep(700);
    }
    return null;
  },
  url(id) { return `${this.base}/manga/${id}/`; },
  async latest(id) {
    const html = await req(this.url(id));
    let max = null;
    for (const m of html.matchAll(/href="\/reader\/en\/[^"]*?-chapter-([0-9]+(?:-[0-9]+)?)(?:-[a-z]+)*\/"/g)) { const n = parseFloat(m[1].replace("-", ".")); if (n > 0 && (max === null || n > max)) max = n; }
    return max;
  },
};
/* Demonic Scans (12-24, Ascyra „Honnan töltesz” listája): search.php?manga= → /manga/<slug>; a mű oldalán chaptered.php?manga=<id>&chapter=N */
export const DEMONIC = {
  key: "demonic", name: "Demonic Scans", base: "https://demonicscans.org",
  async find(titles) {
    /* a kereső szövegrészletre illeszt („Solo Leveling Ragnarok” ≠ „Solo Leveling: Ragnarok”) → a teljes cím után az első 3, majd 2 szóval is; az egyezés így is a teljes (normalizált) címen */
    const short = t => { const s = /\s/.test(t) ? t : t.replace(/[._]+/g, " "); return s.split(/[:—–,!?(~]/)[0].trim().split(/\s+/); };
    const qs = [...new Set(titles.slice(0, 2).flatMap(t => [t, short(t).slice(0, 3).join(" "), short(t).slice(0, 2).join(" ")]).filter(q => q && q.length >= 6))];
    for (const t of qs.slice(0, 5)) {
      const html = await req(`${this.base}/search.php?manga=${encodeURIComponent(t)}`);
      const cands = [...html.matchAll(/<a href="(\/manga\/[^"]+)">[\s\S]*?<div>([^<]+)<\/div>/g)].map(([, path, tt]) => ({ title: ent(tt), id: path }));
      const hit = exactHit(titles, cands);
      if (hit) return hit.id;
      await sleep(700);
    }
    return null;
  },
  url(id) { return this.base + id; },
  async latest(id) {
    const html = await req(this.base + id), cnt = new Map(), nums = [];
    for (const m of html.matchAll(/chaptered\.php\?manga=(\d+)&(?:amp;)?chapter=([0-9.]+)/g)) { cnt.set(m[1], (cnt.get(m[1]) || 0) + 1); nums.push([m[1], parseFloat(m[2])]); }
    const own = [...cnt].sort((a, b) => b[1] - a[1])[0]?.[0];   // a mű saját azonosítója (a leggyakoribb), ha más mű linkje is lenne az oldalon
    let max = null;
    for (const [mid, n] of nums) if (mid === own && n > 0 && (max === null || n > max)) max = n;
    return max;
  },
};
/* a fordítók „Honnan töltesz” szövegéből felismert oldalak */
const KNOWN = { asura: /asura/i, flame: /flame/i, hive: /hive/i, vortex: /vortex/i, drake: /drake/i, mangadex: /mangadex/i, mangaupdates: /mangaupdates|baka-?updates/i,
  thunder: /thunder ?scans/i, elf: /elf ?toon/i, manhuatop: /manhua ?top/i, manhuaplus: /manhua ?plus/i, mgeko: /mgeko/i, demonic: /demonic ?scans/i };   /* 12-24: Stukker oldalai (a MangaFire nem figyelhető) */
export const prefKeys = txt => Object.entries(KNOWN).filter(([, re]) => re.test(txt || "")).map(([k]) => k);
/* a kereséses oldalak közül ezeket csak annak a fordítónak a műveinél nézzük, aki beírta (kímélet: műveként 2–3 kérés) */
export const PREF_ONLY = new Set(["manhuatop", "manhuaplus", "mgeko", "demonic"]);
/* a sorozatlapos (lista + latest) és a kereséses oldalak */
export const PAGE_SITES = [FLAME, THUNDER];
export const SEARCH_SITES = [MANGADEX, MANHUATOP, MANHUAPLUS, MGEKO, DEMONIC];

export const SITE_NAMES = Object.fromEntries([...BULK_SITES, ...PAGE_SITES, ...SEARCH_SITES].map(s => [s.key, s.name]));

export async function ensureSitesTable(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS manga_source_sites (
    manga_id integer NOT NULL REFERENCES manga(id) ON DELETE CASCADE,
    site text NOT NULL, url text, site_title text, latest numeric, checked_at timestamptz,
    ext_id text, searched_at timestamptz,
    PRIMARY KEY (manga_id, site))`);
}
