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

/* Drake Scans: a /series lap beágyazott adataiból (initialSeries) */
const DRAKE = {
  key: "drake", name: "Drake Scans", base: "https://drakecomic.net",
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
};

export const BULK_SITES = [ASURA, vtheme("hive", "Hive Toons", "https://hivetoons.org"), vtheme("vortex", "Vortex Scans", "https://vortexscans.org"), DRAKE];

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

export const SITE_NAMES = Object.fromEntries([...BULK_SITES, FLAME, MANGADEX].map(s => [s.key, s.name]));

export async function ensureSitesTable(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS manga_source_sites (
    manga_id integer NOT NULL REFERENCES manga(id) ON DELETE CASCADE,
    site text NOT NULL, url text, site_title text, latest numeric, checked_at timestamptz,
    ext_id text, searched_at timestamptz,
    PRIMARY KEY (manga_id, site))`);
}
