/* Mű szószedete (2026-12-22) – a mű oldalán a feltöltőnek / fordítónak / adminnak.
   Nevek, kifejezések egyszer megadva: minden PadliCrome / Studio fordítás megkapja
   (szerver: /api/padlicrome/glossary/:slug, lib/glossary.js). */
(() => {
  const slug = new URLSearchParams(location.search).get("slug");
  if (!slug) return;

  const css = `
  .gl-modal { position: fixed; inset: 0; z-index: 9000; display: flex; align-items: center; justify-content: center; padding: 12px; }
  .gl-modal[hidden] { display: none; }
  .gl-back { position: absolute; inset: 0; background: rgba(0,0,0,.65); }
  .gl-box { position: relative; background: #11151c; border: 1px solid #2a2a3e; border-radius: 14px; width: min(760px, 100%); max-height: 92vh; display: flex; flex-direction: column; color: #e2e8f0; font-family: Poppins, sans-serif; }
  .gl-head { padding: 14px 18px; border-bottom: 1px solid #1e293b; }
  .gl-head h3 { margin: 0 0 4px; font-size: 1.05rem; }
  .gl-head p { margin: 0; color: #94a3b8; font-size: .8rem; line-height: 1.4; }
  .gl-body { padding: 12px 18px; overflow-y: auto; flex: 1; }
  .gl-row { display: grid; grid-template-columns: 1fr 1fr 1.3fr 30px; gap: 6px; margin-bottom: 6px; }
  .gl-row.gl-th { color: #94a3b8; font-size: .72rem; font-weight: 700; margin-bottom: 4px; }
  .gl-row input, .gl-notes, .gl-paste { background: #0d1117; color: #e2e8f0; border: 1px solid #2a2a3e; border-radius: 8px; padding: 7px 9px; font: inherit; font-size: .85rem; min-width: 0; }
  .gl-row input:focus, .gl-notes:focus, .gl-paste:focus { outline: none; border-color: #7c3aed; }
  .gl-del { background: none; border: none; color: #64748b; cursor: pointer; font-size: 1rem; }
  .gl-del:hover { color: #f87171; }
  .gl-tools { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0 12px; }
  .gl-btn { background: #1f2630; color: #cbd5e1; border: 1px solid #2a2a3e; border-radius: 999px; padding: 6px 14px; cursor: pointer; font: inherit; font-size: .8rem; font-weight: 600; }
  .gl-btn:hover { background: #2a3344; }
  .gl-btn.primary { background: #7c3aed; border-color: #7c3aed; color: #fff; }
  .gl-btn.primary:disabled { opacity: .5; cursor: default; }
  .gl-notes, .gl-paste { width: 100%; box-sizing: border-box; min-height: 70px; resize: vertical; }
  .gl-label { display: block; color: #94a3b8; font-size: .75rem; font-weight: 700; margin: 10px 0 4px; }
  .gl-foot { padding: 12px 18px; border-top: 1px solid #1e293b; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .gl-msg { color: #94a3b8; font-size: .8rem; margin-right: auto; }
  .gl-msg.err { color: #f87171; } .gl-msg.ok { color: #86efac; }
  @media (max-width: 560px) { .gl-row { grid-template-columns: 1fr 1fr 30px; } .gl-row .gl-n { grid-column: 1 / 3; } .gl-row.gl-th span:nth-child(3) { display: none; } }`;

  let data = null;

  function el(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    Object.assign(e, props);
    kids.forEach(k => e.append(k));
    return e;
  }

  function addRow(list, e = {}) {
    const s = el("input", { placeholder: "pl. Kim Dokja", value: e.s || "", maxLength: 100, className: "gl-s" });
    const t = el("input", { placeholder: "pl. Kim Dokdzsa", value: e.t || "", maxLength: 100, className: "gl-t" });
    const n = el("input", { placeholder: "megjegyzés (pl. tegeződik, gúnyos)", value: e.n || "", maxLength: 200, className: "gl-n" });
    const d = el("button", { type: "button", className: "gl-del", title: "Sor törlése", textContent: "✕" });
    const row = el("div", { className: "gl-row" }, s, t, n, d);
    d.addEventListener("click", () => row.remove());
    list.append(row);
    return row;
  }

  // „Eredeti = Fordítás (megjegyzés)” soronként, vagy tabulátorral elválasztva (táblázatból másolva)
  function parsePaste(text) {
    return text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
      let s, t = "", n = "";
      if (l.includes("\t")) [s, t = "", n = ""] = l.split("\t");
      else {
        const m = l.match(/^(.+?)\s*(?:=|→|->|:)\s*(.*)$/);
        if (m) { s = m[1]; t = m[2]; } else s = l;
        const nm = t.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
        if (nm) { t = nm[1]; n = nm[2]; }
      }
      return { s: (s || "").trim(), t: t.trim(), n: n.trim() };
    }).filter(e => e.s);
  }

  function open() {
    const modal = el("div", { className: "gl-modal" });
    const back = el("div", { className: "gl-back" });
    const list = el("div");
    const head = el("div", { className: "gl-head" },
      el("h3", { textContent: "📖 Szószedet – " + (document.getElementById("mangaTitle")?.textContent || slug) }),
      el("p", { textContent: "A nevek és kifejezések minden fordításnál (PadliCrome, Studio) automatikusan a fordító elé kerülnek, így minden részben ugyanúgy szerepelnek. A megjegyzésbe írhatod, ki az illető, vagy hogyan beszél." }));
    const th = el("div", { className: "gl-row gl-th" },
      el("span", { textContent: "Eredeti (ahogy a forrásban van)" }), el("span", { textContent: "Magyarul" }), el("span", { textContent: "Megjegyzés" }), el("span"));
    const addBtn = el("button", { type: "button", className: "gl-btn", textContent: "＋ Új sor" });
    const pasteBtn = el("button", { type: "button", className: "gl-btn", textContent: "📋 Beillesztés listából" });
    const paste = el("textarea", { className: "gl-paste", placeholder: "Soronként: Eredeti = Magyarul (megjegyzés)\npl. Sung Jinwoo = Szung Dzsinu (főszereplő, szűkszavú)", hidden: true });
    const pasteOk = el("button", { type: "button", className: "gl-btn", textContent: "Hozzáadás a listához", hidden: true });
    const notes = el("textarea", { className: "gl-notes", maxLength: 1500, value: data.notes || "",
      placeholder: "Általános tudnivalók a műről (pl. középkori hangvétel, a szereplők magázódnak)" });
    const body = el("div", { className: "gl-body" }, th, list,
      el("div", { className: "gl-tools" }, addBtn, pasteBtn), paste, pasteOk,
      el("label", { className: "gl-label", textContent: "Általános megjegyzés a fordítónak" }), notes);
    const msg = el("span", { className: "gl-msg", textContent: data.updatedAt
      ? `Utoljára módosította: ${data.updatedBy || "?"}, ${new Date(data.updatedAt).toLocaleString("hu-HU")}` : "Még nincs szószedet." });
    const cancel = el("button", { type: "button", className: "gl-btn", textContent: "Mégse" });
    const save = el("button", { type: "button", className: "gl-btn primary", textContent: "💾 Mentés" });
    const box = el("div", { className: "gl-box" }, head, body, el("div", { className: "gl-foot" }, msg, cancel, save));
    modal.append(back, box);
    document.body.append(modal);

    (data.entries || []).forEach(e => addRow(list, e));
    if (!data.entries?.length) addRow(list);

    const close = () => modal.remove();
    back.addEventListener("click", close);
    cancel.addEventListener("click", close);
    addBtn.addEventListener("click", () => addRow(list).querySelector("input").focus());
    pasteBtn.addEventListener("click", () => { paste.hidden = !paste.hidden; pasteOk.hidden = paste.hidden; if (!paste.hidden) paste.focus(); });
    pasteOk.addEventListener("click", () => {
      const items = parsePaste(paste.value);
      // az üres sorokat előbb kivesszük, hogy ne maradjon üres sor a lista elején
      list.querySelectorAll(".gl-row").forEach(r => { if (![...r.querySelectorAll("input")].some(i => i.value.trim())) r.remove(); });
      items.forEach(e => addRow(list, e));
      paste.value = ""; paste.hidden = true; pasteOk.hidden = true;
      msg.className = "gl-msg"; msg.textContent = `${items.length} sor hozzáadva – ne felejtsd el menteni.`;
    });
    save.addEventListener("click", async () => {
      const entries = [...list.querySelectorAll(".gl-row")].map(r => ({
        s: r.querySelector(".gl-s").value, t: r.querySelector(".gl-t").value, n: r.querySelector(".gl-n").value,
      })).filter(e => e.s.trim());
      save.disabled = true;
      try {
        const r = await fetch(`/api/padlicrome/glossary/${encodeURIComponent(slug)}`, {
          method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entries, notes: notes.value }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "Nem sikerült menteni");
        data = { ...data, entries, notes: notes.value, updatedAt: new Date().toISOString(), updatedBy: "te" };
        msg.className = "gl-msg ok"; msg.textContent = `✓ Elmentve (${d.count} bejegyzés).`;
        const b = document.getElementById("glossaryBtn");
        if (b) b.textContent = `📖 Szószedet${d.count ? ` (${d.count})` : ""}`;
        setTimeout(close, 900);
      } catch (e) {
        msg.className = "gl-msg err"; msg.textContent = e.message;
      } finally { save.disabled = false; }
    });
  }

  document.addEventListener("DOMContentLoaded", async () => {
    try {
      const me = await fetch("/api/auth/me").then(r => (r.ok ? r.json() : null));
      if (!me || !(me.role === "admin" || me.tier === "Admin" || me.tier === "Uploader" || me.can_upload)) return;
      const r = await fetch(`/api/padlicrome/glossary/${encodeURIComponent(slug)}`, { credentials: "include" });
      if (!r.ok) return;
      data = await r.json();
      if (!data.canEdit) return;
      document.head.append(el("style", { textContent: css }));
      const btn = el("button", { type: "button", className: "btn", id: "glossaryBtn",
        textContent: `📖 Szószedet${data.entries.length ? ` (${data.entries.length})` : ""}`,
        title: "A mű nevei és kifejezései a fordításhoz" });
      btn.addEventListener("click", open);
      const bar = document.querySelector(".action-bar");
      bar?.insertBefore(btn, document.getElementById("editWrapper"));
    } catch {}
  });
})();
