/**
 * Diagnostic en lecture seule (aucune modification) : pour TOUTES les
 * académies du référentiel (ref_academie_scrutins), indique si elles ont
 * déjà une ligne dans "imports" (scope='academique', quel que soit
 * is_simulation) et quand date la plus récente — permet de voir si Mayotte,
 * Nouvelle-Calédonie et Orléans-Tours sont un cas isolé ou si, en réalité,
 * AUCUNE académie n'a encore de données issues de l'import national actuel
 * (id le plus récent), ce qui indiquerait simplement que "Charger les
 * électeurs des académies" n'a pas encore été recliqué depuis ce matin.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagToutesAcademies.ts
 */
import { db, migrate } from "../db/index.js";
import { currentImportIds } from "../services/stats.js";

migrate();

const [nationalImportId] = currentImportIds("national", null);
const importInfo = nationalImportId
  ? (db.prepare("SELECT filename, imported_at FROM imports WHERE id = ?").get(nationalImportId) as {
      filename: string | null;
      imported_at: string;
    })
  : null;
console.log(
  importInfo
    ? `Import national courant (id=${nationalImportId}) : "${importInfo.filename ?? "(sans nom)"}" importé le ${importInfo.imported_at}\n`
    : "Aucun import national courant.\n"
);

const academies = (db.prepare("SELECT academie FROM ref_academie_scrutins ORDER BY academie").all() as { academie: string }[]).map(
  (r) => r.academie
);

for (const academie of academies) {
  const rows = db
    .prepare(
      "SELECT degre, is_simulation, imported_at, row_count FROM imports WHERE scope = 'academique' AND academie = ? ORDER BY imported_at DESC"
    )
    .all(academie) as { degre: string | null; is_simulation: number; imported_at: string; row_count: number }[];
  if (rows.length === 0) {
    console.log(`${academie.padEnd(30)} AUCUN import (jamais).`);
  } else {
    const resume = rows
      .map((r) => `${r.degre ?? "?"}${r.is_simulation ? "(simu)" : "(reel)"} ${r.imported_at.slice(0, 16)}`)
      .join(" | ");
    console.log(`${academie.padEnd(30)} ${rows.length} ligne(s) : ${resume}`);
  }
}

console.log("\n(Lecture seule — rien n'a été modifié.)");
