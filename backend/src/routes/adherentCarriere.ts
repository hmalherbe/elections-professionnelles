import { Router } from "express";
import { db } from "../db/index.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { normalizeName } from "../lib/normalize.js";

/**
 * Compléments de carrière d'un adhérent (échelon, indice, ancienneté,
 * disciplines, notes, mouvement...) — voir db/index.ts pour le détail du
 * choix de clé (spelc, nom_norm, prenom_norm) plutôt qu'adherent_id, et
 * routes/disciplines.ts pour le référentiel utilisé par le champ
 * "disciplines" (sélection multiple). Accessible en lecture/écriture à
 * l'admin Spelc (son propre Spelc uniquement) et à l'admin général (tout
 * Spelc, sur précision explicite) — pas d'accès admin académique.
 */

const router = Router();
router.use(requireAuth, requireRole("admin_general", "admin_spelc"));

interface CarriereRow {
  echelle: string | null;
  grade: string | null;
  strate: string | null;
  indice_coefficient: string | null;
  derniere_promotion: string | null;
  report: string | null;
  anciennete_a_ajouter: string | null;
  taux_travail: string | null;
  genre_cas_carriere: string | null;
  decharge_syndicale: string | null;
  note_pedagogique: string | null;
  date_derniere_inspection: string | null;
  note_administrative: string | null;
  type_acces_grade: string | null;
  annee_acces_grade: string | null;
  mouvement: string | null;
  updated_at: string;
}

const FIELDS = [
  "echelle",
  "grade",
  "strate",
  "indice_coefficient",
  "derniere_promotion",
  "report",
  "anciennete_a_ajouter",
  "taux_travail",
  "genre_cas_carriere",
  "decharge_syndicale",
  "note_pedagogique",
  "date_derniere_inspection",
  "note_administrative",
  "type_acces_grade",
  "annee_acces_grade",
  "mouvement",
] as const;

/** Résout le Spelc applicable selon le rôle : forcé au Spelc propre pour un
 * admin Spelc (jamais celui du corps de requête, même renseigné), vérifié
 * contre le référentiel courant pour un admin général (qui doit préciser
 * explicitement pour quel Spelc il agit, n'en ayant pas lui-même). */
function resolveSpelc(user: { role: string; spelc: string | null }, bodySpelc: unknown): { spelc: string } | { error: string } {
  if (user.role === "admin_spelc") {
    if (!user.spelc) return { error: "Compte Spelc sans Spelc rattaché." };
    return { spelc: user.spelc };
  }
  if (typeof bodySpelc !== "string" || !bodySpelc.trim()) return { error: "Spelc requis." };
  const known = db.prepare("SELECT 1 FROM ref_departements WHERE spelc = ? LIMIT 1").get(bodySpelc.trim());
  if (!known) return { error: "Spelc inconnu du référentiel." };
  return { spelc: bodySpelc.trim() };
}

router.get("/", (req, res) => {
  const resolved = resolveSpelc(req.user!, req.query.spelc);
  if ("error" in resolved) {
    res.status(400).json({ error: resolved.error });
    return;
  }
  const nom = typeof req.query.nom === "string" ? req.query.nom : "";
  const prenom = typeof req.query.prenom === "string" ? req.query.prenom : "";
  if (!nom || !prenom) {
    res.status(400).json({ error: "Nom et prénom requis." });
    return;
  }
  const nomNorm = normalizeName(nom);
  const prenomNorm = normalizeName(prenom);
  const carriere = db
    .prepare("SELECT * FROM adherent_carriere WHERE spelc = ? AND nom_norm = ? AND prenom_norm = ?")
    .get(resolved.spelc, nomNorm, prenomNorm) as CarriereRow | undefined;
  const disciplineIds = (
    db
      .prepare(
        "SELECT discipline_id FROM adherent_carriere_disciplines WHERE spelc = ? AND nom_norm = ? AND prenom_norm = ?"
      )
      .all(resolved.spelc, nomNorm, prenomNorm) as { discipline_id: number }[]
  ).map((r) => r.discipline_id);
  const rentrees = (
    db
      .prepare("SELECT annee FROM adherent_carriere_rentrees WHERE spelc = ? AND nom_norm = ? AND prenom_norm = ?")
      .all(resolved.spelc, nomNorm, prenomNorm) as { annee: number }[]
  ).map((r) => r.annee);
  res.json({ carriere: carriere ?? null, disciplineIds, rentrees });
});

router.put("/", (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const resolved = resolveSpelc(req.user!, body.spelc);
  if ("error" in resolved) {
    res.status(400).json({ error: resolved.error });
    return;
  }
  const nom = typeof body.nom === "string" ? body.nom : "";
  const prenom = typeof body.prenom === "string" ? body.prenom : "";
  if (!nom || !prenom) {
    res.status(400).json({ error: "Nom et prénom requis." });
    return;
  }
  const nomNorm = normalizeName(nom);
  const prenomNorm = normalizeName(prenom);

  const values: Record<string, string | null> = {};
  for (const f of FIELDS) {
    const v = body[f];
    values[f] = typeof v === "string" && v.trim() ? v.trim() : null;
  }

  const disciplineIds = Array.isArray(body.disciplineIds)
    ? (body.disciplineIds as unknown[]).filter((v): v is number => typeof v === "number")
    : [];
  const rentrees = Array.isArray(body.rentrees)
    ? (body.rentrees as unknown[]).filter((v): v is number => typeof v === "number" && Number.isInteger(v))
    : [];

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO adherent_carriere (spelc, nom_norm, prenom_norm, ${FIELDS.join(", ")}, updated_at)
       VALUES (?, ?, ?, ${FIELDS.map(() => "?").join(", ")}, datetime('now'))
       ON CONFLICT(spelc, nom_norm, prenom_norm) DO UPDATE SET
         ${FIELDS.map((f) => `${f} = excluded.${f}`).join(", ")},
         updated_at = excluded.updated_at`
    ).run(resolved.spelc, nomNorm, prenomNorm, ...FIELDS.map((f) => values[f]));

    db.prepare("DELETE FROM adherent_carriere_disciplines WHERE spelc = ? AND nom_norm = ? AND prenom_norm = ?").run(
      resolved.spelc,
      nomNorm,
      prenomNorm
    );
    const insDiscipline = db.prepare(
      "INSERT INTO adherent_carriere_disciplines (spelc, nom_norm, prenom_norm, discipline_id) VALUES (?, ?, ?, ?)"
    );
    for (const id of disciplineIds) insDiscipline.run(resolved.spelc, nomNorm, prenomNorm, id);

    db.prepare("DELETE FROM adherent_carriere_rentrees WHERE spelc = ? AND nom_norm = ? AND prenom_norm = ?").run(
      resolved.spelc,
      nomNorm,
      prenomNorm
    );
    const insRentree = db.prepare(
      "INSERT INTO adherent_carriere_rentrees (spelc, nom_norm, prenom_norm, annee) VALUES (?, ?, ?, ?)"
    );
    for (const annee of rentrees) insRentree.run(resolved.spelc, nomNorm, prenomNorm, annee);
  });
  tx();

  res.json({ ok: true });
});

export default router;
