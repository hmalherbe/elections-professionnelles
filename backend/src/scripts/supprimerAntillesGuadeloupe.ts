/**
 * Retire du scrutin académique local de "Guadeloupe" les lignes du Spelc
 * "Antilles" — même situation que La Réunion (voir
 * supprimerAntillesLaReunion.ts) et que CNED/Réseau Canopé dans Normandie
 * (supprimerCnedCanopeNormandie.ts) : changer la colonne academie de ces
 * lignes ne les sort pas de la cascade "Participation par académie", qui
 * groupe par IMPORT (celui de "Guadeloupe"), pas par la valeur de la
 * colonne academie de chaque ligne.
 *
 * Mode dry-run par défaut ; ajouter --apply pour supprimer réellement.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/supprimerAntillesGuadeloupe.ts            (dry-run)
 *   npx tsx src/scripts/supprimerAntillesGuadeloupe.ts --apply    (applique)
 */
import { db, migrate } from "../db/index.js";
import { currentImportIds } from "../services/stats.js";

migrate();

const ACADEMIE = "Guadeloupe";
const SPELC = "Antilles";
const apply = process.argv.includes("--apply");

const ids = currentImportIds("academique", ACADEMIE);
if (ids.length === 0) {
  console.log(`Aucun import académique local actuel pour "${ACADEMIE}".`);
  process.exit(0);
}
const placeholders = ids.map(() => "?").join(",");

const rows = db
  .prepare(`SELECT id, nom, prenom, affectation FROM emargements WHERE import_id IN (${placeholders}) AND spelc = ?`)
  .all(...ids, SPELC) as { id: number; nom: string; prenom: string; affectation: string | null }[];

if (rows.length === 0) {
  console.log(`Aucune ligne "${SPELC}" trouvée dans l'import académique local actuel de "${ACADEMIE}" — rien à faire.`);
  process.exit(0);
}

console.log(`${rows.length} ligne(s) ${apply ? "à supprimer" : "seraient supprimées (dry-run)"} :`);
for (const r of rows) console.log(`  ${r.nom} ${r.prenom} — ${r.affectation ?? "(établissement vide)"}`);

if (!apply) {
  console.log("\nDry-run — rien n'a été modifié. Relancez avec --apply pour supprimer réellement.");
  process.exit(0);
}

const result = db.prepare(`DELETE FROM emargements WHERE id IN (${rows.map(() => "?").join(",")})`).run(...rows.map((r) => r.id));

console.log(`\n${result.changes} ligne(s) supprimée(s).`);
console.log("Redémarrez le conteneur backend (docker compose restart backend) pour recharger les caches en mémoire.");
