import { Router } from "express";
import multer from "multer";
import { db } from "../db/index.js";
import { requireAuth, requireRole, canAccessSpelc } from "../middleware/auth.js";
import { spelcAcademies } from "../services/reference.js";
import { normalizeName } from "../lib/normalize.js";
import { loadWorkbook, rowsAsObjects } from "../lib/xlsx.js";
import { parseCsvBuffer } from "../lib/csv.js";
import {
  adherentSpelc,
  fuzzyMatchSpelc,
  listCurrentElecteurs,
  listFuzzyMatches,
  listUnmatchedAdherents,
  manuallyMatchAdherent,
  refreshFuzzyCandidates,
  reviewFuzzyMatch,
} from "../services/fuzzyMatching.js";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

/**
 * Une adresse mail récupérée par erreur (en-tête "Mobile" absent et repli
 * positionnel tombant sur une colonne mail dupliquée, ou simplement une
 * valeur mal saisie dans le fichier source) ne doit jamais être stockée
 * comme numéro de mobile : un vrai numéro ne contient jamais "@". Mieux
 * vaut un mobile vide qu'une adresse mail à sa place (confond l'utilisateur
 * et casse l'envoi de SMS).
 */
function sanitizeMobile(value: unknown): string | null {
  if (!value) return null;
  const str = String(value).trim();
  return str && !str.includes("@") ? str : null;
}

export type AdherentCategorie = "adherent" | "sympathisant";

/** "adherent" par défaut (préserve le comportement d'avant la distinction
 * adhérents/sympathisants, demande du 2026-12-19) — toute autre valeur que
 * "sympathisant" (espaces/casse tolérés) retombe sur "adherent" plutôt que
 * de rejeter l'import pour une case mal remplie. */
function normalizeCategorie(value: unknown): AdherentCategorie {
  return String(value ?? "")
    .trim()
    .toLowerCase() === "sympathisant"
    ? "sympathisant"
    : "adherent";
}

/** Catégorie d'une ligne d'import, lue dans la colonne dédiée (reconnue par
 * plusieurs en-têtes tolérés) — demande du 2026-12-19 : un seul fichier
 * mélange adhérents et sympathisants, distingués ligne à ligne plutôt que
 * par deux imports séparés. */
function rowCategorie(keys: Record<string, unknown>): AdherentCategorie {
  return normalizeCategorie(
    keys["categorie"] ?? keys["catégorie"] ?? keys["adherent/sympathisant"] ?? keys["adhérent/sympathisant"]
  );
}

router.use(requireAuth);

router.post("/upload", requireRole("admin_spelc", "admin_general"), upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "Fichier requis." });
    return;
  }
  const spelc = (req.body?.spelc as string) || req.user!.spelc || "";
  if (!spelc) {
    res.status(400).json({ error: "Spelc requis." });
    return;
  }
  if (!canAccessSpelc(req.user!, spelcAcademies(spelc), spelc)) {
    res.status(403).json({ error: "Accès non autorisé à ce Spelc." });
    return;
  }

  try {
    const isCsv = /\.csv$/i.test(req.file.originalname);
    const rows: Record<string, unknown>[] = isCsv
      ? parseCsvBuffer(req.file.buffer)
      : rowsAsObjects((await loadWorkbook(req.file.buffer)).worksheets[0]);

    // Import unique (demande du 2026-12-19) : un seul fichier, adhérents et
    // sympathisants mélangés, distingués par une colonne "Catégorie" lue
    // ligne à ligne (rowCategorie) — remplace entièrement la liste
    // précédente de ce Spelc, les deux catégories confondues.
    const del = db.prepare("DELETE FROM adherents WHERE spelc = ?");
    const insert = db.prepare(
      `INSERT INTO adherents (spelc, nom, prenom, nom_norm, prenom_norm, nom_naissance, nom_naissance_norm, mail, mobile, uploaded_by, categorie, responsable)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    let countAdherents = 0;
    let countSympathisants = 0;
    const tx = db.transaction(() => {
      del.run(spelc);
      for (const row of rows) {
        // colonnes attendues : nom, prenom, mail, numéro de mobile (ordre positionnel
        // toléré) puis, en option, nom de naissance, catégorie et responsable —
        // reconnues uniquement par leur en-tête, jamais par position (voir plus bas).
        const keys = Object.keys(row).reduce<Record<string, unknown>>((acc, k) => {
          acc[k.toLowerCase().trim()] = row[k];
          return acc;
        }, {});
        const nom = keys["nom"] ?? Object.values(row)[0];
        const prenom = keys["prenom"] ?? keys["prénom"] ?? Object.values(row)[1];
        const mail = keys["mail"] ?? keys["email"] ?? Object.values(row)[2];
        const mobile = sanitizeMobile(
          keys["mobile"] ?? keys["numero de mobile"] ?? keys["numéro de mobile"] ?? Object.values(row)[3]
        );
        // Pas de repli positionnel pour nom_naissance/catégorie/responsable (champs
        // facultatifs, sans convention d'ordre établie) : une colonne supplémentaire
        // non reconnue dans un fichier sans ces en-têtes ne doit jamais être prise
        // pour l'un d'eux.
        const nomNaissance = keys["nom de naissance"] ?? keys["nom_naissance"];
        const responsable = keys["responsable"] ?? keys["responsable du suivi"];
        if (!nom || !prenom) continue;
        const categorie = rowCategorie(keys);
        insert.run(
          spelc,
          String(nom).trim(),
          String(prenom).trim(),
          normalizeName(String(nom)),
          normalizeName(String(prenom)),
          nomNaissance ? String(nomNaissance).trim() : null,
          nomNaissance ? normalizeName(String(nomNaissance)) : null,
          mail ? String(mail).trim() : null,
          mobile,
          req.user!.id,
          categorie,
          responsable ? String(responsable).trim() : null
        );
        if (categorie === "sympathisant") countSympathisants++;
        else countAdherents++;
      }
    });
    tx();
    res.status(201).json({ count: countAdherents + countSympathisants, countAdherents, countSympathisants });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

/**
 * Import groupé des adhérents pour tous les Spelcs en un seul fichier
 * (colonnes : spelc, nom, prenom, mail, mobile). Remplace entièrement la
 * liste de chaque Spelc mentionné dans le fichier (les Spelcs absents du
 * fichier ne sont pas touchés).
 */
router.post("/import-all", requireRole("admin_general"), upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "Fichier requis." });
    return;
  }
  try {
    const isCsv = /\.csv$/i.test(req.file.originalname);
    const rows: Record<string, unknown>[] = isCsv
      ? parseCsvBuffer(req.file.buffer)
      : rowsAsObjects((await loadWorkbook(req.file.buffer)).worksheets[0]);

    const knownSpelcs = new Set(
      (db.prepare("SELECT spelc FROM ref_spelc").all() as { spelc: string }[]).map((r) => r.spelc)
    );

    const del = db.prepare("DELETE FROM adherents WHERE spelc = ?");
    const insert = db.prepare(
      `INSERT INTO adherents (spelc, nom, prenom, nom_norm, prenom_norm, nom_naissance, nom_naissance_norm, mail, mobile, uploaded_by, categorie, responsable)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    // Un seul fichier, adhérents et sympathisants mélangés (distingués ligne
    // à ligne par rowCategorie) : regroupées par spelc seul, pas par
    // (spelc, categorie) — l'import remplace la liste COMPLÈTE de chaque
    // Spelc mentionné, les deux catégories confondues (demande du
    // 2026-12-19, même principe que /upload ci-dessus).
    const bySpelc = new Map<string, Record<string, unknown>[]>();
    const errors: { row: number; message: string }[] = [];
    rows.forEach((row, idx) => {
      const keys = Object.keys(row).reduce<Record<string, unknown>>((acc, k) => {
        acc[k.toLowerCase().trim()] = row[k];
        return acc;
      }, {});
      const spelc = String(keys["spelc"] ?? "").trim();
      const nom = keys["nom"];
      const prenom = keys["prenom"] ?? keys["prénom"];
      if (!spelc && !nom && !prenom) return; // ligne vide
      if (!spelc) {
        errors.push({ row: idx + 2, message: "Colonne spelc requise." });
        return;
      }
      if (!knownSpelcs.has(spelc)) {
        errors.push({ row: idx + 2, message: `Spelc inconnu : "${spelc}".` });
        return;
      }
      if (!nom || !prenom) {
        errors.push({ row: idx + 2, message: "Nom et/ou prénom manquant(s) — ligne ignorée." });
        return;
      }
      const arr = bySpelc.get(spelc) ?? [];
      arr.push(row);
      bySpelc.set(spelc, arr);
    });

    let totalAdherents = 0;
    const spelcsProcessed = new Set<string>();
    const tx = db.transaction(() => {
      for (const [spelc, spelcRows] of bySpelc.entries()) {
        spelcsProcessed.add(spelc);
        del.run(spelc);
        for (const row of spelcRows) {
          const keys = Object.keys(row).reduce<Record<string, unknown>>((acc, k) => {
            acc[k.toLowerCase().trim()] = row[k];
            return acc;
          }, {});
          const nom = keys["nom"];
          const prenom = keys["prenom"] ?? keys["prénom"];
          const mail = keys["mail"] ?? keys["email"];
          const mobile = sanitizeMobile(keys["mobile"] ?? keys["numero de mobile"] ?? keys["numéro de mobile"]);
          const nomNaissance = keys["nom de naissance"] ?? keys["nom_naissance"];
          const responsable = keys["responsable"] ?? keys["responsable du suivi"];
          // nom/prénom déjà validés dans la boucle de regroupement ci-dessus.
          insert.run(
            spelc,
            String(nom).trim(),
            String(prenom).trim(),
            normalizeName(String(nom)),
            normalizeName(String(prenom)),
            nomNaissance ? String(nomNaissance).trim() : null,
            nomNaissance ? normalizeName(String(nomNaissance)) : null,
            mail ? String(mail).trim() : null,
            mobile,
            req.user!.id,
            rowCategorie(keys),
            responsable ? String(responsable).trim() : null
          );
          totalAdherents++;
        }
      }
    });
    tx();

    res.status(201).json({ spelcsProcessed: spelcsProcessed.size, totalAdherents, errors });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

/** Supprime tous les adhérents, tous Spelcs confondus, ainsi que leurs rapprochements. */
router.delete("/all", requireRole("admin_general"), (_req, res) => {
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM adherent_fuzzy_matches").run();
    return db.prepare("DELETE FROM adherents").run();
  });
  const info = tx();
  res.json({ deleted: info.changes });
});

// admin_general (tous Spelcs) ou admin_spelc (son propre Spelc) uniquement :
// la liste des adhérents (nom, prénom, mail, mobile) est une donnée propre au
// Spelc, jamais accessible à l'admin académique même pour un Spelc de sa
// propre académie (canAccessSpelc l'autoriserait sinon).
router.get("/", requireRole("admin_spelc", "admin_general"), (req, res) => {
  const spelc = req.query.spelc as string;
  if (!spelc) {
    res.status(400).json({ error: "Paramètre spelc requis." });
    return;
  }
  if (!canAccessSpelc(req.user!, spelcAcademies(spelc), spelc)) {
    res.status(403).json({ error: "Accès non autorisé à ce Spelc." });
    return;
  }
  const categorie = req.query.categorie as string | undefined;
  const rows =
    categorie === "adherent" || categorie === "sympathisant"
      ? db
          .prepare(
            "SELECT id, nom, prenom, nom_naissance, mail, mobile, categorie, responsable FROM adherents WHERE spelc = ? AND categorie = ? ORDER BY nom"
          )
          .all(spelc, categorie)
      : db
          .prepare("SELECT id, nom, prenom, nom_naissance, mail, mobile, categorie, responsable FROM adherents WHERE spelc = ? ORDER BY nom")
          .all(spelc);
  res.json({ adherents: rows });
});

/**
 * Rapprochement approximatif (nom/prénom proches, pas identiques) entre
 * adhérents et émargements — voir services/fuzzyMatching.ts. Une suggestion
 * n'est jamais appliquée automatiquement : elle doit être validée ici par un
 * admin Spelc (son propre Spelc) ou l'admin général (n'importe lequel).
 */
router.get("/fuzzy-matches", requireRole("admin_spelc", "admin_general"), (req, res) => {
  const spelc = req.query.spelc as string;
  if (!spelc) {
    res.status(400).json({ error: "Paramètre spelc requis." });
    return;
  }
  if (!canAccessSpelc(req.user!, spelcAcademies(spelc), spelc)) {
    res.status(403).json({ error: "Accès non autorisé à ce Spelc." });
    return;
  }
  const status = (req.query.status as "en_attente" | "valide" | "rejete" | undefined) || undefined;
  res.json({ matches: listFuzzyMatches(spelc, status) });
});

/** Recherche de nouveaux candidats approximatifs pour ce Spelc (bouton "Rechercher des rapprochements"). */
router.post("/fuzzy-matches/refresh", requireRole("admin_spelc", "admin_general"), (req, res) => {
  const spelc = (req.body?.spelc as string) || req.user!.spelc || "";
  if (!spelc) {
    res.status(400).json({ error: "Spelc requis." });
    return;
  }
  const academies = spelcAcademies(spelc);
  // refreshFuzzyCandidates()/listUnmatchedAdherents() (services/fuzzyMatching.ts)
  // ont besoin de ces académies pour retrouver les émargements courants du
  // Spelc : sans elles, elles renvoient silencieusement des listes vides (0
  // partout), ce qui ressemble à "tout va bien" alors que le calcul n'a
  // même pas eu lieu — on préfère une erreur explicite.
  if (academies.length === 0) {
    res.status(400).json({
      error: `Spelc "${spelc}" introuvable dans le référentiel académie (onglet Référentiels) — impossible de rechercher les rapprochements.`,
    });
    return;
  }
  if (!canAccessSpelc(req.user!, academies, spelc)) {
    res.status(403).json({ error: "Accès non autorisé à ce Spelc." });
    return;
  }
  res.json(refreshFuzzyCandidates(spelc));
});

/**
 * Détail nommé des adhérents non retrouvés par correspondance exacte (le
 * compteur affiché après "Rechercher des rapprochements") : statut
 * ambigu/aucun candidat/déjà en file, pour comprendre qui ils sont.
 */
router.get("/fuzzy-matches/unmatched", requireRole("admin_spelc", "admin_general"), (req, res) => {
  const spelc = req.query.spelc as string;
  if (!spelc) {
    res.status(400).json({ error: "Paramètre spelc requis." });
    return;
  }
  const academies = spelcAcademies(spelc);
  // Même garde-fou que /fuzzy-matches/refresh ci-dessus.
  if (academies.length === 0) {
    res.status(400).json({
      error: `Spelc "${spelc}" introuvable dans le référentiel académie (onglet Référentiels) — impossible de lister les adhérents non retrouvés.`,
    });
    return;
  }
  if (!canAccessSpelc(req.user!, academies, spelc)) {
    res.status(403).json({ error: "Accès non autorisé à ce Spelc." });
    return;
  }
  res.json({ adherents: listUnmatchedAdherents(spelc) });
});

/** Liste complète des électeurs des scrutins courants de ce Spelc, triée
 * alphabétiquement — peuple la liste déroulante de rapprochement manuel. */
router.get("/electeurs", requireRole("admin_spelc", "admin_general"), (req, res) => {
  const spelc = req.query.spelc as string;
  if (!spelc) {
    res.status(400).json({ error: "Paramètre spelc requis." });
    return;
  }
  if (!canAccessSpelc(req.user!, spelcAcademies(spelc), spelc)) {
    res.status(403).json({ error: "Accès non autorisé à ce Spelc." });
    return;
  }
  res.json({ electeurs: listCurrentElecteurs(spelc) });
});

/**
 * Rapprochement manuel explicite d'un adhérent avec un électeur choisi dans
 * la liste complète (UnmatchedAdherentsPanel) — toujours enregistré
 * "valide" directement, voir manuallyMatchAdherent().
 */
router.post("/fuzzy-matches/manual", requireRole("admin_spelc", "admin_general"), (req, res) => {
  const { adherentId, candidateNom, candidatePrenom } = req.body ?? {};
  if (!Number.isInteger(adherentId) || !candidateNom || !candidatePrenom) {
    res.status(400).json({ error: "adherentId, candidateNom et candidatePrenom requis." });
    return;
  }
  const spelc = adherentSpelc(adherentId);
  if (!spelc) {
    res.status(404).json({ error: "Adhérent introuvable." });
    return;
  }
  if (!canAccessSpelc(req.user!, spelcAcademies(spelc), spelc)) {
    res.status(403).json({ error: "Accès non autorisé à ce Spelc." });
    return;
  }
  manuallyMatchAdherent(adherentId, String(candidateNom), String(candidatePrenom), req.user!.id);
  res.json({ ok: true });
});

router.put("/fuzzy-matches/:id", requireRole("admin_spelc", "admin_general"), (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body ?? {};
  if (status !== "valide" && status !== "rejete") {
    res.status(400).json({ error: "Statut invalide (attendu : valide ou rejete)." });
    return;
  }
  const spelc = fuzzyMatchSpelc(id);
  if (!spelc) {
    res.status(404).json({ error: "Suggestion introuvable." });
    return;
  }
  if (!canAccessSpelc(req.user!, spelcAcademies(spelc), spelc)) {
    res.status(403).json({ error: "Accès non autorisé à ce Spelc." });
    return;
  }
  const ok = reviewFuzzyMatch(id, status, req.user!.id);
  if (!ok) {
    res.status(404).json({ error: "Suggestion introuvable." });
    return;
  }
  res.json({ ok: true });
});

export default router;
