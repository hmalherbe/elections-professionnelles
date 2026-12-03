/**
 * Diagnostic en lecture seule (aucune modification) : teste directement
 * parseDateEmargement() sur une valeur réelle, pour vérifier que le code
 * déployé contient bien le correctif du format "JJ/MM/AAAA HH:MM:SS" —
 * indépendamment de tout le reste du pipeline d'import.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/testParseDate.ts
 */
import { parseDateEmargement } from "../lib/dateEmargement.js";

const valeurs = ["03/12/2026 08:01:29", "20221206 16:09:32", null, ""];
for (const v of valeurs) {
  console.log(`parseDateEmargement(${JSON.stringify(v)}) = ${JSON.stringify(parseDateEmargement(v))}`);
}
