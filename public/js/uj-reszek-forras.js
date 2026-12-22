/* 12-22: a MangaUpdates csak információs oldal — nem kattintható */
/* Fordítói összesítő: művek, amelyeknél a forrás előrébb jár (2026-12-22) – /api/source-ahead */
(() => {
  const list = document.getElementById("saList"), sum = document.getElementById("saSum"), all = document.getElementById("saAll");
  const fmt = n => (Number.isInteger(n) ? String(n) : String(n).replace(".", ","));
  const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
  async function load() {
    list.innerHTML = ""; sum.textContent = "Betöltés…";
    const pAll = document.getElementById("saPAll");
    const r = await fetch(`/api/source-ahead?all=${all.checked ? 1 : 0}&pall=${pAll?.checked ? 1 : 0}`, { credentials: "include" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { sum.textContent = d.error || "Hiba"; return; }
    if (d.isAdmin && document.getElementById("saPAllWrap")) document.getElementById("saPAllWrap").hidden = false;   // a problémás műveknél mindenkiét csak admin
    const total = d.items.reduce((a, i) => a + i.diff, 0);
    sum.textContent = d.items.length ? `${d.items.length} mű · összesen ${total} új rész` : "Nincs új rész";
    renderProblems(d);
    if (!d.items.length) { list.append(el("div", { className: "sa-empty", textContent: "🎉 Minden fordításod naprakész a forráshoz képest." })); return; }
    for (const i of d.items) {
      const ch = `/chapters.html?slug=${encodeURIComponent(i.slug)}`;
      // 12-22: hol van kint az új rész (oldalanként, linkkel)
      const where = el("div", { className: "sa-where" }, el("span", { className: "sa-det", textContent: "Kint van:" }),
        ...i.sources.map(x => x.url && x.name !== "MangaUpdates"
          ? el("a", { className: "sa-site", href: x.url, target: "_blank", rel: "noopener noreferrer", className: "sa-site" + (x.pref ? " pref" : ""), textContent: `${x.pref ? "⭐ " : ""}${x.name} · ${fmt(x.latest)}. rész ↗` })
          : el("span", { className: "sa-site", title: x.name === "MangaUpdates" ? "Csak információs oldal, onnan nem tölthető le" : "", textContent: `${x.name}${x.name === "MangaUpdates" ? " (info)" : ""} · ${fmt(x.latest)}. rész` })));
      list.append(el("div", { className: "sa-item" },
        el("a", { href: ch }, el("img", { className: "sa-cover", src: i.cover_url || "/assets/no-cover.png", alt: "", loading: "lazy" })),
        el("div", { className: "sa-info" },
          el("a", { className: "sa-title", href: ch, textContent: i.title }),
          el("span", { className: "sa-new", textContent: `+${i.diff} új rész` }),
          el("div", { className: "sa-det", textContent: `Nálunk: ${fmt(i.ours)}. rész${d.all ? " · " + i.uploaders.join(", ") : ""}` }),
          where)));
    }
  }
  /* 12-22 (user: „ezen az oldalon szeretném látni a problémás műveket is”): gyanús forrás-párosítás + a „Figyelmet igényel” tételei, művenként */
  const probBox = document.getElementById("saProblems"), probSum = document.getElementById("saProbSum");
  async function renderProblems(d) {
    probBox.innerHTML = ""; probSum.textContent = "Betöltés…";
    const byMu = new Map();
    for (const p of d.problems || []) byMu.set(p.slug, { ...p, att: [] });
    const mine = new Set(d.slugs || []);
    try {
      const r = await fetch("/api/attention", { credentials: "include" });
      if (r.ok) for (const it of (await r.json()).items || []) {
        if (it.kind === "source_ahead" || it.resolved_at || !mine.has(it.manga_slug)) continue;
        if (!byMu.has(it.manga_slug)) byMu.set(it.manga_slug, { slug: it.manga_slug, title: it.title, issues: [], sources: [], att: [] });
        byMu.get(it.manga_slug).att.push(it);
      }
    } catch {}
    const rows = [...byMu.values()];
    probSum.textContent = rows.length ? `${rows.length} mű` : "Nincs problémás mű";
    if (!rows.length) { probBox.append(el("div", { className: "sa-empty", textContent: "✅ Nincs teendő." })); return; }
    for (const p of rows) {
      const ch = `/chapters.html?slug=${encodeURIComponent(p.slug)}`;
      const ul = el("ul", { className: "sa-issues" },
        ...p.issues.map(t => el("li", { textContent: t })),
        ...p.att.slice(0, 6).map(a => el("li", {}, el("b", { textContent: a.label + ": " }), a.detail)),
        ...(p.att.length > 6 ? [el("li", { textContent: `… és még ${p.att.length - 6}` })] : []));
      const srcs = el("div", { className: "sa-where" }, ...(p.sources || []).map(x => x.url && x.name !== "MangaUpdates"
        ? el("a", { className: "sa-site", href: x.url, target: "_blank", rel: "noopener noreferrer", textContent: `${x.name} · ${fmt(x.latest)}. ↗` })
        : el("span", { className: "sa-site", textContent: `${x.name} · ${fmt(x.latest)}.` })));
      probBox.append(el("div", { className: "sa-prob" },
        el("div", { className: "sa-prob-head" }, el("a", { className: "sa-title", href: ch, textContent: p.title }),
          p.ours != null ? el("span", { className: "sa-det", textContent: ` · nálunk ${fmt(p.ours)}. rész` }) : "",
          d.pall && p.uploaders ? el("span", { className: "sa-det", textContent: ` · ${p.uploaders.join(", ")}` }) : "",
          p.att.length ? el("a", { className: "sa-det sa-fix", href: `/figyelem.html`, textContent: " · Figyelmet igényel →" }) : ""),
        ul, p.sources?.length ? srcs : ""));
    }
  }
  /* Saját forrásoldalak (12-22) */
  const KN = { asura: "Asura Scans", flame: "Flame Comics", hive: "Hive Toons", vortex: "Vortex Scans", drake: "Drake Scans", mangadex: "MangaDex", mangaupdates: "MangaUpdates" };
  const pin = document.getElementById("saPrefIn"), pmsg = document.getElementById("saPrefMsg");
  const knownTxt = k => k.length ? `Figyelt oldalként felismerve: ${k.map(x => KN[x]).join(", ")}.` : "";
  async function loadPref(keepMsg = false) {
    const r = await fetch("/api/source-ahead/prefs", { credentials: "include" }); if (!r.ok) return;
    const d = await r.json(); pin.value = d.sites || ""; if (!keepMsg) pmsg.textContent = knownTxt(d.known);
    if (d.everyone) {
      document.getElementById("saPrefAll").hidden = false;
      const box = document.getElementById("saPrefList"); box.innerHTML = "";
      if (!d.everyone.length) box.append(el("div", { className: "sa-pref-item", textContent: "Még senki nem töltötte ki." }));
      for (const e of d.everyone) box.append(el("div", { className: "sa-pref-item" }, el("b", { textContent: e.name + ": " }), e.sites));
    }
  }
  document.getElementById("saPrefSave").addEventListener("click", async () => {
    const r = await fetch("/api/source-ahead/prefs", { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sites: pin.value }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { pmsg.textContent = d.error || "Nem sikerült menteni"; return; }
    pmsg.textContent = "✓ Elmentve. " + (knownTxt(d.known) || "Ezeket az oldalakat még nem figyeljük — összegyűjtjük, és beállítjuk rájuk a figyelőt.");
    load(); loadPref(true);
  });
  loadPref();
  all.addEventListener("change", load);
  document.getElementById("saPAll")?.addEventListener("change", load);
  load();
})();
