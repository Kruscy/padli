/* ── Stripe-előfizetés szintváltása (Ascyra, 2026-12-02) ──
   EMELÉS: azonnal él. A mostani időszak hátralévő részére a két szint KÜLÖNBSÉGÉT vonjuk le egyszer
   (egész forintra kerekítve, saját számlán – nem a Stripe arányosításával, mert az tört forintot adna).
   175 Ft alatti különbözetnél (a Stripe legkisebb terhelése) díjmentes. A megújulás ezután az új áron megy.
   CSÖKKENTÉS: nincs visszatérítés és nincs azonnali levonás; a mostani szint a fizetett időszak végéig megmarad,
   a következő megújulás már az alacsonyabb áron megy, és akkor vált a szint (shop.js webhook, subscription_cycle).
   A Stripe-előfizetés metadata.tierName mindig a KÖVETKEZŐ megújulás szintje; a patreon_status.tier a mostani hozzáférés. */

const MIN_CHARGE_HUF = 175;
const busy = new Set();   // egy felhasználónak egyszerre egy váltás (dupla kattintás ellen)

function err(status, message) { return Object.assign(new Error(message), { status }); }
const tierByName = (TIERS, name) => Object.values(TIERS).find(t => t.tier === name) || null;
const periodOf = sub => ({
  start: sub.current_period_start ?? sub.items?.data?.[0]?.current_period_start,
  end:   sub.current_period_end   ?? sub.items?.data?.[0]?.current_period_end,
});

async function load({ stripe, pool, TIERS }, userId) {
  const { rows: [p] } = await pool.query(
    `SELECT tier, active, stripe_subscription_id FROM patreon_status WHERE user_id = $1 AND payment_source = 'stripe'`, [userId]);
  if (!p?.stripe_subscription_id || !p.active) throw err(400, "Nincs aktív bankkártyás előfizetésed.");
  const sub = await stripe.subscriptions.retrieve(p.stripe_subscription_id);
  if (!["active", "trialing"].includes(sub.status)) throw err(400, "Az előfizetésednek rendezetlen fizetése van. Előbb frissítsd a bankkártyádat.");
  if (sub.cancel_at_period_end) throw err(400, "Az előfizetésed le van mondva, ezért nem lehet szintet váltani.");
  const current = tierByName(TIERS, p.tier);
  if (!current) throw err(400, "A mostani szinted nem váltható itt.");
  const next = TIERS[sub.metadata?.tierId] || tierByName(TIERS, sub.metadata?.tierName) || current;
  return { p, sub, current, next };
}

/* Előnézet és végrehajtás egyben: confirm=false csak kiszámolja, mi történne. */
export async function changeTier(ctx, userId, tierId, confirm) {
  const { stripe, pool, TIERS, getPrice } = ctx;
  const target = TIERS[tierId];
  if (!target) throw err(400, "Érvénytelen szint.");
  const { sub, current, next } = await load(ctx, userId);
  const { start, end } = periodOf(sub);
  const renewDate = end ? new Date(end * 1000).toISOString() : null;

  let plan;
  if (target.id === current.id && next.id === current.id) throw err(400, "Már ez a szinted.");
  if (target.price > current.price) {
    const now = Math.floor(Date.now() / 1000);
    const left = (end && start && end > start) ? Math.min(1, Math.max(0, (end - now) / (end - start))) : 0;
    let amount = Math.round((target.price - current.price) * left);
    if (amount < MIN_CHARGE_HUF) amount = 0;
    plan = { kind: "upgrade", from: current.tier, to: target.tier, amountHuf: amount, renewDate, renewPrice: target.price };
  } else {
    plan = { kind: target.id === current.id ? "keep" : "downgrade", from: current.tier, to: target.tier, amountHuf: 0, renewDate, renewPrice: target.price };
  }
  if (!confirm) return plan;

  if (busy.has(userId)) throw err(409, "Egy váltás már folyamatban van.");
  busy.add(userId);
  try {
    if (plan.kind !== "upgrade" || plan.amountHuf === 0) {
      await setSubscriptionTier(ctx, sub, target, userId);
      if (plan.kind === "upgrade") await setAccessTier(pool, userId, sub.id, target);
      console.log(`[szintváltás] ${plan.kind} díj nélkül: user_id=${userId} ${current.tier} → ${target.tier}`);
      return { ...plan, done: true };
    }

    // Korábbi, félbehagyott (pl. 3D Secure-nál abbahagyott) emelési számlák érvénytelenítése
    const open = await stripe.invoices.list({ customer: sub.customer, status: "open", limit: 20 });
    for (const inv of open.data) if (inv.metadata?.type === "tier_upgrade") await stripe.invoices.voidInvoice(inv.id).catch(() => {});

    const pm = sub.default_payment_method
      || (await stripe.customers.retrieve(sub.customer)).invoice_settings?.default_payment_method;
    if (!pm) throw err(400, "Nincs mentett bankkártyád. Előbb frissítsd a kártyádat.");

    const meta = { type: "tier_upgrade", userId: String(userId), subId: sub.id, fromTier: current.tier, toTierId: target.id, toTier: target.tier };
    let inv = await stripe.invoices.create({
      customer: sub.customer, collection_method: "charge_automatically", auto_advance: false,
      pending_invoice_items_behavior: "exclude", default_payment_method: typeof pm === "string" ? pm : pm.id,
      currency: "huf", description: `Szintemelés: ${current.tier} → ${target.tier} (a mostani időszak hátralévő részére)`, metadata: meta,
    });
    await stripe.invoiceItems.create({
      customer: sub.customer, invoice: inv.id, currency: "huf", amount: plan.amountHuf * 100,   // Stripe-on a HUF ×100
      description: `PadlizsanFanSub ${target.tier} – különbözet a(z) ${renewDate?.slice(0, 10)} megújulásig`,
    });
    inv = await stripe.invoices.finalizeInvoice(inv.id);
    if (inv.total !== plan.amountHuf * 100) {   // szigorú ellenőrzés: pontosan annyit, amennyit mutattunk
      await stripe.invoices.voidInvoice(inv.id).catch(() => {});
      throw err(500, "A számla összege nem egyezett, nem vontunk le semmit.");
    }
    try {
      inv = await stripe.invoices.pay(inv.id);
    } catch (e) {
      const fresh = await stripe.invoices.retrieve(inv.id).catch(() => null);
      if (fresh?.status === "paid") inv = fresh;
      else if (e.code === "authentication_required" || e.raw?.code === "authentication_required" || e.code === "invoice_payment_intent_requires_action") {
        console.log(`[szintváltás] 3D Secure kell: user_id=${userId} ${fresh?.id}`);
        return { ...plan, needsAction: true, url: fresh?.hosted_invoice_url };
      } else {
        await stripe.invoices.voidInvoice(inv.id).catch(() => {});
        console.log(`[szintváltás] elutasított terhelés: user_id=${userId} ${e.message}`);
        throw err(402, "A bankod elutasította a terhelést, nem változott semmi.");
      }
    }
    if (inv.status !== "paid") throw err(500, "A fizetés nem fejeződött be, nem változott semmi.");
    await applyPaidUpgrade(ctx, inv);
    return { ...plan, done: true };
  } finally {
    busy.delete(userId);
  }
}

async function setSubscriptionTier({ stripe, getPrice }, sub, tier, userId) {
  const item = sub.items.data[0];
  const price = await getPrice(tier.id);
  await stripe.subscriptions.update(sub.id, {
    items: item.price?.id === price ? undefined : [{ id: item.id, price }],
    proration_behavior: "none",
    metadata: { tierId: tier.id, tierName: tier.tier, userId: String(userId) },
  });
}
async function setAccessTier(pool, userId, subId, tier) {
  await pool.query(`UPDATE patreon_status SET tier = $1 WHERE user_id = $2 AND payment_source = 'stripe' AND stripe_subscription_id = $3`,
    [tier.tier, userId, subId]);
}

/* Kifizetett emelési számla → új szint. Megismételhető (a szinkron fizetés és a webhook is meghívja). */
export async function applyPaidUpgrade(ctx, inv) {
  const { stripe, pool, TIERS } = ctx;
  const m = inv.metadata || {};
  const target = TIERS[m.toTierId], userId = parseInt(m.userId);
  if (m.type !== "tier_upgrade" || !target || !userId || !m.subId) return false;
  const sub = await stripe.subscriptions.retrieve(m.subId);
  if (["canceled", "incomplete_expired"].includes(sub.status)) {
    console.error(`[szintváltás] FIGYELEM: kifizetett emelés megszűnt előfizetésre: ${inv.id} user_id=${userId}`);
    return false;
  }
  if (sub.metadata?.tierId !== target.id) await setSubscriptionTier(ctx, sub, target, userId);
  await setAccessTier(pool, userId, sub.id, target);
  console.log(`[szintváltás] emelés kész: user_id=${userId} ${m.fromTier} → ${target.tier}, ${inv.amount_paid / 100} Ft (${inv.id})`);
  return true;
}

/* A shop.js-nek: a /subscription-detail ebből mutatja a függő csökkentést */
export async function pendingTier({ TIERS }, sub, accessTierName) {
  const next = TIERS[sub.metadata?.tierId] || tierByName(TIERS, sub.metadata?.tierName);
  return next && next.tier !== accessTierName ? next.tier : null;
}
export { tierByName };
