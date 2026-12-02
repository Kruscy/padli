/* ============================================================
   routes/shop.js - Stripe pont vásárlás + tier előfizetések
   ============================================================ */

import express from "express";
import Stripe  from "stripe";
import { pool } from "../db.js";
import { requireLogin } from "../middleware/auth.js";
import { createInvoice } from "../billingo.js";
import { cardInfo, createCardSession, handleCardUpdate, restartMonthAfterGap } from "../lib/card-update.js";
import { changeTier, applyPaidUpgrade, pendingTier, tierByName } from "../lib/tier-change.js";

const router = express.Router();

const stripe          = new Stripe(process.env.STRIPE_SECRET_KEY);

// A Stripe API egy újabb verziójában (2026-04-22.dahlia) a subscription
// "current_period_end" mezője megszűnt, helyette az egyes tételek
// (items.data[].current_period_end) alatt érkezik.
function getCurrentPeriodEnd(sub) {
  return sub?.current_period_end ?? sub?.items?.data?.[0]?.current_period_end ?? null;
}
const WEBHOOK_SECRET  = process.env.STRIPE_WEBHOOK_SECRET;
const SITE_URL        = process.env.SITE_URL || "https://padlizsanfansub.hu";

const PAYMENTS_SUSPENDED = false;
const SUSPENDED_MESSAGE  = "A fizetések átmenetileg szünetelnek. Kérjük, próbáld később.";

/* ── PONT CSOMAGOK ───────────────────────────────────────── */
const PACKAGES = {
  starter: { id: "starter", name: "Starter csomag",  description: "200 kép AI fordítása",  points: 200,  price: 999  },
  pro:     { id: "pro",     name: "Pro csomag",       description: "625 kép AI fordítása",  points: 625,  price: 2499 },
  ultra:   { id: "ultra",   name: "Ultra csomag",     description: "1666 kép AI fordítása", points: 1666, price: 4999 },
  max:     { id: "max",     name: "Max csomag",       description: "4000 kép AI fordítása", points: 4000, price: 9999 },
};

/* ── TIER ELŐFIZETÉSEK ───────────────────────────────────── */
const TIERS = {
  tamogato: {
    id:         "tamogato",
    name:       "Támogató",
    tier:       "Támogató",
    price:      500,
    lookupKey:  "padli_tamogato_monthly_v2",
    description: "Korai hozzáférés + exkluzív tartalmak",
  },
  booster: {
    id:         "booster",
    name:       "Booster",
    tier:       "Booster",
    price:      1000,
    lookupKey:  "padli_booster_monthly_v2",
    description: "Booster juttatások + pontok",
  },
  szuper: {
    id:         "szuper",
    name:       "Szuper Támogató",
    tier:       "Szuper Támogató",
    price:      2000,
    lookupKey:  "padli_szuper_tamogato_monthly_v2",
    description: "Minden előny + prioritás támogatás",
  },
};

/* ── Stripe Price lazy létrehozás (lookup_key alapján) ───── */
const _priceCache = {};

async function getOrCreateStripePrice(tierId) {
  if (_priceCache[tierId]) return _priceCache[tierId];

  const pkg = TIERS[tierId];
  if (!pkg) throw new Error("Ismeretlen tier: " + tierId);

  // Keresés lookup_key alapján
  const existing = await stripe.prices.list({ lookup_keys: [pkg.lookupKey], limit: 1 });
  if (existing.data.length) {
    _priceCache[tierId] = existing.data[0].id;
    return _priceCache[tierId];
  }

  // Termék létrehozás
  const product = await stripe.products.create({
    name:     pkg.name,
    metadata: { tier: pkg.tier, site: "padlizsanfansub" },
  });

  // Ár létrehozás (HUF: Stripe ×100 alapú, tehát 500 Ft = 50000)
  const price = await stripe.prices.create({
    product:    product.id,
    unit_amount: pkg.price * 100,
    currency:   "huf",
    recurring:  { interval: "month" },
    lookup_key: pkg.lookupKey,
    transfer_lookup_key: true,
  });

  _priceCache[tierId] = price.id;
  console.log(`[Stripe] Ár létrehozva: ${pkg.name} → ${price.id}`);
  return price.id;
}

const tierCtx = () => ({ stripe, pool, TIERS, getPrice: getOrCreateStripePrice });

/* ── Stripe Customer keresés / létrehozás ────────────────── */
async function getOrCreateCustomer(userId, email, name) {
  const { rows } = await pool.query(
    `SELECT stripe_customer_id FROM users WHERE id = $1`, [userId]
  );
  if (rows[0]?.stripe_customer_id) return rows[0].stripe_customer_id;

  const customer = await stripe.customers.create({
    email,
    name,
    metadata: { userId: String(userId) },
  });

  await pool.query(
    `UPDATE users SET stripe_customer_id = $1 WHERE id = $2`,
    [customer.id, userId]
  );
  return customer.id;
}

/* ═══════════════════════════════════════════════════════════
   PONT CSOMAGOK
   ═══════════════════════════════════════════════════════════ */

router.get("/packages", requireLogin, (req, res) => {
  res.json(Object.values(PACKAGES));
});

router.post("/checkout", requireLogin, async (req, res) => {
  if (PAYMENTS_SUSPENDED) return res.status(503).json({ error: SUSPENDED_MESSAGE });

  const userId   = req.session.user.id;
  const username = req.session.user.username;

  const { rows: userRows } = await pool.query(
    `SELECT email, email_verified, billing_name, billing_address FROM users WHERE id = $1`, [userId]
  );
  const user = userRows[0];
  if (!user?.email_verified) {
    return res.status(403).json({ error: "A fizetéshez előbb erősítsd meg az e-mail címedet." });
  }
  if (!user?.billing_name || !user?.billing_address) {
    return res.status(403).json({
      error: "Kérjük, add meg a számlázási neved és címed a folytatáshoz.",
      billingAddressRequired: true,
    });
  }

  const { packageId } = req.body;
  const pkg = PACKAGES[packageId];
  if (!pkg) return res.status(400).json({ error: "Érvénytelen csomag" });

  try {
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      line_items: [{
        price_data: {
          currency:     "huf",
          unit_amount:  pkg.price * 100,
          product_data: { name: pkg.name, description: pkg.description },
        },
        quantity: 1,
      }],
      mode: "payment",
      success_url: `${SITE_URL}/shop.html?success=1&package=${pkg.id}`,
      cancel_url:  `${SITE_URL}/shop.html?cancelled=1`,
      metadata: {
        type:      "points",
        userId:    String(userId),
        username,
        packageId: pkg.id,
        points:    String(pkg.points),
      },
      customer_email: user.email,
      billing_address_collection: "required",
    });

    res.json({ url: session.url });
  } catch (err) {
    console.error("[SHOP] checkout error:", err);
    res.status(500).json({ error: "Stripe hiba" });
  }
});

/* ═══════════════════════════════════════════════════════════
   EGYSZERI TÁMOGATÁS (tetszőleges összeg, 2026-12-02)
   Kártyatesztelés ellen: belépés + megerősített e-mail + számlázási adat, egész Ft 500–100 000,
   felhasználónként óránként legfeljebb 5 fizetés indítása.
   ═══════════════════════════════════════════════════════════ */
const DONATION_MIN = 500, DONATION_MAX = 100000;
const donationTries = new Map();   // userId → indítások időpontjai (utolsó óra)

router.post("/donate", requireLogin, async (req, res) => {
  if (PAYMENTS_SUSPENDED) return res.status(503).json({ error: SUSPENDED_MESSAGE });
  const userId = req.session.user.id, username = req.session.user.username;
  const amount = Number(req.body?.amount);
  if (!Number.isInteger(amount) || amount < DONATION_MIN || amount > DONATION_MAX) {
    return res.status(400).json({ error: `Az összeg ${DONATION_MIN.toLocaleString("hu-HU")} és ${DONATION_MAX.toLocaleString("hu-HU")} Ft közötti egész szám lehet.` });
  }
  const note = String(req.body?.message || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 200);

  const { rows: [user] } = await pool.query(
    `SELECT email, email_verified, billing_name, billing_address FROM users WHERE id = $1`, [userId]);
  if (!user?.email_verified) return res.status(403).json({ error: "A fizetéshez előbb erősítsd meg az e-mail címedet." });
  if (!user?.billing_name || !user?.billing_address) {
    return res.status(403).json({ error: "Kérjük, add meg a számlázási neved és címed a folytatáshoz.", billingAddressRequired: true });
  }
  const hourAgo = Date.now() - 3600e3;
  const tries = (donationTries.get(userId) || []).filter(t => t > hourAgo);
  if (tries.length >= 5) return res.status(429).json({ error: "Túl sok próbálkozás, próbáld újra egy óra múlva." });
  tries.push(Date.now()); donationTries.set(userId, tries);

  try {
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      line_items: [{
        price_data: {
          currency: "huf", unit_amount: amount * 100,   // Stripe-on a HUF ×100
          product_data: { name: "PadlizsanFanSub egyszeri támogatás", description: "Köszönjük, hogy támogatod a fordításokat! 💜" },
        },
        quantity: 1,
      }],
      mode: "payment",
      success_url: `${SITE_URL}/settings.html?donation=success`,
      cancel_url:  `${SITE_URL}/settings.html?donation=cancelled`,
      metadata: { type: "donation", userId: String(userId), username, amountHuf: String(amount), note },
      customer_email: user.email,
      billing_address_collection: "required",
    });
    console.log(`[támogatás] fizetés indítva: user_id=${userId} ${amount} Ft`);
    res.json({ url: session.url });
  } catch (err) {
    console.error("[támogatás] checkout hiba:", err.message);
    res.status(500).json({ error: "A Stripe most nem elérhető, próbáld újra később." });
  }
});

/* ═══════════════════════════════════════════════════════════
   TIER ELŐFIZETÉSEK
   ═══════════════════════════════════════════════════════════ */

router.get("/tiers", (req, res) => {
  res.json(Object.values(TIERS).map(t => ({
    id: t.id, name: t.name, tier: t.tier, price: t.price, description: t.description
  })));
});

router.post("/subscribe", requireLogin, async (req, res) => {
  if (PAYMENTS_SUSPENDED) return res.status(503).json({ error: SUSPENDED_MESSAGE });

  const userId   = req.session.user.id;
  const username = req.session.user.username;

  const { rows: userRows } = await pool.query(
    `SELECT email, email_verified, billing_name, billing_address FROM users WHERE id = $1`, [userId]
  );
  const user = userRows[0];
  if (!user?.email_verified) {
    return res.status(403).json({ error: "A fizetéshez előbb erősítsd meg az e-mail címedet." });
  }
  if (!user?.billing_name || !user?.billing_address) {
    return res.status(403).json({
      error: "Kérjük, add meg a számlázási neved és címed a folytatáshoz.",
      billingAddressRequired: true,
    });
  }
  const email = user.email;

  const { tierId } = req.body;
  const tier = TIERS[tierId];
  if (!tier) return res.status(400).json({ error: "Érvénytelen tier" });

  try {
    // Ellenőrzés: van-e már aktív Stripe előfizetése?
    const { rows } = await pool.query(
      `SELECT stripe_subscription_id FROM patreon_status WHERE user_id = $1 AND payment_source = 'stripe'`,
      [userId]
    );
    if (rows[0]?.stripe_subscription_id) {
      return res.status(400).json({ error: "Már van aktív Stripe előfizetésed. Először mondj le a meglévőt." });
    }

    const customerId = await getOrCreateCustomer(userId, email, username);
    const priceId    = await getOrCreateStripePrice(tierId);

    const session = await stripe.checkout.sessions.create({
      customer:             customerId,
      payment_method_types: ["card"],
      line_items: [{ price: priceId, quantity: 1 }],
      mode:        "subscription",
      success_url: `${SITE_URL}/settings.html?sub=success&tier=${encodeURIComponent(tier.tier)}`,
      cancel_url:  `${SITE_URL}/settings.html?sub=cancelled`,
      metadata: {
        type:     "subscription",
        userId:   String(userId),
        username,
        tierId,
        tierName: tier.tier,
      },
      billing_address_collection: "required",
    });

    res.json({ url: session.url });
  } catch (err) {
    console.error("[SHOP] subscribe error:", err);
    res.status(500).json({ error: "Stripe hiba: " + err.message });
  }
});

router.delete("/subscription", requireLogin, async (req, res) => {
  const userId = req.session.user.id;
  try {
    const { rows } = await pool.query(
      `SELECT stripe_subscription_id FROM patreon_status WHERE user_id = $1 AND payment_source = 'stripe'`,
      [userId]
    );
    const subId = rows[0]?.stripe_subscription_id;
    if (!subId) return res.status(400).json({ error: "Nincs aktív Stripe előfizetés" });

    // Lemondás a periódus végén (nem azonnal)
    await stripe.subscriptions.update(subId, { cancel_at_period_end: true });

    res.json({ ok: true, message: "Előfizetés lemondva — az aktuális időszak végéig aktív marad." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ── Szintváltás (emelés azonnal, különbözettel; csökkentés a megújuláskor) – lib/tier-change.js ── */
router.post("/subscription/change", requireLogin, async (req, res) => {
  if (PAYMENTS_SUSPENDED) return res.status(503).json({ error: SUSPENDED_MESSAGE });
  try {
    res.json(await changeTier(tierCtx(), req.session.user.id, String(req.body?.tierId || ""), req.body?.confirm === true));
  } catch (err) {
    if (!err.status) console.error("[szintváltás] hiba:", err.message);
    const own = err.status && !err.type;
    res.status(own ? err.status : 500).json({ error: own ? err.message : "A Stripe most nem elérhető, próbáld újra később." });
  }
});

router.get("/my-subscription", requireLogin, async (req, res) => {
  const userId = req.session.user.id;
  try {
    const { rows } = await pool.query(`
      SELECT tier, payment_source, stripe_subscription_id, stripe_period_end, active
      FROM patreon_status WHERE user_id = $1
    `, [userId]);
    res.json(rows[0] || null);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ═══════════════════════════════════════════════════════════
   STRIPE WEBHOOK
   ═══════════════════════════════════════════════════════════ */

router.post("/webhook", async (req, res) => {
  const sig = req.headers["stripe-signature"];
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, WEBHOOK_SECRET);
  } catch (err) {
    console.error("[SHOP] webhook signature error:", err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  try {
    switch (event.type) {

      /* ── Egyszeri vásárlás befejezve ─── */
      case "checkout.session.completed": {
        const session = event.data.object;
        if (session.mode === "setup") {
          // Kártyacsere: átmeneti hibánál 500, hogy a Stripe újraküldje
          try { await handleCardUpdate({ stripe, pool }, session); }
          catch (err) { console.error("[kártya] webhook hiba:", err.message); return res.status(500).json({ error: "retry" }); }
          break;
        }
        if (session.payment_status !== "paid" && session.mode !== "subscription") break;

        const meta = session.metadata || {};
        const userId = parseInt(meta.userId);
        if (!userId) break;

        if (meta.type === "points") {
          await handlePointsPurchase(session, meta, userId);
        } else if (meta.type === "donation") {
          await handleDonation(session, meta, userId);
        } else if (meta.type === "subscription") {
          await handleSubscriptionActivated(session, meta, userId);
        }
        break;
      }

      /* ── Előfizetés törlése / lejárat ─── */
      case "customer.subscription.deleted": {
        const sub = event.data.object;
        // payment_source is itt NULL-ra kerül (nem marad 'stripe'), mert a
        // patreon-sync.js csak a NULL/'patreon' payment_source-ú sorokat
        // frissíti — ha itt 'stripe' maradna, egy alatta lévő valódi (nem
        // Stripe-on futó) Patreon-tagság már soha nem tudna újra
        // szinkronizálódni ennél a usernél (lásd afarkas_b eset, 2026-09-13).
        await pool.query(`
          UPDATE patreon_status
          SET tier = NULL, active = false, stripe_subscription_id = NULL,
              stripe_period_end = NULL, payment_source = NULL
          WHERE stripe_subscription_id = $1 AND payment_source = 'stripe'
        `, [sub.id]);
        console.log(`[SHOP] Előfizetés törölve: ${sub.id}`);
        break;
      }

      /* ── Ismétlődő fizetés sikeres (megújulás) ─── */
      case "invoice.payment_succeeded": {
        const inv = event.data.object;
        if (!(inv.amount_paid > 0)) break; // 0 Ft-os technikai számla (pl. a következő terhelés eltolása): nincs Billingo-számla
        if (inv.billing_reason === "subscription_create") break; // első aktiváláskor már kezeltük

        // Szintemelés különbözete (saját számla, nem a megújulás)
        if (inv.metadata?.type === "tier_upgrade") {
          try { await applyPaidUpgrade(tierCtx(), inv); }
          catch (err) { console.error("[szintváltás] webhook hiba, a Stripe újraküldi:", err.message); return res.status(500).json({ error: "retry" }); }
          const { rows: [u] } = await pool.query(`SELECT email, username, billing_name, billing_address FROM users WHERE id = $1`, [parseInt(inv.metadata.userId)]);
          if (u?.email) createInvoice({
            email: u.email, name: u.billing_name || u.username, address: u.billing_address || null,
            items: [{ name: `PadlizsanFanSub szintemelés: ${inv.metadata.fromTier} → ${inv.metadata.toTier} (különbözet a mostani időszakra)`, price: inv.amount_paid / 100 }],
          }).catch(() => {});
          break;
        }

        // A Stripe API egy újabb verziójában (2026-04-22.dahlia) az invoice
        // "subscription" mezője megszűnt, helyette "parent.subscription_details.subscription"
        // alatt érkezik — a régi mezőt is megtartjuk fallback-ként, ha egy
        // korábbi API-verziójú esemény jönne.
        const subscriptionId = inv.subscription || inv.parent?.subscription_details?.subscription;
        if (!subscriptionId) {
          console.error("[SHOP] invoice.payment_succeeded: nincs subscription ID az eseményben", inv.id);
          break;
        }

        let sub = await stripe.subscriptions.retrieve(subscriptionId, {
          expand: ["default_payment_method"],
        });
        const customerId = sub.customer;

        const { rows } = await pool.query(
          `SELECT id, email, username, billing_address, billing_name FROM users WHERE stripe_customer_id = $1`, [customerId]
        );
        if (!rows.length) break;
        const user = rows[0];

        // Kimaradás után fizetett → a hónap a fizetéstől számít (a hozzáférés visszaadása ELŐTT, hogy újraküldhető legyen)
        try { sub = await restartMonthAfterGap({ stripe, pool }, inv, sub, user.id); }
        catch (err) { console.error("[kártya] időszak-eltolás hiba, a Stripe újraküldi:", err.message); return res.status(500).json({ error: "retry" }); }

        // Periódus frissítés — sikeres fizetés visszaadja a hozzáférést és
        // törli a past_due-követést is (lásd check-past-due-subscriptions.js)
        const periodEnd = new Date(getCurrentPeriodEnd(sub) * 1000);
        // Megújuláskor a szint a kifizetett árhoz igazodik (így lép életbe a függő csökkentés)
        const paidTier = inv.billing_reason === "subscription_cycle"
          ? (Object.values(TIERS).find(t => t.price * 100 === inv.amount_paid) || tierByName(TIERS, sub.metadata?.tierName))
          : null;
        await pool.query(`
          UPDATE patreon_status
          SET stripe_period_end = $1, active = true, past_due_since = NULL, past_due_notified_at = NULL,
              tier = COALESCE($3, tier)
          WHERE user_id = $2 AND payment_source = 'stripe'
        `, [periodEnd, user.id, paidTier?.tier || null]);

        // Billingo számla megújulásra — a felhasználó által saját maga megadott,
        // ellenőrzött (Geoapify-vel validált) valódi nevet és címet használjuk,
        // NEM a Stripe-nál beírt (nem megbízható, bárhogy kitölthető) nevet.
        const tierMeta = sub.metadata?.tierName;
        if (tierMeta && user.email) {
          // Stripe-on a HUF összeg 2 nullával több, mint a valódi forintérték
          const amountHuf = inv.amount_paid / 100;
          createInvoice({
            email:   user.email,
            name:    user.billing_name || user.username,
            address: user.billing_address || null,
            items: [{ name: `PadlizsanFanSub ${tierMeta} támogatás (megújulás)`, price: amountHuf }],
          }).catch(() => {});
        }
        break;
      }
    }
  } catch (err) {
    console.error("[SHOP] webhook feldolgozás hiba:", err);
  }

  res.json({ received: true });
});

/* ── Segédfüggvény: pont csomag feldolgozás ──────────────── */
async function handlePointsPurchase(session, meta, userId) {
  if (session.payment_status !== "paid") return;

  const points    = parseInt(meta.points);
  const packageId = meta.packageId;
  const pkg       = PACKAGES[packageId];

  if (!Number.isInteger(points) || points <= 0) {
    console.error(`[SHOP] Érvénytelen pontszám a metadatában: session=${session.id}`);
    return;
  }

  // Duplikáció védelem: a rendelés rögzítése és a pontjóváírás EGY
  // tranzakcióban, a stripe_session_id egyedi kulcsára építve. Korábban
  // előbb a pont került be, és csak utána a rendelés — egy párhuzamosan
  // újraküldött webhooknál (a Stripe ilyet küld) a pont kétszer íródott jóvá.
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const order = await client.query(
      `INSERT INTO shop_orders (user_id, stripe_session_id, package_id, points, amount_huf, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (stripe_session_id) DO NOTHING
       RETURNING id`,
      [userId, session.id, packageId, points, pkg?.price || 0]
    );
    if (!order.rowCount) {
      await client.query("ROLLBACK");
      return; // már feldolgozott session
    }
    await client.query(
      `INSERT INTO user_points (user_id, fix_id, points, approved_by, earned_at, spent)
       VALUES ($1, NULL, $2, NULL, NOW(), false)`,
      [userId, points]
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  // Billingo számla — a felhasználó saját maga megadott, ellenőrzött
  // (Geoapify-vel validált) valódi nevét és címét használjuk, NEM a
  // Stripe checkout önkitöltős (nem megbízható) mezőit.
  const { rows: userRows } = await pool.query(
    `SELECT email, username, billing_name, billing_address FROM users WHERE id = $1`, [userId]
  );
  if (userRows[0]?.email && pkg) {
    createInvoice({
      email:   userRows[0].email,
      name:    userRows[0].billing_name || userRows[0].username,
      address: userRows[0].billing_address || null,
      items: [{ name: `${pkg.name} — ${pkg.points} pont`, price: pkg.price }],
    }).catch(() => {});
  }

  console.log(`[SHOP] ✅ ${points} pont jóváírva user_id=${userId}`);
}

/* ── Segédfüggvény: egyszeri támogatás ─────────────────── */
async function handleDonation(session, meta, userId) {
  if (session.payment_status !== "paid") return;
  const amount = parseInt(meta.amountHuf);
  // Szigorú ellenőrzés: a ténylegesen fizetett összeg egyezzen a kért összeggel
  if (!Number.isInteger(amount) || session.currency !== "huf" || session.amount_total !== amount * 100) {
    console.error(`[támogatás] ÖSSZEG-ELTÉRÉS, nem rögzítve: session=${session.id} meta=${meta.amountHuf} total=${session.amount_total} ${session.currency}`);
    return;
  }
  const { rowCount } = await pool.query(
    `INSERT INTO shop_orders (user_id, stripe_session_id, package_id, points, amount_huf, created_at)
     VALUES ($1, $2, 'tamogatas', 0, $3, NOW()) ON CONFLICT (stripe_session_id) DO NOTHING`,
    [userId, session.id, amount]);
  if (!rowCount) return;   // már feldolgozott (újraküldött webhook)

  const { rows: [u] } = await pool.query(
    `SELECT email, username, billing_name, billing_address FROM users WHERE id = $1`, [userId]);
  if (u?.email) {
    createInvoice({
      email: u.email, name: u.billing_name || u.username, address: u.billing_address || null,
      items: [{ name: "PadlizsanFanSub egyszeri támogatás", price: amount }],
    }).catch(() => {});
  }
  const note = meta.note ? ` – „${meta.note}”` : "";
  await pool.query(
    `INSERT INTO notifications (user_id, type, message, link) VALUES (5, 'donation', $1, '/admin.html')`,
    [`💜 ${u?.username || meta.username} egyszeri támogatást küldött: ${amount.toLocaleString("hu-HU")} Ft${note}`]
  ).catch(e => console.error("[támogatás] értesítés hiba:", e.message));
  console.log(`[támogatás] ✅ ${amount} Ft user_id=${userId} (${session.id})`);
}

/* ── Segédfüggvény: előfizetés aktiválás ─────────────────── */
async function handleSubscriptionActivated(session, meta, userId) {
  const tierId   = meta.tierId;
  const tierName = meta.tierName;
  const tier     = TIERS[tierId];

  // Stripe subscription ID lekérése a session-ből
  const subId  = session.subscription;
  const stripeSub = subId ? await stripe.subscriptions.retrieve(subId) : null;

  // Metadata mentése a subscription objektumra, hogy megújulásnál is elérhető legyen
  if (subId && tierId && tierName) {
    stripe.subscriptions.update(subId, {
      metadata: { tierId, tierName, userId: String(userId) }
    }).catch(() => {});
  }

  const periodEndTs = getCurrentPeriodEnd(stripeSub);
  const periodEnd = (periodEndTs && !isNaN(periodEndTs))
    ? new Date(periodEndTs * 1000)
    : null;

  // patreon_status upsert — patreon_user_id is required (NOT NULL PK); use synthetic value for Stripe-only users
  const { rows: existing } = await pool.query(
    `SELECT patreon_user_id FROM patreon_status WHERE user_id = $1`, [userId]
  );
  if (existing.length) {
    await pool.query(`
      UPDATE patreon_status SET
        tier = $2, active = true, payment_source = 'stripe',
        stripe_subscription_id = $3, stripe_period_end = $4
      WHERE user_id = $1
    `, [userId, tierName, subId || null, periodEnd]);
  } else {
    await pool.query(`
      INSERT INTO patreon_status (patreon_user_id, user_id, tier, active, payment_source, stripe_subscription_id, stripe_period_end)
      VALUES ($1, $2, $3, true, 'stripe', $4, $5)
    `, [`stripe_${userId}`, userId, tierName, subId || null, periodEnd]);
  }

  // Billingo számla — a felhasználó saját maga megadott, ellenőrzött
  // (Geoapify-vel validált) valódi nevét és címét használjuk, NEM a
  // Stripe checkout önkitöltős (nem megbízható) mezőit.
  const { rows: userRows } = await pool.query(
    `SELECT email, username, billing_name, billing_address FROM users WHERE id = $1`, [userId]
  );
  if (userRows[0]?.email && tier) {
    createInvoice({
      email:   userRows[0].email,
      name:    userRows[0].billing_name || userRows[0].username,
      address: userRows[0].billing_address || null,
      items: [{ name: `PadlizsanFanSub ${tierName} támogatás — 1 hónap`, price: tier.price }],
    }).catch(() => {});
  }

  console.log(`[SHOP] ✅ Előfizetés aktiválva: ${tierName} user_id=${userId}`);

  // Havi Stripe előfizetők milestone értesítés (40-es határ)
  try {
    const monthStart = new Date();
    monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    const { rows: countRows } = await pool.query(`
      SELECT COUNT(*) AS cnt FROM patreon_status
      WHERE payment_source = 'stripe' AND active = true
        AND last_sync >= $1
    `, [monthStart]);
    // Aktiválás utáni friss szám (az épp beállított usert is beleszámítva)
    const { rows: totalRows } = await pool.query(`
      SELECT COUNT(*) AS cnt FROM patreon_status
      WHERE payment_source = 'stripe' AND active = true
    `);
    const total = parseInt(totalRows[0]?.cnt || 0);
    if (total === 40) {
      await pool.query(`
        INSERT INTO notifications (user_id, type, message, link)
        VALUES (5, 'milestone', '🎉 Elértük a 40 Stripe előfizetőt ebben a hónapban!', '/admin.html')
      `);
      console.log("[SHOP] 🎉 Milestone értesítés elküldve: 40 Stripe előfizető");
    }
  } catch (err) {
    console.error("[SHOP] milestone check hiba:", err);
  }
}

router.get("/subscription-detail", requireLogin, async (req, res) => {
  const userId = req.session.user.id;
  try {
    const { rows } = await pool.query(
      `SELECT stripe_subscription_id FROM patreon_status WHERE user_id = $1 AND payment_source = 'stripe'`,
      [userId]
    );
    const subId = rows[0]?.stripe_subscription_id;
    if (!subId) return res.json(null);

    const sub = await stripe.subscriptions.retrieve(subId);
    const { rows: [p] } = await pool.query(`SELECT tier FROM patreon_status WHERE user_id = $1 AND payment_source = 'stripe'`, [userId]);
    res.json({
      cancel_at_period_end: sub.cancel_at_period_end,
      status: sub.status,
      pending_tier: await pendingTier({ TIERS }, sub, p?.tier),
    });
  } catch (err) {
    res.json(null);
  }
});

/* ── Bankkártya frissítése (lib/card-update.js) ───────────── */
router.get("/card", requireLogin, async (req, res) => {
  try { res.json(await cardInfo({ stripe, pool }, req.session.user.id)); }
  catch (err) { console.error("[kártya] lekérdezés:", err.message); res.json(null); }
});
router.post("/card", requireLogin, async (req, res) => {
  try { res.json({ url: await createCardSession({ stripe, pool, siteUrl: SITE_URL }, req.session.user.id) }); }
  catch (err) {
    if (!err.status) console.error("[kártya] indítás:", err.message);
    const own = err.status && !err.type;
    res.status(own ? err.status : 500).json({ error: own ? err.message : "A Stripe most nem elérhető, próbáld újra később." });
  }
});

/* ── Saját rendelések ────────────────────────────────────── */
router.get("/orders", requireLogin, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT package_id, points, amount_huf, created_at
       FROM shop_orders WHERE user_id = $1
       ORDER BY created_at DESC LIMIT 20`,
      [req.session.user.id]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: "DB hiba" });
  }
});

export default router;
