/**
 * Diagnostic en lecture seule (aucune modification) : inspecte les lignes
 * RÉELLEMENT stockées en base pour le dernier import académique d'une
 * académie/degré donnés — contrairement aux scripts précédents qui
 * simulaient des données, celui-ci lit ce qui a vraiment été inséré par le
 * dernier import réel, pour voir si date_emargement est bien vide pour
 * toutes les lignes ou si un sous-ensemble a une valeur (et laquelle).
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagDerniereLigneReunion.ts "La Réunion" 2D
 */
import { db, migrate } from "../db/index.js";

migrate();

const academie = process.argv[2];
const degre = process.argv[3];
if (!academie || !degre) {
  console.error('Usage : npx tsx src/scripts/diagDerniereLigneReunion.ts "<académie>" <1D|2D>');
  process.exit(1);
}

const importRow = db
  .prepare(
    "SELECT id, filename, imported_at, row_count FROM imports WHERE scope = 'academique' AND academie = ? AND degre = ? ORDER BY id DESC LIMIT 1"
  )
  .get(academie, degre) as { id: number; filename: string | null; imported_at: string; row_count: number } | undefined;

if (!importRow) {
  console.log(`Aucun import académique trouvé pour ${academie} / ${degre}.`);
  process.exit(0);
}

console.log(
  `Dernier import : id=${importRow.id}, fichier="${importRow.filename}", importé le ${importRow.imported_at}, row_count=${importRow.row_count}\n`
);

const total = (db.prepare("SELECT COUNT(*) AS c FROM emargements WHERE import_id = ?").get(importRow.id) as { c: number }).c;
const votants = (
  db.prepare("SELECT COUNT(*) AS c FROM emargements WHERE import_id = ? AND votant = 1").get(importRow.id) as { c: number }
).c;
console.log(`Lignes en base pour cet import : ${total}, dont votant=1 : ${votants}\n`);

const nonNullDates = db
  .prepare("SELECT nom, prenom, date_emargement FROM emargements WHERE import_id = ? AND date_emargement IS NOT NULL LIMIT 5")
  .all(importRow.id) as { nom: string; prenom: string; date_emargement: string }[];
console.log(`Échantillon de lignes avec date_emargement non NULL (max 5) : ${nonNullDates.length} trouvée(s)`);
for (const r of nonNullDates) {
  console.log(`  ${r.nom} ${r.prenom} -> ${r.date_emargement}`);
}

const sample = db.prepare("SELECT nom, prenom, date_emargement, votant FROM emargements WHERE import_id = ? LIMIT 3").all(importRow.id) as {
  nom: string;
  prenom: string;
  date_emargement: string | null;
  votant: number;
}[];
console.log("\nÉchantillon brut des 3 premières lignes de cet import :");
for (const r of sample) {
  console.log(`  ${JSON.stringify(r)}`);
}

console.log("\n(Lecture seule — rien n'a été modifié.)");
