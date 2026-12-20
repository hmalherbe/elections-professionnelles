import { Router } from "express";
import multer from "multer";
import path from "node:path";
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
  getAccessibleAttachment,
  type AttachmentInput,
} from "../services/messages.js";
import { saveMessageAttachment, MESSAGE_ATTACHMENTS_DIR } from "../lib/messageAttachmentStorage.js";
import { fixUploadFilename } from "../lib/filename.js";

const router = Router();
router.use(requireAuth);

// 10 Mo/fichier, 5 fichiers max par message — plus restrictif que le Centre
// de dépôt de documents (25 Mo) : une pièce jointe de message part aussi en
// pièce jointe des notifications e-mail (voir notifyRecipients), pas besoin
// d'autoriser des fichiers aussi volumineux ici.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

function saveAttachments(files: Express.Multer.File[] | undefined): AttachmentInput[] {
  return (files ?? []).map((f) => {
    const originalName = fixUploadFilename(f.originalname);
    return {
      filename: saveMessageAttachment(f.buffer, originalName),
      originalName,
      mimeType: f.mimetype || null,
      sizeBytes: f.size,
    };
  });
}

/** Les champs qui ne sont plus de simples chaînes dès que la requête passe en
 * multipart/form-data (nécessaire pour envoyer des fichiers) : le client les
 * sérialise en JSON, à reconstruire ici. */
function parseJsonArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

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

/** Téléchargement d'une pièce jointe — accès vérifié contre le fil complet
 * (racine ou réponse) qui la porte, pas seulement le message qui la liste. */
router.get("/attachments/:id/download", (req, res) => {
  const attachment = getAccessibleAttachment(Number(req.params.id), req.user!.id);
  if (!attachment) {
    res.status(404).json({ error: "Pièce jointe introuvable ou non accessible." });
    return;
  }
  res.download(path.join(MESSAGE_ATTACHMENTS_DIR, attachment.filename), attachment.originalName);
});

router.get("/:id", (req, res) => {
  const thread = getThread(Number(req.params.id), req.user!.id);
  if (!thread) {
    res.status(404).json({ error: "Message introuvable ou non accessible." });
    return;
  }
  res.json(thread);
});

router.post("/:id/reply", upload.array("files", 5), async (req, res) => {
  const { body } = req.body ?? {};
  if (typeof body !== "string" || !body.trim()) {
    res.status(400).json({ error: "Le message est requis." });
    return;
  }
  const replyId = await replyToMessage({
    rootMessageId: Number(req.params.id),
    senderId: req.user!.id,
    body: body.trim(),
    attachments: saveAttachments(req.files as Express.Multer.File[] | undefined),
  });
  if (replyId === null) {
    res.status(404).json({ error: "Fil introuvable ou non accessible." });
    return;
  }
  res.status(201).json({ id: replyId });
});

router.post("/", upload.array("files", 5), async (req, res) => {
  const user = req.user!;
  const raw = req.body ?? {};
  const { subject, body, categoryId } = raw;
  // multipart/form-data (nécessaire pour les pièces jointes) ne transporte
  // que des chaînes : les champs qui sont des tableaux/booléens côté client
  // arrivent ici en JSON sérialisé, à reconstruire (voir parseJsonArray).
  const roles = parseJsonArray(raw.roles);
  const academies = parseJsonArray(raw.academies);
  const allAcademies = raw.allAcademies === "true" || raw.allAcademies === true;
  const spelcs = parseJsonArray(raw.spelcs);
  const allSpelcs = raw.allSpelcs === "true" || raw.allSpelcs === true;
  const recipientIds = parseJsonArray(raw.recipientIds);
  if (typeof body !== "string" || !body.trim()) {
    res.status(400).json({ error: "Le message est requis." });
    return;
  }

  let ids: number[] = [];
  if (user.role === "admin_general") {
    const requestedRoles = roles as Role[];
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
    attachments: saveAttachments(req.files as Express.Multer.File[] | undefined),
  });
  res.status(201).json({ id: messageId });
});

export default router;
