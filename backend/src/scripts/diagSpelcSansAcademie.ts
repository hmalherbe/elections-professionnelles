import { db } from "../db/index.js";

/**
 * Diagnostic : liste tous les Spelc du référentiel (ref_spelc) dont le
 * champ academie est vide ou NULL — ce champ est utilisé pour toutes les
 * vues filtrées par académie côté admin académique (voir ref_spelc dans
 * db/index.ts) ; un Spelc sans académie renseignée y sera invisible ou mal
 * classé, même si tout fonctionne correctement par ailleurs côté crédits
 * SMS (qui ne dépendent que du nom de Spelc, pas de l'académie).
 *
 * Usage : npx tsx src/scripts/diagSpelcSansAcademie.ts
 */
const rows = db.prepare("SELECT spelc, accord, academie FROM ref_spelc ORDER BY spelc").all() as {
  spelc: string;
  accord: string;
  academie: string;
}[];

const sansAcademie = rows.filter((r) => !r.academie || r.academie.trim() === "");

console.log(`${rows.length} Spelc dans le référentiel (ref_spelc).\n`);

if (sansAcademie.length === 0) {
  console.log("Aucun Spelc sans académie renseignée.");
} else {
  console.log(`${sansAcademie.length} Spelc SANS académie renseignée :`);
  for (const r of sansAcademie) {
    console.log(`   spelc="${r.spelc}"  accord="${r.accord}"`);
  }
}
