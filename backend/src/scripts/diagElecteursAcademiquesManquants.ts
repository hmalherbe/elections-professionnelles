/**
 * Diagnostic en lecture seule (aucune modification) pour comprendre pourquoi
 * certaines académies n'apparaissent jamais après avoir cliqué sur "Charger
 * les électeurs des académies" (buildElecteursAcademiques(), voir
 * services/electeursAcademiques.ts).
 *
 * Ce bouton ne fait que relire la colonne emargements.academie, déjà figée
 * au moment de l'import national (buildEmargementRow(), voir
 * parsers/emargements.ts) à partir du référentiel ref_departements TEL QU'IL
 * ÉTAIT à cet instant. Si ce référentiel a été complété après cet import, les
 * électeurs des départements concernés sont restés avec academie = NULL pour
 * toujours (jusqu'au prochain import national) — même si le référentiel est
 * aujourd'hui correct.
 *
 * Ce script vérifie, dans l'import national actuel : pour chaque département
 * donné, combien de lignes d'émargement ont deja academie = NULL (non
 * résolues à l'import), et rappelle ce que donnerait la résolution
 * aujourd'hui avec le référentiel actuel.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagElecteursAcademiquesManquants.ts 976 988 18 28 36 37 41 45
 */
import { db, migrate } from "../db/index.js";
import { currentImportIds } from "../services/stats.js";
import { lookupDepartement } from "../services/reference.js";

migrate();

const departements = process.argv.slice(2);
if (departements.length === 0) {
  console.error("Usage : npx tsx src/scripts/diagElecteursAcademiquesManquants.ts <departement1> [<departement2> ...]");
  process.exit(1);
}

const [nationalImportId] = currentImportIds("national", null);
if (!nationalImportId) {
  console.error("Aucun import national trouvé.");
  process.exit(1);
}
const importInfo = db.prepare("SELECT filename, imported_at, row_count FROM imports WHERE id = ?").get(nationalImportId) as {
  filename: string | null;
  imported_at: string;
  row_count: number;
};
console.log(
  `Import national courant (id=${nationalImportId}) : "${importInfo.filename ?? "(sans nom)"}" importé le ${importInfo.imported_at}, ${importInfo.row_count} ligne(s).\n`
);

for (const departement of departements) {
  console.log(`=== Département ${departement} ===`);

  const total = (
    db.prepare("SELECT COUNT(*) AS c FROM emargements WHERE import_id = ? AND departement = ?").get(nationalImportId, departement) as {
      c: number;
    }
  ).c;

  const avecAcademie = db
    .prepare(
      "SELECT academie, COUNT(*) AS c FROM emargements WHERE import_id = ? AND departement = ? GROUP BY academie"
    )
    .all(nationalImportId, departement) as { academie: string | null; c: number }[];

  console.log(`  Lignes de cet import avec ce département : ${total}`);
  if (total === 0) {
    console.log("  -> Aucun électeur de ce département dans l'import national actuel (indépendant du référentiel).");
  } else {
    for (const row of avecAcademie) {
      console.log(`    academie = ${row.academie === null ? "NULL (non résolu à l'import)" : `"${row.academie}"`} : ${row.c} ligne(s)`);
    }
  }

  const lookup = lookupDepartement(departement);
  console.log(
    lookup
      ? `  Référentiel ACTUEL (ref_departements) pour ce département : académie = "${lookup.academie}", spelc = "${lookup.spelc}"`
      : "  Référentiel ACTUEL (ref_departements) : département absent — toujours non résolu même avec un réimport"
  );
  console.log("");
}

console.log("(Lecture seule — rien n'a été modifié.)");
