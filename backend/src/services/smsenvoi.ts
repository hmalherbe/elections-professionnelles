import crypto from "node:crypto";
import { decrypt, encrypt } from "../lib/crypto.js";
import { getSetting, setSetting } from "./settings.js";

/**
 * Second prestataire SMS (en plus de Brevo), basculable via
 * services/smsProvider.ts — voir investigation du taux de softBounces SMS
 * Brevo, décembre 2026. Doc API : https://developers.smsenvoi.com/
 *
 * Identifiants (email + mot de passe du compte SMSenvoi) stockés chiffrés au
 * repos, même mécanisme que la clé API Brevo (lib/crypto.ts). Contrairement
 * à Brevo (une seule clé API), SMSenvoi authentifie par email/mot de passe
 * pour obtenir un access_token qui, lui, n'expire jamais (sauf compte
 * désactivé/suspendu) — on le met donc en cache mémoire après la première
 * authentification plutôt que de ré-authentifier à chaque appel.
 */
const SMSENVOI_BASE = "https://api.smsenvoi.com/API/v1.0/REST";

export function isSmsenvoiConfigured(): boolean {
  return Boolean(getSetting("smsenvoi_email")) && Boolean(getSetting("smsenvoi_password"));
}

export function saveSmsenvoiCredentials(email: string, password: string): void {
  setSetting("smsenvoi_email", encrypt(email));
  setSetting("smsenvoi_password", encrypt(password));
  cachedAuth = null; // les identifiants ont changé, invalide le cache
}

/** Email du compte configuré, en clair (pas vraiment un secret, contrairement
 * au mot de passe — affiché tel quel dans l'admin général pour identifier
 * quel compte est configuré, pas masqué comme la clé API Brevo). */
export function getSmsenvoiEmail(): string | null {
  const encrypted = getSetting("smsenvoi_email");
  return encrypted ? decrypt(encrypted) : null;
}

function getSmsenvoiCredentials(): { email: string; password: string } | null {
  const email = getSetting("smsenvoi_email");
  const password = getSetting("smsenvoi_password");
  if (!email || !password) return null;
  return { email: decrypt(email), password: decrypt(password) };
}

interface SmsenvoiAuth {
  userKey: string;
  accessToken: string;
}

// Cache mémoire (par process backend) : un access_token SMSenvoi n'expire
// jamais sauf compte désactivé/suspendu (voir doc Authentication API), donc
// pas besoin de ré-authentifier à chaque envoi — seulement au premier appel
// après un redémarrage du conteneur, ou si invalidé (identifiants changés,
// ou 401 reçu).
let cachedAuth: SmsenvoiAuth | null = null;

async function authenticate(): Promise<SmsenvoiAuth | null> {
  const creds = getSmsenvoiCredentials();
  if (!creds) return null;
  const basic = Buffer.from(`${creds.email}:${creds.password}`).toString("base64");
  try {
    const response = await fetch(`${SMSENVOI_BASE}/token`, {
      headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/json" },
    });
    if (!response.ok) {
      console.error("Échec authentification SMSenvoi:", response.status, await response.text().catch(() => ""));
      return null;
    }
    // Réponse brute : "USER_KEY;ACCESS_TOKEN" (texte, pas JSON).
    const text = (await response.text()).trim();
    const [userKey, accessToken] = text.split(";");
    if (!userKey || !accessToken) return null;
    return { userKey, accessToken };
  } catch (err) {
    console.error("Échec authentification SMSenvoi (exception):", err);
    return null;
  }
}

async function getAuth(): Promise<SmsenvoiAuth | null> {
  if (cachedAuth) return cachedAuth;
  cachedAuth = await authenticate();
  return cachedAuth;
}

function authHeaders(auth: SmsenvoiAuth): Record<string, string> {
  return { user_key: auth.userKey, Access_token: auth.accessToken, "Content-Type": "application/json" };
}

export interface SmsenvoiSendResult {
  sent: number;
  errors: number;
  orderId: string | null;
  errorMessage: string | null;
  creditsUsed: number | null;
}

/**
 * Envoie un SMS à un ou plusieurs destinataires. Contrairement à Brevo, les
 * numéros SMSenvoi doivent être au format international AVEC le "+"
 * (+33612345678), voir lib/phone.ts formatForSmsenvoi. "PRM" (Premium) est
 * utilisé comme message_type : un alias expéditeur alphanumérique ("Spelc")
 * ne peut être utilisé qu'avec un type de message "haute qualité" (voir doc
 * "Sender Alias"), et PRM en fait partie contrairement à "MND" (Monde, bas
 * de gamme).
 */
export async function sendSmsenvoiSms(params: {
  recipients: string[];
  content: string;
  sender: string;
  orderId: string;
}): Promise<SmsenvoiSendResult> {
  const auth = await getAuth();
  if (!auth) {
    return { sent: 0, errors: params.recipients.length, orderId: null, errorMessage: "Authentification SMSenvoi échouée (identifiants manquants ou invalides).", creditsUsed: null };
  }
  try {
    const response = await fetch(`${SMSENVOI_BASE}/sms`, {
      method: "POST",
      headers: authHeaders(auth),
      body: JSON.stringify({
        message_type: "PRM",
        message: params.content,
        recipient: params.recipients,
        sender: params.sender,
        order_id: params.orderId,
        returnCredits: true,
      }),
    });
    if (response.status === 401) {
      // Access_token invalidé entre-temps (compte réactivé après suspension,
      // mot de passe changé...) : une seule nouvelle tentative après
      // ré-authentification, pour ne jamais boucler indéfiniment.
      cachedAuth = null;
      const retryAuth = await getAuth();
      if (!retryAuth) {
        return { sent: 0, errors: params.recipients.length, orderId: null, errorMessage: "Authentification SMSenvoi invalide (401).", creditsUsed: null };
      }
      const retryResponse = await fetch(`${SMSENVOI_BASE}/sms`, {
        method: "POST",
        headers: authHeaders(retryAuth),
        body: JSON.stringify({
          message_type: "PRM",
          message: params.content,
          recipient: params.recipients,
          sender: params.sender,
          order_id: params.orderId,
          returnCredits: true,
        }),
      });
      return parseSendResponse(retryResponse, params.recipients.length, params.orderId);
    }
    return parseSendResponse(response, params.recipients.length, params.orderId);
  } catch (err) {
    return {
      sent: 0,
      errors: params.recipients.length,
      orderId: null,
      errorMessage: err instanceof Error ? err.message : String(err),
      creditsUsed: null,
    };
  }
}

async function parseSendResponse(response: Response, recipientCount: number, orderId: string): Promise<SmsenvoiSendResult> {
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    return { sent: 0, errors: recipientCount, orderId: null, errorMessage: `SMSenvoi ${response.status}: ${body}`, creditsUsed: null };
  }
  const data = (await response.json().catch(() => null)) as { result?: string; order_id?: string; total_sent?: number } | null;
  if (!data || data.result !== "OK") {
    return { sent: 0, errors: recipientCount, orderId: null, errorMessage: `Réponse SMSenvoi inattendue : ${JSON.stringify(data)}`, creditsUsed: null };
  }
  // returnCredits:true fait que total_sent représente les crédits consommés,
  // pas le nombre de destinataires (voir doc "SMS send API") — le nombre de
  // destinataires acceptés par cet appel est connu par ailleurs (recipientCount),
  // l'envoi est tout-ou-rien à ce stade (le détail par destinataire n'arrive
  // qu'via l'endpoint de statut, voir fetchSmsenvoiOrderStatus).
  return { sent: recipientCount, errors: 0, orderId: data.order_id ?? orderId, errorMessage: null, creditsUsed: data.total_sent ?? null };
}

export interface SmsenvoiRecipientStatus {
  destination: string;
  status: string;
  deliveryDate: string | null;
}

/** Statuts SMSenvoi correspondant à une livraison confirmée / un échec
 * définitif (voir doc "Get SMS message state" pour la liste complète). */
export const SMSENVOI_DELIVERED_STATUS = "DLVRD";
export const SMSENVOI_FAILURE_STATUSES = new Set([
  "ERROR",
  "TIMEOUT",
  "UNKNRCPT",
  "UNKNPFX",
  "INVALIDDST",
  "BLACKLISTED",
  "KO",
  "INVALIDCONTENTS",
  "TOOM4USER",
  "TOOM4NUM",
]);

/** Interroge le statut de livraison d'un envoi par son order_id (voir
 * sendSmsenvoiSms) — équivalent du sondage Brevo (fetchSmsEvents), mais ici
 * un seul order_id correspond à UN envoi (potentiellement multi-destinataires),
 * pas à un tag de campagne entière. */
export async function fetchSmsenvoiOrderStatus(orderId: string): Promise<SmsenvoiRecipientStatus[]> {
  const auth = await getAuth();
  if (!auth) return [];
  try {
    const response = await fetch(`${SMSENVOI_BASE}/sms/${encodeURIComponent(orderId)}`, {
      headers: authHeaders(auth),
    });
    if (!response.ok) return [];
    const data = (await response.json().catch(() => null)) as {
      recipients?: { destination?: string; status?: string; delivery_date?: string }[];
    } | null;
    if (!data || !Array.isArray(data.recipients)) return [];
    return data.recipients.map((r) => ({
      destination: r.destination ?? "",
      status: r.status ?? "",
      deliveryDate: r.delivery_date ?? null,
    }));
  } catch (err) {
    console.error("Échec récupération statut SMSenvoi:", err);
    return [];
  }
}

export interface SmsenvoiCreditBalance {
  type: string;
  quantity: number;
}

/** Solde de crédits SMS du compte SMSenvoi, par type de message (voir doc
 * "SMS Credits and email service status"). */
export async function fetchSmsenvoiCredits(): Promise<SmsenvoiCreditBalance[] | null> {
  const auth = await getAuth();
  if (!auth) return null;
  try {
    const response = await fetch(`${SMSENVOI_BASE}/status?typeAliases=true`, { headers: authHeaders(auth) });
    if (!response.ok) return null;
    const data = (await response.json().catch(() => null)) as { sms?: { type: string; quantity: number }[] } | null;
    return Array.isArray(data?.sms) ? data!.sms! : null;
  } catch (err) {
    console.error("Échec récupération crédits SMSenvoi:", err);
    return null;
  }
}

/**
 * Traduit un statut brut SMSenvoi vers le même vocabulaire que celui déjà
 * utilisé pour Brevo ("delivered"/"hardBounces", voir computeStatusLabel et
 * SMS_FAILURE_STATUSES dans services/relanceTracking.ts) — pour que le
 * reste du système (comptages "erreurs"/"rejetés", statut par personne)
 * fonctionne à l'identique quel que soit le prestataire réel, sans avoir à
 * dupliquer cette logique par prestataire. `null` pour un statut encore en
 * attente (WAITING, SENT, WAIT4DLVR, SCHEDULED...) : continue d'être sondé.
 */
export function toCanonicalDeliveryStatus(smsenvoiStatus: string): string | null {
  if (smsenvoiStatus === SMSENVOI_DELIVERED_STATUS) return "delivered";
  if (SMSENVOI_FAILURE_STATUSES.has(smsenvoiStatus)) return "hardBounces";
  return null;
}

/** Génère un order_id valide pour SMSenvoi (max 32 car., lettres/chiffres/
 * underscore/point/tiret uniquement) à partir d'un identifiant interne. */
export function smsenvoiOrderId(): string {
  return crypto.randomUUID().replace(/-/g, "");
}
