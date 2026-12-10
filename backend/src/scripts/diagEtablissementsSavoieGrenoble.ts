/**
 * Diagnostic en lecture seule : pour les départements 73 (Savoie) et 74
 * (Haute-Savoie), montre l'état ACTUEL des émargements (spelc/académie, par
 * établissement) et simule ce que verrait le compte Spelc "Grenoble" sur la
 * carte "Participation par établissement" (même logique que
 * services/stats.ts#participationParEtablissement, scope académique ET
 * national) — pour voir si le souci vient d'un import plus récent que les
 * correctifs déjà appliqués, ou d'autre chose.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagEtablissementsSavoieGrenoble.ts
 */
import { db, migrate } from "../db/index.js";
import { currentImportIds } from "../services/stats.js";

migrate();

for (const departement of ["73", "74"]) {
  const rows = db
    .prepare("SELECT spelc, academie, scope, import_id, COUNT(*) AS n FROM emargements WHERE departement = ? GROUP BY spelc, academie, scope, import_id")
    .all(departement) as { spelc: string | null; academie: string | null; scope: string; import_id: number; n: number }[];
  console.log(`\nDépartement ${departement} — état actuel des émargements (${rows.length} groupe(s)) :`);
  for (const r of rows) {
    console.log(`  scope=${r.scope} import_id=${r.import_id} spelc="${r.spelc}" academie="${r.academie}" : ${r.n} ligne(s)`);
  }
}

console.log("\n--- Simulation carte 'Participation par établissement' pour le compte Spelc Grenoble ---");

const nationalIds = currentImportIds("national", null);
const localIds = currentImportIds("academique", "Grenoble");
console.log(`Import national courant : ${nationalIds.join(",") || "(aucun)"}`);
console.log(`Import académique local courant de Grenoble : ${localIds.join(",") || "(aucun)"}`);

function countEtablissements(label: string, ids: number[]) {
  if (ids.length === 0) {
    console.log(`${label} : aucun import.`);
    return;
  }
  const placeholders = ids.map(() => "?").join(",");
  const rows = db
    .prepare(
      `SELECT departement, COUNT(DISTINCT affectation) AS n FROM emargements
       WHERE import_id IN (${placeholders}) AND spelc = 'Grenoble' AND departement IN ('73','74')
       GROUP BY departement`
    )
    .all(...ids) as { departement: string; n: number }[];
  console.log(`${label} : établissements distincts (spelc='Grenoble') par département 73/74 :`);
  if (rows.length === 0) console.log("  (aucun)");
  for (const r of rows) console.log(`  Département ${r.departement} : ${r.n} établissement(s)`);
}

countEtablissements("Scope national", nationalIds);
countEtablissements("Scope académique (local Grenoble)", localIds);

console.log("\n(Lecture seule — rien n'a été modifié.)");
