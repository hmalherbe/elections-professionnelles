import dayjs from "dayjs";
import { db } from "../db/index.js";
import { fetchEmailEvents, fetchSmsEvents, getBrevoApiKey, type BrevoEmailEvent, type BrevoSmsEvent } from "./brevo.js";
import { fetchSmsenvoiOrderStatus, toCanonicalDeliveryStatus } from "./smsenvoi.js";

export interface RelanceTrackingInput {
  ownerUserId: number;
  type: "mail" | "sms";
  /** Prestataire ayant réellement traité cet envoi ("Brevo" ou "SMSenvoi",
   * voir services/smsProvider.ts) — détermine comment sonder ensuite le
   * statut de livraison (voir refreshPendingRelanceTracking ci-dessous).
   * Toujours "Brevo" pour un mail (seul le SMS est basculable). */
  provider?: string;
  /** Nom du Spelc concerné, ou "PSA" pour une relance PSA. */
  scope: string;
  campagneTag: string;
  nom: string;
  prenom: string;
  contact: string;
  testMode: boolean;
  sendOk: boolean;
  messageId: string | null;
  /** Raison de l'échec d'envoi (voir services/brevo.ts), affichée à l'admin en survol du statut. */
  errorMessage?: string | null;
  /** Crédits Brevo réellement consommés par ce message (1 pour un mail ;
   * variable pour un SMS, voir lib/smsSegments.ts) — sert au plafond de
   * crédits SMS par Spelc (services/smsQuota.ts). Défaut 1. */
  credits?: number;
  /** Crédits ESTIMÉS avant envoi pour un SMS (même calcul que `credits`
   * quand Brevo ne renvoie pas creditsUsed, mais conservé même quand il le
   * renvoie) — permet de comparer estimation et réel par Spelc dans
   * l'admin général. Non pertinent pour un mail. */
  estimatedCredits?: number;
}

/** Journal par personne, distinct du journal NDJSON (lib/relanceLog.ts) qui reste
 * inchangé : celui-ci est fait pour être mis à jour au fil du temps (statut de
 * livraison final, clics), ce qu'un fichier NDJSON en ajout seul ne permet pas. */
export function insertRelanceTracking(entry: RelanceTrackingInput): void {
  db.prepare(
    `INSERT INTO relance_tracking
       (owner_user_id, type, provider, scope, campagne_tag, nom, prenom, contact, test_mode, send_ok, message_id, error_message, credits, estimated_credits)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    entry.ownerUserId,
    entry.type,
    entry.provider ?? "Brevo",
    entry.scope,
    entry.campagneTag,
    entry.nom,
    entry.prenom,
    entry.contact,
    entry.testMode ? 1 : 0,
    entry.sendOk ? 1 : 0,
    entry.messageId,
    entry.errorMessage ?? null,
    entry.credits ?? 1,
    entry.estimatedCredits ?? null
  );
}

/**
 * Un envoi réel (hors mode test) a-t-il déjà réussi pour ce destinataire,
 * cette campagne et ce Spelc ? Protège contre un double envoi de la même
 * relance (double-clic, requête relancée après un délai, deux onglets
 * ouverts en même temps) : le tag de campagne étant généré une fois par
 * jour et par Spelc (voir campagneTagAuto), une même personne ne reçoit
 * ainsi jamais deux fois la même relance le même jour.
 */
export function hasAlreadySent(scope: string, type: "mail" | "sms", campagneTag: string, contact: string): boolean {
  const row = db
    .prepare(
      `SELECT 1 FROM relance_tracking
       WHERE scope = ? AND type = ? AND campagne_tag = ? AND contact = ? AND test_mode = 0 AND send_ok = 1
       LIMIT 1`
    )
    .get(scope, type, campagneTag, contact);
  return Boolean(row);
}

export interface RelanceTrackingRow {
  id: number;
  created_at: string;
  owner_user_id: number;
  type: "mail" | "sms";
  provider: string;
  scope: string;
  campagne_tag: string;
  nom: string;
  prenom: string;
  contact: string;
  test_mode: number;
  send_ok: number;
  message_id: string | null;
  error_message: string | null;
  credits: number;
  estimated_credits: number | null;
  delivery_status: string | null;
  clicked: number;
  clicked_at: string | null;
  opened: number;
  opened_at: string | null;
  last_checked_at: string | null;
}

const EMAIL_FAILURE_STATUSES = new Set(["hardBounces", "blocked", "invalid", "spam"]);
// "softBounces" (échec temporaire réseau opérateur) compte comme un rejet au
// même titre que hardBounces/blocked pour l'affichage (carte "SMS rejetés",
// statut "échec" par personne) : le laisser hors de cet ensemble le rendait
// invisible à la fois en "SMS rejetés" et en "SMS délivrés" (ex. Gironde :
// 302/591 SMS en softBounces, jamais comptés nulle part). Contrairement à
// hardBounces/blocked/delivered, ce n'est volontairement PAS un statut
// final pour le sondage (voir SMS_POLLING_FINAL_STATUSES ci-dessous) : rien
// ne garantit que Brevo ne le fera jamais évoluer vers "delivered" après
// une nouvelle tentative opérateur.
const SMS_FAILURE_STATUSES = new Set(["hardBounces", "blocked", "softBounces"]);
/** Sous-ensemble de SMS_FAILURE_STATUSES qui arrête le sondage (pendingRows) :
 * volontairement sans "softBounces", gardé sondable indéfiniment (dans la
 * limite de POLL_WINDOW_DAYS) au cas où Brevo le ferait encore évoluer. */
const SMS_POLLING_FINAL_STATUSES = new Set(["hardBounces", "blocked"]);

export type StatusLabel = "ok" | "echec" | "en_attente";

/** Statut final affiché : le rejet Brevo (bounce/blocked/invalid) l'emporte
 * toujours sur l'acceptation initiale, qui ne garantissait qu'une prise en
 * charge par Brevo, pas une livraison réelle. */
export function computeStatusLabel(row: Pick<RelanceTrackingRow, "type" | "send_ok" | "delivery_status">): StatusLabel {
  if (!row.send_ok) return "echec";
  if (row.delivery_status) {
    const failureSet = row.type === "mail" ? EMAIL_FAILURE_STATUSES : SMS_FAILURE_STATUSES;
    if (failureSet.has(row.delivery_status)) return "echec";
  }
  return "ok";
}

function withStatus<T extends RelanceTrackingRow>(row: T): T & { statusLabel: StatusLabel } {
  return { ...row, statusLabel: computeStatusLabel(row) };
}

export function listRelanceTrackingByScope(scope: string, limit = 500): (RelanceTrackingRow & { statusLabel: StatusLabel })[] {
  const rows = db
    .prepare("SELECT * FROM relance_tracking WHERE scope = ? ORDER BY created_at DESC LIMIT ?")
    .all(scope, limit) as RelanceTrackingRow[];
  return rows.map(withStatus);
}

export function clearRelanceTrackingByScope(scope: string): number {
  return db.prepare("DELETE FROM relance_tracking WHERE scope = ?").run(scope).changes;
}

/**
 * Efface tout le suivi détaillé des relances, TOUS Spelc confondus (bouton
 * "Réinitialiser les relances" de l'admin général, zone de danger) —
 * contrairement à clearRelanceTrackingByScope, réservé à un seul Spelc.
 * Remet à zéro, par la même occasion, la protection anti-double-envoi
 * (hasAlreadySent) et le plafond de crédits SMS par Spelc (SUM(credits) sur
 * une table vide), sans toucher aux émargements/adhérents eux-mêmes.
 */
export function clearAllRelanceTracking(): number {
  return db.prepare("DELETE FROM relance_tracking").run().changes;
}

export function listAllRelanceTracking(limit = 500): (RelanceTrackingRow & { statusLabel: StatusLabel })[] {
  const rows = db.prepare("SELECT * FROM relance_tracking ORDER BY created_at DESC LIMIT ?").all(limit) as RelanceTrackingRow[];
  return rows.map(withStatus);
}

export interface MailSeriesPoint {
  date: string;
  total_envoye: number;
  erreurs_envoi: number;
  mails_lus: number;
  liens_clique: number;
}

/** Série quotidienne pour la courbe de suivi des mails, calculée à partir du
 * suivi par personne (relance_tracking) — seule source réellement alimentée
 * à chaque envoi, test ou campagne réelle confondus. */
export function getMailSeriesByScope(scope: string): MailSeriesPoint[] {
  return db
    .prepare(
      `SELECT date(created_at) AS date,
              SUM(send_ok) AS total_envoye,
              SUM(CASE WHEN send_ok = 0 THEN 1 ELSE 0 END) AS erreurs_envoi,
              SUM(opened) AS mails_lus,
              SUM(clicked) AS liens_clique
       FROM relance_tracking
       WHERE scope = ? AND type = 'mail'
       GROUP BY date(created_at)
       ORDER BY date(created_at)`
    )
    .all(scope) as MailSeriesPoint[];
}

export interface SmsSeriesPoint {
  date: string;
  sms_envoyes: number;
  erreurs_envoi: number;
  sms_delivres: number;
  sms_rejetes: number;
}

/** Série quotidienne pour la courbe de suivi des SMS, même principe que
 * getMailSeriesByScope. "Délivrés"/"Rejetés" ne sont connus qu'après le
 * sondage périodique de l'API Brevo (delivery_status), jamais à l'envoi. */
export function getSmsSeriesByScope(scope: string): SmsSeriesPoint[] {
  const rejectList = [...SMS_FAILURE_STATUSES].map(() => "?").join(",");
  return db
    .prepare(
      `SELECT date(created_at) AS date,
              SUM(send_ok) AS sms_envoyes,
              SUM(CASE WHEN send_ok = 0 THEN 1 ELSE 0 END) AS erreurs_envoi,
              SUM(CASE WHEN delivery_status = 'delivered' THEN 1 ELSE 0 END) AS sms_delivres,
              SUM(CASE WHEN delivery_status IN (${rejectList}) THEN 1 ELSE 0 END) AS sms_rejetes
       FROM relance_tracking
       WHERE scope = ? AND type = 'sms'
       GROUP BY date(created_at)
       ORDER BY date(created_at)`
    )
    .all(...SMS_FAILURE_STATUSES, scope) as SmsSeriesPoint[];
}

export interface RelanceDailyPoint {
  date: string;
  spelc: string;
  mailEnvoyes: number;
  smsEnvoyes: number;
  mailErreurs: number;
  smsErreurs: number;
}

/**
 * Nombre de relances envoyées avec succès par jour ET par Spelc (vue
 * nationale, admin général) — pour l'onglet "Statistiques relances"
 * (tableau hiérarchique jour/Spelc + graphiques, vue nationale agrégée ou
 * filtrée sur un Spelc construites côté frontend à partir de ce détail).
 * Relances réelles uniquement (test_mode = 0) : les envois de test faits
 * pendant la préparation d'une campagne ne sont pas des relances aux
 * adhérents et fausseraient sinon le nombre réel par jour.
 *
 * mailErreurs/smsErreurs : nombre de ces envois réussis (send_ok = 1) dont
 * le sondage Brevo a ensuite révélé un hard ou soft bounce — définition
 * volontairement littérale (hardBounces/softBounces uniquement), distincte
 * de EMAIL_FAILURE_STATUSES/SMS_FAILURE_STATUSES (qui incluent aussi
 * blocked/invalid/spam et servent au statut "échec" affiché par personne) ;
 * ces envois comptent donc à la fois dans *Envoyes et dans *Erreurs, pour
 * repérer les campagnes à fort taux de rebond sans attendre la dernière
 * page de l'historique détaillé.
 */
export function getRelanceDailyStatsAll(): RelanceDailyPoint[] {
  return db
    .prepare(
      `SELECT date(created_at) AS date, scope AS spelc,
              SUM(CASE WHEN type = 'mail' AND send_ok = 1 THEN 1 ELSE 0 END) AS mailEnvoyes,
              SUM(CASE WHEN type = 'sms' AND send_ok = 1 THEN 1 ELSE 0 END) AS smsEnvoyes,
              SUM(CASE WHEN type = 'mail' AND delivery_status IN ('hardBounces', 'softBounces') THEN 1 ELSE 0 END) AS mailErreurs,
              SUM(CASE WHEN type = 'sms' AND delivery_status IN ('hardBounces', 'softBounces') THEN 1 ELSE 0 END) AS smsErreurs
       FROM relance_tracking
       WHERE test_mode = 0
       GROUP BY date(created_at), scope
       ORDER BY date(created_at), scope`
    )
    .all() as RelanceDailyPoint[];
}

/** Les clics peuvent survenir n'importe quand après l'envoi ; au-delà de cette
 * fenêtre on arrête d'interroger Brevo pour ne pas accumuler des appels API
 * sans fin sur de très anciennes relances. */
const POLL_WINDOW_DAYS = 21;

function pendingRows(filter: { ownerUserId?: number; scope?: string } = {}): RelanceTrackingRow[] {
  const cutoff = dayjs().subtract(POLL_WINDOW_DAYS, "day").toISOString();
  const clauses = ["message_id IS NOT NULL", "created_at >= ?"];
  const params: unknown[] = [cutoff];
  if (filter.ownerUserId != null) {
    clauses.push("owner_user_id = ?");
    params.push(filter.ownerUserId);
  }
  if (filter.scope) {
    clauses.push("scope = ?");
    params.push(filter.scope);
  }
  const rows = db
    .prepare(`SELECT * FROM relance_tracking WHERE ${clauses.join(" AND ")}`)
    .all(...params) as RelanceTrackingRow[];
  // Ne resonde que ce qui peut encore évoluer : un mail non cliqué et pas en
  // échec définitif, ou un SMS dont le statut n'est pas encore stabilisé.
  return rows.filter((r) => {
    if (r.type === "mail") {
      if (r.clicked) return false;
      if (r.delivery_status && EMAIL_FAILURE_STATUSES.has(r.delivery_status)) return false;
      return true;
    }
    if (r.delivery_status && (SMS_POLLING_FINAL_STATUSES.has(r.delivery_status) || r.delivery_status === "delivered")) return false;
    return true;
  });
}

const EMAIL_STATUS_PRIORITY = ["hardBounces", "blocked", "invalid", "spam", "softBounces", "delivered", "opened", "sent", "requests", "deferred"];
const SMS_STATUS_PRIORITY = ["hardBounces", "blocked", "softBounces", "delivered", "sent"];

function pickStatus(events: { event?: string }[], priority: string[]): string | null {
  const present = new Set(events.map((e) => e.event).filter((e): e is string => Boolean(e)));
  return priority.find((s) => present.has(s)) ?? null;
}

function applyUpdate(rowId: number, status: string | null, clicked: boolean, opened = false): void {
  const now = new Date().toISOString();
  const sets = ["delivery_status = COALESCE(?, delivery_status)", "last_checked_at = ?"];
  const params: unknown[] = [status, now];
  if (clicked) {
    sets.push("clicked = 1", "clicked_at = COALESCE(clicked_at, ?)");
    params.push(now);
  }
  if (opened) {
    sets.push("opened = 1", "opened_at = COALESCE(opened_at, ?)");
    params.push(now);
  }
  db.prepare(`UPDATE relance_tracking SET ${sets.join(", ")} WHERE id = ?`).run(...params, rowId);
}

function touchLastChecked(rowId: number): void {
  db.prepare(`UPDATE relance_tracking SET last_checked_at = ? WHERE id = ?`).run(new Date().toISOString(), rowId);
}

/**
 * Interroge l'API Brevo pour les relances en attente et met à jour leur
 * statut de livraison / clic. Appelée à la fois par le sondage automatique
 * périodique (voir index.ts) et par le bouton de rafraîchissement manuel.
 *
 * Non testable en conditions réelles depuis cet environnement (accès réseau
 * à api.brevo.com bloqué en sandbox) : la logique de correspondance
 * (messageId pour les mails, reference/numéro pour les SMS) suit la
 * documentation Brevo mais mérite une vérification sur un vrai envoi.
 */
export async function refreshPendingRelanceTracking(
  filter: { ownerUserId?: number; scope?: string } = {}
): Promise<{ checked: number; updated: number }> {
  const rows = pendingRows(filter);
  if (!rows.length) return { checked: 0, updated: 0 };

  let updated = 0;

  // SMSenvoi (voir services/smsProvider.ts) : pas de notion de tag de
  // campagne côté API, le statut se sonde individuellement par order_id
  // (message_id de cette ligne) — contrairement à Brevo ci-dessous, groupé
  // par tag pour limiter le nombre d'appels.
  const smsenvoiRows = rows.filter((r) => r.type === "sms" && r.provider === "SMSenvoi");
  for (const row of smsenvoiRows) {
    if (!row.message_id) {
      touchLastChecked(row.id);
      continue;
    }
    const recipients = await fetchSmsenvoiOrderStatus(row.message_id);
    const match = recipients.find((r) => r.destination.replace(/[^0-9]/g, "").endsWith(row.contact.replace(/[^0-9]/g, "")));
    if (!match) {
      touchLastChecked(row.id);
      continue;
    }
    const status = toCanonicalDeliveryStatus(match.status);
    if (!status) {
      touchLastChecked(row.id);
      continue;
    }
    applyUpdate(row.id, status, false);
    updated++;
  }

  const brevoRows = rows.filter((r) => !(r.type === "sms" && r.provider === "SMSenvoi"));
  if (!brevoRows.length) return { checked: rows.length, updated };

  // Clé API Brevo unique pour tous les syndicats (voir services/brevo.ts) :
  // plus besoin de regrouper par owner_user_id pour retrouver la clé de
  // chacun, une seule suffit pour l'ensemble des lignes en attente.
  const apiKey = getBrevoApiKey();
  if (!apiKey) return { checked: rows.length, updated };

  const byTag = new Map<string, RelanceTrackingRow[]>();
  for (const r of brevoRows) {
    const key = `${r.type}::${r.campagne_tag}`;
    if (!byTag.has(key)) byTag.set(key, []);
    byTag.get(key)!.push(r);
  }

  const endDate = dayjs().format("YYYY-MM-DD");

  for (const tagRows of byTag.values()) {
    const { type, campagne_tag: tag } = tagRows[0];
    const oldest = tagRows.reduce((min, r) => (r.created_at < min ? r.created_at : min), tagRows[0].created_at);
    const startDate = dayjs(oldest).format("YYYY-MM-DD");

    if (type === "mail") {
      const events: BrevoEmailEvent[] = await fetchEmailEvents(apiKey, { tag, startDate, endDate, limit: 500 });
      for (const row of tagRows) {
        const matched = events.filter((e) => e.messageId && e.messageId === row.message_id);
        if (!matched.length) {
          touchLastChecked(row.id);
          continue;
        }
        const clicked = matched.some((e) => e.event === "clicks");
        const opened = matched.some((e) => e.event === "opened" || e.event === "uniqueOpened");
        const status = pickStatus(matched, EMAIL_STATUS_PRIORITY);
        applyUpdate(row.id, status, clicked, opened);
        updated++;
      }
    } else {
      // Chaque SMS publie plusieurs évènements (accepted/sent puis
      // delivered/softBounces/hardBounces/blocked) : pour un Spelc comme
      // Gironde (589 SMS réels un jour donné), 500 ne suffit pas à couvrir
      // tout le tag, laissant une partie des SMS sans statut. 5000 couvre
      // largement le plus gros volume journalier observé à ce jour.
      const events: BrevoSmsEvent[] = await fetchSmsEvents(apiKey, { tag, startDate, endDate, limit: 5000 });
      for (const row of tagRows) {
        const matched = events.filter(
          (e) => (e.reference && e.reference === row.message_id) || e.sms === row.contact || e.phoneNumber === row.contact
        );
        if (!matched.length) {
          touchLastChecked(row.id);
          continue;
        }
        const status = pickStatus(matched, SMS_STATUS_PRIORITY);
        applyUpdate(row.id, status, false);
        updated++;
      }
    }
  }

  return { checked: rows.length, updated };
}
