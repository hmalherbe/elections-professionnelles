import { getBrevoApiKey } from "../services/brevo.js";

/**
 * Diagnostic bas niveau : pourquoi fetchSmsEvents() renvoie 0 évènement pour
 * un tag donné (voir diagSmsDelivres.ts, qui l'a déjà montré pour Gironde) ?
 * fetchSmsEvents() avale le code HTTP et le corps de la réponse en cas
 * d'échec (ne renvoie que [] dans tous les cas non-200) — ce script refait
 * l'appel brut pour voir CE QUE Brevo répond réellement : un vrai 200 avec
 * events:[] (rien à publier, ou tag/fenêtre qui ne correspond à rien), ou
 * une erreur HTTP (clé API invalide pour cet endpoint, fonctionnalité non
 * disponible sur le plan, etc.).
 *
 * Usage : npx tsx src/scripts/diagSmsEventsRaw.ts [tag] [startDate] [endDate]
 * Exemple : npx tsx src/scripts/diagSmsEventsRaw.ts "relance-SMS-2026-12-03-Gironde" 2026-12-01 2026-12-04
 */
const BREVO_BASE = "https://api.brevo.com/v3";

const tag = process.argv[2];
const startDate = process.argv[3] ?? "2026-11-01";
const endDate = process.argv[4] ?? new Date().toISOString().slice(0, 10);

const apiKey = getBrevoApiKey();
if (!apiKey) {
  console.error("Clé API Brevo non configurée.");
  process.exit(1);
}

function maskPhones(text: string): string {
  return text.replace(/"(phoneNumber|sms)":"(\+?\d+)"/g, (_m, key, num) => `"${key}":"${num.slice(0, 3)}***${num.slice(-2)}"`);
}

async function callAndReport(label: string, url: string): Promise<void> {
  console.log(`\n-- ${label}\n${url}`);
  try {
    const response = await fetch(url, { headers: { "api-key": apiKey!, Accept: "application/json" } });
    const bodyText = await response.text();
    console.log(`Statut HTTP : ${response.status} ${response.statusText}`);
    console.log(`Corps (tronqué à 2000 caractères) :\n${maskPhones(bodyText).slice(0, 2000)}`);
  } catch (err) {
    console.error("Exception réseau :", err);
  }
}

(async () => {
  if (tag) {
    await callAndReport(
      `Avec filtre tags="${tag}" (${startDate} -> ${endDate}), limit=50`,
      `${BREVO_BASE}/transactionalSMS/statistics/events?tags=${encodeURIComponent(tag)}&startDate=${startDate}&endDate=${endDate}&limit=50`
    );
    // Même appel, mais avec le limit=500 utilisé par fetchSmsEvents() en
    // production (relanceTracking.ts) — pour vérifier si Brevo plafonne ce
    // paramètre plus bas et rejette la requête (fetchSmsEvents() avale alors
    // silencieusement l'erreur et renvoie [], simulant "aucun évènement").
    await callAndReport(
      `Même appel avec limit=500 (valeur utilisée par l'appli en production)`,
      `${BREVO_BASE}/transactionalSMS/statistics/events?tags=${encodeURIComponent(tag)}&startDate=${startDate}&endDate=${endDate}&limit=500`
    );
  }
  await callAndReport(
    `SANS filtre tags, juste la fenêtre de dates (${startDate} -> ${endDate}) — pour voir si Brevo a QUOI QUE CE SOIT à publier`,
    `${BREVO_BASE}/transactionalSMS/statistics/events?startDate=${startDate}&endDate=${endDate}&limit=50`
  );
})();
