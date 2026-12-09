/**
 * Diagnostic en lecture seule : liste TOUS les Spelc distincts (avec leur
 * nombre de lignes) actuellement rattachés à une académie donnée dans les
 * émargements — import académique local courant ET fichier national CCMMEP
 * (restreint à cette académie) — pour voir l'intitulé EXACT d'un Spelc
 * visible dans l'UI sans avoir à le deviner (accents, tirets, casse...).
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagSpelcsSousAcademie.ts "La Réunion"
 */
import { db, migrate } from "../db/index.js";
import { currentImportIds } from "../services/stats.js";

migrate();

const academie = process.argv[2];
if (!academie) {
  console.error('Usage : npx tsx src/scripts/diagSpelcsSousAcademie.ts "<académie>"');
  process.exit(1);
}

function printDistinctSpelcs(label: string, ids: number[], extraWhere: string, extraParams: unknown[]) {
  if (ids.length === 0) {
    console.log(`${label} : aucun import trouvé.`);
    return;
  }
  const placeholders = ids.map(() => "?").join(",");
  const rows = db
    .prepare(
      `SELECT spelc, COUNT(*) AS n FROM emargements WHERE import_id IN (${placeholders}) ${extraWhere} GROUP BY spelc ORDER BY n DESC`
    )
    .all(...ids, ...extraParams) as { spelc: string | null; n: number }[];
  console.log(`${label} : ${rows.length} Spelc distinct(s)`);
  for (const r of rows) console.log(`  "${r.spelc ?? "(null)"}" : ${r.n} ligne(s)`);
}

const localIds = currentImportIds("academique", academie);
printDistinctSpelcs(`Import académique local de "${academie}"`, localIds, "", []);

const [nationalImportId] = currentImportIds("national", null);
printDistinctSpelcs(
  `Import national CCMMEP, académie "${academie}"`,
  nationalImportId ? [nationalImportId] : [],
  "AND academie = ?",
  [academie]
);

console.log("\n(Lecture seule — rien n'a été modifié.)");
