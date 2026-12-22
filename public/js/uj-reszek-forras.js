/* Fordítói összesítő: művek, amelyeknél a forrás előrébb jár (2026-12-22) – /api/source-ahead */
(() => {
  const list = document.getElementById("saList"), sum = document.getElementById("saSum"), all = document.getElementById("saAll");
  const fmt = n => (Number.isInteger(n) ? String(n) : String(n).replace(".", ","));
  const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
  async function load() {
    list.innerHTML = ""; sum.textContent = "Betöltés…";
    const r = await fetch(`/api/source-ahead${all.checked ? "?all=1" : ""}`, { credentials: "include" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { sum.textContent = d.error || "Hiba"; return; }
    if (d.isAdmin) document.getElementById("saAllWrap").hidden = false;
    const total = d.items.reduce((a, i) => a + i.diff, 0);
    sum.textContent = d.items.length ? `${d.items.length} mű · összesen ${total} új rész` : "Nincs új rész";
    if (!d.items.length) { list.append(el("div", { className: "sa-empty", textContent: "🎉 Minden fordításod naprakész a forráshoz képest." })); return; }
    for (const i of d.items) {
      const checked = i.checked_at ? new Date(i.checked_at).toLocaleDateString("hu-HU", { month: "short", day: "numeric" }) : "";
      list.append(el("a", { className: "sa-item", href: `/chapters.html?slug=${encodeURIComponent(i.slug)}` },
        el("img", { className: "sa-cover", src: i.cover_url || "/assets/no-cover.png", alt: "", loading: "lazy" }),
        el("div", { className: "sa-info" },
          el("div", { className: "sa-title", textContent: i.title }),
          el("span", { className: "sa-new", textContent: `+${i.diff} új rész` }),
          el("div", { className: "sa-det", textContent: `Nálunk: ${fmt(i.ours)}. rész · forrás: ${fmt(i.src)}. rész` }),
          el("div", { className: "sa-det", textContent: [d.all ? i.uploaders.join(", ") : "", checked ? `ellenőrizve: ${checked}` : ""].filter(Boolean).join(" · ") }))));
    }
  }
  all.addEventListener("change", load);
  load();
})();
