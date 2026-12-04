import { Client, GatewayIntentBits, Partials, ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import { notifyNtfy } from "./lib/ntfy.js";
import { WebSocketServer } from "ws";
import { pool } from "./db.js";
import { sessionMiddleware } from "./session.js";
import { resolveUser } from "./lib/flex-auth.js";
import { attachGame } from "./lib/game-town.js";
import { handleChatMessageForAI } from "./padli-ai.js";

const CHANNEL_ID = process.env.DISCORD_CHANNEL_ID;
const TOKEN = process.env.DISCORD_BOT_TOKEN;

/* ── ROLE KEZELÉS (admin/mod slash parancsok) ──────────────
   A bot csak a saját szerepköre ALATT lévő rangokat tudja kezelni
   (Discord hierarchia-szabály), és ehhez "Manage Roles" jogosultság
   kell neki a szerveren — ezt a szerver beállításaiban kell megadni,
   kódból nem lehet. A parancsokat a server/scripts/register-role-
   commands.mjs regisztrálja (egyszeri, kézi futtatás). ── */
const MANAGEABLE_ROLES = {
  "Tag": "1382774697745191004",
  "Támogató": "1415980189879632003",
  "Booster": "1415980376039493804",
  "Szuper Támogató": "1415980701316022322",
  "Hentai": "1518335431475728537",
};
const rangCmdLast = new Map(); // !rang: felhasználónként 1 perc
const ADMIN_ROLE_ID = "1382774504412938320";
const MOD_ROLE_ID = "1382765977522929676";

/* ── FELTÖRT FIÓK / RAID VÉDELEM ───────────────────────────
   Ha egy user rövid időn belül sok csatornán, sok tag-eléssel
   (és/vagy képekkel) posztol, az gyanús mintázat (valószínűleg
   feltört fiók tömeges spam-je) — ilyenkor töröljük az adott
   ablakban küldött üzeneteit és kirúgjuk (nem bannoljuk, hogy
   vissza tudjon térni, ha rendbe tette a fiókját). Ehhez a
   botnak "Kick Members" ÉS "Manage Messages" jogosultság is
   kell a szerveren (a "Manage Roles" mellett). ── */
// 2026-11-02-i hadessc-eset: a csatornánkénti terjedés kb. 6-22 mp-enként
// történt (Discord rate-limit miatt lassabb, mint egy gyors flood), a 10 mp-es
// ablak mire a 3. csatornáig ért, már elfelejtette az első (@everyone-os)
// üzenetet — sosem gyűlt össze elég bizonyíték egyszerre. 60 mp-re növelve.
const RAID_WINDOW_MS = 60000;
const RAID_MIN_CHANNELS = 3;
const RAID_MIN_MENTIONS_TOTAL = 8;
const RAID_MIN_MESSAGES_WITH_IMAGES = 5;
const userActivity = new Map();

async function handleCompromisedAccount(guild, user, messages) {
  console.log(`🚨 Feltört fiók gyanú: ${user.tag} (${user.id}) — ${messages.length} üzenet törlése és kick`);
  import("./lib/security-log.js").then(({ logSecurityEvent }) => logSecurityEvent({
    type: "discord_raid", severity: "high", dedupeKey: user.id,
    details: { discordUser: `${user.tag} (${user.id})`, messages: messages.length },
  })).catch(() => {});

  const byChannel = {};
  for (const m of messages) {
    (byChannel[m.channelId] ||= []).push(m.messageId);
  }
  for (const [channelId, messageIds] of Object.entries(byChannel)) {
    try {
      const channel = await guild.channels.fetch(channelId);
      for (const id of messageIds) {
        await channel.messages.delete(id).catch(() => {});
      }
    } catch (err) {
      console.error(`Üzenet törlési hiba (${channelId}):`, err.message);
    }
  }

  try {
    const member = await guild.members.fetch(user.id);
    await member.kick("Automatikus védelem: gyanús tömeges tag-elés / spam minta (valószínűleg feltört fiók)");
  } catch (err) {
    console.error("Kick hiba:", err.message);
  }

  try {
    const logChannel = await guild.channels.fetch(CHANNEL_ID);
    await logChannel.send(`🚨 **Automatikus védelem aktiválva**: ${user.tag} (${user.id}) fiókja gyanúsan viselkedett (tömeges tag-elés/spam több csatornán) — kirúgva, üzenetei törölve. Ha ez tévedés volt, az illető visszahívható.`);
  } catch {}

  userActivity.delete(user.id);
}

// WebSocket szerver a klienseknek

// Csak bejelentkezett felhasználó kapcsolódhat: a kézfogás sütijéből a
// webszerverrel közös session-middleware azonosít (korábban bárki
// hallgathatta a chat élő adását, a /chat/history viszont belépéshez kötött).
const wss = new WebSocketServer({
  port: parseInt(process.env.WS_PORT || "3001"),
  maxPayload: 64 * 1024, // a chat-kliens csak fogad; a Padlizsán-város (game-town.js) küld kis üzeneteket
  verifyClient: (info, done) => {
    sessionMiddleware(info.req, {}, () => {
      if (info.req.session?.user?.id) return done(true);
      // Android-app (Authorization: Bearer pdla_…) / Studio (X-API-Key) — 2026-11-15
      resolveUser(info.req).then(u => (u ? done(true) : done(false, 401, "Unauthorized"))).catch(() => done(false, 401, "Unauthorized"));
    });
  },
});
const clients = new Set();

// Ha a port foglalt (pl. EADDRINUSE), a 'ws' csomag 'error' eseményt emittál
// a szerveren — Node EventEmitter-szabály szerint egy kezeletlen 'error'
// esemény kezelő nélkül elszállítja a TELJES folyamatot. Ez ugyanaz a
// hibaosztály, mint a korábban javított bot.login(TOKEN) — egy védtelen,
// induláskori erőforrás-foglalás képes lett volna leállítani mindent.
wss.on("error", err => {
  console.error("WebSocket szerver hiba (port foglalt vagy egyéb induló hiba):", err.message);
});

wss.on("connection", (ws, req) => {
  clients.add(ws);
  attachGame(ws, () => resolveUser(req));   // Padlizsán-város („g:” üzenetek), 2026-12-04
  ws.on("close", () => clients.delete(ws));
});

function broadcast(data) {
  const msg = JSON.stringify(data);
  clients.forEach(ws => {
    if (ws.readyState === 1) ws.send(msg);
  });
}
export { broadcast };
// Discord bot
const bot = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages, // privát válaszok Padlinak → ntfy (2026-11-26)
  ],
  partials: [Partials.Channel], // DM-csatorna nincs a cache-ben, enélkül nem jön esemény
});

bot.once("ready", () => {
  console.log(`✅ Discord bot ready: ${bot.user.tag}`);
});

// Discord → Web
bot.on("messageCreate", async msg => {
  if (msg.author.bot) return;

  // Privát üzenet Padlinak (pl. válasz a Studio-megkeresésre): továbbítás az
  // otthoni ntfy-ra + napló. A bot DM-ben nem válaszol, és a webes chatbe sem kerül.
  if (!msg.guild) {
    let site = "";
    try {
      const { rows } = await pool.query("SELECT username FROM users WHERE discord_id = $1", [msg.author.id]);
      if (rows[0]) site = ` (oldalon: ${rows[0].username})`;
    } catch {}
    const who = `${msg.author.globalName || msg.author.username} @${msg.author.username}${site}`;
    const att = msg.attachments.size ? `\n📎 ${[...msg.attachments.values()].map(a => a.url).join("\n")}` : "";
    console.log(`[discord-dm] ${who}: ${msg.content.slice(0, 500)}${att ? " +csatolmány" : ""}`);
    notifyNtfy(`${msg.content || "(csak csatolmány)"}${att}`, { title: `Padli privát üzenet: ${who}`, priority: 4, tags: ["speech_balloon"] });
    return;
  }

  // Feltört fiók / raid detektálás — bármelyik csatornán, minden üzenetnél.
  if (msg.guild) {
    const activity = userActivity.get(msg.author.id) || { messages: [], flagged: false };
    activity.messages = activity.messages.filter(m => Date.now() - m.ts < RAID_WINDOW_MS);
    activity.messages.push({
      channelId: msg.channelId,
      messageId: msg.id,
      mentionCount: msg.mentions.users.size + msg.mentions.roles.size + (msg.mentions.everyone ? 50 : 0),
      hasAttachment: msg.attachments.size > 0,
      ts: Date.now(),
    });
    userActivity.set(msg.author.id, activity);

    const distinctChannels = new Set(activity.messages.map(m => m.channelId)).size;
    const totalMentions = activity.messages.reduce((s, m) => s + m.mentionCount, 0);
    const imagesMsgCount = activity.messages.filter(m => m.hasAttachment).length;

    const isRaidPattern =
      (distinctChannels >= RAID_MIN_CHANNELS && totalMentions >= RAID_MIN_MENTIONS_TOTAL) ||
      (distinctChannels >= RAID_MIN_CHANNELS && imagesMsgCount >= RAID_MIN_MESSAGES_WITH_IMAGES);

    if (isRaidPattern && !activity.flagged) {
      activity.flagged = true;
      await handleCompromisedAccount(msg.guild, msg.author, activity.messages);
      return;
    }
  }

  // !rang — a weboldali támogatói rang összekapcsolásának linkje (2026-11-21).
  // Ha már össze van kapcsolva, azt írja ki; a rangot a 30 perces egyeztetés adja.
  if (msg.guild && /^!rang\b/i.test(msg.content.trim())) {
    const last = rangCmdLast.get(msg.author.id) || 0;
    if (Date.now() - last < 60_000) return;
    rangCmdLast.set(msg.author.id, Date.now());
    try {
      const { rows } = await pool.query(
        `SELECT u.username, ps.tier, ps.active FROM users u LEFT JOIN patreon_status ps ON ps.user_id = u.id WHERE u.discord_id = $1`,
        [msg.author.id]);
      const base = process.env.BASE_URL || "https://padlizsanfansub.hu";
      if (!rows.length) {
        await msg.reply(`🎮 Támogató vagy az oldalon? Kapcsold össze a Discordod a fiókoddal, és a bot magától megadja a rangodat (Támogató / Booster / Szuper Támogató): ${base}/discord-rang`);
      } else {
        const r = rows[0];
        const tierTxt = r.active && ["Támogató", "Booster", "Szuper Támogató"].includes(r.tier) ? `a **${r.tier}** rang jár neked` : "jelenleg nincs aktív támogatásod, ezért támogatói rang nem jár";
        await msg.reply(`✅ A Discordod már össze van kapcsolva a(z) **${r.username}** fiókkal — ${tierTxt}. A rangok félóránként frissülnek; azonnal: ${base}/settings.html?tab=discord`);
      }
    } catch (err) {
      console.error("!rang parancs hiba:", err.message);
    }
    return;
  }

  // "Hentai" rang — önbevallásos 18+ megerősítéssel: ha valaki leírja ezt a
  // szót (bármelyik csatornán), NEM kapja meg azonnal a rangot, hanem egy
  // gombos megerősítést küldünk neki. Ez nem valódi kor-ellenőrzés (a
  // Discord API nem ad ki életkor-adatot botoknak, és a userek nincsenek
  // összekötve a site-fiókjukkal, ahol tényleges születési dátum alapú
  // ellenőrzés van a 18+ mangáknál) — csak önbevallás, de ez a Discord-
  // szerverek bevett gyakorlata NSFW/18+ tartalomnál. Ehhez is a botnak
  // "Manage Roles" jogosultság kell a szerveren.
  if (msg.guild && /\bhentai\b/i.test(msg.content)) {
    try {
      const member = msg.member || await msg.guild.members.fetch(msg.author.id);
      if (!member.roles.cache.has(MANAGEABLE_ROLES["Hentai"])) {
        const confirmBtn = new ButtonBuilder()
          .setCustomId(`hentai-confirm-${msg.author.id}`)
          .setLabel("🔞 Megerősítem, elmúltam 18 éves")
          .setStyle(ButtonStyle.Danger);
        const row = new ActionRowBuilder().addComponents(confirmBtn);
        await msg.reply({
          content: `${msg.author}, a "Hentai" rang 18+ tartalomhoz ad hozzáférést. Csak akkor kattints a gombra, ha ténylegesen elmúltál 18 éves.`,
          components: [row],
        });
      }
    } catch (err) {
      console.error("Hentai role megerősítés hiba:", err.message);
    }
  }

  if (msg.channelId !== CHANNEL_ID) return;

  const displayName = msg.member?.displayName || msg.author.globalName || msg.author.username;

  // Csatolt képek (nem csak linkelt) URL-jeit is hozzáfűzzük a
  // szöveghez, hogy a webes chat is meg tudja jeleníteni őket.
  let content = msg.content;
  if (msg.attachments.size > 0) {
    const attachmentUrls = [...msg.attachments.values()].map(a => a.url);
    content = [content, ...attachmentUrls].filter(Boolean).join("\n");
  }

  // Ha a DB-írás elszáll (pl. átmeneti kapcsolati hiba), az ne akassza meg
  // az üzenet feldolgozását — a broadcast és a Padli AI válasz enélkül is
  // fusson tovább, csak a webes chat-előzmény marad ki erre az egy
  // üzenetre.
  try {
    await pool.query(
      `INSERT INTO chat_messages (source, author, display_name, avatar, content)
       VALUES ('discord', $1, $2, $3, $4)`,
      [msg.author.username, displayName, msg.author.displayAvatarURL({ size: 32 }), content]
    );
  } catch (err) {
    console.error("Discord chat mentési hiba:", err.message);
  }

  broadcast({
    type: "message",
    source: "discord",
    author: msg.author.username,
    displayName: msg.member?.displayName || msg.author.globalName || msg.author.username,
    avatar: msg.author.displayAvatarURL({ size: 32 }),
    content: content,
    timestamp: msg.createdTimestamp
  });
  // Padli AI - figyel a Discord üzenetekre is
  // Ha valaki a Discord natív "Válasz" funkciójával válaszol Padli egy
  // korábbi üzenetére, azt úgy kezeljük, mintha közvetlenül megszólította
  // volna ("padli"-t tartalmazna) — nem kell újra kimondania a nevét.
  let aiContent = msg.content;
  // A botra mutató Discord-@megjelölés („<@id>”) is megszólítás: a felismerő
  // csak a „padli” szót keresi, így a @Padli-val írt üzenetekre eddig nem
  // válaszolt (2026-11-08: „@Padli Ülj le 1-es”).
  if (bot.user && msg.mentions.users.has(bot.user.id)) {
    aiContent = aiContent.replace(new RegExp(`<@!?${bot.user.id}>`, "g"), "Padli").trim();
    if (!/padli/i.test(aiContent)) aiContent = "Padli " + aiContent;
  }
  if (msg.reference) {
    try {
      const refMsg = await msg.fetchReference();
      if (refMsg.author.id === bot.user.id) {
        aiContent = "padli " + msg.content;
      }
    } catch {}
  }
  handleChatMessageForAI(
    { content: aiContent, author: msg.author.username, source: "discord", authorId: msg.author.id },
    broadcast
  );
});
/* Más modulok gombjai (pl. heti manga-poszter előnézet, 2026-11-15):
   onButton("prefix:", handler) — a customId elejére illesztünk. */
const buttonHandlers = [];
/* Üzenet-figyelő más modulokból (pl. #media visszajelzés) — 2026-11-15 */
export function onMessage(handler) {
  bot.on("messageCreate", m => { if (!m.author.bot) Promise.resolve(handler(m)).catch(e => console.error("[onMessage]", e.message)); });
}
export function onButton(prefix, handler) { buttonHandlers.push({ prefix, handler }); }
export function isAdminMember(member) { return !!member?.roles?.cache?.has(ADMIN_ROLE_ID); }

bot.on("interactionCreate", async (interaction) => {
  if (interaction.isButton()) {
    const h = buttonHandlers.find(x => interaction.customId.startsWith(x.prefix));
    if (h) {
      try { await h.handler(interaction); }
      catch (err) {
        console.error("Gomb-kezelő hiba:", err.message);
        const msg = { content: "❌ Hiba: " + err.message.slice(0, 300), ephemeral: true };
        await (interaction.deferred || interaction.replied ? interaction.followUp(msg) : interaction.reply(msg)).catch(() => {});
      }
      return;
    }
  }
  // "Hentai" rang önbevallásos megerősítő gombja — csak az kattinthat
  // érvényesen, aki a trigger-üzenetet küldte (a customId tartalmazza az ő
  // userId-ját), hogy más ne tudjon valaki más nevében "megerősíteni".
  if (interaction.isButton() && interaction.customId.startsWith("hentai-confirm-")) {
    const targetUserId = interaction.customId.slice("hentai-confirm-".length);
    if (interaction.user.id !== targetUserId) {
      await interaction.reply({ content: "❌ Ez a gomb nem neked szól — írd le te is a szót, hogy saját megerősítést kapj.", ephemeral: true });
      return;
    }
    try {
      const member = interaction.member || await interaction.guild.members.fetch(interaction.user.id);
      if (member.roles.cache.has(MANAGEABLE_ROLES["Hentai"])) {
        await interaction.reply({ content: "✅ Már megvan a rangod.", ephemeral: true });
        return;
      }
      await member.roles.add(MANAGEABLE_ROLES["Hentai"]);
      await interaction.reply({ content: "✅ Megerősítve, megkaptad a rangot.", ephemeral: true });
    } catch (err) {
      console.error("Hentai role grant hiba:", err.message);
      await interaction.reply({ content: "❌ Hiba történt, próbáld újra később.", ephemeral: true }).catch(() => {});
    }
    return;
  }

  if (!interaction.isChatInputCommand()) return;
  if (interaction.commandName !== "role-give" && interaction.commandName !== "role-remove") return;

  // interaction.member ritka esetben null lehet (pl. nem guild-kontextusú
  // interakció, vagy még be nem melegedett cache) — enélkül a null-check
  // nélkül a .roles elérése kezeletlen TypeError-t dobna.
  if (!interaction.member) {
    await interaction.reply({ content: "❌ Ez a parancs csak szerveren belül használható.", ephemeral: true });
    return;
  }

  const isAllowed = interaction.member.roles.cache.has(ADMIN_ROLE_ID) || interaction.member.roles.cache.has(MOD_ROLE_ID);
  if (!isAllowed) {
    await interaction.reply({ content: "❌ Ehhez a parancshoz Admin vagy Moderátor rang szükséges.", ephemeral: true });
    return;
  }

  const targetUser = interaction.options.getUser("user", true);
  const roleName = interaction.options.getString("role", true);
  const roleId = MANAGEABLE_ROLES[roleName];

  if (!roleId) {
    await interaction.reply({ content: "❌ Ismeretlen rang.", ephemeral: true });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  try {
    const member = await interaction.guild.members.fetch(targetUser.id);
    if (interaction.commandName === "role-give") {
      await member.roles.add(roleId);
      await interaction.editReply(`✅ ${targetUser.username} megkapta a(z) "${roleName}" rangot.`);
    } else {
      await member.roles.remove(roleId);
      await interaction.editReply(`✅ ${targetUser.username}-tól elvéve a(z) "${roleName}" rang.`);
    }
  } catch (err) {
    console.error("Role kezelési hiba:", err.message);
    if (err.code === 50013) {
      await interaction.editReply("❌ A botnak nincs jogosultsága a rangok kezelésére. A szerver beállításaiban add meg neki a \"Manage Roles\" jogosultságot.");
    } else {
      await interaction.editReply("❌ Hiba történt: " + err.message);
    }
  }
});

if (TOKEN) bot.login(TOKEN);
else console.log("ℹ️ Discord bot disabled (no token set)");

// Web → Discord (exportáljuk hogy a route használhassa)
export async function sendNewChaptersEmbed(newChapters) {
  // Ezt most a scan.js saját bottal hívja, nem szükséges innen
}

export async function sendToDiscord(username, content) {
  const channel = await bot.channels.fetch(CHANNEL_ID);
  if (!channel) return;
  await channel.send(`**${username}**: ${content}`);
}

// Kép küldése natív Discord-csatolmányként (nem nyers URL szövegként),
// hogy ne jelenjen meg a link a beágyazott kép mellett.
export async function sendImageToDiscord(username, buffer, filename) {
  const channel = await bot.channels.fetch(CHANNEL_ID);
  if (!channel) return;
  await channel.send({
    content: `**${username}**:`,
    files: [{ attachment: buffer, name: filename }],
  });
}
// A weboldal Discord-összekapcsolása (server/lib/discord-roles.js) ezen
// keresztül éri el a szervert a támogatói rangok kiosztásához.
export { MANAGEABLE_ROLES };
// Biztonsági riasztás (server/lib/security-log.js). Saját csatorna:
// DISCORD_SECURITY_CHANNEL_ID — ha nincs megadva, nem küldünk (csak napló).
export async function sendSecurityAlert(text) {
  const channelId = process.env.DISCORD_SECURITY_CHANNEL_ID;
  if (!channelId || !bot.isReady()) return;
  const channel = await bot.channels.fetch(channelId);
  if (channel) await channel.send(text.slice(0, 1900));
}

// Admin-csatorna (#riasztás) — tetszőleges üzenet (kép, gombok)
export async function sendAdminMessage(payload, channelId = process.env.DISCORD_SECURITY_CHANNEL_ID) {
  if (!channelId || !bot.isReady()) throw new Error("Discord-bot vagy admin-csatorna nem elérhető");
  const channel = await bot.channels.fetch(channelId);
  return channel.send(payload);
}

export function isDiscordBotReady() {
  return bot.isReady();
}
export async function getGuild() {
  return bot.guilds.fetch(process.env.DISCORD_GUILD_ID);
}

export async function getGuildEmojis() {
  const guild = await bot.guilds.fetch(process.env.DISCORD_GUILD_ID);
  const emojis = await guild.emojis.fetch();
  return emojis.map(e => ({
    id: e.id,
    name: e.name,
    url: `https://cdn.discordapp.com/emojis/${e.id}.webp?size=32`
  }));
}
