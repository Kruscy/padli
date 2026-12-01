/* Próbalevél: KIZÁRÓLAG a tulajdonos (user 5) saját fiókcímére. --preview <fájl> = csak HTML-be írja. */
import "dotenv/config";
import fs from "fs";
import nodemailer from "nodemailer";
import { pool } from "../db.js";
import { paymentFailedMail, mailAttachments } from "../lib/mail-templates.js";
const n = Date.now(), m = paymentFailedMail({ username: "Ascyra", suspendAt: new Date(n + 864e5), cancelAt: new Date(n + 5 * 864e5) });
const out = process.argv[process.argv.indexOf("--preview") + 1];
if (process.argv.includes("--preview")) {
  const [a] = mailAttachments();
  fs.writeFileSync(out, m.html.replace(`cid:${a.cid}`, "data:image/png;base64," + fs.readFileSync(a.path).toString("base64")));
  process.exit(0);
}
const { rows: [u] } = await pool.query("SELECT email FROM users WHERE id = 5");
const t = nodemailer.createTransport({ host: "smtp.gmail.com", port: 587, secure: false, auth: { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS } });
const r = await t.sendMail({ from: process.env.MAIL_FROM, to: u.email, subject: "[PRÓBA] " + m.subject, html: m.html, attachments: mailAttachments() });
console.log("elfogadva:", r.accepted.length, "elutasítva:", r.rejected.length, r.response.slice(0, 40));
process.exit(0);
