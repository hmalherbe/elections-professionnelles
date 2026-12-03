/**
 * Diagnostic en lecture seule (aucune modification) : pour chaque doublon
 * 1er/2nd degré d'une académie (voir findCrossDegreDuplicates()), affiche
 * le détail (établissement, corps) de chacune de ses deux lignes — pour
 * juger si c'est un vrai cumul de poste plausible (ex. même type
 * d'établissement/corps proche dans les deux degrés) ou un mélange de
 * fichiers (ex. établissements manifestement du mauvais degré).
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagDetailDoublons.ts "Guyane" "La Réunion"
 */
import { db, migrate } from "../db/index.js";
import { findCrossDegreDuplicates } from "../services/imports.js";

migrate();

const academies = process.argv.slice(2);
if (academies.length === 0) {
  console.error('Usage : npx tsx src/scripts/diagDetailDoublons.ts "<académie 1>" ["<académie 2>" ...]');
  process.exit(1);
}

for (const academie of academies) {
  const doublons = findCrossDegreDuplicates(academie);
  console.log(`=== ${academie} : ${doublons.length} doublon(s) ===`);

  const ids = db
    .prepare(
      `SELECT i.id FROM imports i
       INNER JOIN (
         SELECT degre, MAX(id) AS max_id FROM imports
         WHERE scope = 'academique' AND academie = ? GROUP BY degre
       ) latest ON latest.degre = i.degre AND latest.max_id = i.id
       WHERE i.scope = 'academique' AND i.academie = ?`
    )
    .all(academie, academie) as { id: number }[];
  const placeholders = ids.map(() => "?").join(",");

  for (const d of doublons) {
    const lignes = db
      .prepare(
        `SELECT degre, affectation, corps, votant FROM emargements
         WHERE import_id IN (${placeholders}) AND nom = ? AND prenom = ?`
      )
      .all(...ids.map((r) => r.id), d.nom, d.prenom) as {
      degre: string;
      affectation: string | null;
      corps: string | null;
      votant: number;
    }[];
    console.log(`  ${d.nom} ${d.prenom} :`);
    for (const l of lignes) {
      console.log(`    [${l.degre}] établissement="${l.affectation}" corps="${l.corps}" votant=${l.votant}`);
    }
  }
  console.log("");
}

console.log("(Lecture seule — rien n'a été modifié.)");
