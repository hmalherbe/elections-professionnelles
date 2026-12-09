/**
 * Le Spelc "Antilles" apparaît nié sous les académies "Guadeloupe" et "La
 * Réunion" (pas une académie "Antilles" à part entière comme supposé dans
 * une 1re version de ce script — voir git log) : reclasse son académie vers
 * "Non déterminé" dans :
 *  - ref_departements.academie (référentiel, pour les futurs rattachements)
 *  - emargements.academie (déjà importés — figé à l'import, voir
 *    parsers/emargements.ts ; ni le changement de référentiel ni aucun
 *    autre correctif ne le met à jour rétroactivement, cf. le cas Grenoble/
 *    73-74)
 *
 * Mode dry-run par défaut ; ajouter --apply pour appliquer réellement.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/deplacerAntillesVersNonDetermine.ts            (dry-run)
 *   npx tsx src/scripts/deplacerAntillesVersNonDetermine.ts --apply    (applique)
 */
import { db, migrate } from "../db/index.js";

migrate();

const SPELC = "Antilles";
const ACADEMIES_SOURCE = ["Guadeloupe", "La Réunion"];
const ACADEMIE_CIBLE = "Non déterminé";
const apply = process.argv.includes("--apply");
const placeholders = ACADEMIES_SOURCE.map(() => "?").join(",");

const refRows = db
  .prepare(`SELECT departement, academie FROM ref_departements WHERE spelc = ? AND academie IN (${placeholders})`)
  .all(SPELC, ...ACADEMIES_SOURCE) as { departement: string; academie: string }[];

console.log(`ref_departements : ${refRows.length} département(s) du Spelc "${SPELC}" sous ${ACADEMIES_SOURCE.join("/")} :`);
for (const r of refRows) console.log(`  Département ${r.departement} (académie "${r.academie}")`);
if (apply && refRows.length > 0) {
  db.prepare(`UPDATE ref_departements SET academie = ? WHERE spelc = ? AND academie IN (${placeholders})`).run(
    ACADEMIE_CIBLE,
    SPELC,
    ...ACADEMIES_SOURCE
  );
}

const emargementRows = db
  .prepare(`SELECT academie, COUNT(*) AS n FROM emargements WHERE spelc = ? AND academie IN (${placeholders}) GROUP BY academie`)
  .all(SPELC, ...ACADEMIES_SOURCE) as { academie: string; n: number }[];

console.log(`\nemargements : lignes du Spelc "${SPELC}" sous ${ACADEMIES_SOURCE.join("/")} :`);
for (const r of emargementRows) console.log(`  Académie "${r.academie}" : ${r.n} ligne(s)`);
const total = emargementRows.reduce((sum, r) => sum + r.n, 0);
console.log(`  -> ${total} ligne(s) ${apply ? "corrigée(s)" : "à corriger (dry-run)"} vers l'académie "${ACADEMIE_CIBLE}".`);
if (apply && total > 0) {
  db.prepare(`UPDATE emargements SET academie = ? WHERE spelc = ? AND academie IN (${placeholders})`).run(
    ACADEMIE_CIBLE,
    SPELC,
    ...ACADEMIES_SOURCE
  );
}

if (!apply) {
  console.log("\nDry-run — rien n'a été modifié. Relancez avec --apply pour appliquer réellement.");
} else {
  console.log("\nRedémarrez le conteneur backend (docker compose restart backend) pour recharger les caches en mémoire.");
}
