/**
 * Rattache les départements 73 (Savoie) et 74 (Haute-Savoie) au Spelc
 * "Grenoble" dans ref_departements — change la colonne spelc (pas
 * l'académie, déjà correcte : voir fixRattacherSavoieGrenoble.ts). Les
 * futurs électeurs de ces 2 départements seront donc rattachés au Spelc
 * "Grenoble" plutôt qu'à "Savoie"/"Haute-Savoie" (voir lib/departement.ts +
 * services/reference.ts lookupDepartement).
 *
 * Ne touche ni ref_spelc (liste des noms de Spelc connus — "Savoie"/
 * "Haute-Savoie" y restent, juste sans département rattaché), ni la table
 * adherents (les adhérents déjà déclarés sous "Savoie"/"Haute-Savoie" ne
 * sont PAS déplacés vers "Grenoble" automatiquement).
 *
 * Mode dry-run par défaut ; ajouter --apply pour appliquer réellement.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/fixRattacherSavoieSpelcGrenoble.ts            (dry-run)
 *   npx tsx src/scripts/fixRattacherSavoieSpelcGrenoble.ts --apply    (applique)
 */
import { db, migrate } from "../db/index.js";

migrate();

const DEPARTEMENTS = ["73", "74"];
const SPELC_CIBLE = "Grenoble";
const apply = process.argv.includes("--apply");

for (const departement of DEPARTEMENTS) {
  const row = db
    .prepare("SELECT spelc, academie FROM ref_departements WHERE departement = ?")
    .get(departement) as { spelc: string; academie: string } | undefined;

  if (!row) {
    console.log(`Département ${departement} : ABSENT de ref_departements — rien à faire.`);
    continue;
  }

  if (row.spelc === SPELC_CIBLE) {
    console.log(`Département ${departement} : déjà rattaché au Spelc "${SPELC_CIBLE}" (académie "${row.academie}"), rien à faire.`);
    continue;
  }

  console.log(
    `Département ${departement} : Spelc actuel "${row.spelc}" (académie "${row.academie}") ${
      apply ? `-> rattaché au Spelc "${SPELC_CIBLE}"` : `-> serait rattaché au Spelc "${SPELC_CIBLE}" (dry-run)`
    }`
  );
  if (apply) {
    db.prepare("UPDATE ref_departements SET spelc = ? WHERE departement = ?").run(SPELC_CIBLE, departement);
  }
}

if (!apply) {
  console.log("\nDry-run — rien n'a été modifié. Relancez avec --apply pour appliquer réellement.");
} else {
  console.log("\nRedémarrez le conteneur backend (docker compose restart backend) pour recharger les caches en mémoire.");
}
