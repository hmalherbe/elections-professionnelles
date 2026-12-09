/**
 * Corrige le Spelc stocké sur les émargements déjà importés pour les
 * départements 73 (Savoie) et 74 (Haute-Savoie) — fixRattacherSavoieSpelcGrenoble.ts
 * a changé le référentiel (ref_departements), et deplacerAdherentsSavoieVersGrenoble.ts
 * a déplacé les adhérents déjà déclarés, mais ni l'un ni l'autre ne touche
 * emargements : son spelc (et son académie) sont figés à l'import, dérivés
 * du référentiel TEL QU'IL ÉTAIT à ce moment-là (voir
 * parsers/emargements.ts#buildRow). Un fichier déjà importé avant le
 * changement de référentiel garde donc l'ancien Spelc "Savoie"/
 * "Haute-Savoie" tant qu'il n'est pas corrigé ici ou réimporté — ce qui
 * empêchait la carte "Participation par établissement" de faire apparaître
 * les établissements du 74 sous le compte Grenoble.
 *
 * Ne touche que la colonne spelc (l'académie de ces départements était
 * déjà correcte avant même ces changements, voir
 * fixRattacherSavoieGrenoble.ts). Mode dry-run par défaut.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/corrigerEmargementsSpelcGrenoble.ts            (dry-run)
 *   npx tsx src/scripts/corrigerEmargementsSpelcGrenoble.ts --apply    (applique)
 */
import { db, migrate } from "../db/index.js";

migrate();

const DEPARTEMENTS = ["73", "74"];
const SPELC_CIBLE = "Grenoble";
const apply = process.argv.includes("--apply");

for (const departement of DEPARTEMENTS) {
  const rows = db
    .prepare("SELECT spelc, COUNT(*) AS n FROM emargements WHERE departement = ? GROUP BY spelc")
    .all(departement) as { spelc: string | null; n: number }[];

  if (rows.length === 0) {
    console.log(`Département ${departement} : aucune ligne d'émargement trouvée.`);
    continue;
  }

  console.log(`Département ${departement} :`);
  for (const r of rows) {
    console.log(`  Spelc "${r.spelc ?? "(null)"}" : ${r.n} ligne(s)`);
  }

  const aCorrigerCount = rows.filter((r) => r.spelc !== SPELC_CIBLE).reduce((sum, r) => sum + r.n, 0);
  console.log(
    `  -> ${aCorrigerCount} ligne(s) ${apply ? "corrigée(s)" : "à corriger (dry-run)"} vers le Spelc "${SPELC_CIBLE}".`
  );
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
  console.log("\nRedémarrez le conteneur backend (docker compose restart backend) pour recharger les caches en mémoire.");
}
