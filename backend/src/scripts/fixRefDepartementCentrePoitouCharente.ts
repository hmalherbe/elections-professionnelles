/**
 * Corrige le référentiel ref_departements (fichier "départements/Spelc/
 * académie" chargé par l'admin général) : toute ligne du Spelc
 * "Centre-Poitou-Charente" rattachée par erreur à l'académie "Normandie"
 * est corrigée vers "Poitiers" (les 2 seules académies valides pour ce
 * Spelc sont Poitiers et Orléans-Tours, voir services/reference.ts
 * spelcAcademies). Affiche les lignes concernées avant correction.
 *
 * Après exécution, les caches en mémoire du backend EN COURS D'EXÉCUTION
 * (spelcAcademies, soleSpelcForAcademie) ne sont pas affectés par ce
 * script, qui tourne dans un process à part : redémarrer le conteneur
 * backend pour qu'ils se rechargent depuis la base corrigée.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/fixRefDepartementCentrePoitouCharente.ts
 */
import { db, migrate } from "../db/index.js";

migrate();

const SPELC = "Centre-Poitou-Charente";
const ACADEMIE_FAUTIVE = "Normandie";
const ACADEMIE_CORRIGEE = "Poitiers";

const rows = db
  .prepare("SELECT departement FROM ref_departements WHERE spelc = ? AND academie = ?")
  .all(SPELC, ACADEMIE_FAUTIVE) as { departement: string }[];

if (rows.length === 0) {
  console.log(`Aucune ligne "${SPELC}" / "${ACADEMIE_FAUTIVE}" trouvée — rien à corriger.`);
  process.exit(0);
}

console.log(`${rows.length} ligne(s) à corriger (${ACADEMIE_FAUTIVE} -> ${ACADEMIE_CORRIGEE}) :`);
for (const r of rows) console.log(`  Département ${r.departement}`);

const result = db
  .prepare("UPDATE ref_departements SET academie = ? WHERE spelc = ? AND academie = ?")
  .run(ACADEMIE_CORRIGEE, SPELC, ACADEMIE_FAUTIVE);

console.log(`\n${result.changes} ligne(s) mise(s) à jour.`);
console.log("Redémarrez le conteneur backend (docker compose restart backend) pour recharger les caches en mémoire.");
