/* „Figyelmet igényel” lista (2026-12-22) – /api/attention */
(() => {
  const list = document.getElementById("attList");
  const kindsBar = document.getElementById("attKinds");
  const search = document.getElementById("attSearch");
  const resolved = document.getElementById("attResolved");
  let data = null, kind = new URLSearchParams(location.search).get("kind") || "";

  async function load(refresh = false) {
    list.innerHTML = '<div class="att-sub">Betöltés…</div>';
    const r = await fetch(`/api/attention?resolved=${resolved.checked ? 1 : 0}${refresh ? "&refresh=1" : ""}`, { credentials: "include" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { list.innerHTML = ""; list.append(Object.assign(document.createElement("div"), { className: "att-sub", textContent: d.error || "Hiba" })); return; }
    data = d;
    document.getElementById("attAt").textContent = `ellenőrizve: ${new Date(d.computedAt).toLocaleTimeString("hu-HU", { hour: "2-digit", minute: "2-digit" })}`;
    render();
  }

  function render() {
    const counts = {};
    data.items.forEach(i => { if (!i.resolved_at) counts[i.kind] = (counts[i.kind] || 0) + 1; });
    kindsBar.innerHTML = "";
    const chip = (k, label, n) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "att-chip" + (kind === k ? " on" : "");
      b.append(label); if (n != null) b.append(Object.assign(document.createElement("b"), { textContent: n }));
      b.addEventListener("click", () => { kind = k; render(); });
      kindsBar.append(b);
    };
    chip("", "Mind", data.items.filter(i => !i.resolved_at).length);
    Object.entries(data.kinds).forEach(([k, l]) => { if (counts[k]) chip(k, l, counts[k]); });

    const q = search.value.trim().toLowerCase();
    const items = data.items.filter(i => (!kind || i.kind === kind) && (!q || i.title.toLowerCase().includes(q) || i.manga_slug.includes(q)));
    list.innerHTML = "";
    if (!items.length) { list.append(Object.assign(document.createElement("div"), { className: "att-empty", textContent: "✅ Nincs teendő." })); return; }
    for (const it of items.slice(0, 500)) {
      const row = document.createElement("div");
      row.className = "att-item" + (it.resolved_at ? " done" : "");
      const k = Object.assign(document.createElement("div"), { className: "att-kind", textContent: it.label });
      const mid = document.createElement("div");
      const href = it.kind === "empty"
        ? `/reader.html?slug=${encodeURIComponent(it.manga_slug)}&chapter=${encodeURIComponent(it.key)}`
        : `/chapters.html?slug=${encodeURIComponent(it.manga_slug)}`;
      mid.append(Object.assign(document.createElement("a"), { className: "att-title", href, textContent: it.title }),
                 Object.assign(document.createElement("div"), { className: "att-detail",
                   textContent: it.detail + (it.resolved_at ? ` — rendben jelölte: ${it.resolved_by || "?"}` : "") }));
      const btn = Object.assign(document.createElement("button"), { type: "button", className: "att-btn",
        textContent: it.resolved_at ? "↩ Újranyitás" : "✓ Rendben" });
      btn.title = it.resolved_at ? "Újra jelenjen meg" : "Megoldva vagy szándékos — ne jelenjen meg újra";
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        const r = await fetch("/api/attention/resolve", { method: "POST", credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ manga_slug: it.manga_slug, kind: it.kind, key: it.key, reopen: !!it.resolved_at }) });
        if (r.ok) {
          if (it.resolved_at) it.resolved_at = null; else it.resolved_at = new Date().toISOString();
          if (!resolved.checked && it.resolved_at) data.items = data.items.filter(x => x !== it);
          render();
        } else { btn.disabled = false; alert((await r.json().catch(() => ({}))).error || "Hiba"); }
      });
      row.append(k, mid, btn);
      list.append(row);
    }
  }

  search.addEventListener("input", () => data && render());
  resolved.addEventListener("change", () => load());
  document.getElementById("attRefresh").addEventListener("click", () => load(true));
  load();
})();
