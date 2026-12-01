/* Feltöltő: saját művek és részek törlése, áthelyezése, kuka (2026-12-01).
   Minden szöveg textContent-tel kerül ki (mappanevek = felhasználói adat). */
(() => {
  const $ = id => document.getElementById(id);
  const section = $("contentSection"), list = $("contentList"), status = $("contentStatus"), search = $("contentSearch");
  let mangas = [], openId = null, busy = false;

  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const btn = (text, onclick, cls = "btn-secondary") => el("button", { type: "button", className: `btn ${cls}`, textContent: text, onclick, style: "padding:5px 10px;font-size:.8rem" });
  const say = (kind, text) => { status.className = `scan-status-msg ${kind}`; status.textContent = text; };
  async function api(url, body) {
    const r = await fetch("/api/uploader" + url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `Hiba (${r.status})`);
    return d;
  }

  async function follow(jobId) {
    for (let miss = 0; ;) {
      await new Promise(r => setTimeout(r, 700));
      let j;
      try { j = await api(`/content/job/${jobId}`); miss = 0; }
      catch (e) { if (++miss < 8) continue; say("error", "❌ " + e.message); return false; }
      if (j.state === "done") { say("ok", "✅ Kész."); await load(); return true; }
      if (j.state === "error") { say("error", "❌ " + j.error); await load(); return false; }
      say("running", j.total ? `⏳ Folyamatban: ${j.done}/${j.total}` : "⏳ Folyamatban… (ha scan vagy áthelyezés fut, megvárja)");
    }
  }
  async function run(url, body) {
    if (busy) return;
    busy = true;
    try { await follow((await api(url, body)).jobId); }
    catch (e) { say("error", "❌ " + e.message); }
    finally { busy = false; }
  }

  // Megerősítés; typed esetén a címet be kell írni
  function ask({ title, text, ok, typed, options }) {
    return new Promise(resolve => {
      const input = typed ? el("input", { className: "browser-search", placeholder: typed }) : null;
      const select = options ? el("select", { className: "browser-search" }) : null;
      if (select) for (const o of options) select.append(el("option", { value: o.id, textContent: o.title }));
      const close = v => { overlay.remove(); resolve(v); };
      const yes = btn(ok, () => close(select ? Number(select.value) : true), "btn-danger");
      if (input) { yes.disabled = true; input.oninput = () => { yes.disabled = input.value.trim() !== typed.trim(); }; }
      const box = el("div", { style: "background:#13131f;border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:24px;max-width:440px;width:100%;color:#e8e8f5;display:grid;gap:12px" },
        el("h3", { textContent: title, style: "font-size:1rem;margin:0" }), el("p", { textContent: text, style: "color:#9ca3af;font-size:.85rem;margin:0;word-break:break-word" }),
        ...(input ? [input] : []), ...(select ? [select] : []),
        el("div", { style: "display:flex;gap:10px;justify-content:flex-end" }, btn("Mégse", () => close(null)), yes));
      const overlay = el("div", { style: "position:fixed;inset:0;background:rgba(0,0,0,.75);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px" }, box);
      document.body.append(overlay);
    });
  }

  async function removeManga(m) {
    const text = m.others
      ? `A saját ${m.own} részed törlődik. A műben más feltöltőnek is van ${m.others} része, azok és a mű megmaradnak.`
      : `A mű és mind a ${m.own} része lekerül az oldalról, az értékelésekkel, hozzászólásokkal és olvasási haladással együtt. 14 napig visszaállítható. A törléshez írd be a címét: ${m.title}`;
    if (await ask({ title: m.others ? "Saját részeim törlése" : "Mű törlése", text, ok: "🗑️ Törlés", typed: m.title })) run("/content/delete", { mangaId: m.id });
  }
  async function removeChapters(m, chs) {
    const names = chs.map(c => c.folder);
    if (await ask({ title: `${chs.length} rész törlése`, text: `${m.title}: ${names.slice(0, 12).join(", ")}${names.length > 12 ? " …" : ""}`, ok: "🗑️ Törlés" }))
      run("/content/delete", { chapterIds: chs.map(c => c.id) });
  }
  async function move(m, c) {
    const id = await ask({ title: "Áthelyezés másik műbe", text: `${m.title} – ${c.folder}`, ok: "📦 Áthelyezés", options: mangas.filter(x => x.id !== m.id) });
    if (id) run("/content/move", { chapterId: c.id, mangaId: id });
  }

  async function chapters(m, box) {
    box.textContent = "Betöltés…";
    let chs;
    try { chs = await api(`/content/chapters/${m.id}`); } catch (e) { box.textContent = "❌ " + e.message; return; }
    const picked = new Set();
    const del = btn("🗑️ Kijelöltek törlése", () => removeChapters(m, chs.filter(c => picked.has(c.id))), "btn-danger");
    del.disabled = true;
    const rows = chs.map(c => {
      const cb = el("input", { type: "checkbox" });
      cb.onchange = () => { cb.checked ? picked.add(c.id) : picked.delete(c.id); del.disabled = !picked.size || picked.size > 200; };
      return el("div", { className: "file-item" }, el("label", { style: "display:flex;gap:8px;flex:1;min-width:0;cursor:pointer;overflow-wrap:anywhere" }, cb, el("span", { textContent: c.folder })),
        btn("📦 Áthelyezés", () => move(m, c)), btn("🗑️", () => removeChapters(m, [c]), "btn-danger"));
    });
    box.replaceChildren(...(rows.length ? [el("div", { style: "padding:8px 0" }, del), ...rows] : ["Nincs saját rész."]));
  }

  function render() {
    const q = search.value.trim().toLowerCase();
    const shown = mangas.filter(m => m.title.toLowerCase().includes(q));
    list.replaceChildren(...shown.map(m => {
      const box = el("div", { style: "padding:0 8px 8px 24px" });
      const name = el("span", { className: "file-item-name is-dir", textContent: `${m.title} (${m.own} rész${m.others ? `, másé: ${m.others}` : ""})` });
      name.onclick = () => { if (openId === m.id) { openId = null; box.replaceChildren(); } else { openId = m.id; chapters(m, box); } };
      if (openId === m.id) chapters(m, box);
      return el("div", {}, el("div", { className: "file-item" }, name, btn(m.others ? "🗑️ Saját részeim" : "🗑️ Mű törlése", () => removeManga(m), "btn-danger")), box);
    }));
    if (!shown.length) list.textContent = q ? "Nincs találat." : "Még nincs feltöltött műved.";
  }
  async function loadTrash() {
    const items = await api("/content/trash");
    $("contentTrashList").replaceChildren(...(items.length ? items.map(t => el("div", { className: "file-item" },
      el("span", { className: "file-item-name", textContent: `${t.title} – ${t.username}, ${t.files} kép, végleg törlődik: ${new Date(t.expires_at).toLocaleDateString("hu-HU")}` }),
      btn("♻️ Visszaállítás", () => run("/content/restore", { id: t.id })))) : ["A kuka üres."]));
  }
  async function load() {
    if (!section) return;                 // a Feltöltő oldalon csak a follow() kell (mappa-kuka)
    try {
      const own = await api("/content");
      if (!Array.isArray(own)) throw new Error("A lista most nem elérhető, próbáld újra később.");
      mangas = own;
      await loadTrash();
    } catch (e) {
      $("contentEmpty").textContent = "❌ " + e.message;
      $("contentEmpty").style.display = "";
      return;
    }
    $("contentEmpty").style.display = "none";
    section.style.display = "";
    render();
  }
  search?.addEventListener("input", render);
  window.PadliContent = { follow };
  load();
})();
