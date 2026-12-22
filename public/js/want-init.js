(async () => {
  const grid = document.getElementById("grid");
  if (!grid) return;

  /* ===== WANT TO READ LISTA ===== */
  let mangas = [];
  try {
    const res = await fetch("/api/want");
    if (!res.ok) return;
    mangas = await res.json();
  } catch (e) {
    console.error("Want list load error", e);
    return;
  }

  grid.innerHTML = "";
  /* 12-22: darabszám + üres állapot */
  const cnt = document.getElementById("shelfCount");
  if (cnt) cnt.textContent = mangas.length ? `${mangas.length} mű` : "";
  if (!mangas.length) {
    grid.innerHTML = '<div class="shelf-empty">Még üres a polcod. Egy mű adatlapján a ⭐ gombbal teheted fel.</div>';
    return;
  }

  /* ===== PROGRESS MAP ===== */
  // Az összes olvasási állás egy kérésben (korábban mangánként külön kérés)
  const progressMap = {};
  try {
    const r = await fetch("/api/progress/_all");
    if (r.ok) {
      const all = await r.json();
      for (const m of mangas) {
        const p = all[m.slug];
        if (p && p.chapter) progressMap[m.slug] = p;
      }
    }
  } catch {}

  /* ===== RENDER ===== */
  mangas.forEach(m => {
    const card = document.createElement("div");
    card.className = "card";

    /* --- COVER --- */
    const cover = document.createElement("div");
    cover.className = "cover";

    const img = document.createElement("img");
    img.src = m.cover_url || "/assets/no-cover.png";
    img.loading = "lazy";

    cover.appendChild(img);

    // kattintás a képre
    cover.addEventListener("click", () => {
      const p = progressMap[m.slug];
      if (p) {
        location.href =
          `/reader.html?slug=${encodeURIComponent(m.slug)}` +
          `&chapter=${encodeURIComponent(p.chapter)}` +
          `&page=${p.page}`;
      } else {
        location.href = `/chapters.html?slug=${encodeURIComponent(m.slug)}`;
      }
    });

    // badge, ha van progress
    if (progressMap[m.slug]) {
      const badge = document.createElement("div");
      badge.className = "continue-badge";
      badge.textContent = "▶ Folytatás";
      cover.appendChild(badge);
    }

    /* --- TITLE --- */
    const title = document.createElement("div");
    title.className = "title";
    title.textContent = m.title;

    title.addEventListener("click", () => {
      location.href = `/chapters.html?slug=${encodeURIComponent(m.slug)}`;
    });

    card.appendChild(cover);
    card.appendChild(title);
    // 12-22: hol tartasz
    const pr = progressMap[m.slug];
    if (pr) {
      const n = String(pr.chapter).match(/\d+(?:[.,]\d+)?/);
      const line = document.createElement("div");
      line.className = "shelf-prog";
      line.textContent = n ? `📖 ${String(parseFloat(n[0].replace(",", "."))).replace(".", ",")}. résznél` : "📖 Elkezdve";
      card.appendChild(line);
    }
    grid.appendChild(card);
  });
})();
