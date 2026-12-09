/**
 * Rattache les départements 73 (Savoie) et 74 (Haute-Savoie) à l'académie
 * "Grenoble" dans le référentiel ref_departements — ne touche QUE la colonne
 * academie, jamais spelc (laissé tel quel, qu'il soit déjà correct ou non :
 * ce script ne sait pas quel Spelc leur attribuer s'il n'est pas déjà
 * renseigné).
 *
 * Mode dry-run par défaut (affiche l'état actuel, ne modifie rien) ;
 * ajouter --apply pour appliquer réellement. Si un des deux départements
 * est absent de la table, il est signalé et ignoré (ce script ne peut pas
 * deviner son Spelc pour créer la ligne).
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/fixRattacherSavoieGrenoble.ts            (dry-run)
 *   npx tsx src/scripts/fixRattacherSavoieGrenoble.ts --apply    (applique)
 */
import { db, migrate } from "../db/index.js";

migrate();

const DEPARTEMENTS = ["73", "74"];
const ACADEMIE_CIBLE = "Grenoble";
const apply = process.argv.includes("--apply");

for (const departement of DEPARTEMENTS) {
  const row = db
    .prepare("SELECT spelc, academie FROM ref_departements WHERE departement = ?")
    .get(departement) as { spelc: string; academie: string } | undefined;

  if (!row) {
    console.log(`Département ${departement} : ABSENT de ref_departements — impossible de le créer sans connaître son Spelc, ignoré.`);
    continue;
  }

  if (row.academie === ACADEMIE_CIBLE) {
    console.log(`Département ${departement} : déjà rattaché à "${ACADEMIE_CIBLE}" (Spelc "${row.spelc}"), rien à faire.`);
    continue;
  }

  console.log(
    `Département ${departement} : académie actuelle "${row.academie}" (Spelc "${row.spelc}") ${
      apply ? `-> corrigé vers "${ACADEMIE_CIBLE}"` : `-> serait corrigé vers "${ACADEMIE_CIBLE}" (dry-run)`
    }`
  );
  if (apply) {
    db.prepare("UPDATE ref_departements SET academie = ? WHERE departement = ?").run(ACADEMIE_CIBLE, departement);
  }
}

if (!apply) {
  console.log("\nDry-run — rien n'a été modifié. Relancez avec --apply pour appliquer réellement.");
} else {
  console.log("\nRedémarrez le conteneur backend (docker compose restart backend) pour recharger les caches en mémoire.");
}
