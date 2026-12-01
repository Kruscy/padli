/* Hamarosan lejáró kártyák: e-mail kb. 14 nappal a lejárat előtt, kártyánként egyszer.
   ALAPBÓL CSAK KIÍRJA, kinek menne; küldés: --send (és CARD_UPDATE_ENABLED=1 kell hozzá). Cronba NINCS téve. */
import "dotenv/config";
import Stripe from "stripe";
import { pool } from "../db.js";
import { sendMail } from "../mail.js";

const SEND = process.argv.includes("--send");
if (SEND && process.env.CARD_UPDATE_ENABLED !== "1") { console.error("A kártyafrissítés ki van kapcsolva, nem küldök."); process.exit(1); }
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const SITE = process.env.SITE_URL || "https://padlizsanfansub.hu";
const { rows } = await pool.query(
  `SELECT u.id, u.username, u.email, u.stripe_customer_id, ps.stripe_subscription_id AS sub FROM patreon_status ps JOIN users u ON u.id = ps.user_id
    WHERE ps.payment_source = 'stripe' AND ps.stripe_subscription_id IS NOT NULL AND u.email LIKE '%@%'`);
let n = 0;
for (const u of rows) {
  try {
    const sub = await stripe.subscriptions.retrieve(u.sub, { expand: ["default_payment_method"] });
    const c = sub.default_payment_method?.card;
    if (!c || sub.status !== "active" || sub.cancel_at_period_end || sub.customer !== u.stripe_customer_id) continue;
    const days = (new Date(c.exp_year, c.exp_month, 1) - Date.now()) / 864e5;   // a kártya a hónap végéig érvényes
    if (days < 0 || days > 14) continue;
    n++;
    console.log(`user_id=${u.id}: kártya lejár ${c.exp_year}/${c.exp_month}${SEND ? "" : " (nem küldtem)"}`);
    if (!SEND) continue;
    // Előbb a foglalás: így két futás sem küldhet kétszer
    const key = `${c.fingerprint}:${c.exp_year}-${c.exp_month}`;
    const r = await pool.query(`INSERT INTO card_expiry_notices (user_id, card_key) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [u.id, key]);
    if (!r.rowCount) continue;
    try {
      await sendMail({ to: u.email, subject: "💳 Hamarosan lejár a bankkártyád – PadlizsanFanSub",
        html: `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;background:#1a1a2e;color:#bbb;border-radius:12px;padding:32px 28px;line-height:1.7">
          <h2 style="color:#fff">💳 Hamarosan lejár a kártyád</h2><p>Szia <strong style="color:#fff">${String(u.username).replace(/[<>&]/g, "")}</strong>!</p>
          <p>A támogatásodhoz mentett, ${c.last4}-re végződő kártyád ${c.exp_year}/${String(c.exp_month).padStart(2, "0")} végén lejár. A beállításoknál megadhatod az újat, most nem terhelünk semmit:</p>
          <p><a href="${SITE}/settings.html" style="display:inline-block;background:#7c3aed;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none">Bankkártya frissítése</a></p>
          <p>Ha a bankod magától frissíti az adatot, nincs teendőd.</p></div>` });
    } catch (e) {
      await pool.query(`DELETE FROM card_expiry_notices WHERE user_id = $1 AND card_key = $2`, [u.id, key]);
      throw e;
    }
  } catch (e) { console.error(`user_id=${u.id}: ${e.message}`); }
}
console.log(`${n} hamarosan lejáró kártya.`);
process.exit(0);
