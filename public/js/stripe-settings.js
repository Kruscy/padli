/* ============================================================
   stripe-settings.js — Stripe előfizetés kezelő a settings oldalon
   ============================================================ */

const TIER_LABELS = {
  tamogato: "Támogató",
  booster:  "Booster",
  szuper:   "Szuper Támogató",
};

const TIER_COLORS = {
  tamogato: "#6366f1",
  booster:  "#8b5cf6",
  szuper:   "#a78bfa",
};

let currentStripeStatus = null;

async function loadStripeStatus() {
  try {
    const res = await fetch("/api/shop/my-subscription", { credentials: "include" });
    if (!res.ok) { renderTierCards(null); return; }
    const data = await res.json();
    currentStripeStatus = data;
    renderStripeActiveBox(data);
    renderTierCards(data);
  } catch (e) {
    renderTierCards(null);
  }
}

function renderStripeActiveBox(data) {
  const box         = document.getElementById("stripe-active-box");
  const tierEl      = document.getElementById("stripeActiveTier");
  const periodEl    = document.getElementById("stripePeriodEnd");
  const cancelPend  = document.getElementById("stripe-cancel-pending");
  if (!box) return;

  const hasStripe = data && data.payment_source === "stripe" && data.active && data.tier;
  if (!hasStripe) { box.classList.add("hidden"); return; }

  box.classList.remove("hidden");
  if (tierEl) tierEl.textContent = data.tier;
  if (periodEl && data.stripe_period_end) {
    periodEl.textContent = new Date(data.stripe_period_end).toLocaleDateString("hu-HU");
  }

  // Stripe-ból lekérjük, hogy cancel_at_period_end-e
  loadStripeDetail()
    .then(detail => {
      const pendEl = document.getElementById("stripe-tier-pending");
      if (pendEl) {
        pendEl.textContent = detail?.pending_tier ? `⏳ A következő megújulástól: ${detail.pending_tier}` : "";
        pendEl.classList.toggle("hidden", !detail?.pending_tier);
      }
      if (detail?.cancel_at_period_end && cancelPend) {
        cancelPend.classList.remove("hidden");
        const unsubBtn = document.getElementById("stripeUnsubBtn");
        if (unsubBtn) unsubBtn.disabled = true;
      }
    }).catch(() => {});
}

let stripeDetailPromise = null;
function loadStripeDetail() {
  stripeDetailPromise ??= fetch("/api/shop/subscription-detail", { credentials: "include" })
    .then(r => r.ok ? r.json() : null).catch(() => null);
  return stripeDetailPromise;
}

function renderTierCards(data) {
  const container = document.getElementById("stripe-tiers");
  // Előfizetés-/váltás-gombok (inline onclick helyett — CSP: script-src-attr)
  if (container && !container.dataset.subBound) {
    container.dataset.subBound = "1"; // többszöri render se kösse be kétszer
    container.addEventListener("click", e => {
      const btn = e.target.closest(".stripe-sub-btn[data-tier]");
      if (!btn) return;
      if (btn.dataset.change) stripeChangeTier(btn.dataset.tier, btn);
      else stripeSubscribe(btn.dataset.tier);
    });
  }
  if (!container) return;

  const activeTier = (data?.payment_source === "stripe" && data?.active) ? data.tier : null;

  Promise.all([
    fetch("/api/shop/tiers", { credentials: "include" }).then(r => r.ok ? r.json() : []),
    activeTier ? loadStripeDetail() : Promise.resolve(null),
  ]).then(([tiers, detail]) => {
      const current  = tiers.find(t => t.tier === activeTier);
      const pending  = detail?.pending_tier || null;
      const canChange = !!current && detail && !detail.cancel_at_period_end && ["active", "trialing"].includes(detail.status);
      container.innerHTML = tiers.map(t => {
        const isActive  = activeTier === t.tier;
        const isPending = pending === t.tier;
        const color     = TIER_COLORS[t.id] || "#7c3aed";
        let action;
        if (isActive) {
          action = `<span style="color:${color};font-size:0.83rem;font-weight:600">✓ Aktív előfizetés</span>`
            + (pending && canChange ? `<button class="stripe-sub-btn" data-change="1" data-tier="${t.id}" style="margin-top:8px;background:transparent;color:${color};border:1px solid ${color};border-radius:8px;padding:6px 12px;cursor:pointer;font-size:0.8rem;width:100%">Maradok ennél</button>` : "");
        } else if (isPending) {
          action = `<span style="color:#f59e0b;font-size:0.83rem;font-weight:600">⏳ A következő megújulástól</span>`;
        } else if (current) {
          action = canChange
            ? `<button class="stripe-sub-btn" data-change="1" data-tier="${t.id}" style="background:${color};color:#fff;border:none;border-radius:8px;padding:8px 16px;cursor:pointer;font-size:0.85rem;width:100%">${t.price > current.price ? "⬆️ Emelés erre" : "⬇️ Csökkentés erre"}</button>`
            : "";
        } else {
          action = `<button class="stripe-sub-btn" data-tier="${t.id}" style="background:${color};color:#fff;border:none;border-radius:8px;padding:8px 16px;cursor:pointer;font-size:0.85rem;width:100%">Előfizetés</button>`;
        }
        return `
          <div style="background:#1a1a28;border:1px solid ${isActive ? color : isPending ? "#f59e0b" : "#2a2a3a"};border-radius:12px;padding:16px 20px;min-width:180px;flex:1;max-width:220px">
            <div style="color:${color};font-weight:700;font-size:1rem;margin-bottom:4px">${t.name}</div>
            <div style="color:#ccc;font-size:1.2rem;font-weight:700;margin-bottom:4px">${t.price.toLocaleString("hu-HU")} Ft<span style="font-size:0.7rem;color:#888;font-weight:400">/hó</span></div>
            <div style="color:#888;font-size:0.8rem;margin-bottom:14px">${t.description}</div>
            ${action}
          </div>`;
      }).join("");
    }).catch(() => {
      container.innerHTML = "<p style='color:#888;font-size:0.85rem'>Tier adatok nem elérhetők.</p>";
    });
}

/* Szintváltás: előbb megmutatjuk, mi történik (mennyit vonunk le), csak jóváhagyás után hajtjuk végre */
async function stripeChangeTier(tierId, btn) {
  const statusEl = document.getElementById("stripe-sub-status");
  const post = body => fetch("/api/shop/subscription/change", {
    method: "POST", credentials: "include",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }).then(async r => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "Hiba"); return d; });
  btn.disabled = true;
  try {
    const plan = await post({ tierId });
    const day = plan.renewDate ? new Date(plan.renewDate).toLocaleDateString("hu-HU") : "a következő megújulás";
    const price = plan.renewPrice.toLocaleString("hu-HU");
    let msg;
    if (plan.kind === "upgrade") {
      msg = `Emelés: ${plan.from} → ${plan.to}\n\nAzonnal életbe lép. ` + (plan.amountHuf > 0
        ? `Most egyszer ${plan.amountHuf.toLocaleString("hu-HU")} Ft-ot vonunk le a mentett kártyádról: ez a két szint különbözete a(z) ${day}-i megújulásig hátralévő napokra.`
        : `A hónapból már kevés van hátra, ezért most nem vonunk le semmit.`)
        + `\n\n${day}-tól havi ${price} Ft.`;
    } else if (plan.kind === "downgrade") {
      msg = `Csökkentés: ${plan.from} → ${plan.to}\n\nMost nem vonunk le és nem is térítünk vissza semmit. A(z) ${plan.from} szinted ${day}-ig megmarad, utána havi ${price} Ft lesz.`;
    } else {
      msg = `A tervezett csökkentést visszavonjuk, maradsz a(z) ${plan.to} szinten (havi ${price} Ft).`;
    }
    if (!confirm(msg)) { btn.disabled = false; return; }
    if (statusEl) statusEl.textContent = "Folyamatban…";
    const r = await post({ tierId, confirm: true });
    if (r.needsAction && r.url) {
      if (statusEl) statusEl.textContent = "A bankod megerősítést kér, átirányítunk…";
      window.location.href = r.url;
      return;
    }
    if (statusEl) statusEl.textContent = r.kind === "upgrade" ? `✅ Kész, mostantól ${r.to} vagy!`
      : r.kind === "downgrade" ? `✅ Rendben, ${day}-tól ${r.to} leszel.` : "✅ Rendben, maradsz.";
    stripeDetailPromise = null;
    loadStripeStatus();
  } catch (e) {
    if (statusEl) statusEl.textContent = "❌ " + e.message;
    btn.disabled = false;
  }
}

async function stripeSubscribe(tierId) {
  const statusEl = document.getElementById("stripe-sub-status");
  if (statusEl) statusEl.textContent = "Átirányítás Stripe-ra...";
  try {
    const res = await fetch("/api/shop/subscribe", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tierId }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (data.billingAddressRequired && typeof showBillingAddressPopup === "function") {
        showBillingAddressPopup();
        if (statusEl) statusEl.textContent = "";
        return;
      }
      if (statusEl) statusEl.textContent = "❌ " + (data.error || "Hiba");
      return;
    }
    window.location.href = data.url;
  } catch (e) {
    if (statusEl) statusEl.textContent = "❌ Hálózati hiba";
  }
}

window.stripeSubscribe = stripeSubscribe;

const unsubBtn = document.getElementById("stripeUnsubBtn");
if (unsubBtn) {
  unsubBtn.addEventListener("click", async () => {
    if (!confirm("Biztosan lemondod az előfizetést? Az aktuális időszak végéig aktív marad.")) return;
    const statusEl = document.getElementById("stripeUnsubStatus");
    try {
      const res = await fetch("/api/shop/subscription", {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json();
      if (res.ok) {
        if (statusEl) statusEl.textContent = "✅ " + (data.message || "Lemondva");
        unsubBtn.disabled = true;
        const cancelPend = document.getElementById("stripe-cancel-pending");
        if (cancelPend) cancelPend.classList.remove("hidden");
      } else {
        if (statusEl) statusEl.textContent = "❌ " + (data.error || "Hiba");
      }
    } catch (e) {
      if (statusEl) statusEl.textContent = "❌ Hálózati hiba";
    }
  });
}

// URL paraméter kezelés (Stripe redirect vissza)
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get("sub") === "success") {
  const tier = urlParams.get("tier");
  const statusEl = document.getElementById("stripe-sub-status");
  if (statusEl) statusEl.textContent = `✅ Sikeres előfizetés! ${tier ? "(" + tier + ")" : ""} — Hamarosan aktiválódik.`;
  history.replaceState({}, "", "/settings.html");
} else if (urlParams.get("sub") === "cancelled") {
  const statusEl = document.getElementById("stripe-sub-status");
  if (statusEl) statusEl.textContent = "❌ Előfizetés megszakítva.";
  history.replaceState({}, "", "/settings.html");
}

/* ── Bankkártya frissítése (a Stripe oldalán; kártyaadat hozzánk nem kerül) ── */
const cardResult = urlParams.get("card");
if (cardResult) history.replaceState({}, "", "/settings.html");

async function loadStripeCard() {
  const box = document.getElementById("stripe-card-box");
  const btn = document.getElementById("stripeCardBtn");
  const status = document.getElementById("stripeCardStatus");
  if (!box || !btn) return;
  let info = null;
  try {
    const r = await fetch("/api/shop/card", { credentials: "include" });
    info = r.ok ? await r.json() : null;
  } catch {}
  if (cardResult) {
    const el = info ? status : document.getElementById("stripe-sub-status");
    if (el) el.textContent = cardResult === "success"
      ? "✅ A kártyádat megkaptuk. A csere és az esetleges elmaradt összeg rendezése pár percen belül megtörténik."
      : "A kártyacsere megszakadt, nem változott semmi.";
  }
  if (!info) return;
  box.classList.remove("hidden");
  const c = info.card;
  document.getElementById("stripeCardInfo").textContent = c
    ? `Kártyád: ${c.brand.toUpperCase()} •••• ${c.last4}, lejárat: ${c.year}/${String(c.month).padStart(2, "0")}${c.expired ? " ⚠️ lejárt" : ""}`
    : "Nincs mentett kártyád.";
  const due = document.getElementById("stripeCardOverdue");
  if (info.overdueHuf > 0) {
    due.textContent = `⚠️ Elmaradt fizetés: ${info.overdueHuf.toLocaleString("hu-HU")} Ft. Az új kártya mentésekor ezt egyszer levonjuk${info.suspended ? ", és a hozzáférésed a fizetéstől számítva egy hónapig él" : ""}.`;
    due.classList.remove("hidden");
    if (info.payUrl) {
      const a = document.createElement("a");
      a.href = info.payUrl; a.target = "_blank"; a.rel = "noopener noreferrer";
      a.textContent = " Elmaradt összeg befizetése kártyacsere nélkül";
      a.style.color = "#a78bfa";
      due.append(a);
    }
  }
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    status.textContent = "Átirányítás a Stripe oldalára…";
    try {
      const r = await fetch("/api/shop/card", { method: "POST", credentials: "include" });
      const d = await r.json();
      if (!r.ok || !d.url) throw new Error(d.error || "Hiba");
      window.location.href = d.url;
    } catch (e) {
      status.textContent = "❌ " + e.message;
      btn.disabled = false;
    }
  });
}

/* ── Egyszeri támogatás (tetszőleges összeg) ── */
(function initDonation() {
  const btn = document.getElementById("donationBtn");
  const amountEl = document.getElementById("donationAmount");
  const status = document.getElementById("donationStatus");
  if (!btn || !amountEl) return;
  document.querySelectorAll(".donation-preset").forEach(b => {
    Object.assign(b.style, { background: "transparent", color: "#a78bfa", border: "1px solid #7c3aed", borderRadius: "8px", padding: "6px 12px", cursor: "pointer", fontSize: "0.82rem" });
    b.addEventListener("click", () => { amountEl.value = b.dataset.amount; amountEl.focus(); });
  });
  const res = urlParams.get("donation");
  if (res) {
    status.textContent = res === "success" ? "✅ Köszönjük a támogatásodat! 💜 A számlát e-mailben küldjük." : "A fizetés megszakadt, nem vontunk le semmit.";
    history.replaceState({}, "", "/settings.html");
  }
  btn.addEventListener("click", async () => {
    const amount = Number(amountEl.value);
    if (!Number.isInteger(amount) || amount < 500 || amount > 100000) {
      status.textContent = "❌ Az összeg 500 és 100 000 Ft közötti egész szám lehet.";
      return;
    }
    if (!confirm(`Egyszeri támogatás: ${amount.toLocaleString("hu-HU")} Ft.\n\nA Stripe fizetőoldalára irányítunk. Nem újul meg.`)) return;
    btn.disabled = true;
    status.textContent = "Átirányítás a Stripe oldalára…";
    try {
      const r = await fetch("/api/shop/donate", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount, message: document.getElementById("donationMessage")?.value || "" }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (d.billingAddressRequired && typeof showBillingAddressPopup === "function") { showBillingAddressPopup(); status.textContent = ""; }
        else status.textContent = "❌ " + (d.error || "Hiba");
        btn.disabled = false;
        return;
      }
      window.location.href = d.url;
    } catch {
      status.textContent = "❌ Hálózati hiba";
      btn.disabled = false;
    }
  });
})();

// Betöltés
loadStripeStatus();
loadStripeCard();
