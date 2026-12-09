/**
 * Déplace les adhérents déclarés sous les Spelc "Savoie" et "Haute-Savoie"
 * vers le Spelc "Grenoble" (suite au rattachement des départements 73/74 au
 * Spelc Grenoble dans le référentiel, voir fixRattacherSavoieSpelcGrenoble.ts
 * — celui-ci ne change que les FUTURS rattachements d'électeurs, pas les
 * adhérents déjà déclarés).
 *
 * Déplace aussi les rapprochements approximatifs validés
 * (adherent_fuzzy_matches), ancrés sur l'identité spelc+nom/prénom de
 * l'adhérent (voir db/index.ts) — sans ça, un rapprochement déjà validé
 * deviendrait orphelin (son spelc ne correspondrait plus à celui de
 * l'adhérent) et cesserait de compter dans adherentExistsClause(). Fait
 * ligne par ligne (pas un UPDATE en masse) pour isoler proprement un
 * éventuel conflit d'unicité (spelc, nom/prénom adhérent, nom/prénom
 * candidat) si "Grenoble" avait par coïncidence déjà exactement la même
 * suggestion — signalé et ignoré plutôt que de faire échouer tout le lot.
 *
 * Mode dry-run par défaut ; ajouter --apply pour appliquer réellement.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/deplacerAdherentsSavoieVersGrenoble.ts            (dry-run)
 *   npx tsx src/scripts/deplacerAdherentsSavoieVersGrenoble.ts --apply    (applique)
 */
import { db, migrate } from "../db/index.js";

migrate();

const SPELCS_SOURCE = ["Savoie", "Haute-Savoie"];
const SPELC_CIBLE = "Grenoble";
const apply = process.argv.includes("--apply");

for (const spelcSource of SPELCS_SOURCE) {
  const adherents = db.prepare("SELECT COUNT(*) AS n FROM adherents WHERE spelc = ?").get(spelcSource) as { n: number };
  console.log(`Spelc "${spelcSource}" : ${adherents.n} adhérent(s) ${apply ? "déplacé(s)" : "à déplacer (dry-run)"} vers "${SPELC_CIBLE}".`);
  if (apply && adherents.n > 0) {
    db.prepare("UPDATE adherents SET spelc = ? WHERE spelc = ?").run(SPELC_CIBLE, spelcSource);
  }

  const fuzzyRows = db
    .prepare(
      "SELECT id, adherent_nom_norm, adherent_prenom_norm, candidate_nom_norm, candidate_prenom_norm FROM adherent_fuzzy_matches WHERE spelc = ?"
    )
    .all(spelcSource) as {
    id: number;
    adherent_nom_norm: string;
    adherent_prenom_norm: string;
    candidate_nom_norm: string;
    candidate_prenom_norm: string;
  }[];
  console.log(`  + ${fuzzyRows.length} rapprochement(s) approximatif(s) associé(s).`);

  if (!apply) continue;

  let moved = 0;
  let skipped = 0;
  for (const row of fuzzyRows) {
    try {
      db.prepare("UPDATE adherent_fuzzy_matches SET spelc = ? WHERE id = ?").run(SPELC_CIBLE, row.id);
      moved++;
    } catch (err) {
      skipped++;
      console.log(
        `  ! Conflit ignoré pour "${row.adherent_nom_norm} ${row.adherent_prenom_norm}" / candidat "${row.candidate_nom_norm} ${row.candidate_prenom_norm}" : ${
          (err as Error).message
        }`
      );
    }
  }
  if (apply) console.log(`  -> ${moved} rapprochement(s) déplacé(s), ${skipped} ignoré(s) (conflit).`);
}

if (!apply) {
  console.log("\nDry-run — rien n'a été modifié. Relancez avec --apply pour appliquer réellement.");
} else {
  console.log("\nRedémarrez le conteneur backend (docker compose restart backend) pour recharger les caches en mémoire.");
}
