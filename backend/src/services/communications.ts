import { db } from "../db/index.js";
import { sendBrevoEmails, getBrevoApiKey } from "./brevo.js";
import { sendSms, checkSmsProviderReady } from "./smsProvider.js";
import { normalizeFrenchMobile } from "../lib/phone.js";

/**
 * Communications de l'admin général vers les gestionnaires académiques/
 * Spelc (onglet "Communication") — un message texte diffusé à un ensemble
 * d'académies et/ou de Spelcs choisi par l'admin général, avec notification
 * mail (toujours) et SMS (si le compte du destinataire a un mobile
 * renseigné) au moment du dépôt. Les comptes concernés le retrouvent ensuite
 * dans leur propre onglet "Communication" (historique, voir
 * listCommunicationsForUser).
 */

export interface CommunicationTargets {
  academies: string[];
  spelcs: string[];
}

export interface CommunicationSummary {
  id: number;
  message: string;
  createdAt: string;
  createdByEmail: string | null;
  academies: string[];
  spelcs: string[];
  mailSent: number;
  mailErrors: number;
  smsSent: number;
  smsErrors: number;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

interface RecipientUser {
  id: number;
  email: string;
  mobile: string | null;
}

/** Comptes admin académique/Spelc concernés par ces académies/Spelcs — un
 * compte peut apparaître une seule fois même s'il est visé par plusieurs
 * critères (ex. admin académique dont l'académie est ciblée directement). */
function findRecipientUsers(targets: CommunicationTargets): RecipientUser[] {
  const byId = new Map<number, RecipientUser>();
  if (targets.academies.length > 0) {
    const placeholders = targets.academies.map(() => "?").join(",");
    const rows = db
      .prepare(`SELECT id, email, mobile FROM users WHERE role = 'admin_academique' AND academie IN (${placeholders})`)
      .all(...targets.academies) as RecipientUser[];
    for (const r of rows) byId.set(r.id, r);
  }
  if (targets.spelcs.length > 0) {
    const placeholders = targets.spelcs.map(() => "?").join(",");
    const rows = db
      .prepare(`SELECT id, email, mobile FROM users WHERE role = 'admin_spelc' AND spelc IN (${placeholders})`)
      .all(...targets.spelcs) as RecipientUser[];
    for (const r of rows) byId.set(r.id, r);
  }
  return [...byId.values()];
}

/**
 * Crée la communication, l'enregistre (visible ensuite par les comptes
 * ciblés) puis notifie par mail (toujours tenté) et SMS (si le compte a un
 * mobile et que le prestataire SMS est configuré) — en une seule fois, un
 * appel groupé par canal plutôt qu'un envoi par destinataire.
 */
export async function createAndSendCommunication(params: {
  message: string;
  targets: CommunicationTargets;
  createdBy: number;
}): Promise<CommunicationSummary> {
  const { message, targets, createdBy } = params;

  const communicationId = db
    .prepare("INSERT INTO communications (message, created_by) VALUES (?, ?)")
    .run(message, createdBy).lastInsertRowid as number;

  const insertTarget = db.prepare(
    "INSERT INTO communication_targets (communication_id, target_type, target_value) VALUES (?, ?, ?)"
  );
  const tx = db.transaction(() => {
    for (const academie of targets.academies) insertTarget.run(communicationId, "academie", academie);
    for (const spelc of targets.spelcs) insertTarget.run(communicationId, "spelc", spelc);
  });
  tx();

  const recipients = findRecipientUsers(targets);

  let mailSent = 0;
  let mailErrors = 0;
  const apiKey = getBrevoApiKey();
  const emailRecipients = recipients.filter((r) => r.email);
  if (apiKey && emailRecipients.length > 0) {
    const result = await sendBrevoEmails({
      apiKey,
      to: emailRecipients.map((r) => ({ email: r.email })),
      subject: "Nouvelle communication — Élections professionnelles",
      htmlContent: `<p>${escapeHtml(message).replace(/\n/g, "<br>")}</p>`,
      tag: "communication-admin",
    });
    mailSent = result.sent;
    mailErrors = result.errors;
  } else {
    mailErrors = emailRecipients.length;
  }

  let smsSent = 0;
  let smsErrors = 0;
  const mobiles = recipients.filter((r) => r.mobile?.trim()).map((r) => normalizeFrenchMobile(r.mobile!.trim()));
  if (mobiles.length > 0) {
    const readyError = checkSmsProviderReady();
    if (!readyError) {
      const result = await sendSms({ recipients: mobiles, content: message, tag: "communication-admin" });
      smsSent = result.sent;
      smsErrors = result.errors;
    } else {
      smsErrors = mobiles.length;
    }
  }

  db.prepare("UPDATE communications SET mail_sent = ?, mail_errors = ?, sms_sent = ?, sms_errors = ? WHERE id = ?").run(
    mailSent,
    mailErrors,
    smsSent,
    smsErrors,
    communicationId
  );

  return {
    id: communicationId,
    message,
    createdAt: new Date().toISOString(),
    createdByEmail: null,
    academies: targets.academies,
    spelcs: targets.spelcs,
    mailSent,
    mailErrors,
    smsSent,
    smsErrors,
  };
}

interface CommunicationRow {
  id: number;
  message: string;
  created_at: string;
  created_by_email: string | null;
  mail_sent: number;
  mail_errors: number;
  sms_sent: number;
  sms_errors: number;
}

function toSummaries(rows: CommunicationRow[]): CommunicationSummary[] {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => "?").join(",");
  const targetRows = db
    .prepare(`SELECT communication_id, target_type, target_value FROM communication_targets WHERE communication_id IN (${placeholders})`)
    .all(...ids) as { communication_id: number; target_type: "academie" | "spelc"; target_value: string }[];
  const targetsById = new Map<number, CommunicationTargets>();
  for (const t of targetRows) {
    const entry = targetsById.get(t.communication_id) ?? { academies: [], spelcs: [] };
    if (t.target_type === "academie") entry.academies.push(t.target_value);
    else entry.spelcs.push(t.target_value);
    targetsById.set(t.communication_id, entry);
  }
  return rows.map((r) => ({
    id: r.id,
    message: r.message,
    createdAt: r.created_at,
    createdByEmail: r.created_by_email,
    academies: targetsById.get(r.id)?.academies ?? [],
    spelcs: targetsById.get(r.id)?.spelcs ?? [],
    mailSent: r.mail_sent,
    mailErrors: r.mail_errors,
    smsSent: r.sms_sent,
    smsErrors: r.sms_errors,
  }));
}

/** Historique complet, pour l'admin général (onglet "Communication"). */
export function listAllCommunications(): CommunicationSummary[] {
  const rows = db
    .prepare(
      `SELECT c.id, c.message, c.created_at, u.email AS created_by_email,
              c.mail_sent, c.mail_errors, c.sms_sent, c.sms_errors
       FROM communications c LEFT JOIN users u ON u.id = c.created_by
       ORDER BY c.id DESC`
    )
    .all() as CommunicationRow[];
  return toSummaries(rows);
}

/** Communications visibles par un compte admin académique (son académie) ou
 * admin Spelc (son Spelc) — plus récentes en premier. */
export function listCommunicationsForUser(user: { role: string; academie: string | null; spelc: string | null }): CommunicationSummary[] {
  let ids: number[];
  if (user.role === "admin_academique" && user.academie) {
    ids = (
      db
        .prepare("SELECT DISTINCT communication_id AS id FROM communication_targets WHERE target_type = 'academie' AND target_value = ?")
        .all(user.academie) as { id: number }[]
    ).map((r) => r.id);
  } else if (user.role === "admin_spelc" && user.spelc) {
    ids = (
      db
        .prepare("SELECT DISTINCT communication_id AS id FROM communication_targets WHERE target_type = 'spelc' AND target_value = ?")
        .all(user.spelc) as { id: number }[]
    ).map((r) => r.id);
  } else {
    return [];
  }
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => "?").join(",");
  const rows = db
    .prepare(
      `SELECT c.id, c.message, c.created_at, u.email AS created_by_email,
              c.mail_sent, c.mail_errors, c.sms_sent, c.sms_errors
       FROM communications c LEFT JOIN users u ON u.id = c.created_by
       WHERE c.id IN (${placeholders}) ORDER BY c.id DESC`
    )
    .all(...ids) as CommunicationRow[];
  return toSummaries(rows);
}
