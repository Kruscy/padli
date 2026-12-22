let currentManga = null;

// Leírásokban gyakran csak sima szövegként szerepel egy URL (pl. forrás-
// hivatkozás) — ezeket alakítjuk kattintható linkké, mielőtt sanitize-oljuk.
// A negatív lookbehind (nem előzheti meg idézőjel) elkerüli, hogy egy már
// meglévő href="..." attribútum értékét dupla <a>-ba csomagoljuk.
function autoLinkUrls(html) {
  return html.replace(/(?<!["'])(https?:\/\/[^\s<]+)/g, (url) => {
    const clean = url.replace(/[.,;:!?)\]]+$/, "");
    const trailing = url.slice(clean.length);
    return `<a href="${clean}" target="_blank" rel="noopener noreferrer">${clean}</a>${trailing}`;
  });
}

const ALT_TITLES_SHOWN = 4;

// Alternatív címek a cím alatt, kisebb betűvel. Ismétlés nélkül (kis-/nagybetű,
// írásjel nem számít), a fő cím kihagyásával; sok név esetén lenyitható.
function renderAltTitles(title, altTitles) {
  const el = document.getElementById("mangaAltTitles");
  if (!el) return;
  const norm = s => String(s).normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const seen = new Set([norm(title)]);
  const names = [];
  for (const n of altTitles || []) {
    const k = norm(n);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    names.push(String(n).trim());
  }
  if (!names.length) return;
  // Elöl a latin betűs (angol/romaji), utána a koreai/japán/kínai eredeti, a többi a végén
  const rank = n =>
    /^[\p{Script=Latin}\p{N}\p{P}\p{S}\s]+$/u.test(n) ? 0 :
    /[\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(n) ? 1 : 2;
  names.sort((x, y) => rank(x) - rank(y));

  const text = document.createElement("span");
  const show = all => {
    text.textContent = (all ? names : names.slice(0, ALT_TITLES_SHOWN)).join(" · ");
  };
  show(false);
  el.replaceChildren(text);

  if (names.length > ALT_TITLES_SHOWN) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "alt-titles-more";
    btn.textContent = `+${names.length - ALT_TITLES_SHOWN} további`;
    btn.addEventListener("click", () => {
      const open = btn.dataset.open !== "1";
      btn.dataset.open = open ? "1" : "0";
      show(open);
      btn.textContent = open ? "kevesebb" : `+${names.length - ALT_TITLES_SHOWN} további`;
    });
    el.appendChild(btn);
  }
  el.hidden = false;
}

(async () => {
  const slug = new URLSearchParams(location.search).get("slug");
  if (!slug) return;

  const mRes = await fetch(`/api/manga/${slug}`);
  currentManga = await mRes.json();

  document.getElementById("mangaTitle").textContent = currentManga.title;
  renderAltTitles(currentManga.title, currentManga.alt_titles);
  document.getElementById("coverImg").src = currentManga.cover_url || "/assets/no-cover.png";
  document.getElementById("description").innerHTML = DOMPurify.sanitize(
    autoLinkUrls(currentManga.description || ""),
    { ALLOWED_TAGS: ["br","b","i","em","strong","p","a"], ALLOWED_ATTR: ["href","target","rel"] }
  );

  const infoBar = document.getElementById("mangaInfoBar");
  if (currentManga.status) {
    const s = STATUS_HU[currentManga.status] || { label: currentManga.status, cls: "" };
    const badge = document.createElement("span");
    badge.id = "statusBadge";
    badge.className = `manga-badge badge-status ${s.cls}`;
    badge.textContent = s.label;
    infoBar.appendChild(badge);
  }
  if (currentManga.average_score) {
    const badge = document.createElement("span");
    badge.className = "manga-badge badge-score";
    badge.textContent = `⭐ ${(currentManga.average_score/10).toFixed(1)}/10`;
    infoBar.appendChild(badge);
  }
  if (currentManga.total_chapters) {
    const badge = document.createElement("span");
    badge.className = "manga-badge badge-chapters";
    badge.textContent = `📚 ${currentManga.total_chapters} fejezet`;
    infoBar.appendChild(badge);
  }

  const genresEl = document.getElementById("genres");
  genresEl.innerHTML = "";
  (currentManga.genres || []).forEach(g => {
    const s = document.createElement("span");
    s.className = "genre-tag";
    s.textContent = g;
    genresEl.appendChild(s);
  });
  if ((currentManga.genres || []).some(g => g === "Hentai" || g === "Ecchi")) {
    const badge = document.createElement("span");
    badge.className = "manga-badge badge-adult";
    badge.style.cssText = "background:#dc2626; color:#fff; font-weight:700;";
    badge.textContent = "🔞 18+";
    document.getElementById("mangaInfoBar").appendChild(badge);
  }

  const tagsEl = document.getElementById("tags");
  tagsEl.innerHTML = "";
  (currentManga.tags || []).forEach(t => {
    const s = document.createElement("span");
    s.className = "tag-item";
    s.textContent = t;
    tagsEl.appendChild(s);
  });
 // FORDÍTÓ
  if (currentManga.uploaders?.length) {
    const uploaderBar = document.createElement("div");
    uploaderBar.style.cssText = "margin-bottom:0.5rem; font-size:0.85rem; color:#aaa; display:flex; align-items:center; gap:6px;";
    uploaderBar.innerHTML = `
      🎌 Fordító:
      ${currentManga.uploaders.map(u =>
        `<span style="background:#1a2e1a; color:#86efac; font-weight:600; padding:2px 10px; border-radius:999px; font-size:0.78rem;">${u}</span>`
      ).join("")}
    `;
    const infoBar = document.getElementById("mangaInfoBar");
    infoBar.parentNode.insertBefore(uploaderBar, infoBar);
  }


   try {
    const recRes = await fetch(`/api/manga/${slug}/recommendations`);
    const recs = await recRes.json();
    const recGrid = document.getElementById("recGrid");
    recGrid.innerHTML = "";
    if (!recs.length) {
      recGrid.innerHTML = "<p class='rec-empty'>Nincs ajánlott mű.</p>";
    } else {
      recs.forEach(r => {
        const card = document.createElement("a");
        card.className = "rec-card";
        card.href = r.local_slug ? `/chapters.html?slug=${encodeURIComponent(r.local_slug)}` : "#";
        if (!r.local_slug) {
          card.classList.add("rec-card-no-link"); card.title = "Nincs meg nálunk";
          // Adatlap magyar leírással + kívánságlista (2026-12-22, rec-info.js)
          if (r.anilist_id) {
            card.classList.add("rec-card-info"); card.dataset.anilist = r.anilist_id; card.title = "Nincs meg nálunk — kattints az adatlapért";
            const badge = document.createElement("span"); badge.className = "rec-badge"; badge.textContent = "Nincs nálunk";
            card.append(badge);
          }
        }
        const img = document.createElement("img");
        img.src = r.cover_url || "/assets/no-cover.png";
        img.loading = "lazy";
        const title = document.createElement("div");
        title.className = "rec-card-title";
        title.textContent = r.title || "—";
        card.append(img, title);
        recGrid.appendChild(card);
      });
    }
  } catch {}
})();
