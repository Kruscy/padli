/* Közös levélsablonok (2026-12-01): táblázatos, inline stílusú HTML, hogy Gmailben, Outlookban és telefonon is jó legyen. */
import path from "path";
import { fileURLToPath } from "url";

const SITE = process.env.SITE_URL || "https://padlizsanfansub.hu";
const DISCORD = "https://discord.gg/Hq6SysgZXC";
const CONTACT = "csimotaclan@gmail.com";
// A logó csatolva megy (cid): a saját szerverünkről a Cross-Origin-Resource-Policy miatt nem minden levelező tölti be
const LOGO_CID = "logo@padlizsanfansub.hu";
export const mailAttachments = () => [{ filename: "padlizsanfansub.png", cid: LOGO_CID, contentDisposition: "inline",
  path: path.join(path.dirname(fileURLToPath(import.meta.url)), "../../public/assets/logo.png") }];
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const FONT = "font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";

const chip = (href, label, bg) =>
  `<td align="center" width="50%" style="padding:5px"><a href="${href}" style="${FONT}display:block;background-color:${bg};color:#ffffff;font-size:14px;font-weight:700;line-height:20px;padding:11px 6px;border-radius:12px;text-decoration:none">${label}</a></td>`;

/* A PadlizsanFanSub névjegykártya-lábléc */
export function footerCard() {
  return `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;margin:18px auto 0">
 <tr><td bgcolor="#2a1458" style="background-color:#2a1458;background-image:linear-gradient(135deg,#1b0f3b 0%,#4c1d95 55%,#7c3aed 100%);border:1px solid #6d3fd6;border-radius:20px;padding:22px 20px 16px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
   <td width="76" valign="middle"><img src="cid:${LOGO_CID}" width="64" height="64" alt="PadlizsanFanSub" style="display:block;width:64px;height:64px;border-radius:50%;border:2px solid #c4b5fd"></td>
   <td valign="middle" style="${FONT}padding-left:8px">
    <div style="color:#ffffff;font-size:21px;font-weight:800;line-height:26px">PadlizsanFanSub</div>
    <div style="color:#d8ccff;font-size:13px;line-height:19px">Mangák és manhwák magyarul, rajongóktól rajongóknak</div>
   </td></tr></table>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:14px">
   <tr>${chip(SITE, "🍆 Weboldal", "#7c3aed")}${chip(DISCORD, "💬 Discord", "#5865f2")}</tr>
   <tr>${chip(`${SITE}/app.html`, "📱 Android-app", "#15803d")}${chip(`${SITE}/settings.html`, "⚙️ Beállítások", "#3b2a6b")}</tr>
  </table>
 </td></tr>
 <tr><td align="center" style="${FONT}color:#8b86a3;font-size:12px;line-height:20px;padding:12px 8px 4px">
  Kérdésed van? <a href="mailto:${CONTACT}" style="color:#a78bfa;text-decoration:none">${CONTACT}</a><br>
  <a href="${SITE}/privacy.html" style="color:#a78bfa;text-decoration:none">Adatvédelem</a> &nbsp;·&nbsp; <a href="${SITE}/aszf.html" style="color:#a78bfa;text-decoration:none">ÁSZF</a> &nbsp;·&nbsp; <a href="${SITE}/impressum.html" style="color:#a78bfa;text-decoration:none">Impresszum</a><br>
  © ${new Date().getFullYear()} PadlizsanFanSub
 </td></tr>
</table>`;
}

/* Teljes levél: sötét kártya + lábléc. A body kész HTML; a benne lévő felhasználói adatot a hívó esc()-eli. */
export function mailLayout({ title, body, preheader = "" }) {
  return `<!DOCTYPE html><html lang="hu"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"></head>
<body style="margin:0;padding:0;background-color:#0b0816">
<div style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0b0816" style="background-color:#0b0816"><tr><td style="padding:24px 12px">
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;margin:0 auto"><tr><td bgcolor="#171028" style="background-color:#171028;border:1px solid #2e2150;border-radius:20px;padding:28px 24px;${FONT}color:#cfc8e6;font-size:15px;line-height:25px">
  ${title ? `<div style="color:#ffffff;font-size:21px;font-weight:800;line-height:28px;padding-bottom:12px">${title}</div>` : ""}${body}
 </td></tr></table>${footerCard()}
</td></tr></table></body></html>`;
}
const button = (href, label) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0"><tr><td bgcolor="#7c3aed" style="background-color:#7c3aed;border-radius:12px"><a href="${href}" style="${FONT}display:inline-block;color:#ffffff;font-size:16px;font-weight:700;padding:13px 24px;text-decoration:none">${label}</a></td></tr></table>`;

export function paymentFailedMail({ username, suspendAt, cancelAt, suspended = false, cardUpdate = true }) {
  const day = d => d.toLocaleDateString("hu-HU", { month: "long", day: "numeric", timeZone: "Europe/Budapest" });
  const link = cardUpdate ? `<p style="margin:0 0 4px">A beállításoknál befizetheted az elmaradt összeget, vagy megadhatsz új kártyát:</p>${button(`${SITE}/settings.html`, "💳 Rendezem a fizetést")}` : "";
  return {
    subject: "⚠️ Sikertelen fizetés – PadlizsanFanSub",
    html: mailLayout({ title: "⚠️ Sikertelen fizetés", preheader: "A legutóbbi előfizetés-terhelésed nem sikerült.",
      body: `<p style="margin:0 0 12px">Szia <strong style="color:#ffffff">${esc(username)}</strong>!</p>
<p style="margin:0 0 12px">A legutóbbi támogatói díj levonása nem sikerült. Ennek oka lehet lejárt kártya, fedezethiány vagy a bankod elutasítása.</p>${link}
${suspended
  ? `<p style="margin:0 0 12px">A támogatói hozzáférésed most szünetel. Ha nem rendeződik, az előfizetésed <strong style="color:#ffffff">${day(cancelAt)}</strong> körül megszűnik.</p>
<p style="margin:0 0 12px">Ha befizeted, a befizetéstől számítva <strong style="color:#ffffff">egy teljes hónapot</strong> kapsz, a kimaradt napokért nem fizetsz.</p>`
  : `<p style="margin:0 0 12px">Ha nem rendeződik, a hozzáférésed <strong style="color:#ffffff">${day(suspendAt)}</strong> körül szünetel, az előfizetésed pedig <strong style="color:#ffffff">${day(cancelAt)}</strong> körül megszűnik. Ha a szünet alatt fizeted be, a befizetéstől számítva <strong style="color:#ffffff">egy teljes hónapot</strong> kapsz.</p>`}
<p style="margin:0">Ha közben sikerült a fizetés, nincs teendőd. Köszönjük, hogy támogatsz minket! 💜</p>` }),
  };
}

/* Minden kimenő levél (mail.js) ezen megy át: ha még nincs rajta a lábléckártya, rákerül.
   A levél saját tartalmához (linkek, tokenek) nem nyúl; csak a régi fejléclogó és a régi aláíró sor tűnik el. */
export function brandHtml(html) {
  html = String(html || "");
  if (html.includes(`cid:${LOGO_CID}`)) return html;
  const body = html
    .replace(/<img\b[^>]*\/assets\/logo\.png[^>]*>/gi, "")
    .replace(/<hr\b[^>]*>\s*<p\b[^>]*color:\s*#555[^>]*>[^<]*<\/p>/gi, "")
    .replace(/<div style="font-family:sans-serif;max-width:520px;margin:0 auto;background:#1a1a2e;color:#e0e0e0;border-radius:12px;padding:32px 28px">/i, "<div>")
    .replace(/<a href=/gi, m => m.replace("<a", '<a data-x')).replace(/<a data-x( href="[^"]*")(?=\s*>)/gi, '<a$1 style="color:#c4b5fd;font-weight:700"').replace(/<a data-x/gi, "<a");
  return mailLayout({ title: "", body });
}
