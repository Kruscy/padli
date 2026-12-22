/* Beállítások (2026-12-22): rejtett műfajok/címkék + bejelentkezések */
(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

  /* ── Rejtett műfajok / címkék ── */
  let prefs = null;
  const picked = { genres: new Set(), tags: new Set() };
  function renderTags() {
    const q = $("xtSearch").value.trim().toLowerCase();
    for (const [kind, box, all] of [["genres", $("xtGenres"), prefs.allGenres], ["tags", $("xtTags"), prefs.allTags]]) {
      box.innerHTML = "";
      for (const it of all) {
        if (q && !it.name.toLowerCase().includes(q)) continue;
        const on = picked[kind].has(it.name);
        const b = el("button", { type: "button", className: "xt-chip" + (on ? " on" : "") }, (on ? "🚫 " : "") + it.name, el("small", { textContent: it.n }));
        b.addEventListener("click", () => { on ? picked[kind].delete(it.name) : picked[kind].add(it.name); renderTags(); });
        box.append(b);
      }
    }
    const p = $("xtPicked");
    p.innerHTML = "";
    const all = [...picked.genres, ...picked.tags];
    if (!all.length) p.append(el("span", { className: "xt-help", textContent: "Nincs rejtett műfaj vagy címke." }));
    for (const kind of ["genres", "tags"]) for (const n of picked[kind]) {
      const b = el("button", { type: "button", className: "xt-chip on", textContent: `🚫 ${n} ✕` });
      b.addEventListener("click", () => { picked[kind].delete(n); renderTags(); });
      p.append(b);
    }
  }
  async function initTags() {
    if (!$("xtGenres")) return;
    const r = await fetch("/api/prefs/excluded-tags", { credentials: "include" });
    if (!r.ok) return;
    prefs = await r.json();
    prefs.genres.forEach(g => picked.genres.add(g));
    prefs.tags.forEach(t => picked.tags.add(t));
    renderTags();
    $("xtSearch").addEventListener("input", renderTags);
    $("xtSave").addEventListener("click", async () => {
      $("xtSave").disabled = true;
      const s = await fetch("/api/prefs/excluded-tags", { method: "PUT", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ genres: [...picked.genres], tags: [...picked.tags] }) });
      $("xtSave").disabled = false;
      $("xtMsg").textContent = s.ok ? "✓ Elmentve." : "Nem sikerült menteni.";
    });
  }

  /* ── Bejelentkezések ── */
  function device(ua) {
    if (!ua) return { ico: "❔", name: "Ismeretlen eszköz" };
    const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iOS/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows"
      : /Mac OS X|Macintosh/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : "";
    const br = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox"
      : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari"
      : /okhttp|Dalvik/i.test(ua) ? "Padlizsan app" : "böngésző";
    const mobile = /Android|iPhone|iPad|Mobile/i.test(ua);
    return { ico: mobile ? "📱" : "💻", name: [br, os].filter(Boolean).join(" · ") };
  }
  const maskIp = ip => !ip ? "" : ip.includes(":") ? ip.split(":").slice(0, 3).join(":") + ":…" : ip.replace(/\.\d+$/, ".…");
  async function loadSessions() {
    const list = $("sessList");
    if (!list) return;
    const r = await fetch("/api/sessions", { credentials: "include" });
    if (!r.ok) { list.textContent = "Nem sikerült betölteni."; return; }
    const items = await r.json();
    list.innerHTML = "";
    for (const s of items) {
      const d = device(s.ua);
      const meta = [s.ip ? maskIp(s.ip) : null,
        s.seen ? `utoljára: ${new Date(s.seen).toLocaleString("hu-HU", { dateStyle: "medium", timeStyle: "short" })}` : "régebbi bejelentkezés",
        s.since ? `belépve: ${new Date(s.since).toLocaleDateString("hu-HU")}` : null].filter(Boolean).join(" · ");
      const row = el("div", { className: "sess-item" + (s.current ? " cur" : "") },
        el("span", { className: "sess-ico", textContent: d.ico }),
        el("div", { className: "sess-main" },
          el("div", { className: "sess-dev", textContent: d.name + (s.current ? " — ez az eszköz" : "") }),
          el("div", { className: "sess-meta", textContent: meta })));
      if (!s.current) {
        const b = el("button", { type: "button", className: "sess-out", textContent: "Kiléptetés" });
        b.addEventListener("click", async () => {
          b.disabled = true;
          const x = await fetch(`/api/sessions/${encodeURIComponent(s.id)}`, { method: "DELETE", credentials: "include" });
          if (x.ok) row.remove(); else { b.disabled = false; alert("Nem sikerült."); }
        });
        row.append(b);
      }
      list.append(row);
    }
    $("sessOthers").hidden = items.filter(s => !s.current).length === 0;
  }
  function initSessions() {
    if (!$("sessList")) return;
    loadSessions();
    $("sessOthers").addEventListener("click", async () => {
      if (!confirm("Minden más eszközön kijelentkeztetünk. Folytatod?")) return;
      const r = await fetch("/api/sessions/others", { method: "POST", credentials: "include" });
      const d = await r.json().catch(() => ({}));
      $("sessMsg").textContent = r.ok ? `✓ ${d.removed || 0} eszköz kiléptetve.` : "Nem sikerült.";
      loadSessions();
    });
  }

  const start = () => { initTags(); initSessions(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
