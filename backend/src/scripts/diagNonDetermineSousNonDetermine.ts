/**
 * Diagnostic en lecture seule : liste les électeurs du fichier national
 * CCMMEP dont ni l'académie ni le Spelc n'ont pu être résolus (département
 * non reconnu par ref_departements, ou non extrait du tout de l'adresse/
 * code postal) — c'est ce qui compose la ligne "Non déterminé" imbriquée
 * sous l'académie "Non déterminé" dans le tableau "Participation par
 * académie". Regroupe par "affectation" pour repérer les cas récurrents
 * (ex. un établissement dont le code postal n'est jamais reconnu).
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagNonDetermineSousNonDetermine.ts
 */
import { db, migrate } from "../db/index.js";
import { currentImportIds } from "../services/stats.js";

migrate();

const [nationalImportId] = currentImportIds("national", null);
if (!nationalImportId) {
  console.error("Aucun import national trouvé.");
  process.exit(1);
}

const rows = db
  .prepare(
    `SELECT nom, prenom, affectation, departement, corps FROM emargements
     WHERE import_id = ? AND academie IS NULL AND spelc IS NULL`
  )
  .all(nationalImportId) as { nom: string; prenom: string; affectation: string | null; departement: string | null; corps: string | null }[];

console.log(`${rows.length} électeur(s) sans académie ni Spelc résolus (import national actuel) :\n`);

const parEtablissement = new Map<string, number>();
for (const r of rows) {
  const key = `${r.affectation ?? "(établissement vide)"} [département "${r.departement ?? "null"}"]`;
  parEtablissement.set(key, (parEtablissement.get(key) ?? 0) + 1);
}

console.log("Regroupés par établissement :");
for (const [key, count] of [...parEtablissement.entries()].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${count.toString().padStart(4)}  ${key}`);
}

console.log("\nDétail (20 premiers) :");
for (const r of rows.slice(0, 20)) {
  console.log(`  ${r.nom} ${r.prenom} — ${r.affectation ?? "(établissement vide)"} — département "${r.departement}" — corps "${r.corps ?? ""}"`);
}

console.log("\n(Lecture seule — rien n'a été modifié.)");
