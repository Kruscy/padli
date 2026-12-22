/* Olvasó kiegészítések (2026-12-22)
   1) Képszélesség-csúszka (görgetős módban, asztalon): eszközönként megjegyzi.
   2) A legutolsó megjelent rész végén értékelés-kérés, ha még nem értékelte. */
(() => {
  const qs = new URLSearchParams(location.search);
  const slug = qs.get("slug");
  if (!slug) return;

  /* ── 1) Képszélesség ─────────────────────────────────────── */
  const W_KEY = "reader_width_px";
  const W_MIN = 360, W_MAX = 1800, W_DEF = 900;
  const applyWidth = w => document.documentElement.style.setProperty("--reader-w", w >= W_MAX ? "100%" : `${w}px`);
  const saved = parseInt(localStorage.getItem(W_KEY) || "", 10);
  if (saved >= W_MIN && saved <= W_MAX) applyWidth(saved);

  function initWidthControl() {
    const center = document.querySelector(".bottombar-center");
    if (!center || window.innerWidth <= 768) return;     // mobilon mindig teljes szélesség
    const btn = document.createElement("button");
    btn.className = "btn-icon";
    btn.id = "btnWidth";
    btn.title = "Képszélesség";
    btn.textContent = "↔";
    const pop = document.createElement("div");
    pop.className = "width-pop";
    pop.hidden = true;
    const cur = saved >= W_MIN && saved <= W_MAX ? saved : W_DEF;
    const label = document.createElement("span");
    const range = document.createElement("input");
    Object.assign(range, { type: "range", min: W_MIN, max: W_MAX, step: 20, value: cur });
    const reset = document.createElement("button");
    reset.type = "button"; reset.className = "width-reset"; reset.textContent = "Alap";
    const show = w => { label.textContent = w >= W_MAX ? "Teljes szélesség" : `${w} px`; };
    show(cur);
    range.addEventListener("input", () => { const w = +range.value; applyWidth(w); show(w); localStorage.setItem(W_KEY, String(w)); });
    reset.addEventListener("click", () => { range.value = W_DEF; applyWidth(W_DEF); show(W_DEF); localStorage.removeItem(W_KEY); });
    pop.append(label, range, reset);
    btn.addEventListener("click", e => { e.stopPropagation(); pop.hidden = !pop.hidden; });
    document.addEventListener("click", e => { if (!pop.hidden && !pop.contains(e.target) && e.target !== btn) pop.hidden = true; });
    center.insertBefore(btn, center.firstChild);
    document.body.append(pop);
  }

  /* ── 2) Értékelés a legutolsó rész végén ─────────────────── */
  async function initEndRating() {
    // A reader.js tölti be a részlistát (globális `chapters`, `chapter`); megvárjuk
    let list = [];
    for (let i = 0; i < 60; i++) {
      try { if (typeof chapters !== "undefined" && chapters.length) { list = chapters; break; } } catch {}
      await new Promise(r => setTimeout(r, 250));
    }
    if (!list.length) return;
    const cur = (typeof chapter !== "undefined" && chapter) || qs.get("chapter");
    if (!cur || list[list.length - 1].folder !== cur) return;

    let rating;
    try {
      const r = await fetch(`/api/rating/${encodeURIComponent(slug)}`, { credentials: "include" });
      if (!r.ok) return;                                    // nincs bejelentkezve
      rating = await r.json();
    } catch { return; }
    if (rating?.user_rating) return;                        // már értékelte

    let finished = false;
    try {
      const m = await fetch(`/api/manga/${encodeURIComponent(slug)}`).then(r => r.json());
      finished = m?.status === "FINISHED";
    } catch {}

    const box = document.createElement("div");
    box.className = "end-rating";
    const h = document.createElement("div");
    h.className = "er-title";
    h.textContent = finished ? "🎉 A mű végére értél! Mennyire tetszett?" : "🎉 Utolérted a legfrissebb részt! Mennyire tetszik eddig?";
    const row = document.createElement("div");
    row.className = "er-row";
    const label = document.createElement("div");
    label.className = "er-label";
    label.textContent = "Kattints a padlizsánokra (1–10)";
    const eggs = Array.from({ length: 10 }, (_, i) => {
      const s = document.createElement("span");
      s.className = "er-egg"; s.textContent = "🍆"; s.dataset.val = i + 1;
      s.title = `${i + 1}/10`;
      s.addEventListener("mouseenter", () => eggs.forEach((e, k) => e.classList.toggle("on", k <= i)));
      s.addEventListener("click", async () => {
        try {
          const r = await fetch(`/api/rating/${encodeURIComponent(slug)}`, {
            method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ rating: i + 1 }),
          });
          const d = await r.json().catch(() => ({}));
          if (!r.ok || !d.ok) throw new Error();
          row.remove();
          label.textContent = `Köszönjük! ${i + 1}/10 🍆 — az értékelésed segít másoknak választani.`;
          label.classList.add("ok");
        } catch { label.textContent = "Nem sikerült menteni, próbáld újra."; }
      });
      return s;
    });
    row.addEventListener("mouseleave", () => eggs.forEach(e => e.classList.remove("on")));
    row.append(...eggs);
    box.append(h, row, label);
    document.getElementById("pages")?.after(box);
  }

  const start = () => { initWidthControl(); initEndRating(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
