import { db } from "../db/index.js";
import { buildUnsubscribeUrl } from "../lib/unsubscribeToken.js";
import { analyzeSmsEncoding, smsSegmentCount } from "../lib/smsSegments.js";

/**
 * Diagnostic : affiche le texte réel des modèles SMS (table sms_templates —
 * texte statique propre à chaque Spelc, pas de donnée d'adhérent) et un
 * exemple de lien de désinscription tel qu'il serait réellement inséré
 * (sur un contact FICTIF, jamais un vrai numéro), pour vérifier ce que
 * contiennent vraiment les SMS envoyés (lien, domaine, longueur).
 *
 * Usage : npx tsx src/scripts/diagSmsTemplates.ts
 */
const rows = db.prepare("SELECT spelc, body FROM sms_templates ORDER BY spelc").all() as { spelc: string; body: string }[];

const exempleLien = buildUnsubscribeUrl("33600000000");
console.log(`Exemple de lien de désinscription résolu (contact fictif) : ${exempleLien}\n`);

if (rows.length === 0) {
  console.log("Aucun modèle SMS configuré.");
  process.exit(0);
}

for (const { spelc, body } of rows) {
  if (!body.trim()) {
    console.log(`${spelc} : (modèle vide)`);
    continue;
  }
  const resolved = body.replaceAll("{{lien_desinscription}}", exempleLien);
  const a = analyzeSmsEncoding(resolved);
  console.log(`--- ${spelc} ---`);
  console.log(`Modèle brut : ${body}`);
  console.log(`Résolu (exemple) : ${resolved}`);
  console.log(`${resolved.length} car. / ${a.encoding} / ${a.segments} segment(s) / ${smsSegmentCount(resolved)} crédit(s) estimé(s)`);
  console.log(`Contient un lien : ${/https?:\/\//.test(resolved) ? "OUI" : "non"}\n`);
}
