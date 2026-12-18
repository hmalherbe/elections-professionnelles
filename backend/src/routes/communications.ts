import { Router } from "express";
import { db } from "../db/index.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { createAndSendCommunication, listAllCommunications, listCommunicationsForUser } from "../services/communications.js";

const router = Router();
router.use(requireAuth);

/** Toutes les académies/tous les Spelcs connus du référentiel — mêmes
 * requêtes que /admin/reference/academies et /admin/reference/spelcs, pour
 * résoudre "toutes les académies"/"tous les Spelcs" côté serveur plutôt que
 * de faire confiance à une liste envoyée par le client. */
function allAcademies(): string[] {
  const rows = db
    .prepare(`SELECT DISTINCT academie FROM ref_academie_scrutins UNION SELECT DISTINCT academie FROM ref_departements ORDER BY academie`)
    .all() as { academie: string }[];
  return rows.map((r) => r.academie);
}

function allSpelcs(): string[] {
  const rows = db.prepare("SELECT spelc FROM ref_spelc ORDER BY spelc").all() as { spelc: string }[];
  return rows.map((r) => r.spelc);
}

router.post("/", requireRole("admin_general"), async (req, res) => {
  const { message, academies, allAcademies: wantAllAcademies, spelcs, allSpelcs: wantAllSpelcs } = req.body ?? {};
  if (typeof message !== "string" || !message.trim()) {
    res.status(400).json({ error: "Le message est requis." });
    return;
  }
  const targetAcademies = wantAllAcademies ? allAcademies() : Array.isArray(academies) ? academies.map(String) : [];
  const targetSpelcs = wantAllSpelcs ? allSpelcs() : Array.isArray(spelcs) ? spelcs.map(String) : [];
  if (targetAcademies.length === 0 && targetSpelcs.length === 0) {
    res.status(400).json({ error: "Sélectionnez au moins une académie ou un Spelc." });
    return;
  }
  const summary = await createAndSendCommunication({
    message: message.trim(),
    targets: { academies: targetAcademies, spelcs: targetSpelcs },
    createdBy: req.user!.id,
  });
  res.json(summary);
});

router.get("/sent", requireRole("admin_general"), (_req, res) => {
  res.json({ communications: listAllCommunications() });
});

/** Communications reçues par le compte connecté (admin académique ou Spelc). */
router.get("/mine", requireRole("admin_academique", "admin_spelc"), (req, res) => {
  res.json({ communications: listCommunicationsForUser(req.user!) });
});

export default router;
