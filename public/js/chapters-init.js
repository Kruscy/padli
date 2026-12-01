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
  let isAdmin = false;
  try {
    const r = await fetch("/api/auth/me");
    if (r.ok) isAdmin = (await r.json())?.role === "admin";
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
    chapters.sort((a, b) => parseChapterNumber(a.folder) - parseChapterNumber(b.folder));

    const list = document.getElementById("chapters");
    const toggle = document.getElementById("chapterSortToggle");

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
          row.href = `/reader.html?slug=${encodeURIComponent(slug)}&chapter=${encodeURIComponent(ch.folder)}`;
        }
        const read = progress && progress.chapter === ch.folder;
        const status = document.createElement("span");
        status.className = `read ${read ? "yes" : "no"}`;
        status.textContent = ageBlocked ? "🔞" : (ch.locked ? "🔒" : (read ? "✅" : "⬜"));
        const title = document.createElement("span");
        title.className = "chapter-title";
        title.textContent = ch.folder;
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

    function setActiveToggleBtn(order) {
      toggle.querySelectorAll(".chapter-sort-btn").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.order === order);
      });
    }

    let currentOrder = getSavedSortOrder();
    setActiveToggleBtn(currentOrder);
    renderChapters(currentOrder);

    toggle.querySelectorAll(".chapter-sort-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        currentOrder = btn.dataset.order;
        localStorage.setItem(CHAPTER_SORT_KEY, currentOrder);
        setActiveToggleBtn(currentOrder);
        renderChapters(currentOrder);
      });
    });
  } catch (e) {
    console.error("Chapter load error", e);
  }
})();
