/* ============================================================
   reader.js - PadlizsanFanSub olvasó
   ============================================================ */

history.scrollRestoration = "manual";

const params   = new URLSearchParams(location.search);
const slug     = params.get("slug");
let chapter    = params.get("chapter");
let startPage  = parseInt(params.get("page") || "0", 10);

const pagesEl  = document.getElementById("pages");
const isMobile = window.innerWidth <= 768;

/* ── OLVASÁSI MÓD ────────────────────────────────────────── */
// Preferencia mentés: userenként, platformonként
const PREF_KEY = `reader_mode_${isMobile ? "mobile" : "desktop"}`;

const MODES = ["scroll", "book"];
let readMode = localStorage.getItem(PREF_KEY) || (isMobile ? "scroll" : "scroll");
let bookPageIndex = 0; // melyik oldalpárnál tartunk könyv módban

function setMode(mode) {
  readMode = mode;
  localStorage.setItem(PREF_KEY, mode);
  document.body.classList.toggle("mode-book", mode === "book");
  pagesEl.className = "mode-" + mode;

  if (mode === "book") {
    renderBookView();
  }

  // Gomb aktív állapot
  document.querySelectorAll(".btn-mode").forEach(b => {
    b.classList.toggle("active", b.dataset.mode === mode);
  });
}

/* ── PROGRESS ────────────────────────────────────────────── */
let lastSavedPage = 0;
let lastSent      = 0;
let saveTimeout   = null;
let allFiles      = []; // betöltött fájlnévlista
let currentLibrary = ""; // library neve az image URL-hez
let fixVersions   = {}; // { filename: unix_timestamp } — javított képek cache-bust
let chapterVersion = null; // ha be van állítva, minden kép ezt kapja ?v= paraméterként
let chapters      = [];

function getCurrentPage() {
  if (readMode === "book") return bookPageIndex + 1;

  // Wrap diveket használunk (nem img-et): a hidden képek rect.top=0, ami
  // félreviszi a számolást töltés közben — a wrap mindig layoutban van.
  // Csak a közvetlen gyerekeket kérdezzük le (>), mert a benne lévő <img>-en
  // is data-index van — descendant szelektorral duplán számolna.
  const wraps = [...document.querySelectorAll("#pages > [data-index]")];
  let current = 1;
  const mid = window.innerHeight / 2;

  wraps.forEach((wrap, i) => {
    if (wrap.getBoundingClientRect().top < mid) current = i + 1;
  });

  return current;
}

// AniList-szinkront csak összekötött fióknál küldünk (oldalbetöltésenként
// egyszer kérdezzük le). Ha az állapot nem kérhető le (nem 401), inkább
// küldjük, hogy a szinkron ne vesszen el.
let anilistConnectedPromise = null;
function isAnilistConnected() {
  if (!anilistConnectedPromise) {
    anilistConnectedPromise = fetch("/api/anilist/status")
      .then(r => r.status === 401 ? { connected: false } : r.ok ? r.json() : { connected: true })
      .then(d => !!d.connected)
      .catch(() => true);
  }
  return anilistConnectedPromise;
}

async function saveProgress(page) {
  if (!chapter || !page || page === lastSavedPage) return;
  clearTimeout(saveTimeout);
  saveTimeout = setTimeout(async () => {
    try {
      await fetch("/api/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, chapter, page })
      });
      if (await isAnilistConnected()) {
        await fetch("/api/anilist/queue", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug, chapter })
        });
      }
      lastSavedPage = page;
    } catch {}
  }, 600);
}

// Azonnali mentés navigálás előtt (saveProgress debounced, navigation nem várja meg)
async function saveProgressNow(page) {
  if (!chapter || !page) return;
  clearTimeout(saveTimeout);
  try {
    await fetch("/api/progress", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, chapter, page })
    });
    lastSavedPage = page;
  } catch {}
}

window.addEventListener("scroll", () => {
  const now = Date.now();
  if (now - lastSent > 2000) {
    saveProgress(getCurrentPage());
    lastSent = now;
  }
});

/* ── PROGRESS BETÖLTÉS ───────────────────────────────────── */
async function loadProgress() {
  if (!slug) return;
  try {
    // Ha chapter már meg van adva az URL-ben, azt töltjük be
    // Ha nincs chapter, az API adja vissza az utolsót
    const url = chapter
      ? `/api/progress?slug=${slug}&chapter=${encodeURIComponent(chapter)}`
      : `/api/progress?slug=${slug}`;

    const res  = await fetch(url);
    if (!res.ok) return;
    const data = await res.json();

    if (!data || !data.chapter) return;

    if (!chapter) {
      // Nincs chapter az URL-ben → mentsük el és töltjük be
      chapter   = data.chapter;
      startPage = data.page || 0;
    } else if (chapter === data.chapter) {
      // Ugyanaz a fejezet → folytatjuk ahol abbahagytuk, de ?page= URL param elsőbbséget kap
      if (startPage === 0) startPage = data.page || 0;
    }
    // Ha más fejezet → az URL-ben lévőt töltjük be (szándékos navigálás)
  } catch (err) {
    console.error("PROGRESS LOAD ERROR:", err);
  }
}

/* ── LAKAT OLDAL ─────────────────────────────────────────── */
async function showLockPage(targetSlug) {
  let patreonConnected = false;
  try {
    const ps = await fetch("/api/patreon/status", { credentials: "include" });
    if (ps.ok) { const d = await ps.json(); patreonConnected = !!d.connected; }
  } catch {}

  // paywall.js module-ként töltődik — várunk rá max 2s
  if (!window._buildPaywallHTML) {
    await new Promise(r => {
      const t = setInterval(() => { if (window._buildPaywallHTML) { clearInterval(t); r(); } }, 50);
      setTimeout(() => { clearInterval(t); r(); }, 2000);
    });
  }
  const paywallHTML = window._buildPaywallHTML
    ? window._buildPaywallHTML({ patreonConnected })
    : `<p>Ez a fejezet támogatói tartalom. <a href="/settings.html">Előfizetés</a></p>`;

  // Overlay modal — ugyanolyan mint a chapters oldalon
  const existing = document.getElementById("readerLockModal");
  if (existing) existing.remove();

  const modal = document.createElement("div");
  modal.id = "readerLockModal";
  modal.className = "locked-modal";
  modal.innerHTML = `
    <div class="locked-backdrop"></div>
    <div class="locked-box">
      ${paywallHTML}
      <button class="lock-close">
        ← Vissza a fejezetlistához
      </button>
    </div>
  `;
  // A slug az URL-ből jön — inline onclick-be fűzve kitörhetett a
  // JS-stringből (reflektált XSS); most eseményfigyelő, kódolt URL-lel
  modal.querySelector(".lock-close").addEventListener("click", () => {
    location.href = `/chapters.html?slug=${encodeURIComponent(targetSlug || slug)}`;
  });
  document.body.appendChild(modal);
}

/* ── HIBAOLDAL (fejezet nem található / szerverhiba) ──────── */
function showErrorPage(message) {
  const existing = document.getElementById("readerLockModal");
  if (existing) existing.remove();

  const modal = document.createElement("div");
  modal.id = "readerLockModal";
  modal.className = "locked-modal";
  modal.innerHTML = `
    <div class="locked-backdrop"></div>
    <div class="locked-box">
      <p>${message}</p>
      <button class="lock-close">
        ← Vissza a fejezetlistához
      </button>
    </div>
  `;
  modal.querySelector(".lock-close").addEventListener("click", () => {
    location.href = `/chapters.html?slug=${encodeURIComponent(slug)}`;
  });
  document.body.appendChild(modal);
}

/* ── KÉPEK BETÖLTÉSE (prioritásos, szekvenciális) ─────────── */
async function loadPages() {
  let res;
  try {
    res = await fetch(`/api/pages/${slug}/${chapter}`);
  } catch {
    showErrorPage("Hálózati hiba történt a fejezet betöltése közben. Próbáld újra később.");
    return false;
  }

  if (res.status === 429) {   // tömeges letöltés elleni korlát (2026-12-24)
    const errData = await res.clone().json().catch(() => ({}));
    showErrorPage(errData.message || "Túl sok fejezetet nyitottál meg rövid idő alatt. Várj néhány percet, utána folytathatod.");
    return false;
  }

  if (res.status === 403) {
    const errData = await res.clone().json().catch(() => ({}));
    if (errData.error === "age_restricted") {
      showErrorPage("🔞 Ez a tartalom csak 18 éven felülieknek elérhető. A fiókodhoz rögzített születési dátum alapján jelenleg nem férhetsz hozzá.");
    } else {
      await showLockPage(slug);
    }
    return false;
  }

  if (!res.ok) {
    showErrorPage("A fejezet nem található. Lehet, hogy törölve vagy átnevezve lett.");
    return false;
  }

  let data;
  try {
    data = await res.json();
  } catch {
    showErrorPage("Hibás válasz érkezett a szervertől. Próbáld újra később.");
    return false;
  }

  allFiles = Array.isArray(data.pages) ? data.pages : [];
  currentLibrary = data.library;
  fixVersions = data.fixVersions || {};
  chapterVersion = data.chapterVersion || null;

  if (!allFiles.length) {
    showErrorPage("Ehhez a fejezethez jelenleg nincsenek elérhető oldalak.");
    return false;
  }

  // A mentett/URL-ben kapott oldalszám nagyobb is lehet, mint a fejezet
  // jelenlegi oldalszáma (pl. újraszkennelt, rövidebb verzió, vagy a
  // duplikátum-javítás miatt egy másik változat töltődött be) — enélkül
  // egy nem létező indexre hivatkozva a lapépítés elszáll.
  if (startPage > allFiles.length) {
    startPage = allFiles.length;
  }

  if (readMode === "book") {
    buildBookPages();
  } else {
    buildScrollPages();
  }

  return true;
}

function buildScrollPages() {
  pagesEl.innerHTML = "";
  pagesEl.className = "mode-scroll";

  if (startPage === 0) window.scrollTo(0, 0);

  // Prioritásos betöltés: startPage körüli képek először
  const order = priorityOrder(allFiles.length, startPage > 0 ? startPage - 1 : 0);

  // Placeholder-ek létrehozása
  const imgEls = allFiles.map((f, i) => {
    const wrap = document.createElement("div");
    wrap.dataset.index = i;

    const img = document.createElement("img");
    img.dataset.src = `/api/image/${currentLibrary}/${slug}/${chapter}/${encodeURIComponent(f)}?r2=1${chapterVersion ? `&v=${chapterVersion}` : (fixVersions[f] ? `&v=${fixVersions[f]}` : "")}`;
    img.dataset.index = i;
    img.style.display = "none";

    const ph = document.createElement("div");
    ph.className = "img-placeholder";
    ph.style.aspectRatio = "3/4";

    wrap.appendChild(ph);
    wrap.appendChild(img);
    pagesEl.appendChild(wrap);

    return { img, ph, wrap };
  });

  // Sorban betöltjük prioritás szerint
  loadImagesInOrder(order, imgEls, startPage);
}

function buildBookPages() {
  if (scrollLoader) { scrollLoader.stop(); scrollLoader = null; } // görgetős mód betöltője leáll
  pagesEl.style.overflowAnchor = "";
  pagesEl.innerHTML = "";
  pagesEl.className = "mode-book";

  allFiles.forEach((f, i) => {
    const div = document.createElement("div");
    div.className = "book-page";
    div.dataset.index = i;

    const img = document.createElement("img");
    img.dataset.src = `/api/image/${currentLibrary}/${slug}/${chapter}/${encodeURIComponent(f)}?r2=1${chapterVersion ? `&v=${chapterVersion}` : (fixVersions[f] ? `&v=${fixVersions[f]}` : "")}`;
    img.alt = "";

    div.appendChild(img);
    pagesEl.appendChild(div);
  });

  bookPageIndex = startPage > 0 ? startPage - 1 : 0;
  renderBookView();
}

function priorityOrder(total, pivot) {
  // pivot körüli indexek először, majd előre és hátra váltakozva
  const order = [];
  order.push(pivot);
  let lo = pivot - 1, hi = pivot + 1;
  while (lo >= 0 || hi < total) {
    if (hi < total)  order.push(hi++);
    if (lo >= 0)     order.push(lo--);
  }
  return order;
}

/* ── Ablakos képbetöltés (2026-11-08) ─────────────────────────
   Korábban a fejezet ÖSSZES képe letöltődött (2–3 párhuzamosan), akkor is,
   ha az olvasó a 3. oldalnál abbahagyta — a képek a szerveren keresztül
   jönnek (paywall-proxy), ez feleslegesen terhelte a szervert és a
   mobilnetet. Ráadásul a kezdőoldal FÖLÖTTI képek is betöltődtek, és a
   magasságuk változása ugráltatta az oldalt.
   Most csak az aktuális oldal körüli ablak töltődik: 1 oldallal előtte,
   AHEAD oldallal utána; görgetéskor az ablak vándorol. A még nem betöltött
   helyőrzők az első betöltött kép arányát veszik fel (kisebb ugrás), a
   látómező fölött megnőtt képek miatt pedig korrigáljuk a görgetést. */
const LOAD_AHEAD = isMobile ? 4 : 6;
const LOAD_BEHIND = 1;
const LOAD_PARALLEL = isMobile ? 2 : 3;
let scrollLoader = null;

function loadImagesInOrder(order, imgEls, scrollTarget) {
  if (scrollLoader) scrollLoader.stop();
  const targetIdx = scrollTarget > 0 ? scrollTarget - 1 : 0;
  const state = imgEls.map(() => "idle"); // idle | loading | done | error
  let inFlight = 0;
  let scrollDone = targetIdx === 0;
  let stopped = false;
  let ratioSet = false;
  pagesEl.style.overflowAnchor = "none"; // a korrekciót mi végezzük (Safari nem tud scroll-anchoringot)

  // Aktuális oldal: amíg a kezdőoldalra nem görgettünk, az a középpont
  const currentIdx = () => scrollDone ? Math.max(0, getCurrentPage() - 1) : targetIdx;

  function pickNext() {
    const cur = currentIdx();
    // előre haladva a legközelebbi, utána a mögötte lévő egy
    for (let k = 0; k <= LOAD_AHEAD; k++) {
      const i = cur + k;
      if (i < imgEls.length && state[i] === "idle") return i;
      if (k > 0 && k <= LOAD_BEHIND && cur - k >= 0 && state[cur - k] === "idle") return cur - k;
    }
    return -1;
  }

  function pump() {
    while (!stopped && inFlight < LOAD_PARALLEL) {
      const idx = pickNext();
      if (idx < 0) return;
      load(idx, 0);
    }
  }

  function load(idx, attempt) {
    const { img, ph, wrap } = imgEls[idx];
    state[idx] = "loading";
    inFlight++;
    const tmpImg = new Image();
    tmpImg.decoding = "async";
    tmpImg.onload = () => {
      inFlight--;
      if (stopped) return;
      state[idx] = "done";
      // A látómező fölötti kép magasságváltozását görgetéssel kiegyenlítjük
      const above = wrap.getBoundingClientRect().bottom <= 0;
      const before = wrap.offsetHeight;
      img.src = tmpImg.src;
      img.style.display = "block";
      ph.remove();
      if (above) window.scrollBy(0, wrap.offsetHeight - before);

      // A még üres helyőrzők az első kép arányát kapják (webtoon-csíkok ~egyformák)
      if (!ratioSet && tmpImg.naturalWidth && tmpImg.naturalHeight) {
        ratioSet = true;
        const ratio = `${tmpImg.naturalWidth}/${tmpImg.naturalHeight}`;
        imgEls.forEach((e, i) => { if (state[i] !== "done" && e.ph.isConnected) e.ph.style.aspectRatio = ratio; });
      }

      if (!scrollDone && idx === targetIdx) {
        scrollDone = true;
        setTimeout(() => img.scrollIntoView({ behavior: "auto", block: "start" }), 80);
      }
      pump();
    };
    tmpImg.onerror = () => {
      inFlight--;
      if (stopped) return;
      if (attempt < 2) {
        // ingadozó netnél egy-két újrapróbálás, mielőtt feladjuk
        state[idx] = "loading";
        inFlight++;
        setTimeout(() => { inFlight--; if (!stopped) load(idx, attempt + 1); }, 1500 * (attempt + 1));
        return;
      }
      state[idx] = "error";
      ph.textContent = "Kép nem található";
      pump();
    };
    tmpImg.src = img.dataset.src;
  }

  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; pump(); });
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll, { passive: true });

  scrollLoader = {
    stop() {
      stopped = true;
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    },
  };
  pump();
}

/* ── KÖNYV MÓD RENDER ────────────────────────────────────── */
function renderBookView() {
  const pages = [...pagesEl.querySelectorAll(".book-page")];
  const total = pages.length;

  pages.forEach(p => p.classList.remove("visible"));

  if (isMobile) {
    // Mobil: 1 oldal
    if (pages[bookPageIndex]) {
      pages[bookPageIndex].classList.add("visible");
      loadBookImage(pages[bookPageIndex]);
    }
  } else {
    // Asztal: 2 oldal egymás mellett
    const left  = bookPageIndex;
    const right = bookPageIndex + 1;
    if (pages[left])  { pages[left].classList.add("visible");  loadBookImage(pages[left]); }
    if (pages[right]) { pages[right].classList.add("visible"); loadBookImage(pages[right]); }
  }

  // Előre betöltjük a következőket
  const preload = isMobile ? 2 : 4;
  for (let k = 1; k <= preload; k++) {
    const next = bookPageIndex + (isMobile ? k : k * 2);
    if (pages[next]) loadBookImage(pages[next]);
    if (pages[next + 1]) loadBookImage(pages[next + 1]);
  }

  // Progress frissítés
  saveProgress(bookPageIndex + 1);
}

function loadBookImage(pageDiv) {
  const img = pageDiv.querySelector("img");
  if (!img || img.src) return;
  img.src = img.dataset.src;
}

function bookNext() {
  const step = isMobile ? 1 : 2;
  const total = allFiles.length;
  if (bookPageIndex + step < total) {
    pagesEl.classList.add("page-flip-enter");
    setTimeout(() => pagesEl.classList.remove("page-flip-enter"), 300);
    bookPageIndex += step;
    renderBookView();
  }
}

function bookPrev() {
  const step = isMobile ? 1 : 2;
  if (bookPageIndex - step >= 0) {
    pagesEl.classList.add("page-flip-enter");
    setTimeout(() => pagesEl.classList.remove("page-flip-enter"), 300);
    bookPageIndex -= step;
    renderBookView();
  }
}

/* ── KÖNYV MÓD: BILLENTYŰ, SWIPE, KATTINTÁS ─────────────── */
document.addEventListener("keydown", e => {
  if (readMode !== "book") return;
  if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") bookNext();
  if (e.key === "ArrowLeft"  || e.key === "a" || e.key === "A") bookPrev();
});

// Touch kezelő
let touchStartX = 0;
let touchStartY = 0;
let isSwiping   = false;
let touchScrollStartY = 0;
let touchScrollOverflow = 0;
const OVERFLOW_THRESHOLD = 80;

// Könyv mód swipe
pagesEl.addEventListener("touchstart", e => {
  touchStartX = e.touches[0].clientX;
  touchStartY = e.touches[0].clientY;
  isSwiping = false;
}, { passive: true });

pagesEl.addEventListener("touchmove", e => {
  const dx = Math.abs(e.touches[0].clientX - touchStartX);
  const dy = Math.abs(e.touches[0].clientY - touchStartY);
  if (dx > 10 && dx > dy) isSwiping = true;
}, { passive: true });

pagesEl.addEventListener("touchend", e => {
  if (readMode !== "book") return;
  const dx = e.changedTouches[0].clientX - touchStartX;
  if (isSwiping) {
    if (dx < -40) bookNext();
    if (dx >  40) bookPrev();
  }
});

// Scroll mód: túlhúzás fejezet váltás
function showChapterHint(dir, progress) {
  let hint = document.getElementById("chapterHint");
  if (!hint) {
    hint = document.createElement("div");
    hint.id = "chapterHint";
    hint.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);z-index:200;" +
      "background:rgba(124,92,255,.92);color:#fff;padding:10px 24px;border-radius:999px;" +
      "font-size:.88rem;font-weight:600;pointer-events:none;transition:opacity .2s;opacity:0;";
    document.body.appendChild(hint);
  }
  hint.textContent = dir === "next" ? "Következő fejezet →" : "← Előző fejezet";
  hint.style.bottom = dir === "next" ? "90px" : "auto";
  hint.style.top    = dir === "prev" ? "70px"  : "auto";
  hint.style.opacity = Math.min((progress || 0) * 1.5, 1).toString();
}

function hideChapterHint() {
  const h = document.getElementById("chapterHint");
  if (h) h.style.opacity = "0";
}

window.addEventListener("touchstart", e => {
  touchScrollStartY = e.touches[0].clientY;
  touchScrollOverflow = 0;
}, { passive: true });

window.addEventListener("touchmove", e => {
  if (readMode !== "scroll") return;
  const dy = touchScrollStartY - e.touches[0].clientY;
  const st = window.scrollY;
  const sm = document.body.scrollHeight - window.innerHeight;
  if (st >= sm - 5 && dy > 0) {
    touchScrollOverflow = dy;
    showChapterHint("next", touchScrollOverflow / OVERFLOW_THRESHOLD);
  } else if (st <= 5 && dy < 0) {
    touchScrollOverflow = Math.abs(dy);
    showChapterHint("prev", touchScrollOverflow / OVERFLOW_THRESHOLD);
  }
}, { passive: true });

window.addEventListener("touchend", async () => {
  if (readMode !== "scroll") { hideChapterHint(); return; }
  const st = window.scrollY;
  const sm = document.body.scrollHeight - window.innerHeight;
  if (touchScrollOverflow >= OVERFLOW_THRESHOLD) {
    if (st >= sm - 5) {
      hideChapterHint();
      const index = chapters.findIndex(c => c.folder === chapter);
      if (index >= 0 && index < chapters.length - 1) {
        const next = chapters[index + 1].folder;
        const checkRes = await fetch(`/api/pages/${slug}/${next}`);
        if (checkRes.status === 403) { await showLockPage(slug); return; }
        await saveProgressNow(getCurrentPage());
        goToChapter(next);
      }
    } else if (st <= 5) {
      hideChapterHint();
      const index = chapters.findIndex(c => c.folder === chapter);
      if (index > 0) {
        await saveProgressNow(getCurrentPage());
        goToChapter(chapters[index - 1].folder);
      }
    }
  }
  touchScrollOverflow = 0;
  hideChapterHint();
});

/* ── NAV ─────────────────────────────────────────────────── */
async function loadNav() {
  const [chaptersRes, metaRes] = await Promise.all([
    fetch(`/api/chapters/${slug}`),
    fetch(`/api/manga/${slug}`)
  ]);

  const chaptersData = await chaptersRes.json();
  chapters = (chaptersData.chapters || chaptersData).sort(compareChapters);
  const meta = await metaRes.json();

  const index = chapters.findIndex(c => c.folder === chapter);

  document.getElementById("mangaTitle").textContent  = meta.title || slug;
  document.getElementById("chapterNum").textContent  = `${chapter}${chapters[index]?.display_name ? " · " + chapters[index].display_name : ""} (${index + 1} / ${chapters.length})`;   // megjelenő név, pl. „S2 End” (2026-12-24)
  document.getElementById("backBtn").href = `/chapters.html?slug=${slug}`;

  // Előző fejezet
  document.getElementById("prevBtn").onclick = async () => {
    if (index > 0) {
      await saveProgressNow(getCurrentPage());
      goToChapter(chapters[index - 1].folder);
    }
  };

  // Következő fejezet
  document.getElementById("nextBtn").onclick = async () => {
    if (index >= chapters.length - 1) {
      await saveProgressNow(getCurrentPage());
      location.href = `/chapters.html?slug=${slug}`;
      return;
    }
    const nextChapter = chapters[index + 1].folder;

    const checkRes = await fetch(`/api/pages/${slug}/${nextChapter}`);
    if (checkRes.status === 403) {
      await showLockPage(slug);
      return;
    }

    await saveProgressNow(getCurrentPage());
    goToChapter(nextChapter);
  };
}

function goToChapter(folder) {
  location.href = `/reader.html?slug=${slug}&chapter=${encodeURIComponent(folder)}`;
}

// A névben szereplő ELSŐ szám (alszámokkal: 12.5, 12.1.2) szerint rendez, így a
// „CH135”, „135 - Episode 135”, „Chapter 135” nevek vegyesen is jó sorrendben
// vannak (2026-11-21: Eleceed — a parseInt("CH135") NaN volt, összekeverte a
// lapozást). Szám nélküli név a lista végére, egymás közt névsorban.
function chapterKey(folder) {
  const m = String(folder).match(/\d+(?:\.\d+)*/);
  return m ? m[0].split(".").map(n => parseInt(n, 10)) : null;
}
function compareChapters(a, b) {
  const ak = chapterKey(a.folder), bk = chapterKey(b.folder);
  if (ak && !bk) return -1;
  if (!ak && bk) return 1;
  if (ak && bk) {
    for (let i = 0; i < Math.max(ak.length, bk.length); i++) {
      const av = ak[i] ?? 0;
      const bv = bk[i] ?? 0;
      if (av !== bv) return av - bv;
    }
  }
  return String(a.folder).localeCompare(String(b.folder), undefined, { numeric: true });
}

/* ── TELJES KÉPERNYŐ ─────────────────────────────────────── */
let isFullscreen = false;

function toggleFullscreen() {
  isFullscreen = !isFullscreen;
  document.body.classList.toggle("fullscreen", isFullscreen);

  const btn = document.getElementById("btnFullscreen");
  if (btn) btn.textContent = isFullscreen ? "⤡" : "⤢";

  if (isFullscreen) {
    document.documentElement.requestFullscreen?.().catch(() => {});
    hideUI();
  } else {
    if (document.fullscreenElement) document.exitFullscreen?.();
    showUI();
  }
}

document.addEventListener("fullscreenchange", () => {
  // Böngésző kilépett valódi fullscreenből (pl. ESC) - CSS fullscreen marad
});

document.addEventListener("keydown", e => {
  if (e.key === "Escape" && isFullscreen) toggleFullscreen();
});

/* ── OLVASÁSI MÓD VÁLTÓ GOMB ─────────────────────────────── */
function cycleMode() {
  const next = readMode === "scroll" ? "book" : "scroll";
  setMode(next);
  // Ha módot váltunk, újra kell rendernünk
  if (allFiles.length) {
    if (next === "book") {
      buildBookPages();
    } else {
      buildScrollPages();
    }
  }
}

/* ── UI TOGGLE ───────────────────────────────────────────── */
const topbar    = document.querySelector(".topbar");
const bottombar = document.querySelector(".bottombar");
let uiVisible   = false;
let uiHideTimer = null;

function showUI() {
  uiVisible = true;
  topbar.style.opacity          = "1";
  bottombar.style.opacity       = "1";
  topbar.style.pointerEvents    = "auto";
  bottombar.style.pointerEvents = "auto";
  clearTimeout(uiHideTimer);
  // Fullscreen módban 4mp után elrejtés, normál módban is
  uiHideTimer = setTimeout(hideUI, 4000);
}

function hideUI() {
  uiVisible = false;
  topbar.style.opacity          = "";
  bottombar.style.opacity       = "";
  topbar.style.pointerEvents    = "";
  bottombar.style.pointerEvents = "";
}

// Kattintás: szimpla = UI, dupla = fullscreen
let lastClickTime = 0;
let clickTimer    = null;

document.addEventListener("click", e => {
  if (e.target.closest("button") || e.target.closest("a")) return;

  const xRatio = e.clientX / window.innerWidth;
  const now    = Date.now();
  const dbl    = now - lastClickTime < 300;
  lastClickTime = now;

  if (readMode === "book" && isMobile) {
    if (xRatio < 0.25) { bookPrev(); return; }
    if (xRatio > 0.75) { bookNext(); return; }
  }

  // Középső zóna: szimpla/dupla detektálás
  if (xRatio > 0.2 && xRatio < 0.8) {
    clearTimeout(clickTimer);
    if (dbl) {
      // Dupla kattintás → fullscreen
      toggleFullscreen();
    } else {
      // Szimpla kattintás → UI (késleltetett hogy ne fusson dupla esetén)
      clickTimer = setTimeout(() => {
        if (uiVisible) hideUI(); else showUI();
      }, 280);
    }
  }
});

/* ── HIBABEJELENTŐ ───────────────────────────────────────── */
function bugReportClick() {
  if (typeof openBugModal !== "function") return;
  // data-src tartalmazza a teljes URL-t providerrel együtt
  const imageUrls = [...document.querySelectorAll("#pages img")].map(img =>
    img.dataset.src || (img.src ? new URL(img.src).pathname : null)
  );
  openBugModal(getCurrentPage(), allFiles, slug, chapter, imageUrls);
}

/* ── INIT ────────────────────────────────────────────────── */
(async () => {
  try {
    await loadProgress();
    const ok = await loadPages();
    if (ok) await loadNav();

    setMode(readMode);
  } catch (err) {
    console.error("[reader] init hiba:", err);
    showErrorPage("Váratlan hiba történt az oldal betöltése közben. Próbáld újra később.");
  }

  // Fullscreen mindig kikapcsolt állapotban indul
})();

/* ===== Fejléc-gombok (inline onclick helyett — CSP: script-src-attr) ===== */
document.getElementById("btnFullscreen")?.addEventListener("click", toggleFullscreen);
document.querySelector(".btn-mode")?.addEventListener("click", cycleMode);
document.getElementById("btnBugReport")?.addEventListener("click", bugReportClick);
