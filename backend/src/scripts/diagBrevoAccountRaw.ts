import { getBrevoApiKey } from "../services/brevo.js";

/**
 * Diagnostic : dump brut de GET /account chez Brevo — l'appli n'en lit que
 * email/companyName/plan (voir fetchAccountInfo, services/brevo.ts), mais
 * Brevo peut exposer d'autres champs (statut de compte, restrictions...)
 * qui ne sont pas visibles dans le tableau de bord de l'appli. Utile pour
 * chercher un signal explicite de limitation SMS sans se connecter à
 * l'interface web Brevo.
 *
 * Usage : npx tsx src/scripts/diagBrevoAccountRaw.ts
 */
const BREVO_BASE = "https://api.brevo.com/v3";

const apiKey = getBrevoApiKey();
if (!apiKey) {
  console.error("Clé API Brevo non configurée.");
  process.exit(1);
}

(async () => {
  const response = await fetch(`${BREVO_BASE}/account`, {
    headers: { "api-key": apiKey!, Accept: "application/json" },
  });
  console.log(`Statut HTTP : ${response.status} ${response.statusText}\n`);
  const bodyText = await response.text();
  try {
    const parsed = JSON.parse(bodyText);
    console.log(JSON.stringify(parsed, null, 2));
  } catch {
    console.log(bodyText);
  }
})();
