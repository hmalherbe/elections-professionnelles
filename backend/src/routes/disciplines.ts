import { Router } from "express";
import { db } from "../db/index.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

/**
 * Référentiel des disciplines d'enseignement et fonctions des personnels
 * des Ogec (voir db/index.ts, table ref_disciplines ; seed initial depuis
 * seed-data/disciplines.json) — utilisé par le formulaire "Compléments
 * carrière" des adhérents (routes/adherentCarriere.ts). Lecture ouverte à
 * l'admin général et à l'admin Spelc (nécessaire pour la sélection
 * multiple dans le formulaire) ; écriture (ajout/renommage/suppression)
 * réservée à l'admin général, qui gère ce référentiel national depuis
 * l'onglet Paramètres.
 */

const router = Router();
router.use(requireAuth, requireRole("admin_general", "admin_spelc"));

interface DisciplineRow {
  id: number;
  name: string;
}

router.get("/", (_req, res) => {
  const rows = db.prepare("SELECT id, name FROM ref_disciplines ORDER BY name").all() as DisciplineRow[];
  res.json({ disciplines: rows });
});

router.post("/", requireRole("admin_general"), (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  if (!name) {
    res.status(400).json({ error: "Nom de discipline requis." });
    return;
  }
  const existing = db.prepare("SELECT id FROM ref_disciplines WHERE name = ?").get(name);
  if (existing) {
    res.status(409).json({ error: "Cette discipline existe déjà." });
    return;
  }
  const info = db.prepare("INSERT INTO ref_disciplines (name) VALUES (?)").run(name);
  res.status(201).json({ id: info.lastInsertRowid, name });
});

router.put("/:id", requireRole("admin_general"), (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  if (!name) {
    res.status(400).json({ error: "Nom de discipline requis." });
    return;
  }
  const existing = db.prepare("SELECT id FROM ref_disciplines WHERE id = ?").get(req.params.id);
  if (!existing) {
    res.status(404).json({ error: "Discipline introuvable." });
    return;
  }
  const duplicate = db.prepare("SELECT id FROM ref_disciplines WHERE name = ? AND id != ?").get(name, req.params.id);
  if (duplicate) {
    res.status(409).json({ error: "Une autre discipline porte déjà ce nom." });
    return;
  }
  db.prepare("UPDATE ref_disciplines SET name = ? WHERE id = ?").run(name, req.params.id);
  res.json({ ok: true });
});

router.delete("/:id", requireRole("admin_general"), (req, res) => {
  const existing = db.prepare("SELECT id FROM ref_disciplines WHERE id = ?").get(req.params.id);
  if (!existing) {
    res.status(404).json({ error: "Discipline introuvable." });
    return;
  }
  db.prepare("DELETE FROM ref_disciplines WHERE id = ?").run(req.params.id);
  res.status(204).end();
});

export default router;
