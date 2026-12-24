/* Feltöltéseim → Programjaink fül (2026-12-24): letöltők, képösszefűzők, színező, fordítók + használati útmutató.
   Admin: szerkesztés, útmutató-lépések, telepítő feltöltése (100 MB fölött kézzel: /srv/padli-programok/<azonosító>/). */
(() => {
  const root = document.getElementById("progRoot");
  if (!root) return;
  const CATS = [
    ["letolto", "⬇️", "Letöltő programjaink", "Manhwa/manga fejezetek automatikus letöltéséhez."],
    ["osszefuzo", "🧩", "Képösszefűző programjaink", "A letöltött oldalak fejezetenkénti összeillesztéséhez (vertikális „long strip”)."],
    ["szinezo", "🎨", "Manga színező programjaink", "Fekete-fehér oldalak automatikus kiszínezéséhez (AI-alapú)."],
    ["fordito", "🈂️", "Fordító programjaink", "Manhwa/manga fordításához, buborékok kezeléséhez és typesethez."],
  ];
  const ICON = { letolto: "📥", osszefuzo: "🧩", szinezo: "🎨", fordito: "🍆" };
  let data = { admin: false, programs: [] }, guide = null;

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const size = b => b >= 1 << 30 ? (b / (1 << 30)).toFixed(1) + " GB" : (b / (1 << 20)).toFixed(1) + " MB";
  const day = d => new Date(d).toLocaleDateString("hu-HU");

  async function load() {
    try {
      const r = await fetch("/api/programs");
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { root.replaceChildren(el("p", "pg-empty", j.error || "A programok most nem érhetők el.")); return; }
      data = j;
      if (!guide || !data.programs.some(p => p.slug === guide)) guide = (data.programs.find(p => p.steps.length) || data.programs[0])?.slug || null;
      render();
    } catch { root.replaceChildren(el("p", "pg-empty", "Hálózati hiba, próbáld újra.")); }
  }

  function render() {
    const hero = el("div", "pg-hero");
    hero.append(el("h2", null, "PadlizsánFanSub – Programjaink"),
      el("p", null, "Közösségi eszközeink egy helyen – letöltés, összeillesztés, színezés és fordítás."));
    if (data.admin) {
      const add = el("button", "pg-btn pg-ghost", "＋ Új program");
      add.type = "button"; add.onclick = newProgram;
      hero.append(add);
    }
    const left = el("div", "pg-left");
    for (const [cat, ic, title, sub] of CATS) {
      const items = data.programs.filter(p => p.category === cat);
      if (!items.length && !data.admin) continue;
      const box = el("section", "pg-cat");
      const h = el("div", "pg-cat-h");
      h.append(el("h3", null, `${ic} ${title}`), el("span", null, sub));
      const grid = el("div", "pg-grid");
      items.forEach(p => grid.append(card(p)));
      if (!items.length) grid.append(el("p", "pg-empty", "Még nincs program ebben a csoportban."));
      box.append(h, grid);
      left.append(box);
    }
    root.replaceChildren(hero, el("div", "pg-cols"));
    root.lastChild.append(left, guidePanel());
  }

  function card(p) {
    const c = el("div", "pg-card");
    const top = el("div", "pg-top");
    top.append(el("div", "pg-ico", ICON[p.category] || "🍆"));
    const t = el("div", "pg-tt");
    const name = el("div", "pg-name", p.name);
    if (p.version) name.append(" ", el("span", "pg-ver", p.version));
    t.append(name, el("div", "pg-desc", p.description));
    top.append(t);
    const meta = el("div", "pg-meta",
      p.file ? `📦 ${p.file.name} · ${size(p.file.size)} · ${day(p.file.date)}`
        : p.external_url ? "🔗 A hivatalos oldalról töltődik le" : "⏳ A telepítő hamarosan felkerül");
    if (data.admin && p.downloads != null) meta.append(` · ⬇️ ${p.downloads}`);
    const btns = el("div", "pg-btns");
    const dl = el("a", "pg-btn", "⬇️ Telepítés");
    if (p.downloadable) { dl.href = `/api/programs/${encodeURIComponent(p.slug)}/download`; if (!p.file) { dl.target = "_blank"; dl.rel = "noopener"; } }
    else { dl.classList.add("off"); dl.textContent = "⏳ Hamarosan"; dl.setAttribute("aria-disabled", "true"); }
    const gb = el("button", "pg-btn pg-ghost", "📖 Használati útmutató");
    gb.type = "button";
    gb.onclick = () => { guide = p.slug; render(); document.getElementById("pgGuide")?.scrollIntoView({ behavior: "smooth", block: "start" }); };
    btns.append(dl, gb);
    if (data.admin) { const ed = el("button", "pg-btn pg-ghost", "✏️"); ed.type = "button"; ed.title = "Szerkesztés"; ed.onclick = () => c.append(editor(p)); btns.append(ed); }
    c.append(top, meta, btns);
    return c;
  }

  function guidePanel() {
    const g = el("aside", "pg-guide"); g.id = "pgGuide";
    g.append(el("h3", null, "📖 Használati útmutató"), el("p", "pg-sub", "Lépésről lépésre a programok használatához."));
    const tabs = el("div", "pg-gtabs");
    data.programs.forEach(p => {
      const b = el("button", "pg-gtab" + (p.slug === guide ? " on" : ""), p.name.replace(/\s*–.*$/, ""));
      b.type = "button"; b.onclick = () => { guide = p.slug; render(); };
      tabs.append(b);
    });
    g.append(tabs);
    const p = data.programs.find(x => x.slug === guide);
    if (p) {
      g.append(el("h4", null, p.name));
      if (p.steps.length) {
        const ol = el("ol", "pg-steps");
        p.steps.forEach(s => { const li = el("li"); li.append(el("b", null, s.t), el("span", null, s.d)); ol.append(li); });
        g.append(ol);
      } else g.append(el("p", "pg-empty", "Ehhez a programhoz még nincs útmutató – hamarosan felkerül."));
    }
    g.append(el("div", "pg-tip", "💡 Elakadtál? Írj a Discordon a fordítói csatornára, szívesen segítünk."));
    return g;
  }

  /* ── admin ── */
  function editor(p) {
    document.querySelectorAll(".pg-edit").forEach(x => x.remove());
    const f = el("form", "pg-edit");
    const field = (label, input) => { const l = el("label", null, label); l.append(input); f.append(l); return input; };
    const inp = (v, max) => Object.assign(document.createElement("input"), { value: v || "", maxLength: max });
    const name = field("Név", inp(p.name, 80));
    const ver = field("Verzió", inp(p.version, 30));
    const cat = document.createElement("select");
    CATS.forEach(([k, , t]) => cat.append(Object.assign(document.createElement("option"), { value: k, textContent: t, selected: k === p.category })));
    field("Csoport", cat);
    const sort = field("Sorrend (kisebb = előrébb)", Object.assign(inp(String(p.sort ?? 0), 5), { type: "number" }));
    const url = field("Külső link (ha nincs feltöltött fájl, ide visz; pl. GitHub-kiadás)", inp(p.external_url, 300));
    const desc = field("Leírás", Object.assign(document.createElement("textarea"), { value: p.description || "", maxLength: 600, rows: 3 }));
    const steps = field("Útmutató – soronként egy lépés: Cím :: leírás", Object.assign(document.createElement("textarea"),
      { value: p.steps.map(s => `${s.t} :: ${s.d}`).join("\n"), rows: 6 }));
    const msg = el("div", "pg-msg");
    const save = el("button", "pg-btn", "💾 Mentés"); save.type = "submit";
    const del = el("button", "pg-btn pg-ghost", "🗑️ Program törlése"); del.type = "button";
    const close = el("button", "pg-btn pg-ghost", "Bezárás"); close.type = "button"; close.onclick = () => f.remove();
    const row = el("div", "pg-btns"); row.append(save, close, del);
    // telepítő feltöltése
    const up = el("div", "pg-up");
    const file = Object.assign(document.createElement("input"), { type: "file", accept: ".exe,.msi,.zip,.7z,.rar" });
    const upBtn = el("button", "pg-btn", "⬆️ Telepítő feltöltése"); upBtn.type = "button";
    const bar = el("progress"); bar.max = 100; bar.value = 0; bar.hidden = true;
    up.append(el("b", null, "Telepítő"), el("small", null, `Legfeljebb 100 MB a böngészőből (Cloudflare-korlát). Nagyobbat a szerveren a /srv/padli-programok/${p.slug}/ mappába kell tenni – mindig a legújabb fájl tölthető le. A régi fájl a .regi almappába kerül.`), file, upBtn, bar);
    f.append(up, row, msg);
    f.onsubmit = async e => {
      e.preventDefault();
      const st = steps.value.split("\n").map(l => l.trim()).filter(Boolean).map(l => { const i = l.indexOf("::"); return i < 0 ? { t: l, d: "" } : { t: l.slice(0, i).trim(), d: l.slice(i + 2).trim() }; });
      const r = await fetch(`/api/programs/${encodeURIComponent(p.slug)}`, { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.value, version: ver.value, category: cat.value, sort: sort.value, external_url: url.value, description: desc.value, steps: st }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { msg.textContent = "❌ " + (j.error || "Nem sikerült."); return; }
      load();
    };
    del.onclick = async () => {
      if (!confirm(`Biztosan törlöd: „${p.name}”? (A feltöltött fájlok a szerveren maradnak.)`)) return;
      await fetch(`/api/programs/${encodeURIComponent(p.slug)}`, { method: "DELETE" }); load();
    };
    upBtn.onclick = () => {
      const fl = file.files[0];
      if (!fl) { msg.textContent = "Válassz fájlt."; return; }
      if (fl.size > 100 * 1024 * 1024) { msg.textContent = `❌ ${size(fl.size)} – ez túl nagy a böngészős feltöltéshez; tedd a szerveren a /srv/padli-programok/${p.slug}/ mappába.`; return; }
      const fd = new FormData(); fd.append("version", ver.value); fd.append("file", fl);
      const x = new XMLHttpRequest();
      x.open("POST", `/api/programs/${encodeURIComponent(p.slug)}/file`);
      bar.hidden = false; upBtn.disabled = true;
      x.upload.onprogress = e => { if (e.lengthComputable) bar.value = Math.round(e.loaded / e.total * 100); };
      x.onload = () => { upBtn.disabled = false; let j = {}; try { j = JSON.parse(x.responseText); } catch {}
        if (x.status === 200) { msg.textContent = "✅ Feltöltve: " + j.file.name; load(); } else msg.textContent = "❌ " + (j.error || `Hiba (${x.status})`); };
      x.onerror = () => { upBtn.disabled = false; msg.textContent = "❌ Hálózati hiba."; };
      x.send(fd);
    };
    return f;
  }

  async function newProgram() {
    const name = prompt("Az új program neve:"); if (!name) return;
    const slug = prompt("Rövid azonosító (kisbetű, szám, kötőjel – ez lesz a mappa neve is):",
      name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40)); if (!slug) return;
    const cat = prompt("Csoport: letolto / osszefuzo / szinezo / fordito", "fordito"); if (!cat) return;
    const r = await fetch("/api/programs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, name, category: cat.trim() }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { alert(j.error || "Nem sikerült."); return; }
    load();
  }

  load();
})();
