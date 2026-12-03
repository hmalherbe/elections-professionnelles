/**
 * Diagnostic en lecture seule (aucune modification) : liste les noms des
 * personnes détectées comme doublons 1er/2nd degré pour une liste
 * d'académies (voir findCrossDegreDuplicates(), services/imports.ts).
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagDoublonsDegre.ts "Guyane" "La Réunion"
 */
import { db, migrate } from "../db/index.js";
import { findCrossDegreDuplicates } from "../services/imports.js";

migrate();

const academies = process.argv.slice(2);
if (academies.length === 0) {
  console.error('Usage : npx tsx src/scripts/diagDoublonsDegre.ts "<académie 1>" ["<académie 2>" ...]');
  process.exit(1);
}

for (const academie of academies) {
  const doublons = findCrossDegreDuplicates(academie);
  console.log(`=== ${academie} : ${doublons.length} doublon(s) ===`);
  for (const d of doublons) {
    console.log(`  ${d.nom} ${d.prenom}`);
  }
  console.log("");
}

console.log("(Lecture seule — rien n'a été modifié.)");
