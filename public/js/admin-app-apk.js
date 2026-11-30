/* Admin → 🍆 Padlizsan Studio fül: az Android-app legfrissebb verziója egy gombbal (2026-11-30).
   A teszt-kiadás (stage-app-apk.sh) és a nyilvános közül az újabbat adja. */
(() => {
  const btn = document.querySelector('.tab-btn[data-tab="tab-studio"]');
  const box = document.getElementById("appApkAdmin");
  if (!btn || !box) return;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cmp = (a, b) => { const x = String(a || "0").split(".").map(Number), y = String(b || "0").split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
  const get = async (u, text) => { try { const r = await fetch(u, { credentials: "include", cache: "no-store" }); return !r.ok ? null : text ? JSON.parse(await r.text()) : await r.json(); } catch { return null; } };
  btn.addEventListener("click", async () => {
    const [test, pub] = await Promise.all([get("/api/app/dist/app-teszt-info.txt", true), get("/api/app/apk-info")]);
    const isTest = !!test && (!pub?.version || cmp(test.version, pub.version) > 0);
    const v = isTest ? test : pub?.file ? pub : null;
    if (!v) { box.innerHTML = '<p style="color:#ef4444">Az app adatait nem sikerült lekérni.</p>'; return; }
    const url = isTest ? "/api/app/dist/" + encodeURIComponent(test.file) : "/api/app/apk";
    box.innerHTML = `<div style="background:linear-gradient(120deg,#2b1f4d,#151029);border:1px solid #5b3a99;border-radius:16px;padding:16px 18px;margin-bottom:14px;display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap">
      <div style="min-width:0;flex:1 1 220px"><div style="color:#c4b5fd;font-size:.8rem">📱 Android-app, legfrissebb verzió</div>
        <div style="color:#fff;font-weight:700;font-size:1.15rem">v${esc(v.version)} ${isTest ? '<span style="font-size:.72rem;background:#f59e0b;color:#1f1300;border-radius:999px;padding:2px 9px;vertical-align:middle">teszt, csak neked</span>' : '<span style="font-size:.72rem;background:#22c55e;color:#052e16;border-radius:999px;padding:2px 9px;vertical-align:middle">nyilvános</span>'}</div>
        <div style="color:#94a3b8;font-size:.8rem">${(v.size / 1048576).toFixed(1)} MB${isTest ? ` · ${new Date(test.date).toLocaleString("hu-HU")} · nyilvános most: v${esc(pub?.version || "?")}` : ""}</div></div>
      <a href="${esc(url)}" download style="flex:1 1 200px;max-width:340px;text-align:center;background:linear-gradient(90deg,#a855f7,#ec4899);color:#fff;font-weight:700;text-decoration:none;border-radius:999px;padding:14px 22px">⬇️ Letöltés telefonra</a></div>`;
  });
})();
