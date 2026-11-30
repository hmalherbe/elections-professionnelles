/**
 * ATTENTION : script de MODIFICATION (pas un diagnostic lecture-seule).
 *
 * Équivalent du bouton admin général "Charger les électeurs des académies"
 * (buildElecteursAcademiques(), voir services/electeursAcademiques.ts), mais
 * limité aux académies passées en argument : ne supprime/régénère que leur
 * jeu d'électeurs académiques simulé, à partir de l'import national CCMMEP
 * actuel — les autres académies ne sont pas touchées.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/chargerElecteursAcademiesCiblees.ts "Mayotte" "Nouvelle-Calédonie" "Orléans-Tours"
 */
import { db, migrate } from "../db/index.js";
import { buildElecteursAcademiques } from "../services/electeursAcademiques.js";

migrate();

const academies = process.argv.slice(2);
if (academies.length === 0) {
  console.error('Usage : npx tsx src/scripts/chargerElecteursAcademiesCiblees.ts "<académie 1>" ["<académie 2>" ...]');
  process.exit(1);
}

console.log(`Régénération des électeurs académiques pour : ${academies.join(", ")}\n`);

const result = buildElecteursAcademiques(null, academies);

console.log("Résultat :");
for (const a of result.academies) {
  console.log(`  ${a.academie.padEnd(28)} 1D: ${a.degre1D}  2D: ${a.degre2D}`);
}
const absentes = academies.filter((a) => !result.academies.some((r) => r.academie === a));
if (absentes.length > 0) {
  console.log(`\nAucun électeur trouvé pour : ${absentes.join(", ")} (vérifier le référentiel/l'import national).`);
}
console.log(`\n${result.skippedSansAcademie} ligne(s) de l'import national sans académie résolue (information globale, non spécifique à ce lot).`);
