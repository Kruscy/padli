/* ── Megjelenő név (2026-12-13) ──
   A felhasználó a Profilban átírhatja, hogyan látszik a neve (chat, hozzászólások, játék, fejléc).
   Belépni továbbra is a felhasználónévvel kell. Szabályok: 3–24 karakter, betű/szám/szóköz/_-.,
   nem egyezhet MÁS felhasználónevével vagy megjelenő nevével (kis/nagybetű mindegy — ne lehessen mást utánozni),
   30 naponta egyszer módosítható. A saját felhasználónévre visszaállítani bármikor lehet. */
import { pool } from "../db.js";

export const DN_MIN = 3, DN_MAX = 24, DN_COOLDOWN_DAYS = 30;
/* SQL-kifejezés: a megjelenő név, ha van, különben a felhasználónév */
export const DN_SQL = (u = "u") => `COALESCE(${u}.display_name, ${u}.username)`;

const cache = new Map();   // uid → { at, name }
setInterval(() => { const n = Date.now(); for (const [k, v] of cache) if (n - v.at > 120_000) cache.delete(k); }, 120_000).unref();

/** A megjelenő név (vagy a felhasználónév) egy felhasználóhoz — 60 mp-ig gyorsítótárazva. */
export async function nameOf(uid) {
  if (!uid) return null;
  const hit = cache.get(uid);
  if (hit && Date.now() - hit.at < 60_000) return hit.name;
  const { rows: [r] } = await pool.query(`SELECT COALESCE(display_name, username) AS name FROM users WHERE id = $1`, [uid]);
  const name = r?.name || null;
  cache.set(uid, { at: Date.now(), name });
  return name;
}
export function forgetName(uid) { cache.delete(uid); }

const RESERVED = ["padli", "admin", "administrator", "moderator", "mod", "rendszer", "system", "padlizsan", "padlizsanfansub", "staff", "support"];
/** Ellenőrzés + normalizálás. → { ok, value } vagy { ok: false, error } */
export function cleanDisplayName(raw) {
  const v = String(raw ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  if (v.length < DN_MIN || v.length > DN_MAX) return { ok: false, error: `A megjelenő név ${DN_MIN}–${DN_MAX} karakter lehet.` };
  /* csak latin (magyar ékezetes) betű: a cirill/görög hasonmásokkal (pl. „а”) különben ki lehetne játszani az egyediséget */
  if (!/^[A-Za-z0-9ÁÉÍÓÖŐÚÜŰáéíóöőúüű _.\-]+$/.test(v)) return { ok: false, error: "Csak betű (magyar ékezetekkel is), szám, szóköz, pont, kötőjel és aláhúzás lehet benne." };
  if (!/[A-Za-z0-9ÁÉÍÓÖŐÚÜŰáéíóöőúüű]/.test(v)) return { ok: false, error: "Legyen benne legalább egy betű vagy szám." };
  const bare = v.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
  if (RESERVED.some(r => bare === r || bare.startsWith(r + "ai") || bare.startsWith("padli"))) return { ok: false, error: "Ez a név foglalt (a csapat vagy a Padli AI nevére hasonlít)." };
  return { ok: true, value: v };
}
