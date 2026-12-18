import { Router } from "express";
import { db } from "../db/index.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

/**
 * Listes de candidats par Spelc et par scrutin (CCMD/CCMI/CCMA/CCML), saisies
 * par chaque Spelc — l'export au format officiel Candelec (table-export
 * générique en attendant le vrai modèle du ministère, voir frontend) reste à
 * remplacer dès réception de ce modèle.
 */

const router = Router();
router.use(requireAuth, requireRole("admin_general", "admin_spelc"));

const SCRUTINS = ["CCMD", "CCMI", "CCMA", "CCML"];

interface CandidatRow {
  id: number;
  spelc: string;
  scrutin: string;
  rang: number;
  nom: string;
  prenom: string;
  college: string | null;
}

router.get("/", (req, res) => {
  const user = req.user!;
  const spelc = user.role === "admin_spelc" ? user.spelc : (req.query.spelc as string | undefined);
  const scrutin = req.query.scrutin as string | undefined;
  if (!spelc) {
    res.status(400).json({ error: "Paramètre spelc requis." });
    return;
  }
  const rows = scrutin
    ? (db.prepare("SELECT * FROM candidats WHERE spelc = ? AND scrutin = ? ORDER BY rang").all(spelc, scrutin) as CandidatRow[])
    : (db.prepare("SELECT * FROM candidats WHERE spelc = ? ORDER BY scrutin, rang").all(spelc) as CandidatRow[]);
  res.json({ candidats: rows });
});

function validateBody(body: unknown, user: { role: string; spelc: string | null }) {
  const { scrutin, rang, nom, prenom, college } = (body ?? {}) as Record<string, unknown>;
  if (typeof scrutin !== "string" || !SCRUTINS.includes(scrutin)) return { error: "Scrutin invalide (CCMD/CCMI/CCMA/CCML)." };
  if (typeof rang !== "number" || !Number.isInteger(rang) || rang < 1) return { error: "Rang invalide." };
  if (typeof nom !== "string" || !nom.trim()) return { error: "Nom requis." };
  if (typeof prenom !== "string" || !prenom.trim()) return { error: "Prénom requis." };
  if (user.role !== "admin_spelc" || !user.spelc) return { error: "Seul un admin Spelc peut saisir ses candidats." };
  return {
    value: {
      spelc: user.spelc,
      scrutin,
      rang,
      nom: nom.trim(),
      prenom: prenom.trim(),
      college: typeof college === "string" && college.trim() ? college.trim() : null,
    },
  };
}

router.post("/", (req, res) => {
  const result = validateBody(req.body, req.user!);
  if (result.error) {
    res.status(400).json({ error: result.error });
    return;
  }
  const v = result.value!;
  const info = db
    .prepare("INSERT INTO candidats (spelc, scrutin, rang, nom, prenom, college) VALUES (?, ?, ?, ?, ?, ?)")
    .run(v.spelc, v.scrutin, v.rang, v.nom, v.prenom, v.college);
  res.status(201).json({ id: info.lastInsertRowid });
});

router.put("/:id", (req, res) => {
  const user = req.user!;
  const existing = db.prepare("SELECT spelc FROM candidats WHERE id = ?").get(req.params.id) as { spelc: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: "Candidat introuvable." });
    return;
  }
  if (user.role !== "admin_spelc" || user.spelc !== existing.spelc) {
    res.status(403).json({ error: "Accès non autorisé à ce candidat." });
    return;
  }
  const result = validateBody(req.body, user);
  if (result.error) {
    res.status(400).json({ error: result.error });
    return;
  }
  const v = result.value!;
  db.prepare("UPDATE candidats SET scrutin = ?, rang = ?, nom = ?, prenom = ?, college = ? WHERE id = ?").run(
    v.scrutin,
    v.rang,
    v.nom,
    v.prenom,
    v.college,
    req.params.id
  );
  res.json({ ok: true });
});

router.delete("/:id", (req, res) => {
  const user = req.user!;
  const existing = db.prepare("SELECT spelc FROM candidats WHERE id = ?").get(req.params.id) as { spelc: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: "Candidat introuvable." });
    return;
  }
  if (user.role !== "admin_spelc" || user.spelc !== existing.spelc) {
    res.status(403).json({ error: "Accès non autorisé à ce candidat." });
    return;
  }
  db.prepare("DELETE FROM candidats WHERE id = ?").run(req.params.id);
  res.status(204).end();
});

export default router;
