const form = document.getElementById("pollForm");
const optionsContainer = document.getElementById("optionsContainer");
const addBtn = document.getElementById("addOptionBtn");
const fillUnclaimedBtn = document.getElementById("fillUnclaimedBtn");
const fillMyPlannedBtn = document.getElementById("fillMyPlannedBtn");

let optionCount = 0;

/* ================= ADMIN / FELTÖLTŐ CHECK ================= */

(async function checkAdmin() {
  const res = await fetch("/api/auth/me");
  if (!res.ok) return location.href = "/";

  const user = await res.json();
  const allowed = user.role === "admin" || user.tier === "Admin" || user.tier === "Uploader" || user.can_upload;
  if (!allowed) {
    location.href = "/";
  }
})();

/* ================= ADD OPTION ================= */

function addOption(title = "", image = "") {
  if (optionCount >= 10) return alert("Max 10 opció!");

  optionCount++;

  const div = document.createElement("div");
  div.className = "option-box";
  div.dataset.optionId = optionCount;

  div.innerHTML = `
    <button type="button" class="remove-option">✖</button>
    <input class="option-title" placeholder="Opció neve" required>
    <input class="option-image" placeholder="Kép URL (opcionális)">
  `;
  // 2026-12-18: értékadás a DOM-on át (az idézőjeles cím eddig eltörte volna a mezőt)
  div.querySelector(".option-title").value = title || "";
  div.querySelector(".option-image").value = image || "";

  div.querySelector(".remove-option").onclick = () => {
    div.remove();
    optionCount--;
  };

  optionsContainer.appendChild(div);
}

/* Kezdő 2 opció — vagy (2026-12-18) egy korábbi szavazás újraindítása: ?from=<id> → a címe és az opciói kitöltve, szerkeszthetően */
const fromId = new URLSearchParams(location.search).get("from");
if (fromId && /^\d+$/.test(fromId)) {
  (async () => {
    try {
      const res = await fetch(`/api/polls/${fromId}`);
      if (!res.ok) throw new Error(res.status);
      const { poll, options } = await res.json();
      document.getElementById("pollTitle").value = poll.title || "";
      optionsContainer.innerHTML = ""; optionCount = 0;
      for (const o of (options || []).slice(0, 10)) addOption(o.title, o.image_url || "");
      while (optionCount < 2) addOption();
      const note = document.createElement("p");
      note.className = "restart-note";
      note.style.cssText = "margin:0 0 14px;padding:10px 12px;border-radius:8px;background:#312e81;color:#e0e7ff;font-size:14px";
      note.textContent = `🔁 A(z) „${poll.title}” szavazás újraindítása: a cím és az opciók ki vannak töltve — szerkeszd, ami kell (törölhetsz, hozzáadhatsz), válassz időtartamot, és indítsd. A régi szavazatok nem jönnek át.`;
      form.prepend(note);
    } catch {
      alert("Nem sikerült betölteni a korábbi szavazást — üres űrlappal folytathatod.");
      if (!optionCount) { addOption(); addOption(); }
    }
  })();
} else {
  addOption();
  addOption();
}

addBtn.onclick = () => addOption();

/* ================= WISHLIST AUTO-FILL ================= */

async function getNextWishlistTitle() {
  try {
    const res = await fetch("/api/polls/wishlist-count");
    if (!res.ok) return null;
    const { count } = await res.json();
    return `Kívánságlista ${count + 1}`;
  } catch { return null; }
}

function fillOptions(items) {
  const existingOptions = document.querySelectorAll(".option-box");
  existingOptions.forEach((optionBox, index) => {
    const item = items[index];
    if (item) {
      optionBox.querySelector(".option-title").value = item.title || "";
      optionBox.querySelector(".option-image").value = item.cover_url || "";
    }
  });
}

// 🎲 Random nem claimbelt kívánságok
fillUnclaimedBtn.onclick = async () => {
  const count = document.querySelectorAll(".option-box").length;

  try {
    const res = await fetch(`/api/wishlist/for-polls/unclaimed?limit=${count}`);
    if (!res.ok) { alert((await res.json()).error || "Hiba a kívánságok betöltésekor"); return; }

    const items = await res.json();
    if (!items?.length) { alert("❌ Nincs nem claimbelt kívánság a listában!"); return; }

    fillOptions(items);

    const titleInput = document.getElementById("pollTitle");
    if (!titleInput.value.trim()) {
      const autoTitle = await getNextWishlistTitle();
      if (autoTitle) titleInput.value = autoTitle;
    }
  } catch (err) {
    alert("❌ Hiba a kívánságok betöltésekor: " + err.message);
  }
};

// 📋 Saját tervezett kívánságok
fillMyPlannedBtn.onclick = async () => {
  const count = document.querySelectorAll(".option-box").length;

  try {
    const res = await fetch(`/api/wishlist/for-polls/my-planned?limit=${count}`);
    if (!res.ok) { alert((await res.json()).error || "Hiba a tervek betöltésekor"); return; }

    const items = await res.json();
    if (!items?.length) { alert("❌ Nincs 'tervben van' státuszú kívánságod!"); return; }

    fillOptions(items);

    const titleInput = document.getElementById("pollTitle");
    if (!titleInput.value.trim()) {
      const autoTitle = await getNextWishlistTitle();
      if (autoTitle) titleInput.value = autoTitle;
    }
  } catch (err) {
    alert("❌ Hiba a tervek betöltésekor: " + err.message);
  }
};

/* ================= SUBMIT ================= */

form.addEventListener("submit", async e => {
  e.preventDefault();

  const title = document.getElementById("pollTitle").value;
  const durationDays = parseInt(document.getElementById("duration").value);

  const options = [...document.querySelectorAll(".option-box")]
    .map(box => {
      const inputs = box.querySelectorAll("input");
      return {
        title: inputs[0].value,
        image_url: inputs[1].value || null
      };
    });

  if (options.length < 2) {
    return alert("Minimum 2 opció szükséges!");
  }

  const res = await fetch("/api/polls", {
    method: "POST",
    headers: { "Content-Type":"application/json" },
    body: JSON.stringify({ title, durationDays, options })
  });

  const data = await res.json();

  if (!res.ok) {
    alert(data.error || "Hiba");
    return;
  }

  alert("✅ Szavazás létrehozva!");
  location.href = "/polls.html";
});
