/**
 * Diagnostic en lecture seule (aucune modification) : fait passer une ligne
 * de forme identique à celle du fichier d'import académique réel (avec un
 * vote réel) à travers tout le pipeline — parseEmargementsJson() puis
 * buildEmargementRow() — pour voir exactement où "votant" se perd, puisque
 * parseDateEmargement() seul fonctionne correctement (voir
 * testParseDate.ts). Les nom/prénom/référence sont fictifs — seule la forme
 * du format réel du fichier (champs, format de date) importe ici.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/testBuildRow.ts
 */
import { parseEmargementsJson, buildEmargementRow } from "../parsers/emargements.js";

const raw = {
  items: [
    {
      nomElection: "Commission consultative mixte académique de l'enseignement privé de l'académie de La Réunion",
      nomEtablissement: "Lycée polyvalent privé La Salle Saint Charles Saint Pierre",
      nomCollege: "Professeurs certifiés ens privé EN",
      codePostal: "97458",
      nom: "DUPONT",
      prenom: "MARIE",
      dateEmargement: "03/12/2026 14:51:09",
      referenceBulletin: "EXEMPLE000000000000000000000000",
      statut: "TITULAIRE",
      civilite: "Mme",
    },
  ],
};

const items = parseEmargementsJson(raw);
console.log("Item après parseEmargementsJson :", JSON.stringify(items[0], null, 2));

const row = buildEmargementRow(items[0], {
  forcedDegre: "2D",
  forcedAcademie: "La Réunion",
  scrutinTypeFor1D: "CCMI",
  scrutinTypeFor2D: "CCMA",
});
console.log("\nLigne après buildEmargementRow :", JSON.stringify(row, null, 2));
