/* ── WebSocket hibaőr (2026-11-30) ──
   A @discordjs/ws a feladott, még csatlakozó kapcsolatról leveszi a hibafigyelőt (destroy(): onerror = null), de magát
   a kapcsolatot nem zárja le. Ha az később hibázik, a figyelő nélküli „error” esemény leállította az EGÉSZ oldalt
   (2026-11-30 20:53). Itt az ilyen, senki által nem figyelt hiba csak naplósor; akinek van figyelője, az változatlanul megkapja. */
import { WebSocket } from "ws";

const emit = WebSocket.prototype.emit;
WebSocket.prototype.emit = function (event, ...args) {
  if (event === "error" && this.listenerCount("error") === 0) {
    console.warn("[ws-guard] figyelő nélküli WebSocket-hiba (az oldal megy tovább):", args[0]?.code || "", args[0]?.message || args[0]);
    return false;
  }
  return emit.call(this, event, ...args);
};
