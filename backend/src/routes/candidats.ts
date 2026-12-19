import { Router } from "express";
import multer from "multer";
import { db } from "../db/index.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { loadWorkbook, rowsAsObjects } from "../lib/xlsx.js";
import { parseCsvBuffer } from "../lib/csv.js";

/**
 * Listes de candidats par Spelc et par scrutin (CCMD/CCMI/CCMA/CCML), saisies
 * par chaque Spelc — l'export au format officiel Candelec (table-export
 * générique en attendant le vrai modèle du ministère, voir frontend) reste à
 * remplacer dès réception de ce modèle.
 */

const router = Router();
router.use(requireAuth, requireRole("admin_general", "admin_spelc"));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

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

/**
 * Import de la liste complète d'un scrutin (CSV/Excel), en plus de la
 * saisie manuelle (demande du 2026-12-19) — colonnes attendues : Rang, Nom,
 * Prénom, Collège (facultatif). Remplace ENTIÈREMENT la liste existante de
 * ce (Spelc, scrutin) : un import représente la liste ordonnée complète du
 * scrutin, jamais un ajout partiel (mêmes risques de doublon de rang qu'un
 * ajout manuel répété) — même principe que l'import des adhérents
 * (routes/adherents.ts).
 */
router.post("/import", requireRole("admin_spelc"), upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "Fichier requis." });
    return;
  }
  const user = req.user!;
  const scrutin = req.body?.scrutin as string | undefined;
  if (!scrutin || !SCRUTINS.includes(scrutin)) {
    res.status(400).json({ error: "Scrutin invalide (CCMD/CCMI/CCMA/CCML)." });
    return;
  }
  if (!user.spelc) {
    res.status(400).json({ error: "Seul un admin Spelc peut importer ses candidats." });
    return;
  }

  try {
    const isCsv = /\.csv$/i.test(req.file.originalname);
    const rows: Record<string, unknown>[] = isCsv
      ? parseCsvBuffer(req.file.buffer)
      : rowsAsObjects((await loadWorkbook(req.file.buffer)).worksheets[0]);

    const toInsert: { rang: number; nom: string; prenom: string; college: string | null }[] = [];
    const errors: { row: number; message: string }[] = [];
    rows.forEach((row, idx) => {
      const keys = Object.keys(row).reduce<Record<string, unknown>>((acc, k) => {
        acc[k.toLowerCase().trim()] = row[k];
        return acc;
      }, {});
      const rang = keys["rang"];
      const nom = keys["nom"];
      const prenom = keys["prenom"] ?? keys["prénom"];
      const college = keys["college"] ?? keys["collège"];
      if (!rang && !nom && !prenom) return; // ligne vide
      const rangNum = Number(rang);
      if (!Number.isInteger(rangNum) || rangNum < 1) {
        errors.push({ row: idx + 2, message: "Rang invalide (entier >= 1 attendu)." });
        return;
      }
      if (!nom || !String(nom).trim()) {
        errors.push({ row: idx + 2, message: "Nom requis." });
        return;
      }
      if (!prenom || !String(prenom).trim()) {
        errors.push({ row: idx + 2, message: "Prénom requis." });
        return;
      }
      toInsert.push({
        rang: rangNum,
        nom: String(nom).trim(),
        prenom: String(prenom).trim(),
        college: college && String(college).trim() ? String(college).trim() : null,
      });
    });

    const del = db.prepare("DELETE FROM candidats WHERE spelc = ? AND scrutin = ?");
    const insert = db.prepare("INSERT INTO candidats (spelc, scrutin, rang, nom, prenom, college) VALUES (?, ?, ?, ?, ?, ?)");
    const tx = db.transaction(() => {
      del.run(user.spelc, scrutin);
      for (const c of toInsert) insert.run(user.spelc, scrutin, c.rang, c.nom, c.prenom, c.college);
    });
    tx();

    res.status(201).json({ count: toInsert.length, errors });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

export default router;
