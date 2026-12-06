/* PadliQuest napló-kiértékelés (12-06): node server/scripts/game-report.mjs [napok=7] > jelentes.md
   Forrás: game_log (műveletek), game_snapshots (online/boltkészlet/gazdaság), game_battle_log (harcok). A tesztjátékosok (4, 43) kimaradnak. */
import { pool } from "../db.js";
const { ITEMS } = await import("../../public/js/game/craft-data.js");
const days = +process.argv[2] || 7, EX = [4, 43];
const q = (s, p = []) => pool.query(s, [days, EX, ...p]).then(r => r.rows);
const W = `at > now() - make_interval(days => $1) AND NOT (user_id = ANY($2))`;
const nm = id => ITEMS[id]?.name || id;
const out = [];
const h = t => out.push(`\n## ${t}\n`);
const table = (head, rows) => { out.push(`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`); for (const r of rows) out.push(`| ${r.join(" | ")} |`); };

out.push(`# PadliQuest napló — az elmúlt ${days} nap (${new Date().toLocaleString("hu-HU")})`);
const [span] = await q(`SELECT min(at) a, max(at) b, count(*)::int n, count(DISTINCT user_id)::int u FROM game_log WHERE ${W}`);
out.push(`Napló: ${span.n} bejegyzés, ${span.u} játékos, ${span.a ? new Date(span.a).toLocaleString("hu-HU") : "-"} – ${span.b ? new Date(span.b).toLocaleString("hu-HU") : "-"}`);

h("Aktív játékosok naponta");
table(["nap", "játékos", "művelet"], (await q(`SELECT (at AT TIME ZONE 'Europe/Budapest')::date d, count(DISTINCT user_id)::int u, count(*)::int n FROM game_log WHERE ${W} GROUP BY 1 ORDER BY 1`)).map(r => [r.d.toISOString().slice(0, 10), r.u, r.n]));

h("Mit csinálnak a legtöbbet (műveletek)");
table(["művelet", "db", "játékos", "sikertelen"], (await q(`SELECT kind, count(*)::int n, count(DISTINCT user_id)::int u, count(*) FILTER (WHERE NOT ok)::int bad FROM game_log WHERE ${W} GROUP BY 1 ORDER BY 2 DESC LIMIT 45`)).map(r => [r.kind, r.n, r.u, r.bad]));

h("Hol töltik az időt (10 perces minták alapján, játékos-óra)");
const on = await q(`SELECT data FROM game_snapshots WHERE kind = 'online' AND at > now() - make_interval(days => $1) AND $2::int[] IS NOT NULL`);
const tm = {}; let peak = 0;
for (const { data } of on) { peak = Math.max(peak, data.n); for (const p of data.players || []) if (!EX.includes(p.id)) tm[p.map] = (tm[p.map] || 0) + 1 / 6; }
out.push(`Legtöbb egyszerre online: ${peak}`);
table(["hely", "játékos-óra"], Object.entries(tm).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => [k, v.toFixed(1)]));

h("Mit vesznek (boltból)");
table(["tárgy", "csillag", "vásárlás", "darab", "elköltött bronz", "vevő"], (await q(`SELECT body->>'item' it, body->>'q' qq, count(*)::int n, sum(COALESCE((body->>'qty')::int,1))::int qty,
  sum(GREATEST(0, coins_before - coins_after))::int spent, count(DISTINCT user_id)::int u FROM game_log WHERE ${W} AND kind = '/buy' AND ok GROUP BY 1, 2 ORDER BY 5 DESC NULLS LAST LIMIT 40`)).map(r => [nm(r.it), r.qq ?? "", r.n, r.qty, r.spent, r.u]));

h("Mit adnak el (városi boltnak)");
table(["tárgy", "csillag", "eladás", "darab", "kapott bronz", "eladó"], (await q(`SELECT body->>'item' it, body->>'q' qq, count(*)::int n, sum(COALESCE((body->>'qty')::int,1))::int qty,
  sum(GREATEST(0, coins_after - coins_before))::int got, count(DISTINCT user_id)::int u FROM game_log WHERE ${W} AND kind = '/sell' AND ok GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 40`)).map(r => [nm(r.it), r.qq ?? "", r.n, r.qty, r.got, r.u]));

h("Mit készítenek (kézzel)");
table(["tárgy", "db", "★", "★★", "★★★", "játékos"], (await q(`SELECT res->'result'->>'item' it, count(*)::int n, count(*) FILTER (WHERE res->'result'->>'q' = '1')::int q1,
  count(*) FILTER (WHERE res->'result'->>'q' = '2')::int q2, count(*) FILTER (WHERE (res->'result'->>'q')::int >= 3)::int q3, count(DISTINCT user_id)::int u
  FROM game_log WHERE ${W} AND kind = '/craft/finish' AND ok GROUP BY 1 ORDER BY 2 DESC LIMIT 40`)).map(r => [nm(r.it), r.n, r.q1, r.q2, r.q3, r.u]));

h("Bedolgozás műhelyenként");
table(["műhely", "elkezdett műszak", "játékos"], (await q(`SELECT body->>'station' st, count(*)::int n, count(DISTINCT user_id)::int u FROM game_log WHERE ${W} AND kind = '/appr/start' AND ok GROUP BY 1 ORDER BY 2 DESC`)).map(r => [r.st, r.n, r.u]));
out.push("");
table(["befejezett", "műszak", "darab", "játékos", "átlag XP"], (await q(`SELECT count(*)::int n, sum(jsonb_array_length(COALESCE(res->'result'->'made','[]')))::int items, count(DISTINCT user_id)::int u, round(avg((res->'result'->>'xp')::int))::int xp
  FROM game_log WHERE ${W} AND kind = '/appr/finish' AND ok`)).map(r => ["összesen", r.n, r.items, r.u, r.xp]));

h("Gyűjtés és tanyai munka");
table(["művelet", "tárgy", "db", "játékos"], (await q(`SELECT kind, COALESCE(res->'result'->>'item', body->>'spot', body->>'crop') it, count(*)::int n, count(DISTINCT user_id)::int u FROM game_log
  WHERE ${W} AND kind IN ('/gather', '/work/finish', '/farm/harvest', '/farm/plant') AND ok GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 40`)).map(r => [r.kind, nm(r.it), r.n, r.u]));

h("Ételek, italok (használat)");
table(["művelet", "tárgy", "db", "játékos"], (await q(`SELECT kind, body->>'item' it, count(*)::int n, count(DISTINCT user_id)::int u FROM game_log WHERE ${W} AND kind IN ('/eat', '/use', '/party/use') AND ok GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 30`)).map(r => [r.kind, nm(r.it), r.n, r.u]));

h("Kérések fala, megrendelések, játékosboltok");
table(["művelet", "db", "játékos"], (await q(`SELECT kind, count(*)::int n, count(DISTINCT user_id)::int u FROM game_log WHERE ${W} AND (kind LIKE '/requests%' OR kind LIKE '/shop/%' OR kind LIKE '/guildreq%' OR kind LIKE '/orders%' OR kind LIKE '/jobs%' OR kind LIKE '/workshop%' OR kind LIKE '/farm/%') GROUP BY 1 ORDER BY 2 DESC`)).map(r => [r.kind, r.n, r.u]));
table(["kért tárgy (új kérés)", "db"], (await q(`SELECT body->>'item' it, count(*)::int n FROM game_log WHERE ${W} AND kind = '/requests/new' AND ok GROUP BY 1 ORDER BY 2 DESC LIMIT 20`)).map(r => [nm(r.it), r.n]));

h("Városi boltok készlete: első és utolsó pillanatkép");
const st = await pool.query(`(SELECT at, data FROM game_snapshots WHERE kind = 'npc_stock' AND at > now() - make_interval(days => $1) ORDER BY at LIMIT 1) UNION ALL (SELECT at, data FROM game_snapshots WHERE kind = 'npc_stock' ORDER BY at DESC LIMIT 1)`, [days]).then(r => r.rows);
if (st.length === 2) {
  const key = r => `${r.shop}|${r.item}|${r.q}`, A = new Map(st[0].data.map(r => [key(r), r.qty])), B = new Map(st[1].data.map(r => [key(r), r.qty]));
  const all = [...new Set([...A.keys(), ...B.keys()])].map(k => [k, A.get(k) || 0, B.get(k) || 0]).filter(([, a, b]) => a !== b).sort((x, y) => Math.abs(y[2] - y[1]) - Math.abs(x[2] - x[1])).slice(0, 40);
  out.push(`${new Date(st[0].at).toLocaleString("hu-HU")} → ${new Date(st[1].at).toLocaleString("hu-HU")}`);
  table(["bolt", "tárgy", "★", "előtte", "most", "változás"], all.map(([k, a, b]) => { const [s, it, qq] = k.split("|"); return [s, nm(it), qq, a, b, (b - a > 0 ? "+" : "") + (b - a)]; }));
}

h("Gazdaság: pénz és a táskák tartalma (első és utolsó óránkénti kép)");
const ec = await pool.query(`(SELECT at, data FROM game_snapshots WHERE kind = 'economy' AND at > now() - make_interval(days => $1) ORDER BY at LIMIT 1) UNION ALL (SELECT at, data FROM game_snapshots WHERE kind = 'economy' ORDER BY at DESC LIMIT 1)`, [days]).then(r => r.rows);
if (ec.length) {
  const [a, b] = [ec[0].data, ec.at(-1).data];
  out.push(`Pénz összesen: ${a.coins.coins} → ${b.coins.coins} bronz (${a.coins.players} → ${b.coins.players} játékos)`);
  const ia = new Map(a.items.map(r => [`${r.item}|${r.q}`, r.qty])), ib = new Map(b.items.map(r => [`${r.item}|${r.q}`, r.qty]));
  const top = [...ib.entries()].sort((x, y) => y[1] - x[1]).slice(0, 30);
  table(["tárgy", "★", "a táskákban most", "változás"], top.map(([k, v]) => { const [it, qq] = k.split("|"); const d = v - (ia.get(k) || 0); return [nm(it), qq, v, (d > 0 ? "+" : "") + d]; }));
  out.push(`\nJátékosboltok kínálata most: ${b.pshops.length} tétel; bérföldek vetése: ${b.crops.map(c => `${nm(c.crop)} ${c.beds}`).join(", ") || "-"}`);
}

h("Harcok (game_battle_log)");
table(["hely", "harc", "győzelem", "vereség", "menekülés", "átl. kör"], (await pool.query(`SELECT map, count(*)::int n, count(*) FILTER (WHERE result = 'win')::int w, count(*) FILTER (WHERE result = 'lose')::int l,
  count(*) FILTER (WHERE result = 'flee')::int f, round(avg(rounds), 1) r FROM game_battle_log WHERE at > now() - make_interval(days => $1) AND party::text NOT LIKE '%tesztuser%' GROUP BY 1 ORDER BY 2 DESC`, [days])).rows.map(r => [r.map, r.n, r.w, r.l, r.f, r.r]));

h("Mit kérdeznek Padlitól (utolsó 40)");
for (const r of await q(`SELECT body->>'q' qq, body->>'question' qs, body->>'text' tx FROM game_log WHERE ${W} AND kind = '/ask' ORDER BY at DESC LIMIT 40`)) out.push(`- ${(r.qq || r.qs || r.tx || "").replace(/\n/g, " ")}`);

h("Leggyakoribb hibaüzenetek (amibe beleütköznek)");
table(["művelet", "hiba", "db"], (await q(`SELECT kind, res->>'error' e, count(*)::int n FROM game_log WHERE ${W} AND NOT ok AND res ? 'error' GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 30`)).map(r => [r.kind, String(r.e).replace(/\|/g, "/"), r.n]));

console.log(out.join("\n"));
process.exit(0);
