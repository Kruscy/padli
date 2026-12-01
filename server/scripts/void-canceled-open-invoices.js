/* Lemondott előfizetések nyitott Stripe-számláinak érvénytelenítése (2026-12-01, Ascyra jóváhagyásával).
   Alapból csak lista; --apply --expect=<db>:<Ft> csak pontos egyezésnél fut. A lista mentése: /root/ (nem a repóban). */
import "dotenv/config";
import fs from "fs";
import Stripe from "stripe";
import { pool } from "../db.js";
const s = new Stripe(process.env.STRIPE_SECRET_KEY);
const apply = process.argv.includes("--apply");
const expect = process.argv.find(a => a.startsWith("--expect="))?.slice(9);
const id = x => (typeof x === "string" ? x : x?.id);
const { rows } = await pool.query("SELECT u.username, u.stripe_customer_id c, ps.active, ps.tier, ps.payment_source src FROM users u LEFT JOIN patreon_status ps ON ps.user_id = u.id WHERE u.stripe_customer_id IS NOT NULL");
const our = new Map(rows.map(r => [r.c, r]));
const subOf = i => id(i.parent?.subscription_details?.subscription);
const list = [];
for await (const i of s.invoices.list({ status: "open", limit: 100 })) {
  const u = our.get(id(i.customer)), subId = subOf(i);
  if (!u || !subId) continue;
  const sub = await s.subscriptions.retrieve(subId);
  if (sub.status !== "canceled") continue;
  list.push({ inv: i.id, sub: subId, cus: id(i.customer), user: u.username, huf: i.amount_due / 100, paid: i.amount_paid, kelt: new Date(i.created * 1000).toISOString().slice(0, 10), megszunt: new Date((sub.ended_at || sub.canceled_at) * 1000).toISOString().slice(0, 10), most: u.active ? `${u.tier} (${u.src || "–"})` : "nincs" });
}
list.sort((a, b) => a.kelt.localeCompare(b.kelt));
const sum = list.reduce((n, x) => n + x.huf, 0), got = `${list.length}:${sum}`;
for (const x of list) console.log([x.user, x.huf + " Ft", x.kelt, x.megszunt, x.most, x.inv].join(" | "));
console.log("ÖSSZESEN", got, "| részben fizetett:", list.filter(x => x.paid).length, "| más pénznem/0:", list.filter(x => !(x.huf > 0)).length);
if (!apply) process.exit(0);
if (expect !== got) { console.error(`MEGÁLLTAM: várt ${expect}, most ${got}`); process.exit(2); }
const out = `/root/stripe-void-${Date.now()}.json`;
fs.writeFileSync(out, JSON.stringify(list, null, 1), { mode: 0o600 });
let ok = 0, skip = 0;
for (const x of list) {
  try {
    const [i, sub] = await Promise.all([s.invoices.retrieve(x.inv), s.subscriptions.retrieve(x.sub)]);
    if (i.status !== "open" || i.amount_paid !== 0 || i.amount_due / 100 !== x.huf || id(i.customer) !== x.cus || subOf(i) !== x.sub || sub.status !== "canceled") throw new Error("időközben megváltozott");
    const v = await s.invoices.voidInvoice(x.inv);
    if (v.status !== "void") throw new Error("állapot: " + v.status);
    ok++; x.eredmeny = "void";
  } catch (e) { skip++; x.eredmeny = e.message; console.error("KIHAGYVA", x.user, x.inv, e.message); }
  fs.writeFileSync(out, JSON.stringify(list, null, 1));
}
console.log(`érvénytelenítve: ${ok}, kihagyva: ${skip}, mentés: ${out}`);
process.exit(0);
