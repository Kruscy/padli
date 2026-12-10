// Kézi verzió: a bare import nem kap BUILD_VER-t, a CF 6 órás böngésző-cache-t ad
// → a search.js minden módosításakor léptetni kell
import { initSearch } from "./search.js?v=20261022";

/* ================= PARTIAL LOADER ================= */

async function loadPartial(id, url) {
  const res = await fetch(url);
  const html = await res.text();
  document.getElementById(id).innerHTML = html;
}

/* ================= SEARCH TOGGLE ================= */
function initSearchToggle() {
  const wrapper = document.getElementById("searchWrapper");
  const toggleBtn = document.getElementById("searchToggleBtn");
  const input = document.getElementById("searchInput");
  const results = document.getElementById("searchResults");
  if (!wrapper || !toggleBtn || !input) return;

  let justOpened = false;

  const topbar = document.querySelector(".topbar");

  function openSearch() {
    justOpened = true;
    wrapper.classList.add("open");
    topbar?.classList.add("search-open");
    setTimeout(() => input.focus(), 50);
    setTimeout(() => { justOpened = false; }, 300);
  }

  function closeSearch() {
    if (!input.value.trim()) {
      wrapper.classList.remove("open");
      topbar?.classList.remove("search-open");
    }
    if (results) results.classList.add("hidden");
  }

  toggleBtn.addEventListener("click", openSearch);
  toggleBtn.addEventListener("touchstart", (e) => { e.preventDefault(); openSearch(); });

  document.addEventListener("click", (e) => {
    if (justOpened) return;
    if (!wrapper.contains(e.target) && !(results && results.contains(e.target))) {
      closeSearch();
    }
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      input.value = "";
      wrapper.classList.remove("open");
      topbar?.classList.remove("search-open");
      if (results) results.classList.add("hidden");
    }
  });
}

/* ================= SETTINGS MENU ================= */
function initSettingsMenu() {
  const btn = document.getElementById("settingsBtn");
  const menu = document.getElementById("settingsMenu");

  if (!btn || !menu) return;

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    menu.classList.toggle("hidden");
  });

  document.addEventListener("click", () => {
    menu.classList.add("hidden");
  });

  menu.addEventListener("click", (e) => e.stopPropagation());
}
/* ===== ADMIN CONTROLS ===== */
async function initAdminControls() {
  const res = await fetch("/api/auth/me");
  if (!res.ok) return;

  const user = await res.json();

  try { initDiscordPrompt(user); } catch (e) { console.error("Discord-sáv hiba:", e); }
  try { initSitePrompts(); } catch (e) { console.error("Felugró hiba:", e); }

  // Feltöltő gomb: Admin vagy Uploader tiernek
  const uploaderBtn = document.getElementById("uploaderBtn");
  // can_upload: nem-admin feltöltő (admin felületen megadott jog) — neki
  // csak ez a gomb jár, az admin/scan/biztonsági gombok a role-hoz kötöttek
  if (uploaderBtn && (user.tier === "Admin" || user.tier === "Uploader" || user.can_upload)) {
    uploaderBtn.classList.remove("hidden");
    uploaderBtn.addEventListener("click", () => { window.location.href = "/uploader.html"; });
    const myUploadsBtn = document.getElementById("myUploadsBtn");
    myUploadsBtn?.classList.remove("hidden");
    myUploadsBtn?.addEventListener("click", () => { window.location.href = "/my-uploads.html"; });
  }

  document.getElementById("wrappedLink")?.classList.remove("hidden");   /* 2026-12-10: év-értékelő mindenkinek (bejelentkezve) */

  if (user.role !== "admin") return;

  /* ===== SCAN GOMB (csak Ascyra — a szerver is ellenőrzi) ===== */
  const scanBtn = document.getElementById("scanBtn");
  if (scanBtn && user.can_scan) {
    scanBtn.classList.remove("hidden");

    scanBtn.addEventListener("click", async () => {
      if (!confirm("Biztos elindítod a scan-t?")) return;

      scanBtn.disabled = true;
      scanBtn.textContent = "⏳ Scanning...";

      const r = await fetch("/api/admin/scan", {
        method: "POST"
      });

      scanBtn.textContent = r.ok
        ? "✅ Scan started"
        : "❌ Scan failed";

      setTimeout(() => {
        scanBtn.textContent = "🔄 Scan library";
        scanBtn.disabled = false;
      }, 3000);
    });
  }

  /* ===== BIZTONSÁGI NAPLÓ GOMB (csak Ascyra — a szerver is ellenőrzi) ===== */
  const securityBtn = document.getElementById("securityBtn");
  if (securityBtn && user.can_security) {
    securityBtn.classList.remove("hidden");
    securityBtn.addEventListener("click", () => { window.location.href = "/security.html"; });
  }

  /* ===== USERS GOMB ===== */
  const usersBtn = document.getElementById("usersBtn");
  if (usersBtn) {
    usersBtn.classList.remove("hidden");
usersBtn.addEventListener("click", () => {
    window.location.href = "/admin.html";
    });
  }
}


/* ================= DISCORD-RANG AJÁNLÓ SÁV (2026-11-21) =================
   Aktív támogató, aki még nem kapcsolta össze a Discord-fiókját: a fejléc
   alatt egy sáv, egy kattintással indul az összekapcsolás. A ✕ 14 napra
   elrejti. A szerver (/api/auth/me → discord_prompt_role) dönti el, kinek jár. */
/* 2026-12-09: felugró kérdések — PadliQuest-meghívó (12-10 12:00-tól), 2026 év-értékelő (adminoknak); a szerver dönti el, mi jöjjön */
async function initSitePrompts() {
  if (/^\/(reader|jatek|ev-ertekelo)/.test(location.pathname) || document.getElementById("sitePromptBox")) return;
  const r = await fetch("/api/user/prompts").then(x => x.ok ? x.json() : null).catch(() => null);
  const key = r?.prompts?.[0]; if (!key) return;
  const T = { game: ["🎮 Kipróbálnád a játékunkat?", "Készül a PadliQuest, a közös böngészős kalandjátékunk — még fejlesztés alatt áll, de már játszható. Van kedved kipróbálni?", "/jatek.html"],
              wrapped2026: ["🎁 Elkészült a 2026-os év-értékelőd!", "Megnézed, mennyit olvastál, mik voltak a kedvenceid, és mit csináltál idén az oldalon?", "/ev-ertekelo-2026.html"] }[key];
  const box = document.createElement("div"); box.id = "sitePromptBox";
  box.style.cssText = "position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.6);padding:16px;";
  const card = document.createElement("div");
  card.style.cssText = "max-width:420px;width:100%;background:linear-gradient(135deg,#2e1065,#831843);color:#fff;border-radius:18px;padding:24px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.5);font-family:inherit;";
  const h = document.createElement("h2"); h.textContent = T[0]; h.style.cssText = "margin:0 0 10px;font-size:22px;";
  const p = document.createElement("p"); p.textContent = T[1]; p.style.cssText = "margin:0 0 18px;line-height:1.45;";
  const row = document.createElement("div"); row.style.cssText = "display:flex;gap:10px;justify-content:center;flex-wrap:wrap;";
  const mk = (txt, yes) => { const b = document.createElement("button"); b.type = "button"; b.textContent = txt;
    b.style.cssText = yes ? "background:#fff;color:#5b21b6;font-weight:800;border:0;border-radius:10px;padding:10px 18px;cursor:pointer;" : "background:transparent;color:#fff;border:1px solid rgba(255,255,255,.6);border-radius:10px;padding:10px 18px;cursor:pointer;";
    b.addEventListener("click", async () => { await fetch("/api/user/prompts/answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, answer: yes ? "yes" : "no" }) }).catch(() => {}); box.remove(); if (yes) location.href = T[2]; });
    return b; };
  row.append(mk("Érdekel", true), mk("Nem érdekel", false));
  card.append(h, p, row); box.append(card); document.body.append(box);
}

function initDiscordPrompt(user) {
  const role = user?.discord_prompt_role;
  if (!role || document.getElementById("discordPromptBar")) return;
  if (/^\/(settings|reader)/.test(location.pathname)) return; // beállítások: ott a fül; olvasó: ne zavarjon
  const KEY = "discordPromptHiddenUntil";
  if (Number(localStorage.getItem(KEY) || 0) > Date.now()) return;

  const bar = document.createElement("div");
  bar.id = "discordPromptBar";
  bar.setAttribute("role", "region");
  bar.setAttribute("aria-label", "Discord-rang");
  bar.style.cssText = "display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap;" +
    "padding:8px 40px 8px 14px;background:#5865F2;color:#fff;font-size:14px;line-height:1.35;position:relative;text-align:center;";
  const text = document.createElement("span");
  text.append("🎮 Támogatóként jár neked a ");
  const b = document.createElement("b");
  b.textContent = role;
  text.append(b, " rang a Discordon! Kapcsold össze a fiókod, és a bot magától megadja.");
  const btn = document.createElement("a");
  btn.href = "/api/discord/connect";
  btn.textContent = "Összekapcsolás";
  btn.style.cssText = "background:#fff;color:#4752c4;font-weight:700;padding:5px 14px;border-radius:6px;text-decoration:none;white-space:nowrap;";
  const close = document.createElement("button");
  close.type = "button";
  close.setAttribute("aria-label", "Elrejtés");
  close.textContent = "✕";
  close.style.cssText = "position:absolute;right:8px;top:50%;transform:translateY(-50%);background:none;border:0;color:#fff;font-size:18px;cursor:pointer;padding:4px 8px;";
  close.addEventListener("click", () => {
    localStorage.setItem(KEY, String(Date.now() + 14 * 864e5));
    bar.remove();
  });
  bar.append(text, btn, close);
  const header = document.getElementById("header-root");
  if (header) header.after(bar); else document.body.prepend(bar);
}

/* ================= 18+ KAPCSOLÓ (Patreon gomb helyén) ================= */
async function initAdultModeToggle() {
  const toggle = document.getElementById("adultModeToggle");
  const checkbox = document.getElementById("adultModeCheckbox");
  const patreonBtn = document.getElementById("topbarPatreonBtn");
  // Mobil (avatar lenyíló menü) változat — 900px alatt a desktop kapcsoló
  // CSS-ből rejtve van, ez helyettesíti.
  const toggleMobile = document.getElementById("adultModeToggleMobile");
  const checkboxMobile = document.getElementById("adultModeCheckboxMobile");
  if (!toggle || !checkbox) return;

  try {
    const res = await fetch("/api/user/birth-date");
    if (!res.ok) return;
    const data = await res.json();
    if (!data.adult_eligible) return; // marad a Patreon gomb, a kapcsoló rejtve

    patreonBtn?.classList.add("hidden");
    toggle.classList.remove("hidden");
    toggleMobile?.classList.remove("hidden");

    const isOn = localStorage.getItem("adultMode") === "1";
    checkbox.checked = isOn;
    if (checkboxMobile) checkboxMobile.checked = isOn;

    const onChange = (checked) => {
      localStorage.setItem("adultMode", checked ? "1" : "0");
      // A tartalmat betöltő scriptek (filter.js grid-je, a kezdőlap
      // kártya-szekciói: index-new-manga-init.js, hero.js, stb.) csak
      // oldalbetöltéskor olvassák ki a localStorage-t — egyszerűbb és
      // minden oldalon megbízható egy teljes újratöltés, mint mindegyiket
      // külön-külön bekötni egy élő frissítésbe.
      location.reload();
    };

    checkbox.addEventListener("change", () => onChange(checkbox.checked));
    checkboxMobile?.addEventListener("change", () => onChange(checkboxMobile.checked));
  } catch (err) {
    console.error("18+ kapcsoló init hiba:", err);
  }
}

// A logó melletti "18" jelvény — csak azt jelzi, hogy JELENLEG 18+ módban
// vagyunk-e (localStorage), nem jogosultság-ellenőrzés (azt a szerver
// mindenhol külön, a valódi lekérdezéseknél végzi el).
function updateAdultBadge() {
  const badge = document.getElementById("adultBadge");
  if (!badge) return;
  badge.classList.toggle("hidden", localStorage.getItem("adultMode") !== "1");
}

/* ================= LAYOUT INIT ================= */

async function loadLayout() {
  await loadPartial("header-root", "/partials/header.html");
  await loadPartial("sidebar-root", "/partials/sidebar.html");

  // "18" jelvény a logó mellett, ha épp 18+ módban vagyunk
  updateAdultBadge();

  // search CSAK header után
  initSearch();
  initSearchToggle();

  // settings menu CSAK header után
  initSettingsMenu();

  // admin gombok
  initAdminControls();

  // 18+ kapcsoló (csak igazolt 18+ usereknek jelenik meg, a Patreon gomb helyén)
  initAdultModeToggle();

  // logout
  document.getElementById("logoutBtn")?.addEventListener("click", async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    location.href = "/login.html";
  });

  // sidebar
  const sidebar = document.getElementById("sidebar");
  const overlay = document.getElementById("overlay");
  const toggle = document.getElementById("menuToggle");

  toggle?.addEventListener("click", () => {
    sidebar.classList.toggle("open");
    overlay.classList.toggle("show");
  });

  overlay?.addEventListener("click", () => {
    sidebar.classList.remove("open");
    overlay.classList.remove("show");
  });
 // szuletesnap
const birthJS = document.createElement("script");
birthJS.src = "/js/birth-date.js";
document.body.appendChild(birthJS);

  // számlázási cím (Stripe-előfizetőknek)
  const billingAddressJS = document.createElement("script");
  billingAddressJS.src = "/js/billing-address-gate.js?v=20260713";
  document.body.appendChild(billingAddressJS);
  // Chat widget betöltése
  const chatCSS = document.createElement("link");
  chatCSS.rel = "stylesheet";
  chatCSS.href = "/css/chat.css?v=20261205a";
  document.head.appendChild(chatCSS);

if (!document.getElementById("chatWidget")) {
  const chatJS = document.createElement("script");
  chatJS.src = "/js/chat.js?v=20261205a";
  chatJS.onload = () => {
  if (typeof initChat === "function") initChat();
  };
  document.body.appendChild(chatJS);
}

  // Notification badge betöltése
  if (!document.querySelector('link[href="/css/notification-badge.css"]')) {
    const notifCSS = document.createElement("link");
    notifCSS.rel = "stylesheet";
    notifCSS.href = "/css/notification-badge.css";
    document.head.appendChild(notifCSS);
  }

  if (!document.getElementById("notificationBadgeScript")) {
    const notifJS = document.createElement("script");
    notifJS.id = "notificationBadgeScript";
    notifJS.src = "/js/notification-badge.js";
    document.body.appendChild(notifJS);
  }
}

async function loadOnlineCount() {
  try {
    const res = await fetch("/api/online-count");
    if (!res.ok) return;

    const data = await res.json();
    const el = document.getElementById("onlineCount");
    if (el) {
      el.textContent = data.online;
    }
  } catch (err) {
    console.error("Online count error", err);
  }
}
// Online-számláló frissítése (2026-11-12): setInterval helyett egymás után
// ütemezett setTimeout, és háttérben lévő lapon nem kérdez. Korábban egy
// éjszakára nyitva hagyott lap a gép felébredésekor egyszerre ~1000
// elmaradt lekérést küldött (téves DoS-riasztás). Egy lapon csak egy
// időzítő fut, akkor is, ha a modul valamiért kétszer töltődne be.
(() => {
  const PERIOD = 30000;
  if (window.__padliOnlineTimer !== undefined) return;
  window.__padliOnlineTimer = null;
  let lastRun = 0;
  const schedule = () => {
    clearTimeout(window.__padliOnlineTimer);
    window.__padliOnlineTimer = setTimeout(tick, PERIOD);
  };
  async function tick() {
    if (document.hidden) { window.__padliOnlineTimer = null; return; } // láthatóvá váláskor indul újra
    lastRun = Date.now();
    await loadOnlineCount();
    schedule();
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    // visszatéréskor egyetlen frissítés (ha rég volt), utána a szokásos ütem
    if (Date.now() - lastRun > PERIOD) tick(); else if (!window.__padliOnlineTimer) schedule();
  });
  tick();
})();

document.dispatchEvent(new Event("layoutLoaded"));
document.addEventListener("DOMContentLoaded", loadLayout);
