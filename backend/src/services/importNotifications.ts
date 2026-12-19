import { db } from "../db/index.js";
import { spelcAcademies } from "./reference.js";
import { notifyRecipients } from "./messages.js";

/**
 * Résout QUI doit être prévenu d'un import mis à jour — logique pure (une
 * seule requête en lecture), séparée de l'envoi (notifyImportUpdate
 * ci-dessous) pour rester testable directement sans dépendre de Brevo/SMS
 * (voir scripts/testCategoriesAndNotifications.ts).
 *
 * - Import national (CCMMEP) : concerne tous les Spelcs, donc tous les
 *   admins Spelc connus.
 * - Import académique (CCMI/CCMA local) : ne concerne que les Spelcs
 *   rattachés à CETTE académie (spelcAcademies(), qui gère déjà le cas d'un
 *   Spelc à cheval sur plusieurs académies — ex. "Centre-Poitou-Charente").
 */
export function resolveImportNotificationRecipients(params: {
  scope: "national" | "academique";
  academie: string | null;
  degres: ("1D" | "2D")[];
}): { recipientIds: number[]; label: string } {
  const spelcAdmins = db
    .prepare("SELECT id, spelc FROM users WHERE role = 'admin_spelc' AND spelc IS NOT NULL")
    .all() as { id: number; spelc: string }[];

  if (params.scope === "national") {
    return { recipientIds: spelcAdmins.map((u) => u.id), label: "le scrutin national CCMMEP" };
  }
  const recipientIds = spelcAdmins.filter((u) => spelcAcademies(u.spelc).includes(params.academie!)).map((u) => u.id);
  const degresLabel = params.degres.map((d) => (d === "1D" ? "CCMI (1er degré)" : "CCMA (2nd degré)")).join(" et ");
  return { recipientIds, label: `le scrutin local ${degresLabel} de l'académie de ${params.academie}` };
}

/**
 * Alerte email/SMS (selon le canal choisi par chaque compte, voir
 * users.notification_channel) envoyée aux admins Spelc concernés dès qu'un
 * import d'émargements a été mis à jour — demande du 2026-12-19, pour leur
 * éviter d'avoir à revenir vérifier l'outil manuellement chaque jour.
 *
 * Volontairement fire-and-forget côté appelant (jamais attendue de façon
 * bloquante par la réponse HTTP de l'import, voir routes/imports.ts) : un
 * échec d'envoi (Brevo indisponible, SMS non configuré...) ne doit jamais
 * faire échouer l'import lui-même, qui a, lui, réellement réussi.
 */
export async function notifyImportUpdate(params: {
  scope: "national" | "academique";
  academie: string | null;
  degres: ("1D" | "2D")[];
  rowCount: number;
  votants: number;
}): Promise<void> {
  const { recipientIds, label } = resolveImportNotificationRecipients(params);
  if (recipientIds.length === 0) return;

  const subject = "Nouvel import disponible — élections professionnelles";
  const body =
    `Un nouvel import vient d'être chargé pour ${label} ` +
    `(${params.rowCount.toLocaleString("fr-FR")} électeur(s), ${params.votants.toLocaleString("fr-FR")} votant(s)). ` +
    "Connectez-vous à l'outil pour consulter les dernières données de participation et vos adhérents à relancer.";

  await notifyRecipients({ subject, body, recipientIds });
}
