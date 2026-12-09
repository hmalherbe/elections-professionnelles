/**
 * Diagnostic en lecture seule (aucune modification) : pourquoi un Spelc
 * apparaît-il rattaché à une académie inattendue dans le tableau
 * "Participation par académie" (cascade par Spelc) ?
 *
 * Pour CHAQUE import académique courant (local, scope='academique') de
 * l'académie donnée, liste les lignes dont le Spelc correspond au nom
 * recherché — avec nom/prénom/affectation, pour voir si c'est une erreur de
 * saisie (mauvais département/code postal classant la personne dans la
 * mauvaise académie) ou une situation réelle. Vérifie aussi le fichier
 * national CCMMEP de cette académie, par comparaison.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagSpelcAcademieMismatch.ts "Normandie" "Centre-Poitou-Charente"
 */
import { db, migrate } from "../db/index.js";
import { currentImportIds } from "../services/stats.js";

migrate();

const academie = process.argv[2];
const spelc = process.argv[3];
if (!academie || !spelc) {
  console.error(
    'Usage : npx tsx src/scripts/diagSpelcAcademieMismatch.ts "<académie>" "<spelc>"'
  );
  process.exit(1);
}

interface Row {
  nom: string;
  prenom: string;
  affectation: string | null;
  degre: string;
  scrutin_type: string | null;
  votant: number;
}

function printRows(label: string, rows: Row[]) {
  console.log(`\n${label} : ${rows.length} ligne(s)`);
  for (const r of rows) {
    console.log(
      `  [${r.degre}] ${r.scrutin_type ?? "(sans scrutin_type)"} — ${r.nom} ${r.prenom} — établissement : ${
        r.affectation ?? "(vide)"
      } — votant : ${r.votant ? "oui" : "non"}`
    );
  }
}

const localIds = currentImportIds("academique", academie);
if (localIds.length === 0) {
  console.log(`Aucun import académique local actuel pour "${academie}".`);
} else {
  const placeholders = localIds.map(() => "?").join(",");
  const localRows = db
    .prepare(
      `SELECT nom, prenom, affectation, degre, scrutin_type, votant
       FROM emargements WHERE import_id IN (${placeholders}) AND spelc = ?`
    )
    .all(...localIds, spelc) as Row[];
  printRows(`Import académique local de "${academie}", lignes avec spelc = "${spelc}"`, localRows);
}

const [nationalImportId] = currentImportIds("national", null);
if (nationalImportId) {
  const nationalRows = db
    .prepare(
      `SELECT nom, prenom, affectation, degre, scrutin_type, votant
       FROM emargements WHERE import_id = ? AND academie = ? AND spelc = ?`
    )
    .all(nationalImportId, academie, spelc) as Row[];
  printRows(`Import national CCMMEP, lignes pour l'académie "${academie}" avec spelc = "${spelc}"`, nationalRows);
} else {
  console.log("Aucun import national trouvé.");
}

console.log("\n(Lecture seule — rien n'a été modifié.)");
