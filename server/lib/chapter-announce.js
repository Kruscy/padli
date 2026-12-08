/* ── Új részek Discord-értesítése (#új-fejezetek) ──
   2026-11-29: a scan nem posztol azonnal, hanem a discord_chapter_queue táblába ír;
   a server/scripts/flush-chapter-announcements.js (cron, 5 percenként) fél óránként
   összevonja (műveként a részszámokat összeadva) és egyben küldi ki. */
import { pool } from "../db.js";
import { Client, GatewayIntentBits, AttachmentBuilder, MessageFlags } from "discord.js";
import sharp from "sharp";
import https from "https";
import http from "http";

export async function enqueueChapterAnnouncements(list) {
  let err = null;
  for (const m of list) {
    try {
      await pool.query(
        `INSERT INTO discord_chapter_queue (slug, title, cover_url, uploaders, count) VALUES ($1,$2,$3,$4,$5)`,
        [m.slug, m.title, m.cover_url || null, Array.isArray(m.uploaders) ? m.uploaders : [], m.count]);
    } catch (e) { err = e; }   // egy hibás mű miatt a többi ne maradjon ki
  }
  if (err) throw err;
  console.log(`📥 ${list.length} mű új részei sorba téve a Discord-értesítéshez (fél óránként megy ki)`);
}

/* ================= DISCORD ÜZENET DARABOLÁS =================
   Linkek " • "-tal elválasztva, darabonként legfeljebb `limit` karakter
   (az első darab helyét a fejléc hossza csökkenti — ezt a hívó adja meg,
   a további darabok 1900-ig mehetnek). */
function splitLinks(links, firstLimit, limit = 1900) {
  const parts = [];
  let cur = "", max = firstLimit;
  for (const l of links) {
    const piece = cur ? " • " + l : l;
    if (cur && cur.length + piece.length > max) {
      parts.push(cur);
      cur = l;
      max = limit;
    } else {
      cur += piece;
    }
  }
  if (cur) parts.push(cur);
  return parts;
}

/* onSent(chunk): minden kiment poszt után azonnal lefut — ezzel törli a hívó a sorból,
   így ha a 2. poszt elhasal, az újrapróbálás az elsőt nem küldi ki még egyszer. */
export async function sendChapterAnnouncement(list, onSent = async () => {}) {
  if (!list.length) return;
  {
    console.log(`📢 Sending ${list.length} new manga to Discord...`);
    const siteUrl = process.env.SITE_URL || "https://padlizsanfansub.hu";
    const discordBot = new Client({ intents: [GatewayIntentBits.Guilds] });
    try {
      await discordBot.login(process.env.DISCORD_BOT_TOKEN);
      const channelId = process.env.DISCORD_NEW_CHAPTERS_CHANNEL_ID || "1465994062690521234";
      const channel = await discordBot.channels.fetch(channelId);
      if (!channel) throw new Error("Channel not found");

      // Borítóképek letöltése
      async function fetchImageBuffer(url) {
        return new Promise((resolve) => {
          const proto = url.startsWith("https") ? https : http;
          const req = proto.get(url, { timeout: 8000 }, (res) => {
            if (res.statusCode === 301 || res.statusCode === 302) {
              res.resume();
              return fetchImageBuffer(res.headers.location).then(resolve);
            }
            if (res.statusCode !== 200) { res.resume(); return resolve(null); }
            const chunks = [];
            res.on("data", c => chunks.push(c));
            res.on("end", () => resolve(Buffer.concat(chunks)));
            res.on("error", () => resolve(null));
          });
          req.on("timeout", () => { req.destroy(); resolve(null); });
          req.on("error", () => resolve(null));
        });
      }

      // Grid generálás sharp-pal
      async function buildGrid(mangas) {
        const CARD_W = 200;
        const CARD_H = 280;
        const MAX_COLS = 8;
        // Dinamikus oszlopszám: felső sor >= alsó sor, max 8
        let COLS, ROWS;
        if (mangas.length <= MAX_COLS) {
          COLS = mangas.length;
          ROWS = 1;
        } else {
          ROWS = Math.ceil(mangas.length / MAX_COLS);
          COLS = Math.ceil(mangas.length / ROWS); // felső sor több vagy egyenlő
        }
        const GAP = 8;
        const GRID_W = COLS * CARD_W + (COLS - 1) * GAP;
        const GRID_H = ROWS * CARD_H + (ROWS - 1) * GAP;

        // Háttér
        const composite = [];

        // Felső sor itemszáma = COLS, alsó sor = maradék
        const topCount = COLS;
        for (let i = 0; i < mangas.length; i++) {
          const manga = mangas[i];
          let col, row, rowCount;
          if (i < topCount) {
            row = 0;
            col = i;
            rowCount = topCount;
          } else {
            row = Math.floor((i - topCount) / COLS) + 1;
            col = (i - topCount) % COLS;
            rowCount = Math.min(COLS, mangas.length - topCount - (row - 1) * COLS);
          }
          // Középre igazítás ha az alsó sor rövidebb
          const rowWidth = rowCount * CARD_W + (rowCount - 1) * GAP;
          const gridWidth = COLS * CARD_W + (COLS - 1) * GAP;
          const offsetX = Math.floor((gridWidth - rowWidth) / 2);
          const x = offsetX + col * (CARD_W + GAP);
          const y = row * (CARD_H + GAP);

          let imgBuf = null;
          if (manga.cover_url) {
            const coverUrl = manga.cover_url.startsWith("http") ? manga.cover_url : `${siteUrl}${manga.cover_url}`;
            imgBuf = await fetchImageBuffer(coverUrl);
          }

          if (imgBuf) {
            try {
              const resized = await sharp(imgBuf)
                .resize(CARD_W, CARD_H, { fit: "cover", position: "top" })
                .png()
                .toBuffer();
              composite.push({ input: resized, left: x, top: y });
            } catch {}
          } else {
            // Placeholder ha nincs kép
            const placeholder = await sharp({
              create: { width: CARD_W, height: CARD_H, channels: 4, background: { r: 30, g: 20, b: 60, alpha: 1 } }
            }).png().toBuffer();
            composite.push({ input: placeholder, left: x, top: y });
          }

          // Cím szöveg SVG
          const shortTitle = manga.title.length > 22 ? manga.title.slice(0, 20) + "…" : manga.title;
          const countText = `+${manga.count} rész`;
          const uploaderList = Array.isArray(manga.uploaders) && manga.uploaders.length > 0
            ? manga.uploaders.slice(0, 2).join(", ")
            : null;
          const uploaderBadge = uploaderList
            ? `<rect x="${CARD_W - uploaderList.length * 6 - 10}" y="6" width="${uploaderList.length * 6 + 8}" height="16" rx="4" fill="rgba(0,0,0,0.7)"/>
               <text x="${CARD_W - uploaderList.length * 6 - 6}" y="18" font-family="Arial" font-size="9" fill="#aaa">${uploaderList.replace(/&/g,"&amp;").replace(/</g,"&lt;")}</text>`
            : "";
          const svgText = `<svg width="${CARD_W}" height="${CARD_H}">
            ${uploaderBadge}
            <rect y="${CARD_H - 60}" width="${CARD_W}" height="60" fill="rgba(0,0,0,0.7)"/>
            <text x="6" y="${CARD_H - 40}" font-family="Arial" font-size="11" fill="white" font-weight="bold">${shortTitle.replace(/&/g,"&amp;").replace(/</g,"&lt;")}</text>
            <rect x="6" y="${CARD_H - 28}" width="60" height="16" rx="4" fill="#7c5cff"/>
            <text x="10" y="${CARD_H - 16}" font-family="Arial" font-size="10" fill="white">${countText}</text>
          </svg>`;
          const svgBuf = Buffer.from(svgText);
          composite.push({ input: svgBuf, left: x, top: y });
        }

        return sharp({
          create: { width: GRID_W, height: GRID_H, channels: 4, background: { r: 12, g: 12, b: 18, alpha: 1 } }
        }).composite(composite).png().toBuffer();
      }

      // Legfeljebb 20 mű egy képen; ha több, egyenletesen több posztra bontjuk (pl. 26 → 13 + 13)
      const GRID_SIZE = Math.ceil(list.length / Math.ceil(list.length / 20));
      for (let i = 0; i < list.length; i += GRID_SIZE) {
        const chunk = list.slice(i, i + GRID_SIZE);
        const gridBuffer = await buildGrid(chunk);
        const attachment = new AttachmentBuilder(gridBuffer, { name: "uj-fejezetek.png" });

        // Link lista szövegként. A Discord legfeljebb 2000 karaktert fogad el
        // egy üzenetben — sok sorozatnál (kb. 18+) a lista ennél hosszabb
        // volt, és az egész értesítés elveszett (2026-10-08: 19 sorozat,
        // 2076 karakter). Ezért a linkeket több üzenetre bontjuk.
        const links = chunk.map(m =>
          `[${m.title}](${siteUrl}/chapters.html?slug=${encodeURIComponent(m.slug)})`
        );
        const header = i === 0 ? `📚 **Új fejezetek érkeztek!** (${list.length} sorozat)\n` : "";
        const parts = splitLinks(links, 1900 - header.length);

        /* 12-08: a linkekből a Discord magától előnézetet (beágyazást) csinál a mű oldalának leírásával —
           a borítós kép már mindent mutat, ezért a link-előnézeteket kikapcsoljuk (a csatolt kép marad) */
        await channel.send({ content: header + (parts[0] || ""), files: [attachment], flags: MessageFlags.SuppressEmbeds });
        await onSent(chunk);
        for (const extra of parts.slice(1)) {
          // a poszt már kint van: a maradék linkek hibája miatt nem küldjük újra az egészet
          await channel.send({ content: extra, flags: MessageFlags.SuppressEmbeds }).catch(e => console.error("❌ További linkek nem mentek ki:", e.message));
        }
      }

      console.log("✅ Discord grid értesítés elküldve");
    } finally {
      discordBot.destroy();
    }
  }
}
