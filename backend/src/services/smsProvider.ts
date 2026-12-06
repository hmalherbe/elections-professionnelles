import { getSetting, setSetting } from "./settings.js";
import { getBrevoApiKey, getGlobalSmsSender, sendBrevoSms } from "./brevo.js";
import { isSmsenvoiConfigured, sendSmsenvoiSms, smsenvoiOrderId } from "./smsenvoi.js";
import { toSmsenvoiFormat } from "../lib/phone.js";

/**
 * Deux prestataires d'envoi SMS basculables (voir investigation du taux de
 * softBounces SMS Brevo, décembre 2026) : le mail reste toujours sur Brevo,
 * seul l'envoi SMS peut être réglé sur l'un ou l'autre (réglage admin
 * général, "sms_provider" dans app_settings). Façade unique utilisée par
 * tous les points d'envoi SMS réel (routes/brevo.ts) : évite de dupliquer
 * la logique de bascule à chaque appel, et garantit qu'on enregistre
 * toujours le bon nom de prestataire dans le suivi (relance_tracking.provider,
 * lib/relanceLog.ts) pour savoir ensuite comment sonder le statut de
 * livraison (voir services/relanceTracking.ts).
 */
export type SmsProviderName = "Brevo" | "SMSenvoi";

export function getActiveSmsProvider(): SmsProviderName {
  return getSetting("sms_provider") === "SMSenvoi" ? "SMSenvoi" : "Brevo";
}

export function setActiveSmsProvider(provider: SmsProviderName): void {
  setSetting("sms_provider", provider);
}

export interface SmsProviderReadyError {
  error: string;
}

/** Vérifie que le prestataire SMS actif a tout ce qu'il faut pour envoyer
 * (clé API / identifiants + sender configurés) — à appeler avant tout envoi
 * réel, remplace les vérifications séparées getBrevoApiKey()/resolveSmsSender()
 * qui ne couvraient que Brevo. */
export function checkSmsProviderReady(): SmsProviderReadyError | null {
  const provider = getActiveSmsProvider();
  const sender = getGlobalSmsSender();
  if (!sender) {
    return { error: "Expéditeur SMS non configuré (contactez l'administrateur général)." };
  }
  if (provider === "Brevo") {
    if (!getBrevoApiKey()) {
      return { error: "Clé API Brevo non configurée (contactez l'administrateur général)." };
    }
  } else {
    if (!isSmsenvoiConfigured()) {
      return { error: "Identifiants SMSenvoi non configurés (contactez l'administrateur général)." };
    }
  }
  return null;
}

export interface UnifiedSmsResult {
  provider: SmsProviderName;
  sent: number;
  errors: number;
  messageId: string | null;
  errorMessage: string | null;
  creditsUsed: number | null;
}

/**
 * Envoie un SMS via le prestataire actuellement actif. `recipients` doit
 * être au format normalizeFrenchMobile() (33XXXXXXXXX, sans "+") — la
 * conversion au format attendu par chaque prestataire est faite ici.
 */
export async function sendSms(params: { recipients: string[]; content: string; tag: string }): Promise<UnifiedSmsResult> {
  const provider = getActiveSmsProvider();
  const sender = getGlobalSmsSender();
  if (!sender) {
    return { provider, sent: 0, errors: params.recipients.length, messageId: null, errorMessage: "Expéditeur SMS non configuré.", creditsUsed: null };
  }

  if (provider === "SMSenvoi") {
    const orderId = smsenvoiOrderId();
    const result = await sendSmsenvoiSms({
      recipients: params.recipients.map(toSmsenvoiFormat),
      content: params.content,
      sender,
      orderId,
    });
    return {
      provider,
      sent: result.sent,
      errors: result.errors,
      messageId: result.orderId,
      errorMessage: result.errorMessage,
      creditsUsed: result.creditsUsed,
    };
  }

  const apiKey = getBrevoApiKey();
  if (!apiKey) {
    return { provider, sent: 0, errors: params.recipients.length, messageId: null, errorMessage: "Clé API Brevo non configurée.", creditsUsed: null };
  }
  const result = await sendBrevoSms({ apiKey, recipients: params.recipients, content: params.content, tag: params.tag, sender });
  return {
    provider,
    sent: result.sent,
    errors: result.errors,
    messageId: result.messageId,
    errorMessage: result.errorMessage,
    creditsUsed: result.creditsUsed,
  };
}
