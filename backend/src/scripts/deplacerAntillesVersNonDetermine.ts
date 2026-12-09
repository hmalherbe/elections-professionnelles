/**
 * "Antilles" n'est pas une académie à part entière du référentiel officiel
 * (pas de académie "Antilles" distincte des vraies académies de Guadeloupe/
 * Martinique/Guyane) — reclasse vers "Non déterminé" :
 *  - ref_departements.academie (référentiel, pour les futurs rattachements)
 *  - emargements.academie (déjà importés — figé à l'import, voir
 *    parsers/emargements.ts ; ni le changement de référentiel ni aucun
 *    autre correctif ne le met à jour rétroactivement, cf. le cas Grenoble/
 *    73-74 traité juste avant)
 *
 * Mode dry-run par défaut ; ajouter --apply pour appliquer réellement.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/deplacerAntillesVersNonDetermine.ts            (dry-run)
 *   npx tsx src/scripts/deplacerAntillesVersNonDetermine.ts --apply    (applique)
 */
import { db, migrate } from "../db/index.js";

migrate();

const ACADEMIE_SOURCE = "Antilles";
const ACADEMIE_CIBLE = "Non déterminé";
const apply = process.argv.includes("--apply");

const refRows = db
  .prepare("SELECT departement, spelc FROM ref_departements WHERE academie = ?")
  .all(ACADEMIE_SOURCE) as { departement: string; spelc: string }[];

console.log(`ref_departements : ${refRows.length} département(s) avec académie "${ACADEMIE_SOURCE}" :`);
for (const r of refRows) console.log(`  Département ${r.departement} (Spelc "${r.spelc}")`);
if (apply && refRows.length > 0) {
  db.prepare("UPDATE ref_departements SET academie = ? WHERE academie = ?").run(ACADEMIE_CIBLE, ACADEMIE_SOURCE);
}

const emargementCount = db
  .prepare("SELECT COUNT(*) AS n FROM emargements WHERE academie = ?")
  .get(ACADEMIE_SOURCE) as { n: number };
console.log(
  `\nemargements : ${emargementCount.n} ligne(s) ${apply ? "corrigée(s)" : "à corriger (dry-run)"} vers l'académie "${ACADEMIE_CIBLE}".`
);
if (apply && emargementCount.n > 0) {
  db.prepare("UPDATE emargements SET academie = ? WHERE academie = ?").run(ACADEMIE_CIBLE, ACADEMIE_SOURCE);
}

if (!apply) {
  console.log("\nDry-run — rien n'a été modifié. Relancez avec --apply pour appliquer réellement.");
} else {
  console.log("\nRedémarrez le conteneur backend (docker compose restart backend) pour recharger les caches en mémoire.");
}
