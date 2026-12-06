/* PadliQuest Top 10 (12-05) */
(function () {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = n => { n = Math.max(0, Math.round(n || 0)); const g = Math.floor(n / 10000), s = Math.floor(n / 100) % 100, b = n % 100, o = []; if (g) o.push(g + " arany"); if (s) o.push(s + " ezüst"); if (b || !o.length) o.push(b + " bronz"); return o.join(" "); };
  const CLS = { harcos: "Harcos", magus: "Mágus", vadasz: "Vadász", gyogyito: "Gyógyító" };
  const RACE = { ember: "Ember", tunde: "Tünde", felork: "Félork", rokanep: "Rókanép", demon: "Démon", felsarkany: "Félsárkány" };
  const SK = { smith: ["⚒️", "Kovácsolás"], alch: ["⚗️", "Alkímia"], cook: ["🍳", "Főzés"], wood: ["🪚", "Asztalosság"], farm: ["🌾", "Gazdálkodás"], jewel: ["💎", "Ékszerészet"], tailor: ["🧵", "Szabóság"] };
  const TABS = [
    ["rich", "💰 Leggazdagabb"], ["level", "⚔️ Legmagasabb szint"], ["skilled", "🎓 Legképzettebb"], ["appr", "🧑‍🔧 Legtöbbet bedolgozó"], ["sep"],
    ...Object.entries(SK).map(([k, [i, n]]) => ["sk:" + k, `${i} ${n}`]),
  ];
  let data = null, tab = location.hash.slice(1) || "rich";
  const medal = i => i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : (i + 1) + ".";
  function render() {
    document.getElementById("qtTabs").innerHTML = TABS.map(([k, l]) => k === "sep" ? '<span class="sep"></span>' : `<button type="button" data-t="${k}" class="${k === tab ? "on" : ""}">${l}</button>`).join("");
    if (!data) return;
    const list = tab.startsWith("sk:") ? data.skills[tab.slice(3)] : data[tab] || [];
    const val = x => tab === "rich" ? `${esc(money(x.value))}` : tab === "level" ? `${x.value}. szint` : tab === "skilled" ? `${x.value} szint<small>${Object.entries(SK).map(([k, [i]]) => `${i}${x.skills[k]}`).join(" ")}</small>`
      : tab === "appr" ? `${x.value} műszak<small>⚒️${x.appr?.kovacsmuhely || 0} ⚗️${x.appr?.bajitalbolt || 0} 🧵${x.appr?.szabo || 0} 💎${x.appr?.ekszeresz || 0} 🪚${x.appr?.asztalos || 0} · ${x.apprItems || 0} darab</small>` : `${x.value}. szint`;
    document.getElementById("qtList").innerHTML = list.length ? list.map((x, i) => `<div class="qt-row r${i + 1}">
        <span class="qt-rank">${medal(i)}</span>
        ${x.art ? `<img class="qt-art" src="/assets/game/${esc(x.art)}" alt="" loading="lazy">` : `<span class="qt-art"></span>`}
        <span class="qt-name"><b>${esc(x.name)}</b><small>${esc(RACE[x.race] || "")} ${esc(CLS[x.cls] || "")} · ${x.level}. szintű kalandozó</small></span>
        <span class="qt-val">${val(x)}</span></div>`).join("") : '<p class="qt-empty">Még senki sincs ezen a listán — légy te az első!</p>';
    document.getElementById("qtFoot").textContent = `${data.players} kalandozó Towniában · frissítve: ${new Date(data.updated).toLocaleTimeString("hu-HU", { hour: "2-digit", minute: "2-digit" })}`;
  }
  document.getElementById("qtTabs").addEventListener("click", e => { const b = e.target.closest("button[data-t]"); if (!b) return; tab = b.dataset.t; history.replaceState(null, "", "#" + tab); render(); });
  render();
  fetch("/api/game/top").then(r => r.json()).then(j => { data = j; render(); }).catch(() => { document.getElementById("qtList").innerHTML = '<p class="qt-empty">Nem sikerült betölteni.</p>'; });
})();
