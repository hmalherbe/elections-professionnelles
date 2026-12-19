import { Router, type Request, type Response } from "express";
import { db } from "../db/index.js";
import { requireAuth, canAccessAcademie, canAccessSpelc } from "../middleware/auth.js";
import { spelcAcademies } from "../services/reference.js";
import {
  camembert,
  camembertAdherents,
  courbeCumulative,
  courbeCumulativeAdherents,
  participationParEtablissement,
  participationTreeNational,
  scrutinsByEtablissement,
  scrutinsTab,
  type Scope,
} from "../services/stats.js";
import {
  buildEtablissementsWorkbook,
  buildParticipationTreeWorkbook,
  buildScrutinsByEtablissementWorkbook,
} from "../lib/scrutinsExport.js";
import { buildGenericTableWorkbook } from "../lib/genericExport.js";

const router = Router();
router.use(requireAuth);

/** Vérifie l'accès de l'utilisateur au scope demandé, renvoie une erreur HTTP le cas échéant. */
function checkScopeAccess(
  req: Request,
  res: Response,
  scope: Scope,
  academie: string | null,
  spelc: string | null
): boolean {
  const user = req.user!;
  void scope;
  if (academie && !canAccessAcademie(user, academie) && !(spelc && canAccessSpelc(user, spelcAcademies(spelc), spelc))) {
    res.status(403).json({ error: "Accès non autorisé à cette académie." });
    return false;
  }
  if (spelc && !canAccessSpelc(user, spelcAcademies(spelc), spelc)) {
    res.status(403).json({ error: "Accès non autorisé à ce Spelc." });
    return false;
  }
  if (!academie && !spelc && user.role !== "admin_general") {
    res.status(403).json({ error: "Accès non autorisé." });
    return false;
  }
  return true;
}

router.get("/participation-tree", (req, res) => {
  if (req.user!.role !== "admin_general") {
    res.status(403).json({ error: "Réservé à l'admin général." });
    return;
  }
  res.json({ tree: participationTreeNational() });
});

/**
 * Export Excel du TCD "Participation par académie" de la Vue nationale
 * (bouton "Export Excel" de cet onglet) — mêmes droits que
 * /participation-tree, voir lib/scrutinsExport.ts.
 */
router.get("/participation-tree/export", async (req, res) => {
  if (req.user!.role !== "admin_general") {
    res.status(403).json({ error: "Réservé à l'admin général." });
    return;
  }
  const wb = buildParticipationTreeWorkbook(participationTreeNational());

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="participation-par-academie.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
});

function parseDegre(req: Request): "1D" | "2D" | null {
  const d = req.query.degre as string | undefined;
  return d === "1D" || d === "2D" ? d : null;
}

router.get("/camembert", (req, res) => {
  const scope = (req.query.scope as Scope) ?? "national";
  const academie = (req.query.academie as string) || null;
  const spelc = (req.query.spelc as string) || null;
  if (!checkScopeAccess(req, res, scope, academie, spelc)) return;
  res.json(camembert({ scope, academie, spelc, degre: parseDegre(req) }));
});

router.get("/courbe", (req, res) => {
  const scope = (req.query.scope as Scope) ?? "national";
  const academie = (req.query.academie as string) || null;
  const spelc = (req.query.spelc as string) || null;
  if (!checkScopeAccess(req, res, scope, academie, spelc)) return;
  res.json({ points: courbeCumulative({ scope, academie, spelc, degre: parseDegre(req) }) });
});

/**
 * Mêmes données que /camembert et /courbe, restreintes aux adhérents d'un
 * Spelc (voir services/stats.ts#camembertAdherents) — utilisé par la "Vue
 * Spelc" d'un admin Spelc, en complément du territoire entier.
 */
router.get("/camembert-adherents", (req, res) => {
  const scope = (req.query.scope as Scope) ?? "national";
  const academie = (req.query.academie as string) || null;
  const spelc = (req.query.spelc as string) || null;
  if (!checkScopeAccess(req, res, scope, academie, spelc)) return;
  res.json(camembertAdherents({ scope, academie, spelc, degre: parseDegre(req) }));
});

router.get("/courbe-adherents", (req, res) => {
  const scope = (req.query.scope as Scope) ?? "national";
  const academie = (req.query.academie as string) || null;
  const spelc = (req.query.spelc as string) || null;
  if (!checkScopeAccess(req, res, scope, academie, spelc)) return;
  res.json({ points: courbeCumulativeAdherents({ scope, academie, spelc, degre: parseDegre(req) }) });
});

router.get("/scrutins", (req, res) => {
  const scope = (req.query.scope as Scope) ?? "national";
  const academie = (req.query.academie as string) || null;
  const spelc = (req.query.spelc as string) || null;
  if (!checkScopeAccess(req, res, scope, academie, spelc)) return;
  const scrutinType = (req.query.scrutinType as string) || null;
  const votant = (req.query.votant as "votant" | "non_votant") || null;
  const adherent = (req.query.adherent as "oui" | "non") || null;
  const affectation = (req.query.affectation as string) || null;
  const search = (req.query.search as string) || null;
  const limit = Math.min(Number(req.query.limit) || 200, 1000);
  const offset = Number(req.query.offset) || 0;
  res.json(scrutinsTab({ scope, academie, spelc, scrutinType, votant, adherent, affectation, search }, limit, offset));
});

router.get("/scrutins-par-etablissement", (req, res) => {
  const scope = (req.query.scope as Scope) ?? "national";
  const academie = (req.query.academie as string) || null;
  const spelc = (req.query.spelc as string) || null;
  if (!checkScopeAccess(req, res, scope, academie, spelc)) return;
  const scrutinType = (req.query.scrutinType as string) || null;
  const votant = (req.query.votant as "votant" | "non_votant") || null;
  const adherent = (req.query.adherent as "oui" | "non" | "sympathisant" | "adherent_sympathisant") || null;
  const affectation = (req.query.affectation as string) || null;
  const search = (req.query.search as string) || null;
  const responsable = (req.query.responsable as string) || null;
  res.json(scrutinsByEtablissement({ scope, academie, spelc, scrutinType, votant, adherent, affectation, search, responsable }));
});

/**
 * Export Excel du tableau "Détail par établissement", mêmes filtres que
 * /scrutins-par-etablissement (bouton "Export Excel" à côté des listes
 * déroulantes dans l'onglet Scrutins) — voir lib/scrutinsExport.ts pour la
 * mise en forme hiérarchique (établissement, puis électeurs).
 */
router.get("/scrutins-par-etablissement/export", async (req, res) => {
  const scope = (req.query.scope as Scope) ?? "national";
  const academie = (req.query.academie as string) || null;
  const spelc = (req.query.spelc as string) || null;
  if (!checkScopeAccess(req, res, scope, academie, spelc)) return;
  const scrutinType = (req.query.scrutinType as string) || null;
  const votant = (req.query.votant as "votant" | "non_votant") || null;
  const adherent = (req.query.adherent as "oui" | "non" | "sympathisant" | "adherent_sympathisant") || null;
  const affectation = (req.query.affectation as string) || null;
  const search = (req.query.search as string) || null;
  const responsable = (req.query.responsable as string) || null;

  const data = scrutinsByEtablissement({ scope, academie, spelc, scrutinType, votant, adherent, affectation, search, responsable });
  const wb = buildScrutinsByEtablissementWorkbook(data, Boolean(spelc));

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="detail-par-etablissement.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
});

router.get("/etablissements", (req, res) => {
  const scope = (req.query.scope as Scope) ?? "national";
  const academie = (req.query.academie as string) || null;
  const spelc = (req.query.spelc as string) || null;
  if (!checkScopeAccess(req, res, scope, academie, spelc)) return;
  res.json({ etablissements: participationParEtablissement({ scope, academie, spelc }) });
});

/**
 * Export Excel du tableau "Participation par établissement" (bouton "Export
 * Excel" de cet onglet) — mêmes périmètre/droits que /etablissements, voir
 * lib/scrutinsExport.ts.
 */
router.get("/etablissements/export", async (req, res) => {
  const scope = (req.query.scope as Scope) ?? "national";
  const academie = (req.query.academie as string) || null;
  const spelc = (req.query.spelc as string) || null;
  if (!checkScopeAccess(req, res, scope, academie, spelc)) return;

  const rows = participationParEtablissement({ scope, academie, spelc });
  const wb = buildEtablissementsWorkbook(rows);

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="participation-par-etablissement.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
});

/**
 * Export Excel générique pour un tableau déjà calculé côté frontend (ex.
 * résultats CCM 2022, référentiel statique sans existence côté backend) —
 * le frontend envoie directement la grille à écrire, sans logique métier ici.
 */
router.post("/table-export", async (req, res) => {
  const { filename, sheetName, headers, rows } = req.body ?? {};
  if (
    typeof filename !== "string" ||
    typeof sheetName !== "string" ||
    !Array.isArray(headers) ||
    !headers.every((h) => typeof h === "string") ||
    !Array.isArray(rows) ||
    !rows.every((r) => Array.isArray(r))
  ) {
    res.status(400).json({ error: "filename, sheetName, headers (string[]) et rows (array[][]) requis." });
    return;
  }

  const wb = buildGenericTableWorkbook(sheetName, headers, rows);

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${filename.replace(/[^a-zA-Z0-9._-]/g, "_")}"`);
  await wb.xlsx.write(res);
  res.end();
});

/**
 * Rattachement département -> Spelc/académie du référentiel courant (voir
 * ref_departements) — consommé par les cartes géographiques "vue Spelc"
 * (ParticipationMapPanel, Ccm2022MapPanel) pour colorer/étiqueter chaque
 * département à partir du référentiel RÉEL plutôt que d'un instantané figé
 * dans les données de géométrie (data/ccm2022SpelcGeo.ts), qui se
 * désynchronisait silencieusement à chaque modification du référentiel
 * (ex. scission de Centre-Poitou-Charente, rattachement de la Corse).
 */
router.get("/departements-spelc", (_req, res) => {
  const rows = db.prepare("SELECT departement, spelc, academie FROM ref_departements ORDER BY departement").all();
  res.json({ departements: rows });
});

export default router;
