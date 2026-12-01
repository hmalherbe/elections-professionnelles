/**
 * Diagnostic en lecture seule (aucune modification) : pour chaque Spelc,
 * indique le sender ID SMS effectivement utilisé (configuré explicitement,
 * ou suggéré automatiquement à partir du nom — voir resolveSmsSender(),
 * backend/src/routes/brevo.ts et lib/smsSender.ts), et signale les cas où la
 * suggestion automatique est tronquée à 11 caractères de façon peu lisible
 * (le nom du Spelc ne tient pas entier après "Spelc" + nettoyage).
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagSmsSenders.ts
 */
import { db, migrate } from "../db/index.js";
import { getSpelcSettings } from "../services/spelcSettings.js";
import { suggestSmsSender } from "../lib/smsSender.js";

migrate();

const spelcs = (db.prepare("SELECT spelc FROM ref_spelc ORDER BY spelc").all() as { spelc: string }[]).map((r) => r.spelc);

console.log(`${spelcs.length} Spelc(s) dans le référentiel.\n`);

for (const spelc of spelcs) {
  const configured = getSpelcSettings(spelc).smsSender;
  const suggestion = suggestSmsSender(spelc);
  const used = configured || suggestion;

  const cleanedFullLength = spelc
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]/g, "").length;
  const tronque = !configured && `Spelc${""}`.length + cleanedFullLength > 11;

  console.log(
    `${spelc.padEnd(45)} -> "${used}"` +
      (configured ? " (configuré explicitement)" : tronque ? " (suggéré, TRONQUÉ — peu lisible)" : " (suggéré, tient entier)")
  );
}

console.log("\n(Lecture seule — rien n'a été modifié.)");
