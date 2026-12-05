/**
 * Remplace l'ancien lien "Infos" (raccourcisseur tiers générique urls.fr)
 * par le nouveau lien court sur le domaine propre de l'application
 * (https://spelc.cc/i, voir infra/nginx.conf), dans tous les modèles SMS
 * (table sms_templates). Un domaine tiers générique de ce type est un
 * facteur de risque de filtrage anti-smishing chez les opérateurs mobiles
 * (voir investigation du taux de softBounces SMS, décembre 2026) ; spelc.cc
 * est déjà utilisé et de confiance pour le lien de désinscription.
 *
 * Remplacement uniquement si le texte exact de l'ancien lien est présent
 * (jamais de devinette) — ne touche à rien d'autre dans le modèle.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/remplacerLienInfosSms.ts              # aperçu + applique
 *   npx tsx src/scripts/remplacerLienInfosSms.ts --dry-run    # aperçu seul
 */
import { db, migrate } from "../db/index.js";
import { analyzeSmsEncoding, smsSegmentCount } from "../lib/smsSegments.js";

const DRY_RUN = process.argv.includes("--dry-run");

const ANCIEN_LIEN = "https://urls.fr/Pr3IRB";
const NOUVEAU_LIEN = "https://spelc.cc/i";

migrate();

function diagnostic(label: string, body: string): string {
  const a = analyzeSmsEncoding(body);
  const credits = smsSegmentCount(body);
  return `${label} : ${body.length} car. / ${a.maxCharsPerSegment} max/segment (${a.encoding}) / ${a.segments} segment(s) / ${credits} crédit(s) estimé(s)`;
}

interface Row {
  spelc: string;
  body: string;
}

function main() {
  const rows = db.prepare("SELECT spelc, body FROM sms_templates ORDER BY spelc").all() as Row[];

  const update = db.prepare("UPDATE sms_templates SET body = ?, updated_at = datetime('now') WHERE spelc = ?");

  let nbModifies = 0;
  for (const { spelc, body } of rows) {
    if (!body.includes(ANCIEN_LIEN)) {
      console.log(`${spelc} : rien à remplacer (ancien lien absent de ce modèle).`);
      continue;
    }
    const nouveau = body.replaceAll(ANCIEN_LIEN, NOUVEAU_LIEN);
    nbModifies++;
    console.log(`\n--- ${spelc} ---`);
    console.log(diagnostic("Avant", body));
    console.log(diagnostic("Après", nouveau));
    if (!DRY_RUN) {
      update.run(nouveau, spelc);
    }
  }

  console.log(
    `\n${nbModifies}/${rows.length} Spelc(s) ${DRY_RUN ? "seraient modifiés (--dry-run, rien écrit en base)" : "modifiés en base"}.`
  );
}

main();
