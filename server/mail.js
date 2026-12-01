import nodemailer from "nodemailer";
import { brandHtml, mailAttachments } from "./lib/mail-templates.js";

const transporter = nodemailer.createTransport({
  host: "smtp.gmail.com",
  port: 587,
  secure: false,
  auth: {
    user: process.env.MAIL_USER,
    pass: process.env.MAIL_PASS
  }
});

// PadlizsanFanSub lábléckártya minden levélre; a díszítés hibája soha ne akadályozza a küldést
function branded(html) {
  try { return { html: brandHtml(html), attachments: mailAttachments() }; }
  catch (e) { console.error("[mail] lábléc hiba:", e.message); return { html }; }
}

export async function sendMail({ to, subject, html }) {
  return transporter.sendMail({
    from: process.env.MAIL_FROM,
    to,
    subject,
    ...branded(html)
  });
}
console.log("MAIL_USER:", process.env.MAIL_USER);
console.log("MAIL_PASS SET:", !!process.env.MAIL_PASS);
