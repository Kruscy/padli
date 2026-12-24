/* Fülek (12-22): az „Új részek” fül a /my-uploads.html#uj-reszek címen nyílik; a szkriptje csak megnyitáskor töltődik be */
(() => {
  let loaded = false, progLoaded = false;
  const show = t => {
    if (!document.getElementById("pane-" + t)) t = "muvek";
    document.querySelectorAll(".mu-tab").forEach(b => b.classList.toggle("on", b.dataset.tab === t));
    document.querySelectorAll(".mu-pane").forEach(p => p.hidden = p.id !== "pane-" + t);
    if (t === "programok" && !progLoaded) { progLoaded = true; document.body.append(Object.assign(document.createElement("script"), { src: "/js/programjaink.js?v=20261224" })); }   // 12-24: Programjaink
    if ((t === "uj-reszek" || t === "problemak") && !loaded) { loaded = true; document.body.append(Object.assign(document.createElement("script"), { src: "/js/uj-reszek-forras.js?v=20261222g" })); }
  };
  document.querySelectorAll(".mu-tab").forEach(b => b.addEventListener("click", () => { history.replaceState(null, "", b.dataset.tab === "muvek" ? location.pathname : "#" + b.dataset.tab); show(b.dataset.tab); }));
  addEventListener("hashchange", () => show(location.hash.slice(1)));
  show(location.hash.slice(1));
})();
