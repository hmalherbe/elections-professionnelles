import { getBrevoApiKey, getGlobalSmsSender, sendBrevoSms } from "../services/brevo.js";
import { normalizeFrenchMobile } from "../lib/phone.js";

/**
 * Test de diagnostic : envoie N SMS réels, en rafale, vers UN SEUL numéro
 * connu et maîtrisé — pour voir si le taux de softBounces observé sur de
 * vraies campagnes (~51% sur Gironde/Bas-Rhin, voir diagSmsSoftBounces.ts)
 * se reproduit même sur un numéro qu'on sait valide. Si oui, ça confirme
 * une cause côté Brevo/opérateur (limitation de débit, warm-up du sender
 * ID...) plutôt qu'un problème de qualité des numéros d'adhérents.
 *
 * Consomme de VRAIS crédits SMS Brevo et envoie de VRAIS SMS. Tag distinct
 * des campagnes réelles pour ne pas polluer leur suivi.
 *
 * Usage : npx tsx src/scripts/testMasseSms.ts <numero> <nombre>
 * Exemple : npx tsx src/scripts/testMasseSms.ts 0612345678 30
 */
const rawPhone = process.argv[2];
const count = Number(process.argv[3]);

if (!rawPhone || !count || count < 1 || count > 200) {
  console.error("Usage: npx tsx src/scripts/testMasseSms.ts <numero> <nombre (1-200)>");
  process.exit(1);
}

const apiKey = getBrevoApiKey();
if (!apiKey) {
  console.error("Clé API Brevo non configurée.");
  process.exit(1);
}
const sender = getGlobalSmsSender();
if (!sender) {
  console.error("Expéditeur SMS global non configuré.");
  process.exit(1);
}

const phone = normalizeFrenchMobile(rawPhone);
const masked = `${phone.slice(0, 4)}${"*".repeat(Math.max(phone.length - 6, 0))}${phone.slice(-2)}`;
const tag = `diag-masse-${Date.now()}`;

console.log(`Envoi de ${count} SMS réels vers ${masked} (tag="${tag}", expéditeur="${sender}")...`);
console.log("Ceci consomme de vrais crédits SMS Brevo.\n");

(async () => {
  const result = await sendBrevoSms({
    apiKey,
    recipients: Array(count).fill(phone),
    content: `Test diagnostic Spelc ${tag}. Ignorer ce message.`,
    tag,
    sender,
  });
  console.log(`Envoyés avec succès : ${result.sent}`);
  console.log(`Erreurs d'envoi : ${result.errors}${result.errorMessage ? ` (dernière erreur : ${result.errorMessage})` : ""}`);
  console.log(`Crédits Brevo utilisés (cumulé) : ${result.creditsUsed ?? "(non renvoyé par Brevo)"}`);
  console.log(`\nTag à utiliser pour vérifier le statut de livraison (patienter ~5-10 min, DLR asynchrone) :`);
  console.log(`  docker compose exec -T backend npx tsx src/scripts/diagSmsEventsRaw.ts "${tag}" ${new Date().toISOString().slice(0, 10)} ${new Date().toISOString().slice(0, 10)}`);
})();
