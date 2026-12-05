import { smsQuotaStatus } from "../services/smsQuota.js";

/**
 * Diagnostic : plafond, crédits déjà consommés et restants pour un Spelc
 * (voir services/smsQuota.ts smsQuotaStatus).
 *
 * Usage : npx tsx src/scripts/diagSmsQuotaStatus.ts "<nom du Spelc>"
 */
const spelc = process.argv[2];
if (!spelc) {
  console.error('Usage: npx tsx src/scripts/diagSmsQuotaStatus.ts "<nom du Spelc>"');
  process.exit(1);
}

const status = smsQuotaStatus(spelc);
console.log(`Spelc : ${spelc}`);
console.log(`Plafond : ${status.quota ?? "(aucun configuré)"}`);
console.log(`Déjà consommé : ${status.used}`);
console.log(`Restant : ${status.remaining ?? "(illimité, pas de plafond)"}`);
console.log(`Plafond atteint : ${status.reached ? "OUI" : "non"}`);
