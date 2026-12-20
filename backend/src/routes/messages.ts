import { Router } from "express";
import { db } from "../db/index.js";
import { requireAuth, requireRole, MESSAGERIE_ROLES, NATIONAL_MESSAGERIE_ROLES, type Role } from "../middleware/auth.js";
import {
  createMessage,
  replyToMessage,
  listInbox,
  getThread,
  resolveRecipientIds,
  listCategories,
  createCategory,
  renameCategory,
  deleteCategory,
} from "../services/messages.js";

const router = Router();
router.use(requireAuth);

router.get("/categories", (_req, res) => {
  res.json({ categories: listCategories() });
});

router.post("/categories", requireRole("admin_general"), (req, res) => {
  const { name } = req.body ?? {};
  if (typeof name !== "string" || !name.trim()) {
    res.status(400).json({ error: "Nom de catégorie requis." });
    return;
  }
  try {
    res.status(201).json(createCategory(name.trim()));
  } catch {
    res.status(409).json({ error: "Une catégorie porte déjà ce nom." });
  }
});

router.put("/categories/:id", requireRole("admin_general"), (req, res) => {
  const { name } = req.body ?? {};
  if (typeof name !== "string" || !name.trim()) {
    res.status(400).json({ error: "Nom de catégorie requis." });
    return;
  }
  if (!renameCategory(Number(req.params.id), name.trim())) {
    res.status(404).json({ error: "Catégorie introuvable." });
    return;
  }
  res.json({ ok: true });
});

router.delete("/categories/:id", requireRole("admin_general"), (req, res) => {
  deleteCategory(Number(req.params.id));
  res.json({ ok: true });
});

interface CandidateUser {
  id: number;
  email: string;
  nom: string | null;
  prenom: string | null;
  role: Role;
}

const CANDIDATE_FIELDS = "id, email, nom, prenom, role";

/** Options de composition selon le rôle du compte connecté — voir
 * services/messages.ts pour le raisonnement complet sur qui peut écrire à
 * qui. Un rôle "académie"/"régional" a besoin d'académies/Spelcs et de la
 * liste des rôles disponibles (diffusion) ; un rôle local ou de terrain a
 * besoin d'une liste de destinataires précis déjà résolue côté serveur
 * (jamais un périmètre à faire confirmer par le client). */
router.get("/compose-options", (req, res) => {
  const user = req.user!;
  if (user.role === "admin_general") {
    const academies = (
      db
        .prepare(`SELECT DISTINCT academie FROM ref_academie_scrutins UNION SELECT DISTINCT academie FROM ref_departements ORDER BY academie`)
        .all() as { academie: string }[]
    ).map((r) => r.academie);
    const spelcs = (db.prepare("SELECT spelc FROM ref_spelc ORDER BY spelc").all() as { spelc: string }[]).map((r) => r.spelc);
    res.json({
      mode: "broadcast",
      roles: ["admin_academique", "admin_spelc", ...MESSAGERIE_ROLES] as Role[],
      academies,
      spelcs,
    });
    return;
  }
  if (user.role === "admin_academique" && user.academie) {
    const scopedRoles = MESSAGERIE_ROLES.filter((r) => !NATIONAL_MESSAGERIE_ROLES.includes(r));
    const candidates = db
      .prepare(
        `SELECT ${CANDIDATE_FIELDS} FROM users
         WHERE (role IN (${scopedRoles.map(() => "?").join(",")}) AND academie = ?)
         OR role IN (${NATIONAL_MESSAGERIE_ROLES.map(() => "?").join(",")})`
      )
      .all(...scopedRoles, user.academie, ...NATIONAL_MESSAGERIE_ROLES) as CandidateUser[];
    res.json({ mode: "candidates", candidates });
    return;
  }
  if (user.role === "admin_spelc" && user.spelc) {
    // "animateur", "référent élections" et "PSA" sont rattachés au Spelc
    // (demande du 2026-12-20 : élargi aux deux derniers, jusqu'ici réservés
    // à la vue académique bien que leur compte puisse être créé avec un
    // Spelc) ; les rôles nationaux (directeur de campagne) sont toujours
    // candidats, quel que soit le Spelc.
    const candidates = db
      .prepare(
        `SELECT ${CANDIDATE_FIELDS} FROM users
         WHERE (role IN ('animateur','referent_elections','psa') AND spelc = ?)
         OR role IN (${NATIONAL_MESSAGERIE_ROLES.map(() => "?").join(",")})`
      )
      .all(user.spelc, ...NATIONAL_MESSAGERIE_ROLES) as CandidateUser[];
    res.json({ mode: "candidates", candidates });
    return;
  }
  // Rôle de terrain national (ex. directeur de campagne) : couvre toutes les
  // académies et tous les Spelcs, donc peut écrire à l'admin général et à
  // TOUS les admins académique/Spelc, sans restriction de périmètre.
  if (NATIONAL_MESSAGERIE_ROLES.includes(user.role)) {
    const candidates = db
      .prepare(`SELECT ${CANDIDATE_FIELDS} FROM users WHERE role IN ('admin_general','admin_academique','admin_spelc')`)
      .all() as CandidateUser[];
    res.json({ mode: "candidates", candidates });
    return;
  }
  if (MESSAGERIE_ROLES.includes(user.role)) {
    const scopeClause = user.academie ? "academie = ?" : "spelc = ?";
    const scopeValue = user.academie ?? user.spelc;
    const candidates = scopeValue
      ? (db
          .prepare(
            `SELECT ${CANDIDATE_FIELDS} FROM users
             WHERE role = 'admin_general'
             OR (role IN ('admin_academique','admin_spelc') AND ${scopeClause})`
          )
          .all(scopeValue) as CandidateUser[])
      : [];
    res.json({ mode: "candidates", candidates });
    return;
  }
  res.json({ mode: "candidates", candidates: [] });
});

router.get("/", (req, res) => {
  const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
  res.json({ messages: listInbox(req.user!.id, categoryId) });
});

router.get("/:id", (req, res) => {
  const thread = getThread(Number(req.params.id), req.user!.id);
  if (!thread) {
    res.status(404).json({ error: "Message introuvable ou non accessible." });
    return;
  }
  res.json(thread);
});

router.post("/:id/reply", async (req, res) => {
  const { body } = req.body ?? {};
  if (typeof body !== "string" || !body.trim()) {
    res.status(400).json({ error: "Le message est requis." });
    return;
  }
  const replyId = await replyToMessage({ rootMessageId: Number(req.params.id), senderId: req.user!.id, body: body.trim() });
  if (replyId === null) {
    res.status(404).json({ error: "Fil introuvable ou non accessible." });
    return;
  }
  res.status(201).json({ id: replyId });
});

router.post("/", async (req, res) => {
  const user = req.user!;
  const { subject, body, categoryId, roles, academies, allAcademies, spelcs, allSpelcs, recipientIds } = req.body ?? {};
  if (typeof body !== "string" || !body.trim()) {
    res.status(400).json({ error: "Le message est requis." });
    return;
  }

  let ids: number[] = [];
  if (user.role === "admin_general") {
    const requestedRoles: Role[] = Array.isArray(roles) ? roles : [];
    const allowedRoles: Role[] = ["admin_academique", "admin_spelc", ...MESSAGERIE_ROLES];
    if (requestedRoles.some((r) => !allowedRoles.includes(r))) {
      res.status(400).json({ error: "Rôle de destinataire invalide." });
      return;
    }
    const targetAcademies = allAcademies
      ? ((db
          .prepare(`SELECT DISTINCT academie FROM ref_academie_scrutins UNION SELECT DISTINCT academie FROM ref_departements`)
          .all() as { academie: string }[]).map((r) => r.academie))
      : Array.isArray(academies)
        ? academies.map(String)
        : [];
    const targetSpelcs = allSpelcs
      ? ((db.prepare("SELECT spelc FROM ref_spelc").all() as { spelc: string }[]).map((r) => r.spelc))
      : Array.isArray(spelcs)
        ? spelcs.map(String)
        : [];
    // Un rôle national (ex. directeur de campagne) se cible sans académie ni
    // Spelc : seuls les autres rôles sélectionnés, le cas échéant, en ont
    // besoin (voir resolveRecipientIds).
    const hasNationalRole = requestedRoles.some((r) => NATIONAL_MESSAGERIE_ROLES.includes(r));
    if (requestedRoles.length === 0 || (!hasNationalRole && targetAcademies.length === 0 && targetSpelcs.length === 0)) {
      res.status(400).json({ error: "Sélectionnez au moins un rôle et une académie ou un Spelc." });
      return;
    }
    ids = resolveRecipientIds({ roles: requestedRoles, academies: targetAcademies, spelcs: targetSpelcs, userIds: [] });
    if (ids.length === 0) {
      res.status(400).json({ error: "Ce ciblage ne correspond à aucun compte existant — vérifiez les rôles et académies/Spelcs sélectionnés." });
      return;
    }
  } else {
    // Tous les autres rôles choisissent des destinataires précis, déjà
    // proposés par /compose-options (candidats resserrés à leur propre
    // périmètre côté serveur) — on revérifie ici qu'ils appartiennent bien
    // à l'ensemble autorisé pour ce compte, plutôt que de faire confiance
    // aux ids envoyés par le client.
    const requestedIds = Array.isArray(recipientIds) ? recipientIds.map(Number) : [];
    if (requestedIds.length === 0) {
      res.status(400).json({ error: "Sélectionnez au moins un destinataire." });
      return;
    }
    let allowedIds: Set<number>;
    if (user.role === "admin_academique" && user.academie) {
      const scopedRoles = MESSAGERIE_ROLES.filter((r) => !NATIONAL_MESSAGERIE_ROLES.includes(r));
      allowedIds = new Set(
        (
          db
            .prepare(
              `SELECT id FROM users
               WHERE (role IN (${scopedRoles.map(() => "?").join(",")}) AND academie = ?)
               OR role IN (${NATIONAL_MESSAGERIE_ROLES.map(() => "?").join(",")})`
            )
            .all(...scopedRoles, user.academie, ...NATIONAL_MESSAGERIE_ROLES) as { id: number }[]
        ).map((r) => r.id)
      );
    } else if (user.role === "admin_spelc" && user.spelc) {
      allowedIds = new Set(
        (
          db
            .prepare(
              `SELECT id FROM users
               WHERE (role IN ('animateur','referent_elections','psa') AND spelc = ?)
               OR role IN (${NATIONAL_MESSAGERIE_ROLES.map(() => "?").join(",")})`
            )
            .all(user.spelc, ...NATIONAL_MESSAGERIE_ROLES) as { id: number }[]
        ).map((r) => r.id)
      );
    } else if (NATIONAL_MESSAGERIE_ROLES.includes(user.role)) {
      // Rôle de terrain national : destinataires possibles = admin général +
      // TOUS les admins académique/Spelc, sans restriction de périmètre.
      allowedIds = new Set(
        (db.prepare(`SELECT id FROM users WHERE role IN ('admin_general','admin_academique','admin_spelc')`).all() as { id: number }[]).map(
          (r) => r.id
        )
      );
    } else if (MESSAGERIE_ROLES.includes(user.role) && (user.academie || user.spelc)) {
      const scopeClause = user.academie ? "academie = ?" : "spelc = ?";
      allowedIds = new Set(
        (
          db
            .prepare(
              `SELECT id FROM users WHERE role = 'admin_general' OR (role IN ('admin_academique','admin_spelc') AND ${scopeClause})`
            )
            .all(user.academie ?? user.spelc) as { id: number }[]
        ).map((r) => r.id)
      );
    } else {
      allowedIds = new Set();
    }
    ids = requestedIds.filter((id) => allowedIds.has(id));
    if (ids.length === 0) {
      res.status(403).json({ error: "Destinataire(s) non autorisé(s) pour ce compte." });
      return;
    }
  }

  const messageId = await createMessage({
    senderId: user.id,
    subject: typeof subject === "string" ? subject.trim() : "",
    body: body.trim(),
    categoryId: categoryId ? Number(categoryId) : null,
    recipientIds: ids,
  });
  res.status(201).json({ id: messageId });
});

export default router;
