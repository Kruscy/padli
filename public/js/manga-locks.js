/* Mezőzár + változásnapló a szerkesztő ablakban (2026-12-22).
   A kézzel átírt mezők maguktól lezárulnak (szerver), itt lehet fel-/lezárni és
   megnézni, mit és mikor írt át a szkennelés, a frissítés vagy valaki kézzel. */
(() => {
  const slug = new URLSearchParams(location.search).get("slug");
  if (!slug) return;
  const css = `
  .ml-box { border-top: 1px solid #2a2a3e; margin-top: 10px; padding-top: 10px; }
  .ml-row { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 10px; }
  .ml-lock { background: #1f2630; color: #94a3b8; border: 1px solid #2a2a3e; border-radius: 999px; padding: 5px 12px; font-size: .78rem; cursor: pointer; font-weight: 600; }
  .ml-lock.on { background: #3b2a06; border-color: #b45309; color: #fcd34d; }
  .ml-help { color: #94a3b8; font-size: .75rem; line-height: 1.4; }
  .ml-log { max-height: 220px; overflow-y: auto; margin-top: 8px; display: flex; flex-direction: column; gap: 4px; }
  .ml-log-item { background: #0d1117; border: 1px solid #1e293b; border-radius: 8px; padding: 6px 9px; font-size: .75rem; color: #cbd5e1; }
  .ml-log-item small { color: #64748b; display: block; }
  .ml-old { color: #f87171; text-decoration: line-through; overflow-wrap: anywhere; }
  .ml-new { color: #86efac; overflow-wrap: anywhere; }
  .ml-toggle { background: none; border: none; color: #a78bfa; cursor: pointer; font-size: .78rem; padding: 0; }`;
  const cut = s => (s && s.length > 140 ? s.slice(0, 140) + "…" : s || "—");

  let pending = false;
  async function inject(modal) {
    if (pending || modal.querySelector(".ml-box")) return;
    pending = true;
    try { await doInject(modal); } finally { pending = false; }
  }
  async function doInject(modal) {
    const r = await fetch(`/api/admin/manga/${encodeURIComponent(slug)}/meta-locks`, { credentials: "include" });
    if (!r.ok) return;
    const d = await r.json();
    let locked = new Set(d.locked);
    const box = document.createElement("div");
    box.className = "manga-edit-section ml-box";
    const title = document.createElement("div");
    title.className = "manga-edit-section-title";
    title.textContent = "🔒 Mezőzár";
    const help = document.createElement("div");
    help.className = "ml-help";
    help.textContent = "A lezárt mezőket sem az automatikus szkennelés, sem a „Metaadat frissítése” nem írja felül. Amit kézzel átírsz, az magától lezárul.";
    const row = document.createElement("div");
    row.className = "ml-row";
    const render = () => {
      row.innerHTML = "";
      for (const f of d.fields) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ml-lock" + (locked.has(f) ? " on" : "");
        b.textContent = `${locked.has(f) ? "🔒" : "🔓"} ${d.labels[f] || f}`;
        b.title = locked.has(f) ? "Lezárva – kattints a feloldáshoz" : "Nyitva – kattints a lezáráshoz";
        b.addEventListener("click", async () => {
          const next = new Set(locked);
          next.has(f) ? next.delete(f) : next.add(f);
          b.disabled = true;
          const s = await fetch(`/api/admin/manga/${encodeURIComponent(slug)}/meta-locks`, {
            method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ locked: [...next] }) });
          if (s.ok) locked = new Set((await s.json()).locked);
          render();
        });
        row.append(b);
      }
    };
    render();
    const logBtn = document.createElement("button");
    logBtn.type = "button"; logBtn.className = "ml-toggle";
    logBtn.textContent = `📜 Változásnapló (${d.log.length})`;
    const log = document.createElement("div");
    log.className = "ml-log"; log.hidden = true;
    for (const e of d.log) {
      const it = document.createElement("div");
      it.className = "ml-log-item";
      const meta = document.createElement("small");
      meta.textContent = `${new Date(e.created_at).toLocaleString("hu-HU")} · ${d.labels[e.field] || e.field} · ${e.source}${e.user_name ? ` · ${e.user_name}` : ""}`;
      const o = Object.assign(document.createElement("div"), { className: "ml-old", textContent: cut(e.old_value) });
      const n = Object.assign(document.createElement("div"), { className: "ml-new", textContent: cut(e.new_value) });
      it.append(meta, o, n);
      log.append(it);
    }
    if (!d.log.length) log.append(Object.assign(document.createElement("div"), { className: "ml-help", textContent: "Még nincs bejegyzés (a napló 2026. december 22-től gyűjt)." }));
    logBtn.addEventListener("click", () => { log.hidden = !log.hidden; });
    box.append(title, help, row, logBtn, log);
    const actions = modal.querySelector(".manga-edit-actions");
    actions?.parentNode.insertBefore(box, actions);
  }

  document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
  new MutationObserver(() => {
    const m = document.getElementById("mangaEditModal");
    if (m && !m.classList.contains("hidden")) inject(m);
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
})();
