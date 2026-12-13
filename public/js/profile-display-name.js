/* 12-13: Megjelenő név a Profilban — GET/POST /api/user/display-name */
(function () {
  const $ = id => document.getElementById(id);
  const input = $("dnInput"), btn = $("dnSaveBtn"), fb = $("dnFeedback");
  if (!input || !btn) return;
  const say = (text, ok) => { fb.textContent = text; fb.style.color = ok ? "#4ade80" : "#f87171"; };
  async function load() {
    try {
      const r = await fetch("/api/user/display-name", { credentials: "same-origin" });
      if (!r.ok) { if (r.status !== 401) say("A megjelenő név beállítása hamarosan elérhető.", false); btn.disabled = true; return; }
      const j = await r.json();
      $("dnUsername").textContent = j.username;
      input.value = j.display_name || "";
      input.placeholder = j.username;
      if (j.can_change_at) say(`Legközelebb ${new Date(j.can_change_at).toLocaleDateString("hu-HU")}-tól módosíthatod (a felhasználónevedre visszaállíthatod bármikor).`, true);
    } catch { btn.disabled = true; }
  }
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    try {
      const r = await fetch("/api/user/display-name", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ display_name: input.value }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return say(j.error || "Nem sikerült menteni.", false);
      say(j.msg || "Mentve!", true);
      input.value = j.display_name || "";
      const nameEl = document.getElementById("menuUserName"); if (nameEl && j.name) nameEl.textContent = j.name;
    } catch { say("Nincs kapcsolat, próbáld újra.", false); }
    finally { btn.disabled = false; }
  });
  input.addEventListener("keydown", e => { if (e.key === "Enter") btn.click(); });
  load();
})();
