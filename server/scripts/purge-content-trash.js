/* Napi kukaürítés (root cron): 14 napnál régebbi törölt művek/részek végleges törlése; félbemaradt művelet → ntfy. */
import dotenv from "dotenv";
dotenv.config();
const { purgeExpired } = await import("../lib/content-trash.js");
const { notifyNtfy } = await import("../lib/ntfy.js");
try {
  const stuck = await purgeExpired();
  if (stuck.length) await notifyNtfy(`Félbemaradt törlés, kézzel kell megnézni: ${stuck.map(s => `${s.title} (${s.id})`).join(", ")}`, { title: "Kuka: félbemaradt törlés", priority: 4 });
} catch (e) {
  console.error(e);
  await notifyNtfy(`A kuka ürítése hibázott: ${e.message}`, { title: "Kuka hiba", priority: 3 });
  process.exit(1);
}
process.exit(0);
