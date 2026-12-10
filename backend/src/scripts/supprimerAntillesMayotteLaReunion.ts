/**
 * Nettoyage ponctuel de l'import académique local ACTUEL de "La Réunion" :
 * retire les lignes "Antilles" (revenues après un réimport, voir
 * supprimerAntillesLaReunion.ts) et "Mayotte" (jusqu'ici seulement masquée
 * à l'affichage, voir components/PivotTree.tsx). Désormais exclues
 * automatiquement à chaque futur import (voir
 * services/imports.ts#SPELC_EXCLUS_IMPORT_ACADEMIQUE) — ce script ne sert
 * qu'à nettoyer l'import déjà en base aujourd'hui, une seule fois.
 *
 * Mode dry-run par défaut ; ajouter --apply pour supprimer réellement.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/supprimerAntillesMayotteLaReunion.ts            (dry-run)
 *   npx tsx src/scripts/supprimerAntillesMayotteLaReunion.ts --apply    (applique)
 */
import { db, migrate } from "../db/index.js";
import { currentImportIds } from "../services/stats.js";

migrate();

const ACADEMIE = "La Réunion";
const SPELCS = ["Antilles", "Mayotte"];
const apply = process.argv.includes("--apply");

const ids = currentImportIds("academique", ACADEMIE);
if (ids.length === 0) {
  console.log(`Aucun import académique local actuel pour "${ACADEMIE}".`);
  process.exit(0);
}
const idPlaceholders = ids.map(() => "?").join(",");
const spelcPlaceholders = SPELCS.map(() => "?").join(",");

const rows = db
  .prepare(
    `SELECT id, spelc, nom, prenom, affectation FROM emargements
     WHERE import_id IN (${idPlaceholders}) AND spelc IN (${spelcPlaceholders})`
  )
  .all(...ids, ...SPELCS) as { id: number; spelc: string; nom: string; prenom: string; affectation: string | null }[];

if (rows.length === 0) {
  console.log(`Aucune ligne ${SPELCS.join("/")} trouvée dans l'import académique local actuel de "${ACADEMIE}" — rien à faire.`);
  process.exit(0);
}

console.log(`${rows.length} ligne(s) ${apply ? "à supprimer" : "seraient supprimées (dry-run)"} :`);
for (const r of rows) console.log(`  [${r.spelc}] ${r.nom} ${r.prenom} — ${r.affectation ?? "(établissement vide)"}`);

if (!apply) {
  console.log("\nDry-run — rien n'a été modifié. Relancez avec --apply pour supprimer réellement.");
  process.exit(0);
}

const result = db.prepare(`DELETE FROM emargements WHERE id IN (${rows.map(() => "?").join(",")})`).run(...rows.map((r) => r.id));

console.log(`\n${result.changes} ligne(s) supprimée(s).`);
console.log("Redémarrez le conteneur backend (docker compose restart backend) pour recharger les caches en mémoire.");
