/**
 * Diagnostic en lecture seule : confirme si les "départements" 975
 * (Saint-Pierre-et-Miquelon) et 00 (établissements français à l'étranger)
 * ont une ligne dans ref_departements.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagDepartement975Et00.ts
 */
import { db, migrate } from "../db/index.js";

migrate();

for (const departement of ["975", "00"]) {
  const row = db.prepare("SELECT spelc, academie FROM ref_departements WHERE departement = ?").get(departement);
  console.log(`Département "${departement}" :`, row ?? "ABSENT de ref_departements");
}

console.log("\n(Lecture seule — rien n'a été modifié.)");
