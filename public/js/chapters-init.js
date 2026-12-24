const STATUS_HU = {
  RELEASING:        { label: "Folyamatban", cls: "releasing" },
  FINISHED:         { label: "Befejezett",  cls: "finished"  },
  HIATUS:           { label: "Szünetel",    cls: "hiatus"    },
  CANCELLED:        { label: "Megszakadt",  cls: "cancelled" },
  NOT_YET_RELEASED: { label: "Hamarosan",  cls: "hiatus"    },
};

document.querySelectorAll(".chapters-tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".chapters-tab-btn").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".chapters-tab-panel").forEach(p => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab).classList.add("active");
  });
});

function parseChapterNumber(str) {
  const m = str.match(/\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : Infinity;
}

// Sorrend-preferencia megjegyzése (userenként, böngészőben) — minden
// manga oldalon ugyanazt a beállítást használja legközelebb is.
const CHAPTER_SORT_KEY = "chapterSortOrder";
function getSavedSortOrder() {
  const saved = localStorage.getItem(CHAPTER_SORT_KEY);
  return saved === "desc" ? "desc" : "asc";
}

(async () => {
  const slug = new URLSearchParams(location.search).get("slug");
  if (!slug) return;

  // Az adminok minden résznél látják, mikor oldódik fel (náluk nincs zárolva)
  let isAdmin = false, loggedIn = false;
  try {
    const r = await fetch("/api/auth/me");
    if (r.ok) { loggedIn = true; isAdmin = (await r.json())?.role === "admin"; }
  } catch {}

  let progress = null;
  try {
    const r = await fetch(`/api/progress/${slug}`);
    if (r.ok) progress = await r.json();
  } catch {}

  try {
    const res = await fetch(`/api/chapters/${slug}`);
    const data = await res.json();
    const chapters = data.chapters;
    const ageBlocked = !!data.ageBlocked;
    const canEditNames = !!data.canEditNames;   // a fejezetek megjelenő neve (pl. „S2 End”) — feltöltő/admin (2026-12-24)
    chapters.sort((a, b) => parseChapterNumber(a.folder) - parseChapterNumber(b.folder));

    const list = document.getElementById("chapters");
    const toggle = document.getElementById("chapterSortToggle");
    const quick = document.getElementById("chapterQuick");
    const searchInput = document.getElementById("chapterSearch");
    const searchMsg = document.getElementById("chapterSearchMsg");

    const readerUrl = ch => `/reader.html?slug=${encodeURIComponent(slug)}&chapter=${encodeURIComponent(ch.folder)}`;
    const canOpen = ch => !ageBlocked && !ch.locked;
    // Olvasottnak számít minden rész a legmesszebb olvasottig (2026-12-22; eddig csak az utolsó megnyitott)
    const highestNum = () => {
      const h = progress && (progress.highest_chapter || progress.chapter);
      return h ? parseChapterNumber(h) : -Infinity;
    };
    const isRead = ch => {
      if (!progress) return false;
      if (ch.folder === progress.chapter || ch.folder === progress.highest_chapter) return true;
      const n = parseChapterNumber(ch.folder);
      return Number.isFinite(n) && n <= highestNum();
    };

    /* Gyorsugrás (2026-12-22): hosszú listánál ne kelljen kikeresni, hol tartasz.
       A legmesszebb olvasott rész körül: előző / itt tartasz / következő. */
    function renderQuick() {
      if (!quick) return;
      quick.innerHTML = "";
      if (!chapters.length) { quick.hidden = true; return; }
      const ref = progress && (progress.highest_chapter || progress.chapter);
      let i = ref ? chapters.findIndex(c => c.folder === ref) : -1;
      if (ref && i < 0) {           // a rész azóta átnevezve: a legközelebbi kisebb sorszámú
        const n = parseChapterNumber(ref);
        chapters.forEach((c, k) => { if (parseChapterNumber(c.folder) <= n) i = k; });
      }
      const mk = (label, ch, cls) => {
        const a = document.createElement("a");
        a.className = `cq-item ${cls}`;
        const l = document.createElement("small"); l.textContent = label;
        const t = document.createElement("span"); t.textContent = ch.folder + (ch.locked && !ageBlocked ? " 🔒" : "");
        a.append(l, t);
        if (canOpen(ch)) a.href = readerUrl(ch);
        else { a.href = "#"; a.addEventListener("click", e => { e.preventDefault(); ageBlocked ? showAgeRestrictedModal() : showLockedModal(); }); }
        return a;
      };
      if (i < 0) {
        quick.append(mk("Kezdd az elején", chapters[0], "cq-next"));
      } else {
        if (i > 0) quick.append(mk("⬅ Előző", chapters[i - 1], "cq-prev"));
        quick.append(mk("📍 Itt tartasz", chapters[i], "cq-cur"));
        if (i < chapters.length - 1) quick.append(mk("Következő ➡", chapters[i + 1], "cq-next"));
        else {
          const done = document.createElement("div");
          done.className = "cq-item cq-done";
          done.textContent = "🎉 Az utolsó megjelent részig eljutottál";
          quick.append(done);
        }
      }
      quick.hidden = false;
    }

    /* Olvasottnak jelölöm idáig: a rész előtti jelölőre kattintva */
    async function markReadUntil(ch) {
      if (!confirm(`Olvasottnak jelölöd a „${ch.folder}” részig?\nA folytatás innen indul.`)) return;
      try {
        const r = await fetch("/api/progress/mark", {
          method: "POST", credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug, chapter: ch.folder }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { alert(d.error || "Nem sikerült menteni"); return; }
        progress = { ...(progress || {}), chapter: ch.folder, highest_chapter: ch.folder, page: 1 };
        renderQuick();
        renderChapters(currentOrder);
        if (searchInput?.value.trim()) applySearch();
        const badge = document.querySelector(".badge-progress");
        if (badge) badge.textContent = `📖 Eddig olvasva: ${ch.folder}`;
      } catch { alert("Nem sikerült menteni"); }
    }

    function renderChapters(order) {
      const ordered = order === "desc" ? [...chapters].reverse() : chapters;
      list.innerHTML = "";
      ordered.forEach(ch => {
        const row = document.createElement("a");
        row.className = "chapter-row";
        if (ageBlocked) {
          row.href = "#";
          row.classList.add("locked");
          row.addEventListener("click", (e) => { e.preventDefault(); showAgeRestrictedModal(); });
        } else if (ch.locked) {
          ch._availableIn = ch.unlocks_at ? Math.ceil((new Date(ch.unlocks_at) - new Date()) / 3600000) : 0;
          row.href = "#";
          row.classList.add("locked");
          row.addEventListener("click", (e) => { e.preventDefault(); showLockedModal(); });
        } else {
          row.href = readerUrl(ch);
        }
        row.dataset.folder = ch.folder;
        const read = isRead(ch);
        if (progress && ch.folder === (progress.highest_chapter || progress.chapter)) row.classList.add("current");
        const status = document.createElement("span");
        status.className = `read ${read ? "yes" : "no"}`;
        status.textContent = ageBlocked ? "🔞" : (ch.locked ? "🔒" : (read ? "✅" : "⬜"));
        if (loggedIn && !ageBlocked && !ch.locked) {
          status.classList.add("markable");
          status.title = "Olvasottnak jelölöm idáig";
          status.setAttribute("role", "button");
          status.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); markReadUntil(ch); });
        }
        const title = document.createElement("span");
        title.className = "chapter-title";
        title.textContent = ch.folder;
        if (ch.display_name) {
          const nm = document.createElement("span");
          nm.className = "chapter-name";
          nm.textContent = ch.display_name;
          title.append(" ", nm);
        }
        if (canEditNames) {
          const ed = document.createElement("span");
          ed.className = "chapter-name-edit";
          ed.textContent = "✏️";
          ed.title = "Megjelenő név (pl. S2 End, S3 Start)";
          ed.setAttribute("role", "button");
          ed.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); editChapterName(ch); });
          title.append(" ", ed);
        }
        const date = document.createElement("span");
        date.className = "scan-date";
        if (ch.locked && ch.unlocks_at) {
          date.textContent = ch._availableIn > 0 ? `⏳ ${ch._availableIn} óra múlva` : "Hamarosan";
          date.style.color = "#f59e0b";
        } else if (isAdmin && ch.unlocks_at && new Date(ch.unlocks_at) > new Date()) {
          const at = new Date(ch.unlocks_at);
          const left = Math.ceil((at - new Date()) / 3600000);
          date.textContent = `🔓 ${at.toLocaleString("hu-HU", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })} (${left} óra)`;
          date.title = `Mindenkinek feloldódik: ${at.toLocaleString("hu-HU")}`;
          date.style.color = "#f59e0b";
        } else if (ch.scanned_at) {
          date.textContent = new Date(ch.scanned_at).toISOString().slice(0, 10);
        } else {
          date.textContent = "—";
        }
        // Megnyitások száma (bejelentkezett olvasók, május 10. óta)
        const views = document.createElement("span");
        views.className = "chapter-views";
        const v = ch.views || 0;
        views.textContent = `👁 ${v.toLocaleString("hu-HU")}`;
        views.title = `${v.toLocaleString("hu-HU")} megnyitás (május 10. óta)\n${(ch.readers30 || 0).toLocaleString("hu-HU")} különböző olvasó az elmúlt 30 napban\n(csak bejelentkezett olvasók)`;
        row.append(status, title, views, date);
        list.appendChild(row);
      });
    }

    async function editChapterName(ch) {
      const v = prompt(`A(z) „${ch.folder}” megjelenő neve (pl. S2 End, S3 Start)\nÜresen hagyva törlődik (és az automatika sem írja vissza).`, ch.display_name || "");
      if (v === null) return;
      try {
        const r = await fetch("/api/chapter-name", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug, folder: ch.folder, name: v }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { alert(j.error || "Nem sikerült menteni."); return; }
        ch.display_name = j.display_name;
        renderChapters(currentOrder);
        if (searchInput?.value.trim()) applySearch();
      } catch { alert("Hálózati hiba, próbáld újra."); }
    }

    function setActiveToggleBtn(order) {
      toggle.querySelectorAll(".chapter-sort-btn").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.order === order);
      });
    }

    let currentOrder = getSavedSortOrder();
    setActiveToggleBtn(currentOrder);
    renderQuick();
    renderChapters(currentOrder);

    /* Részkereső (2026-12-22): számra vagy címre szűr; Enterre megnyitja az első találatot */
    const norm = s => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    function matches(ch, q) {
      if (!q) return true;
      if (/^\d+(\.\d+)?$/.test(q)) {
        const n = parseFloat(q);
        if (parseChapterNumber(ch.folder) === n) return true;
        return (ch.folder.match(/\d+(\.\d+)?/g) || []).some(x => parseFloat(x) === n);
      }
      return norm(ch.folder).includes(norm(q)) || (!!ch.display_name && norm(ch.display_name).includes(norm(q)));
    }
    function applySearch() {
      const q = searchInput.value.trim();
      let shown = 0;
      list.querySelectorAll(".chapter-row").forEach(row => {
        const ch = chapters.find(c => c.folder === row.dataset.folder);
        const ok = ch && matches(ch, q);
        row.style.display = ok ? "" : "none";
        if (ok) shown++;
      });
      searchMsg.textContent = q && !shown ? "Nincs ilyen rész." : (q ? `${shown} találat` : "");
    }
    if (searchInput) {
      searchInput.addEventListener("input", applySearch);
      searchInput.addEventListener("keydown", e => {
        if (e.key !== "Enter") return;
        const q = searchInput.value.trim();
        const hit = chapters.find(c => matches(c, q));
        if (!hit) return;
        if (canOpen(hit)) location.href = readerUrl(hit);
        else ageBlocked ? showAgeRestrictedModal() : showLockedModal();
      });
      if (chapters.length < 15) searchInput.closest(".chapter-search")?.setAttribute("hidden", "");
    }

    toggle.querySelectorAll(".chapter-sort-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        currentOrder = btn.dataset.order;
        localStorage.setItem(CHAPTER_SORT_KEY, currentOrder);
        setActiveToggleBtn(currentOrder);
        renderChapters(currentOrder);
        if (searchInput?.value.trim()) applySearch();
      });
    });
  } catch (e) {
    console.error("Chapter load error", e);
  }
})();
