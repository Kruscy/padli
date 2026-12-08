async function loadAniListStatus() {
  try {
    const res = await fetch("/api/anilist/status");
    const data = await res.json();

    const disconnected = document.getElementById("anilist-disconnected");
    const connected = document.getElementById("anilist-connected");

    const syncEl = document.getElementById("anilistSyncState");   // 2026-12-08: eddig hiányzott (ReferenceError)
    const adultEl = document.getElementById("anilistSyncAdult");
    if (adultEl) adultEl.checked = !!data.syncAdult;

    if (data.connected) {
      disconnected.classList.add("hidden");
      connected.classList.remove("hidden");
      // 🔥 SYNC INFO
      if (data.pending > 0) {
        if (syncEl) syncEl.textContent = `⏳ Szinkron folyamatban (${data.pending})`;
      } else {
        if (syncEl) syncEl.textContent = `✔ Minden szinkronizálva`;
      }
    } else {
      disconnected.classList.remove("hidden");
      connected.classList.add("hidden");
    }

  } catch (err) {
    console.error("ANILIST STATUS ERROR:", err);
  }
}

// 18+ művek szinkronja
document.getElementById("anilistSyncAdult")?.addEventListener("change", async e => {
  const on = e.target.checked;
  try {
    const r = await fetch("/api/anilist/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ syncAdult: on }) });
    if (!r.ok) throw new Error();
    loadAniListStatus();
  } catch {
    e.target.checked = !on;
    alert("Nem sikerült menteni, próbáld újra.");
  }
});

// connect
document.getElementById("anilistConnectBtn")?.addEventListener("click", () => {
  window.location.href = "/api/anilist/connect";
});

// disconnect
document.getElementById("anilistDisconnectBtn")?.addEventListener("click", async () => {
  await fetch("/api/anilist/disconnect", { method: "POST" });
  loadAniListStatus(); // 🔥 reload helyett ez jobb
});

// 🔥 betöltéskor
loadAniListStatus();
