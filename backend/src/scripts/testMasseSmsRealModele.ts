import { getBrevoApiKey, getGlobalSmsSender, sendBrevoSms } from "../services/brevo.js";
import { normalizeFrenchMobile } from "../lib/phone.js";
import { buildUnsubscribeUrl } from "../lib/unsubscribeToken.js";

/**
 * Variante de testMasseSms.ts qui reproduit fidèlement un VRAI modèle de
 * relance (longueur, nombre de segments, les 2 liens : urls.fr + lien de
 * désinscription spelc.cc), plutôt qu'un texte court sans lien — pour voir
 * si le taux de softBounces grimpe vers celui des vraies campagnes (~51%)
 * plutôt que celui du premier test simplifié (~27-33%). Si oui, ça pointe
 * la composition du message (3 segments + lien urls.fr) comme facteur
 * aggravant, pas seulement un souci de compte Brevo.
 *
 * Contenu calqué sur le modèle "Versailles" vu dans sms_templates (voir
 * diagSmsTemplates.ts), avec une branche de conditions résolue et un
 * prénom factice — structure et longueur réelles, aucune donnée
 * d'adhérent. Consomme de VRAIS crédits SMS Brevo.
 *
 * Usage : npx tsx src/scripts/testMasseSmsRealModele.ts <numero> <nombre>
 */
const rawPhone = process.argv[2];
const count = Number(process.argv[3]);

if (!rawPhone || !count || count < 1 || count > 200) {
  console.error("Usage: npx tsx src/scripts/testMasseSmsRealModele.ts <numero> <nombre (1-200)>");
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
const tag = `diag-masse-reel-${Date.now()}`;

// Même structure que le vrai modèle Versailles (voir diagSmsTemplates.ts) :
// prénom factice, branche "CCMMEP + scrutin local" résolue, lien "Infos"
// mis à jour (spelc.cc, voir remplacerLienInfosSms.ts), lien de
// désinscription réellement résolu sur CE numéro de test.
const content =
  `TestPrenom, pensez à voter Spelc au CCMMEP et Versailles avant 10/12.\n\n` +
  `Infos : https://spelc.cc/i\n\n` +
  `Stop : ${buildUnsubscribeUrl(phone)}`;

console.log(`Contenu du test (longueur ${content.length} caractères) :\n${content}\n`);
console.log(`Envoi de ${count} SMS réels vers ${masked} (tag="${tag}", expéditeur="${sender}")...`);
console.log("Ceci consomme de vrais crédits SMS Brevo.\n");

(async () => {
  const result = await sendBrevoSms({
    apiKey,
    recipients: Array(count).fill(phone),
    content,
    tag,
    sender,
  });
  console.log(`Envoyés avec succès : ${result.sent}`);
  console.log(`Erreurs d'envoi : ${result.errors}${result.errorMessage ? ` (dernière erreur : ${result.errorMessage})` : ""}`);
  console.log(`Crédits Brevo utilisés (cumulé) : ${result.creditsUsed ?? "(non renvoyé par Brevo)"}`);
  console.log(`\nTag à utiliser pour vérifier le statut de livraison (patienter ~5-10 min, DLR asynchrone) :`);
  console.log(`  docker compose exec -T backend npx tsx src/scripts/diagSmsEventsSummary.ts "${tag}" ${new Date().toISOString().slice(0, 10)} ${new Date().toISOString().slice(0, 10)}`);
})();
