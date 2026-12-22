import express from "express";
import { manageScope, scopeAllows } from "../lib/manga-manage.js";
import { listIssues, resolveIssue, invalidateIssues, KIND_LABEL } from "../lib/content-issues.js";

/* „Figyelmet igényel” (2026-12-22): admin minden műre, feltöltő / fordító a sajátjaira
   (lib/manga-manage.js). GET /api/attention, POST /api/attention/resolve */
const router = express.Router();

async function scopeOf(req, res) {
  if (!req.session?.user?.id) { res.status(401).json({ error: "Bejelentkezés szükséges" }); return null; }
  const scope = await manageScope(req.session.user);
  if (!scope.all && !scope.slugs.size) { res.status(403).json({ error: "Ehhez feltöltői jog kell" }); return null; }
  return scope;
}

router.get("/", async (req, res) => {
  try {
    const scope = await scopeOf(req, res);
    if (!scope) return;
    if (req.query.refresh === "1") invalidateIssues();
    const data = await listIssues(scope, { includeResolved: req.query.resolved === "1" });
    res.json({ ...data, all: scope.all, kinds: KIND_LABEL });
  } catch (err) {
    console.error("[figyelem] lista:", err.message);
    res.status(500).json({ error: "Szerver hiba" });
  }
});

router.post("/resolve", express.json(), async (req, res) => {
  try {
    const scope = await scopeOf(req, res);
    if (!scope) return;
    const { manga_slug, kind, key, reopen } = req.body || {};
    if (typeof manga_slug !== "string" || !KIND_LABEL[kind] || (key != null && typeof key !== "string" && typeof key !== "number"))
      return res.status(400).json({ error: "Hibás adatok" });
    if (!scopeAllows(scope, manga_slug)) return res.status(403).json({ error: "Ez nem a te műved" });
    await resolveIssue({ manga_slug, kind, key: String(key ?? "").slice(0, 400) }, req.session.user.id, !!reopen);
    res.json({ ok: true });
  } catch (err) {
    console.error("[figyelem] jelölés:", err.message);
    res.status(500).json({ error: "Szerver hiba" });
  }
});

export default router;
