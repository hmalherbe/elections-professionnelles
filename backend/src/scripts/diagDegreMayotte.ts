/**
 * Diagnostic en lecture seule (aucune modification) : liste, pour une
 * académie donnée, les lignes de l'import national CCMMEP actuel avec leur
 * établissement ("affectation") et le degré que leur attribue
 * classifyDegreFromEtablissement() (voir services/electeursAcademiques.ts)
 * — pour comprendre pourquoi un degré se retrouve à 0 après "Charger les
 * électeurs des académies".
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagDegreMayotte.ts "Mayotte"
 */
import { db, migrate } from "../db/index.js";
import { currentImportIds } from "../services/stats.js";
import { classifyDegreFromEtablissement } from "../services/electeursAcademiques.js";

migrate();

const academie = process.argv[2];
if (!academie) {
  console.error('Usage : npx tsx src/scripts/diagDegreMayotte.ts "<académie>"');
  process.exit(1);
}

const [nationalImportId] = currentImportIds("national", null);
if (!nationalImportId) {
  console.error("Aucun import national trouvé.");
  process.exit(1);
}

const rows = db
  .prepare(
    "SELECT nom_norm, prenom_norm, affectation, corps FROM emargements WHERE import_id = ? AND academie = ?"
  )
  .all(nationalImportId, academie) as { nom_norm: string; prenom_norm: string; affectation: string | null; corps: string | null }[];

console.log(`${rows.length} électeur(s) pour "${academie}" dans l'import national actuel :\n`);

const parDegre = { "1D": 0, "2D": 0 };
const parEtablissement = new Map<string, { count: number; degre: "1D" | "2D" }>();

for (const row of rows) {
  const degre = classifyDegreFromEtablissement(row.affectation, `${row.nom_norm}|${row.prenom_norm}`);
  parDegre[degre]++;
  const key = row.affectation ?? "(établissement vide)";
  const entry = parEtablissement.get(key) ?? { count: 0, degre };
  entry.count++;
  parEtablissement.set(key, entry);
}

console.log(`Répartition : 1D = ${parDegre["1D"]}, 2D = ${parDegre["2D"]}\n`);
console.log("Détail par établissement (et degré attribué) :");
for (const [etab, { count, degre }] of [...parEtablissement.entries()].sort((a, b) => b[1].count - a[1].count)) {
  console.log(`  [${degre}] ${etab.padEnd(50)} ${count} électeur(s)`);
}

console.log("\n(Lecture seule — rien n'a été modifié.)");
