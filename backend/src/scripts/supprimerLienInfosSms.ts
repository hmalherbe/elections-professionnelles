/**
 * Retire la ligne "Infos : https://spelc.cc/i" (et le saut de ligne qui la
 * précède) de tous les modèles SMS (table sms_templates) — demandé pour
 * réduire la longueur du message (voir investigation du taux de softBounces
 * SMS, décembre 2026 : le modèle réel fait 3 segments GSM-7, retirer ce
 * lien en moins est un des deux leviers identifiés pour repasser sous 1
 * segment, avec la formulation principale).
 *
 * Remplacement uniquement si le texte exact est présent (jamais de
 * devinette) — ne touche à rien d'autre dans le modèle.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/supprimerLienInfosSms.ts              # aperçu + applique
 *   npx tsx src/scripts/supprimerLienInfosSms.ts --dry-run    # aperçu seul
 */
import { db, migrate } from "../db/index.js";
import { analyzeSmsEncoding, smsSegmentCount } from "../lib/smsSegments.js";

const DRY_RUN = process.argv.includes("--dry-run");

const LIGNE_A_SUPPRIMER = "\n\nInfos : https://spelc.cc/i";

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
    if (!body.includes(LIGNE_A_SUPPRIMER)) {
      console.log(`${spelc} : rien à retirer (ligne "Infos" absente ou déjà différente de ce modèle).`);
      continue;
    }
    const nouveau = body.replaceAll(LIGNE_A_SUPPRIMER, "");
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
