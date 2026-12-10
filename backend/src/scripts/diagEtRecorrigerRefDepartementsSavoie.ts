/**
 * Vérifie l'état ACTUEL de ref_departements pour 73/74, et réapplique la
 * correction spelc -> "Grenoble" si elle a été annulée (probablement par un
 * réimport du référentiel départements/Spelc/académie depuis le fichier
 * Excel source, qui REMPLACE entièrement la table — voir
 * services/reference.ts : tout réimport du fichier source NON corrigé
 * écrase silencieusement cette correction, déjà appliquée directement en
 * base par fixRattacherSavoieSpelcGrenoble.ts). Corrige aussi les émargements
 * des imports les plus récents si nécessaire (comme
 * corrigerEmargementsSpelcGrenoble.ts, mais sur l'état actuel).
 *
 * Mode dry-run par défaut ; ajouter --apply pour appliquer réellement.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagEtRecorrigerRefDepartementsSavoie.ts            (dry-run)
 *   npx tsx src/scripts/diagEtRecorrigerRefDepartementsSavoie.ts --apply    (applique)
 */
import { db, migrate } from "../db/index.js";

migrate();

const DEPARTEMENTS = ["73", "74"];
const SPELC_CIBLE = "Grenoble";
const apply = process.argv.includes("--apply");

console.log("--- ref_departements (référentiel) ---");
for (const departement of DEPARTEMENTS) {
  const row = db.prepare("SELECT spelc, academie FROM ref_departements WHERE departement = ?").get(departement) as
    | { spelc: string; academie: string }
    | undefined;
  if (!row) {
    console.log(`Département ${departement} : ABSENT de ref_departements.`);
    continue;
  }
  if (row.spelc === SPELC_CIBLE) {
    console.log(`Département ${departement} : OK, déjà "${SPELC_CIBLE}" (académie "${row.academie}").`);
    continue;
  }
  console.log(
    `Département ${departement} : REVENU à "${row.spelc}" (académie "${row.academie}") ${
      apply ? `-> recorrigé vers "${SPELC_CIBLE}"` : `-> serait recorrigé vers "${SPELC_CIBLE}" (dry-run)`
    }`
  );
  if (apply) db.prepare("UPDATE ref_departements SET spelc = ? WHERE departement = ?").run(SPELC_CIBLE, departement);
}

console.log("\n--- emargements (déjà importés) ---");
for (const departement of DEPARTEMENTS) {
  const rows = db
    .prepare("SELECT spelc, COUNT(*) AS n FROM emargements WHERE departement = ? GROUP BY spelc")
    .all(departement) as { spelc: string | null; n: number }[];
  const aCorrigerCount = rows.filter((r) => r.spelc !== SPELC_CIBLE).reduce((sum, r) => sum + r.n, 0);
  console.log(`Département ${departement} : ${aCorrigerCount} ligne(s) ${apply ? "corrigée(s)" : "à corriger (dry-run)"}.`);
  if (apply && aCorrigerCount > 0) {
    db.prepare("UPDATE emargements SET spelc = ? WHERE departement = ? AND (spelc IS NULL OR spelc != ?)").run(
      SPELC_CIBLE,
      departement,
      SPELC_CIBLE
    );
  }
}

if (!apply) {
  console.log("\nDry-run — rien n'a été modifié. Relancez avec --apply pour appliquer réellement.");
} else {
  console.log(
    "\nRedémarrez le conteneur backend (docker compose restart backend) pour recharger les caches en mémoire.\n" +
      "ATTENTION : si le fichier Excel référentiel (départements/Spelc/académie) est réimporté sans être corrigé à la " +
      "source, 73/74 repasseront sous Savoie/Haute-Savoie — il faut corriger le fichier source lui-même, pas seulement la base."
  );
}
