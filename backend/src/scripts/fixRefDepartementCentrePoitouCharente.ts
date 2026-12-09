/**
 * Corrige le référentiel ref_departements (fichier "départements/Spelc/
 * académie" chargé par l'admin général) : toute ligne du Spelc
 * "Centre-Poitou-Charente - Poitiers" rattachée par erreur à l'académie
 * "Normandie" est corrigée vers "Poitiers" — le référentiel officiel scinde
 * désormais "Centre-Poitou-Charente" en 2 Spelc distincts, un par académie
 * ("Centre-Poitou-Charente - Orléans-Tours" / "- Poitiers", voir
 * scripts/diagSpelcCreditsMismatchs.ts), contrairement au nom unique
 * "Centre-Poitou-Charente" utilisé (et donc introuvable) par la 1re version
 * de ce script. Affiche les lignes concernées avant correction.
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

const SPELC = "Centre-Poitou-Charente - Poitiers";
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
