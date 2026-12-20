import { db } from "../db/index.js";
import { NATIONAL_MESSAGERIE_ROLES, type Role } from "../middleware/auth.js";
import { sendBrevoEmails, getBrevoApiKey } from "./brevo.js";
import { sendSms, checkSmsProviderReady } from "./smsProvider.js";
import { normalizeFrenchMobile } from "../lib/phone.js";

/**
 * Centre de messagerie — remplace l'ancien onglet "Communication" (diffusion
 * simple admin général -> académies/Spelc) par une messagerie bidirectionnelle
 * entre l'admin général ("Spelc fédéral"), les admins académique/Spelc, et
 * les rôles de terrain (animateur/référent élections/PSA/directeur de
 * campagne). Un "fil" = un message racine (parent_message_id NULL, porte le
 * sujet/la catégorie/les destinataires) + ses réponses (voir db/index.ts
 * pour le schéma complet et son raisonnement).
 */

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export interface RecipientSpec {
  /** Rôles ciblés (ex. ["admin_academique"], ou plusieurs rôles de terrain). */
  roles: Role[];
  /** Restreint les comptes de ces rôles à ces académies (OR avec spelcs). */
  academies: string[];
  /** Restreint les comptes de ces rôles à ces Spelcs (OR avec academies). */
  spelcs: string[];
  /** Destinataires choisis individuellement par id (ex. compose Spelc local
   * vers UN animateur/directeur de campagne précis) — toujours inclus, en
   * plus de ce que roles/academies/spelcs résolvent. */
  userIds: number[];
}

/** Résout un RecipientSpec en ids de comptes concrets — jamais une liste
 * fournie telle quelle par le client pour la partie roles/académies/Spelcs
 * (résolue ici contre la base), seuls userIds est pris tel quel (validé par
 * l'appelant selon son propre périmètre d'accès). */
export function resolveRecipientIds(spec: RecipientSpec): number[] {
  const ids = new Set<number>(spec.userIds);

  // Rôle national (ex. directeur de campagne, voir NATIONAL_MESSAGERIE_ROLES) :
  // n'étant rattaché à aucune académie/Spelc, le sélectionner cible TOUS ses
  // comptes d'un coup, même si aucune académie/Spelc n'est cochée.
  const nationalRoles = spec.roles.filter((r) => NATIONAL_MESSAGERIE_ROLES.includes(r));
  if (nationalRoles.length > 0) {
    const rows = db
      .prepare(`SELECT id FROM users WHERE role IN (${nationalRoles.map(() => "?").join(",")})`)
      .all(...nationalRoles) as { id: number }[];
    for (const r of rows) ids.add(r.id);
  }

  const scopedRoles = spec.roles.filter((r) => !NATIONAL_MESSAGERIE_ROLES.includes(r));
  if (scopedRoles.length > 0 && (spec.academies.length > 0 || spec.spelcs.length > 0)) {
    const roleConditions: string[] = [];
    const params: unknown[] = [];
    if (spec.academies.length > 0) {
      roleConditions.push(`academie IN (${spec.academies.map(() => "?").join(",")})`);
      params.push(...spec.academies);
    }
    if (spec.spelcs.length > 0) {
      roleConditions.push(`spelc IN (${spec.spelcs.map(() => "?").join(",")})`);
      params.push(...spec.spelcs);
    }
    const rows = db
      .prepare(
        `SELECT id FROM users WHERE role IN (${scopedRoles.map(() => "?").join(",")}) AND (${roleConditions.join(" OR ")})`
      )
      .all(...scopedRoles, ...params) as { id: number }[];
    for (const r of rows) ids.add(r.id);
  }
  return [...ids];
}

interface NotifiableUser {
  id: number;
  email: string;
  mobile: string | null;
  notification_channel: string;
}

/** Exporté pour réutilisation par d'autres déclencheurs de notification
 * email/SMS respectant le canal choisi par chaque utilisateur (voir
 * services/importNotifications.ts — alerte de mise à jour d'import). */
export async function notifyRecipients(params: { subject: string | null; body: string; recipientIds: number[] }): Promise<void> {
  if (params.recipientIds.length === 0) return;
  const placeholders = params.recipientIds.map(() => "?").join(",");
  const users = db
    .prepare(`SELECT id, email, mobile, notification_channel FROM users WHERE id IN (${placeholders})`)
    .all(...params.recipientIds) as NotifiableUser[];

  const subject = params.subject?.trim() || "Nouveau message — Centre de messagerie";

  const emailUsers = users.filter((u) => u.notification_channel !== "sms" && u.notification_channel !== "none" && u.email);
  const apiKey = getBrevoApiKey();
  if (apiKey && emailUsers.length > 0) {
    await sendBrevoEmails({
      apiKey,
      to: emailUsers.map((u) => ({ email: u.email })),
      subject,
      htmlContent: `<p>${escapeHtml(params.body).replace(/\n/g, "<br>")}</p>`,
      tag: "messagerie",
    });
  }

  const smsUsers = users.filter((u) => u.notification_channel === "sms" && u.mobile?.trim());
  if (smsUsers.length > 0 && !checkSmsProviderReady()) {
    await sendSms({
      recipients: smsUsers.map((u) => normalizeFrenchMobile(u.mobile!.trim())),
      content: params.body,
      tag: "messagerie",
    });
  }
}

export interface MessageSummary {
  id: number;
  subject: string | null;
  categoryId: number | null;
  categoryName: string | null;
  senderEmail: string | null;
  senderNom: string | null;
  senderPrenom: string | null;
  createdAt: string;
  lastActivityAt: string;
  replyCount: number;
  unread: boolean;
  preview: string;
  /** Nombre de pièces jointes dans tout le fil (racine + réponses) — juste
   * de quoi afficher un indicateur (trombone) dans la liste. */
  attachmentCount: number;
}

interface MessageSummaryRow {
  id: number;
  subject: string | null;
  body: string;
  category_id: number | null;
  category_name: string | null;
  sender_email: string | null;
  sender_nom: string | null;
  sender_prenom: string | null;
  created_at: string;
  read_at: string | null;
  last_reply_at: string | null;
  reply_count: number;
  attachment_count: number;
}

/** Boîte de réception d'un utilisateur : fils racine dont il est l'auteur ou
 * un destinataire, plus récente activité (dernière réponse, ou le message
 * lui-même) en premier. L'auteur a lui aussi une ligne message_user_links
 * (voir createMessage), marquée lue à la création puis remise à "non lu"
 * par une réponse d'un autre participant (voir replyToMessage) — c'est donc
 * directement mul.read_at qui porte l'état lu/non lu pour tout le monde,
 * auteur compris, sans traitement spécial. */
export function listInbox(userId: number, categoryId: number | null): MessageSummary[] {
  const rows = db
    .prepare(
      `SELECT m.id, m.subject, m.body, m.category_id,
              mc.name AS category_name,
              u.email AS sender_email, u.nom AS sender_nom, u.prenom AS sender_prenom,
              m.created_at, mul.read_at,
              (SELECT MAX(r.created_at) FROM messages r WHERE r.parent_message_id = m.id) AS last_reply_at,
              (SELECT COUNT(*) FROM messages r WHERE r.parent_message_id = m.id) AS reply_count,
              (SELECT COUNT(*) FROM message_attachments ma
                 WHERE ma.message_id = m.id OR ma.message_id IN (SELECT r.id FROM messages r WHERE r.parent_message_id = m.id)
              ) AS attachment_count
       FROM messages m
       LEFT JOIN message_user_links mul ON mul.message_id = m.id AND mul.user_id = ?
       LEFT JOIN message_categories mc ON mc.id = m.category_id
       LEFT JOIN users u ON u.id = m.sender_user_id
       WHERE m.parent_message_id IS NULL
         AND (m.sender_user_id = ? OR mul.user_id IS NOT NULL)
         AND (? IS NULL OR m.category_id = ?)
       ORDER BY COALESCE(last_reply_at, m.created_at) DESC`
    )
    .all(userId, userId, categoryId, categoryId) as MessageSummaryRow[];

  return rows.map((r) => ({
    id: r.id,
    subject: r.subject,
    categoryId: r.category_id,
    categoryName: r.category_name,
    senderEmail: r.sender_email,
    senderNom: r.sender_nom,
    senderPrenom: r.sender_prenom,
    createdAt: r.created_at,
    lastActivityAt: r.last_reply_at ?? r.created_at,
    replyCount: r.reply_count,
    unread: !r.read_at,
    preview: r.body.slice(0, 140),
    attachmentCount: r.attachment_count,
  }));
}

export interface MessageAttachment {
  id: number;
  originalName: string;
  mimeType: string | null;
  sizeBytes: number;
}

export interface MessageDetail {
  id: number;
  subject: string | null;
  body: string;
  categoryId: number | null;
  senderId: number | null;
  senderEmail: string | null;
  createdAt: string;
  attachments: MessageAttachment[];
}

interface MessageRow {
  id: number;
  subject: string | null;
  body: string;
  category_id: number | null;
  sender_user_id: number | null;
  created_at: string;
}

interface AttachmentRow {
  id: number;
  original_name: string;
  mime_type: string | null;
  size_bytes: number;
}

function attachmentsFor(messageId: number): MessageAttachment[] {
  return (
    db
      .prepare("SELECT id, original_name, mime_type, size_bytes FROM message_attachments WHERE message_id = ? ORDER BY id")
      .all(messageId) as AttachmentRow[]
  ).map((a) => ({ id: a.id, originalName: a.original_name, mimeType: a.mime_type, sizeBytes: a.size_bytes }));
}

function toDetail(row: MessageRow): MessageDetail {
  const sender = row.sender_user_id
    ? (db.prepare("SELECT email FROM users WHERE id = ?").get(row.sender_user_id) as { email: string } | undefined)
    : undefined;
  return {
    id: row.id,
    subject: row.subject,
    body: row.body,
    categoryId: row.category_id,
    senderId: row.sender_user_id,
    senderEmail: sender?.email ?? null,
    createdAt: row.created_at,
    attachments: attachmentsFor(row.id),
  };
}

/** Un utilisateur peut-il voir ce fil (en est l'auteur, ou un destinataire) ? */
function canAccessThread(rootMessageId: number, userId: number): boolean {
  const root = db.prepare("SELECT sender_user_id FROM messages WHERE id = ? AND parent_message_id IS NULL").get(rootMessageId) as
    | { sender_user_id: number | null }
    | undefined;
  if (!root) return false;
  if (root.sender_user_id === userId) return true;
  return Boolean(db.prepare("SELECT 1 FROM message_user_links WHERE message_id = ? AND user_id = ?").get(rootMessageId, userId));
}

/** Fil complet (message racine + réponses dans l'ordre), et marque le fil lu
 * pour cet utilisateur — null si le fil n'existe pas ou ne lui est pas
 * accessible. */
export function getThread(rootMessageId: number, userId: number): { root: MessageDetail; replies: MessageDetail[] } | null {
  if (!canAccessThread(rootMessageId, userId)) return null;
  const root = db.prepare("SELECT * FROM messages WHERE id = ?").get(rootMessageId) as MessageRow;
  const replies = db
    .prepare("SELECT * FROM messages WHERE parent_message_id = ? ORDER BY created_at ASC")
    .all(rootMessageId) as MessageRow[];
  db.prepare("UPDATE message_user_links SET read_at = datetime('now') WHERE message_id = ? AND user_id = ? AND read_at IS NULL").run(
    rootMessageId,
    userId
  );
  return { root: toDetail(root), replies: replies.map(toDetail) };
}

interface AccessibleAttachment {
  filename: string;
  originalName: string;
}

/** Pièce jointe à servir pour le téléchargement, uniquement si l'utilisateur
 * a accès au fil du message (racine ou réponse) qui la porte — null sinon,
 * y compris si la pièce jointe n'existe pas. */
export function getAccessibleAttachment(attachmentId: number, userId: number): AccessibleAttachment | null {
  const row = db
    .prepare(
      `SELECT ma.filename, ma.original_name, m.id AS message_id, m.parent_message_id
       FROM message_attachments ma
       JOIN messages m ON m.id = ma.message_id
       WHERE ma.id = ?`
    )
    .get(attachmentId) as { filename: string; original_name: string; message_id: number; parent_message_id: number | null } | undefined;
  if (!row) return null;
  const rootMessageId = row.parent_message_id ?? row.message_id;
  if (!canAccessThread(rootMessageId, userId)) return null;
  return { filename: row.filename, originalName: row.original_name };
}

/** Pièce jointe déjà écrite sur disque (voir
 * lib/messageAttachmentStorage.ts, appelé par la route AVANT ces fonctions —
 * ce service ne connaît que le résultat, jamais le buffer brut). */
export interface AttachmentInput {
  filename: string;
  originalName: string;
  mimeType: string | null;
  sizeBytes: number;
}

function insertAttachments(messageId: number, attachments: AttachmentInput[]): void {
  if (attachments.length === 0) return;
  const insert = db.prepare(
    "INSERT INTO message_attachments (message_id, filename, original_name, mime_type, size_bytes) VALUES (?, ?, ?, ?, ?)"
  );
  for (const a of attachments) insert.run(messageId, a.filename, a.originalName, a.mimeType, a.sizeBytes);
}

/** Crée un nouveau fil (message racine) et notifie ses destinataires. */
export async function createMessage(params: {
  senderId: number;
  subject: string;
  body: string;
  categoryId: number | null;
  recipientIds: number[];
  attachments?: AttachmentInput[];
}): Promise<number> {
  const recipientIds = params.recipientIds.filter((id) => id !== params.senderId);
  const messageId = db
    .prepare("INSERT INTO messages (category_id, parent_message_id, subject, body, sender_user_id) VALUES (?, NULL, ?, ?, ?)")
    .run(params.categoryId, params.subject, params.body, params.senderId).lastInsertRowid as number;

  const insertLink = db.prepare("INSERT OR IGNORE INTO message_user_links (message_id, user_id, read_at) VALUES (?, ?, NULL)");
  const tx = db.transaction(() => {
    for (const uid of recipientIds) insertLink.run(messageId, uid);
    // L'auteur a aussi sa propre ligne, déjà lue (il vient de l'écrire) —
    // c'est elle qui sera remise à NULL par une réponse d'un destinataire
    // (voir replyToMessage), pour que le fil lui réapparaisse "non lu".
    db.prepare("INSERT OR IGNORE INTO message_user_links (message_id, user_id, read_at) VALUES (?, ?, datetime('now'))").run(
      messageId,
      params.senderId
    );
    insertAttachments(messageId, params.attachments ?? []);
  });
  tx();

  await notifyRecipients({ subject: params.subject, body: params.body, recipientIds });
  return messageId;
}

/** Répond dans un fil existant — remet le fil "non lu" pour tous les autres
 * participants et notifie, comme pour un nouveau message. */
export async function replyToMessage(params: {
  rootMessageId: number;
  senderId: number;
  body: string;
  attachments?: AttachmentInput[];
}): Promise<number | null> {
  if (!canAccessThread(params.rootMessageId, params.senderId)) return null;

  const replyId = db
    .prepare("INSERT INTO messages (category_id, parent_message_id, subject, body, sender_user_id) VALUES (NULL, ?, NULL, ?, ?)")
    .run(params.rootMessageId, params.body, params.senderId).lastInsertRowid as number;
  insertAttachments(replyId, params.attachments ?? []);

  db.prepare("UPDATE message_user_links SET read_at = NULL WHERE message_id = ? AND user_id != ?").run(
    params.rootMessageId,
    params.senderId
  );
  db.prepare(
    "UPDATE message_user_links SET read_at = datetime('now') WHERE message_id = ? AND user_id = ?"
  ).run(params.rootMessageId, params.senderId);

  const root = db.prepare("SELECT sender_user_id, subject FROM messages WHERE id = ?").get(params.rootMessageId) as {
    sender_user_id: number | null;
    subject: string | null;
  };
  const participantIds = (
    db.prepare("SELECT user_id FROM message_user_links WHERE message_id = ?").all(params.rootMessageId) as { user_id: number }[]
  ).map((r) => r.user_id);
  if (root.sender_user_id) participantIds.push(root.sender_user_id);
  const recipientIds = [...new Set(participantIds)].filter((id) => id !== params.senderId);

  await notifyRecipients({ subject: root.subject, body: params.body, recipientIds });
  return replyId;
}

export interface MessageCategory {
  id: number;
  name: string;
}

export function listCategories(): MessageCategory[] {
  return db.prepare("SELECT id, name FROM message_categories ORDER BY name").all() as MessageCategory[];
}

export function createCategory(name: string): MessageCategory {
  const id = db.prepare("INSERT INTO message_categories (name) VALUES (?)").run(name).lastInsertRowid as number;
  return { id, name };
}

export function renameCategory(id: number, name: string): boolean {
  const info = db.prepare("UPDATE message_categories SET name = ? WHERE id = ?").run(name, id);
  return info.changes > 0;
}

export function deleteCategory(id: number): void {
  db.prepare("DELETE FROM message_categories WHERE id = ?").run(id);
}
