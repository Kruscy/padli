/* 2026 év értékelő (Spotify/YouTube „Wrapped” mintára) — lapozható kártyák, csak a saját adataid (2026-12-09) */
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = n => Number(n || 0).toLocaleString("hu-HU");
  const DAYS = ["", "hétfőnként", "keddenként", "szerdánként", "csütörtökönként", "péntekenként", "szombatonként", "vasárnaponként"];
  const CLS = { harcos: "harcos", vadasz: "vadász", magus: "mágus", gyogyito: "gyógyító" };
  const lvl = xp => Math.min(20, Math.floor((1 + Math.sqrt(1 + (xp || 0) / 5)) / 2));
  const money = n => { n = Math.max(0, Math.round(n || 0)); const g = Math.floor(n / 10000), s = Math.floor(n / 100) % 100, b = n % 100, o = []; if (g) o.push(g + " arany"); if (s) o.push(s + " ezüst"); if (b || !o.length) o.push(b + " bronz"); return o.join(" "); };
  const hourTxt = h => h == null ? "" : h < 5 ? "éjjeli bagoly 🦉" : h < 9 ? "korán kelő 🌅" : h < 13 ? "délelőtti olvasó ☕" : h < 18 ? "délutáni olvasó 🌤️" : h < 22 ? "esti olvasó 🌙" : "éjjeli bagoly 🦉";
  let cards = [], i = 0;

  function build(d) {
    const r = d.reads, c = [];
    c.push({ bg: "g1", html: `<small>PadlizsanFanSub</small><h1>A te 2026-od</h1>${d.user.avatar ? `<img class="wr-av" src="${esc(d.user.avatar)}" alt="">` : ""}<p class="wr-big">${esc(d.user.name)}</p><p>Nézzük, mit hozott az év! ›</p>` });
    c.push({ bg: "g2", html: `<small>Velünk vagy</small><p class="wr-huge">${num(d.user.days)}</p><p>napja — ${new Date(d.user.since).toLocaleDateString("hu-HU", { year: "numeric", month: "long", day: "numeric" })} óta.</p><p class="wr-sub">Köszönjük, hogy itt vagy! 💜</p>` });
    if (r.n) {
      c.push({ bg: "g3", html: `<small>Elolvastál</small><p class="wr-huge">${num(r.n)}</p><p>fejezetet ${num(r.manga)} különböző műből.</p>${r.rank && r.rank.top <= 50 ? `<p class="wr-pill">Az olvasók legjobb ${r.rank.top}%-ában vagy!</p>` : ""}<p class="wr-sub">A fejezetenkénti napló november 9. óta pontos — előtte csak azt tudjuk, meddig jutottál.</p>` });
      if (r.top?.length) c.push({ bg: "g4", html: `<small>A kedvenceid</small><h2>Top ${r.top.length} műved</h2><ol class="wr-top">${r.top.map((m, k) => `<li>${m.cover_url ? `<img src="${esc(m.cover_url)}" alt="" loading="lazy">` : ""}<span><b>${k + 1}. ${esc(m.title)}</b><small>${num(m.n)} fejezet</small></span></li>`).join("")}</ol>` });
      c.push({ bg: "g5", html: `<small>Mikor olvasol?</small><p class="wr-big">${hourTxt(r.hour)}</p><p>Leginkább ${r.hour} óra körül${r.wday ? `, és főleg ${DAYS[r.wday]}` : ""}.</p>${r.bestDay ? `<p class="wr-pill">Rekordnapod: ${new Date(r.bestDay.d).toLocaleDateString("hu-HU", { month: "long", day: "numeric" })} — ${num(r.bestDay.n)} fejezet!</p>` : ""}` });
    }
    if (r.series || r.genres?.length) c.push({ bg: "g6", html: `<small>Az ízlésed</small>${r.series ? `<p class="wr-huge">${num(r.series)}</p><p>sorozatba kezdtél bele idén.</p>` : ""}${r.genres?.length ? `<p>Kedvenc műfajaid:</p><p class="wr-tags">${r.genres.map(g => `<span>${esc(g.name)}</span>`).join("")}</p>` : ""}${r.furthest ? `<p class="wr-sub">A legmesszebb itt jutottál: <b>${esc(r.furthest.title)}</b> — ${esc((String(r.furthest.ch).match(/\d+(\.\d+)?/) || [r.furthest.ch])[0])}. fejezet</p>` : ""}` });
    const s = d.social, b = d.bugs, acts = [];
    if (d.ratings.n) acts.push(`⭐ ${num(d.ratings.n)} értékelés (átlag ${d.ratings.avg})`);
    if (d.shelf) acts.push(`📚 ${num(d.shelf)} mű a könyvespolcodon`);
    if (s.votes) acts.push(`🗳️ ${num(s.votes)} szavazat`);
    if (s.wishes || s.likes) acts.push(`💭 ${num(s.wishes)} kívánság, ${num(s.likes)} kedvelés a kívánságlistán`);
    if (s.comments) acts.push(`💬 ${num(s.comments)} hozzászólás`);
    if (s.chat) acts.push(`🗨️ ${num(s.chat)} chatüzenet`);
    if (acts.length) c.push({ bg: "g7", html: `<small>A közösségben</small><h2>Így voltál jelen</h2><ul class="wr-list">${acts.map(a => `<li>${a}</li>`).join("")}</ul>` });
    if (b.reports || b.fixes) c.push({ bg: "g8", html: `<small>Segítettél</small><p class="wr-huge">${num(b.reports + b.fixes)}</p><p>${b.reports ? `${num(b.reports)} hibát jelentettél` : ""}${b.reports && b.fixes ? " és " : ""}${b.fixes ? `${num(b.fixes)} javítást küldtél` : ""}.</p>${b.points ? `<p class="wr-pill">+${num(b.points)} pontot szereztél vele</p>` : ""}<p class="wr-sub">Nélküled rosszabb lenne az olvasás. 🛠️</p>` });
    if (d.supporter) c.push({ bg: "g9", html: `<small>Támogató</small><p class="wr-big">💜 ${esc(d.supporter.tier)}</p><p>${d.supporter.active ? "Támogatod az oldalt" : "Támogattad az oldalt"} — ebből fizetjük a szervert és a fordításokat.</p><p class="wr-sub">Hatalmas köszönet!</p>` });
    if (d.game) c.push({ bg: "g10", html: `<small>PadliQuest</small><h2>Towniában is jártál</h2><ul class="wr-list"><li>⚔️ ${lvl(d.game.xp)}. szintű ${esc(CLS[d.game.cls] || d.game.cls)}</li><li>🏆 ${num(d.game.wins)} megnyert harc</li><li>💰 ${esc(money(d.game.coins))} a zsebedben</li></ul>` });
    c.push({ bg: "g1", html: `<small>Az egész oldal 2026-ban</small><p class="wr-huge">${num(d.site.reads)}</p><p>fejezetet olvastunk el együtt, ${num(d.site.users)} olvasóval, ${num(d.site.manga)} műből.</p><p class="wr-big">Boldog új évet! 🎉</p><p class="wr-sub">Találkozunk 2027-ben.</p>` });
    return c;
  }
  function show(k) {
    i = Math.max(0, Math.min(cards.length - 1, k));
    $("wrStage").innerHTML = `<div class="wr-card ${cards[i].bg}">${cards[i].html}</div>`;
    $("wrDots").innerHTML = cards.map((_, n) => `<span class="${n === i ? "on" : ""}"></span>`).join("");
    $("wrPrev").disabled = i === 0; $("wrNext").disabled = i === cards.length - 1;
  }
  $("wrPrev").addEventListener("click", () => show(i - 1));
  $("wrNext").addEventListener("click", () => show(i + 1));
  $("wrStage").addEventListener("click", e => { if (!e.target.closest("a")) show(e.clientX > window.innerWidth / 2 ? i + 1 : i - 1); });
  document.addEventListener("keydown", e => { if (e.key === "ArrowRight") show(i + 1); if (e.key === "ArrowLeft") show(i - 1); });
  let tx = null;
  $("wrStage").addEventListener("touchstart", e => { tx = e.touches[0].clientX; }, { passive: true });
  $("wrStage").addEventListener("touchend", e => { if (tx == null) return; const dx = e.changedTouches[0].clientX - tx; if (Math.abs(dx) > 40) show(i + (dx < 0 ? 1 : -1)); tx = null; });
  fetch("/api/user/wrapped/2026").then(async res => {
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { $("wrStage").innerHTML = `<div class="wr-card g2"><p class="wr-big">🎁</p><p>${esc(j.error || (res.status === 401 ? "Jelentkezz be, és megmutatjuk az évedet!" : "Nem sikerült betölteni."))}</p></div>`; return; }
    cards = build(j); show(0);
  }).catch(() => { $("wrStage").innerHTML = `<div class="wr-card g2"><p>Nem sikerült betölteni.</p></div>`; });
})();
