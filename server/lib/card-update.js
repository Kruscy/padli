/* ── Bankkártya frissítése Stripe-előfizetéshez (2026-12-01) ──
   Stripe Checkout „setup” mód: a kártyaadatot a Stripe oldala kéri be, hozzánk nem kerül. Visszajelzés a meglévő
   checkout.session.completed webhookon. Nem az ügyfélportál, mert a kártya nálunk az ELŐFIZETÉSHEZ van rendelve
   (subscription.default_payment_method), és az elsőbbséget élvez az ügyfél alapkártyájával szemben.
   Elmaradt számlát csak akkor fizettetünk ki, ha az összegét a fizetőoldalon előre kiírtuk, és azóta nem változott;
   aktív Patreon-tagnál soha (duplafizetés).
   Kapcsoló: CARD_UPDATE_ENABLED=1 (.env) — nélküle a gomb és a végpont sincs. */
export const cardUpdateEnabled = () => process.env.CARD_UPDATE_ENABLED === "1";
const LIVE = new Set(["active", "trialing", "past_due", "unpaid"]);
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const idOf = x => (typeof x === "string" ? x : x?.id ?? null);

async function loadUser(pool, userId) {
  const { rows: [u] } = await pool.query(
    `SELECT u.id, u.username, u.email, u.stripe_customer_id, ps.payment_source, ps.stripe_subscription_id, ps.patreon_raw_active
       FROM users u LEFT JOIN patreon_status ps ON ps.user_id = u.id WHERE u.id = $1`, [userId]);
  return u;
}
// A felhasználó oldalunkon nyilvántartott előfizetése; csak ha a Stripe szerint is az övé és él
async function liveSub(stripe, u, expand = []) {
  if (!u?.stripe_customer_id || !u.stripe_subscription_id) return null;
  const sub = await stripe.subscriptions.retrieve(u.stripe_subscription_id, { expand });
  return idOf(sub.customer) === u.stripe_customer_id && LIVE.has(sub.status) ? sub : null;
}
async function overdueInvoice(stripe, u, sub) {
  if (!["past_due", "unpaid"].includes(sub.status) || u.payment_source !== "stripe" || u.patreon_raw_active) return null;
  const { data } = await stripe.invoices.list({ subscription: sub.id, status: "open", limit: 1 });
  return data[0]?.amount_due > 0 ? data[0] : null;
}

export async function cardInfo({ stripe, pool }, userId) {
  if (!cardUpdateEnabled()) return null;
  const u = await loadUser(pool, userId);
  const sub = await liveSub(stripe, u, ["default_payment_method"]);
  if (!sub) return null;
  const c = sub.default_payment_method?.card;
  const inv = await overdueInvoice(stripe, u, sub);
  return {
    card: c ? { brand: c.brand, last4: c.last4, month: c.exp_month, year: c.exp_year, expired: new Date(c.exp_year, c.exp_month, 1) <= new Date() } : null,
    overdueHuf: inv ? inv.amount_due / 100 : 0,
    payUrl: /^https:\/\/invoice\.stripe\.com\//.test(inv?.hosted_invoice_url || "") ? inv.hosted_invoice_url : null,
  };
}

export async function createCardSession({ stripe, pool, siteUrl }, userId) {
  if (!cardUpdateEnabled()) throw fail(404, "A kártyafrissítés nem érhető el.");
  const u = await loadUser(pool, userId);
  const sub = await liveSub(stripe, u);
  if (!sub) throw fail(400, "Nincs élő bankkártyás előfizetésed.");
  const inv = await overdueInvoice(stripe, u, sub);
  const metadata = { type: "card_update", userId: String(u.id), subId: sub.id, invoiceId: inv?.id || "", amount: inv ? String(inv.amount_due) : "" };
  const message = inv
    ? `Az új kártyát az előfizetésedhez mentjük, és ezzel rendezzük az elmaradt ${(inv.amount_due / 100).toLocaleString("hu-HU")} Ft-ot.`
    : "Az új kártyát az előfizetésedhez mentjük, most nem terheljük meg.";
  const session = await stripe.checkout.sessions.create({
    mode: "setup", customer: u.stripe_customer_id, payment_method_types: ["card"], locale: "hu",
    metadata, setup_intent_data: { metadata: { type: "card_update", userId: String(u.id) } },
    custom_text: { submit: { message } },
    success_url: `${siteUrl}/settings.html?card=success`, cancel_url: `${siteUrl}/settings.html?card=cancelled`,
  });
  return session.url;
}

/* Webhook: true = feldolgozva. Átmeneti hibánál dob (500 → a Stripe újraküldi); minden lépés megismételhető. */
export async function handleCardUpdate({ stripe, pool }, session) {
  const m = session.metadata || {};
  if (session.mode !== "setup" || m.type !== "card_update") return false;
  const u = await loadUser(pool, parseInt(m.userId, 10));
  if (!u || !u.stripe_customer_id || u.stripe_customer_id !== idOf(session.customer) || u.stripe_subscription_id !== m.subId) {
    console.error(`[kártya] kihagyva: a munkamenet nem a felhasználó előfizetéséhez tartozik (${session.id})`);
    return true;
  }
  const si = await stripe.setupIntents.retrieve(idOf(session.setup_intent));
  const pm = idOf(si.payment_method);
  if (si.status !== "succeeded" || !pm || idOf(si.customer) !== u.stripe_customer_id) {
    console.error(`[kártya] kihagyva: a kártyaregisztráció nem sikeres (${session.id}, ${si.status})`);
    return true;
  }
  const sub = await liveSub(stripe, u);
  if (!sub) { console.error(`[kártya] kihagyva: az előfizetés már nem él (${m.subId})`); return true; }
  await stripe.subscriptions.update(sub.id, { default_payment_method: pm });
  await stripe.customers.update(u.stripe_customer_id, { invoice_settings: { default_payment_method: pm } });
  console.log(`[kártya] új kártya az előfizetésen: user_id=${u.id}`);

  if (!m.invoiceId) return true;
  const inv = await overdueInvoice(stripe, u, sub);
  if (!inv || inv.id !== m.invoiceId || String(inv.amount_due) !== m.amount) {
    console.log(`[kártya] elmaradt számla nem terhelve (időközben rendeződött vagy változott): user_id=${u.id}`);
    return true;
  }
  try {
    await stripe.invoices.pay(inv.id, { payment_method: pm }, { idempotencyKey: `card_update_${session.id}` });
    console.log(`[kártya] elmaradt számla rendezve: user_id=${u.id}`);   // hozzáférés + számla: invoice.payment_succeeded
  } catch (err) {
    if (err.type !== "StripeCardError" && err.type !== "StripeInvalidRequestError") throw err;
    console.error(`[kártya] a terhelés nem sikerült: user_id=${u.id}: ${err.code || err.message}`);
    const now = await stripe.invoices.retrieve(inv.id);
    if (now.status === "open") await pool.query(
      `INSERT INTO notifications (user_id, type, message, link) VALUES ($1, 'payment', $2, $3)`,
      [u.id, "Az új kártyádat elmentettük, de az elmaradt összeget nem sikerült levonni. A beállításoknál tudod befizetni (a bankod jóváhagyást kérhet).", "/settings.html"]);
  }
  return true;
}
