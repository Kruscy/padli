/* Hasonló művek: a nálunk nem szereplő mű adatlapja (2026-12-22).
   Borító, magyar leírás, műfajok, címkék, és egy gombbal kívánságlistára tehető. */
(() => {
  const css = `
  .ri-modal { position: fixed; inset: 0; z-index: 9000; display: flex; align-items: center; justify-content: center; padding: 12px; }
  .ri-back { position: absolute; inset: 0; background: rgba(0,0,0,.7); }
  .ri-box { position: relative; background: #11151c; border: 1px solid #2a2a3e; border-radius: 16px; width: min(760px, 100%); max-height: 92vh; overflow-y: auto; color: #e2e8f0; font-family: Poppins, sans-serif; }
  .ri-close { position: absolute; top: 10px; right: 12px; background: rgba(15,23,42,.8); border: none; color: #cbd5e1; font-size: 1.1rem; width: 34px; height: 34px; border-radius: 50%; cursor: pointer; z-index: 2; }
  .ri-top { display: flex; gap: 18px; padding: 20px; }
  .ri-cover { width: 170px; flex-shrink: 0; aspect-ratio: 3/4; object-fit: cover; border-radius: 10px; background: #1e293b; }
  .ri-main { flex: 1; min-width: 0; }
  .ri-title { font-size: 1.25rem; font-weight: 700; margin: 0 30px 2px 0; line-height: 1.3; }
  .ri-sub { color: #94a3b8; font-size: .8rem; margin-bottom: 10px; }
  .ri-badges { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
  .ri-badge { background: #1e293b; color: #cbd5e1; font-size: .75rem; font-weight: 600; padding: 3px 10px; border-radius: 999px; }
  .ri-badge.st { background: #14532d; color: #86efac; }
  .ri-badge.sc { background: #2d1b69; color: #c4b5fd; }
  .ri-chips { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
  .ri-genre { background: #1e293b; color: #7dd3fc; font-size: .72rem; font-weight: 600; padding: 3px 9px; border-radius: 999px; }
  .ri-tag { background: #1a1a2e; color: #a78bfa; font-size: .72rem; font-weight: 600; padding: 3px 9px; border-radius: 999px; }
  .ri-desc { padding: 0 20px 6px; color: #cbd5e1; font-size: .9rem; line-height: 1.6; white-space: pre-line; }
  .ri-note { padding: 0 20px; color: #64748b; font-size: .72rem; }
  .ri-foot { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 14px 20px 20px; }
  .ri-wish { background: #7c3aed; color: #fff; border: none; border-radius: 999px; padding: 10px 20px; font-weight: 700; cursor: pointer; font-family: inherit; font-size: .9rem; }
  .ri-wish:disabled { background: #334155; cursor: default; }
  .ri-link { color: #a78bfa; font-size: .82rem; text-decoration: none; }
  .ri-msg { color: #86efac; font-size: .85rem; }
  .ri-load { padding: 50px; text-align: center; color: #94a3b8; }
  @media (max-width: 560px) { .ri-top { flex-direction: column; align-items: center; text-align: center; } .ri-cover { width: 150px; } .ri-badges, .ri-chips { justify-content: center; } .ri-title { margin-right: 0; } }`;
  document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

  async function open(anilistId, fallback) {
    const box = el("div", { className: "ri-box" }, el("div", { className: "ri-load", textContent: "Adatlap betöltése…" }));
    const modal = el("div", { className: "ri-modal" }, el("div", { className: "ri-back" }), box);
    const close = () => { modal.remove(); document.removeEventListener("keydown", esc); };
    const esc = e => { if (e.key === "Escape") close(); };
    modal.firstChild.addEventListener("click", close);
    document.addEventListener("keydown", esc);
    document.body.append(modal);

    let d;
    try {
      const r = await fetch(`/api/rec-info/${encodeURIComponent(anilistId)}`, { credentials: "include" });
      d = await r.json();
      if (!r.ok) throw new Error(d.error || "Nem sikerült betölteni");
    } catch (e) {
      box.innerHTML = "";
      box.append(el("div", { className: "ri-load", textContent: e.message }));
      return;
    }
    box.innerHTML = "";
    const x = el("button", { className: "ri-close", type: "button", textContent: "✕", title: "Bezárás" });
    x.addEventListener("click", close);
    const badges = el("div", { className: "ri-badges" });
    if (d.kind) badges.append(el("span", { className: "ri-badge", textContent: d.kind }));
    if (d.statusHu) badges.append(el("span", { className: "ri-badge st", textContent: d.statusHu }));
    if (d.chapters) badges.append(el("span", { className: "ri-badge", textContent: `${d.chapters} rész` }));
    if (d.year) badges.append(el("span", { className: "ri-badge", textContent: String(d.year) }));
    if (d.score) badges.append(el("span", { className: "ri-badge sc", textContent: `⭐ ${d.score}%` }));
    if (d.isAdult) badges.append(el("span", { className: "ri-badge", textContent: "🔞 18+" }));
    const genres = el("div", { className: "ri-chips" }, ...d.genres.map(g => el("span", { className: "ri-genre", textContent: g })));
    const tags = el("div", { className: "ri-chips" }, ...d.tags.map(t => el("span", { className: "ri-tag", textContent: t })));
    const sub = [d.romaji && d.romaji !== d.title ? d.romaji : null, d.native].filter(Boolean).join(" · ");
    const main = el("div", { className: "ri-main" }, el("h3", { className: "ri-title", textContent: d.title }),
      el("div", { className: "ri-sub", textContent: sub }), badges, genres, tags);
    const cover = el("img", { className: "ri-cover", src: d.cover || fallback?.cover || "/assets/no-cover.png", alt: "" });
    const desc = el("div", { className: "ri-desc", textContent: d.descriptionHu || d.description || "Nincs leírás." });
    const note = d.descriptionHu ? el("div", { className: "ri-note", textContent: "A leírást gépi fordítással készítettük az AniList angol szövegéből." })
      : el("div", { className: "ri-note", textContent: d.description ? "Magyar fordítás most nem érhető el — az eredeti leírás látható." : "" });

    const wish = el("button", { className: "ri-wish", type: "button" });
    const msg = el("span", { className: "ri-msg" });
    const w = d.wishlist;
    if (!w) wish.textContent = "⭐ Kívánságlistára teszem";
    else if (w.liked) { wish.textContent = "🍆 Már kérted"; wish.disabled = true; }
    else wish.textContent = `🍆 Én is kérem (${w.likes} kérés)`;
    if (w?.claimed) msg.textContent = "Egy fordító már elvállalta!";
    wish.addEventListener("click", async () => {
      wish.disabled = true;
      try {
        const r = await fetch("/api/wishlist", { method: "POST", credentials: "include",
          headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source: "anilist", id: d.id }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "Nem sikerült");
        wish.textContent = j.alreadyExists ? "🍆 Kérésed hozzáadva" : "✓ Fent van a kívánságlistán";
        msg.textContent = j.alreadyExists ? "Már fent volt, a te kérésed is beszámít." : "Köszönjük! A fordítók látni fogják.";
      } catch (e) { wish.disabled = false; msg.style.color = "#f87171"; msg.textContent = e.message; }
    });
    const links = el("div", { style: "margin-left:auto;display:flex;gap:12px" },
      el("a", { className: "ri-link", href: "/wishlist.html", textContent: "Kívánságlista →" }),
      el("a", { className: "ri-link", href: d.siteUrl || `https://anilist.co/manga/${d.id}`, target: "_blank", rel: "noopener", textContent: "AniList ↗" }));
    box.append(x, el("div", { className: "ri-top" }, cover, main), desc, note, el("div", { className: "ri-foot" }, wish, msg, links));
  }

  document.addEventListener("click", e => {
    const card = e.target.closest?.(".rec-card-info[data-anilist]");
    if (!card) return;
    e.preventDefault();
    open(card.dataset.anilist, { cover: card.querySelector("img")?.src });
  });
})();
