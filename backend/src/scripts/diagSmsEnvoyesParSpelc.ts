import { db } from "../db/index.js";

/**
 * Diagnostic : quels Spelc ont déjà réussi à envoyer au moins un SMS
 * (relance réelle ou test) ? Voir diagSmsDelivres.ts pour aller plus loin
 * sur le suivi de livraison d'un Spelc en particulier.
 *
 * Usage : npx tsx src/scripts/diagSmsEnvoyesParSpelc.ts
 */
const rows = db
  .prepare(
    `SELECT scope,
            SUM(CASE WHEN send_ok = 1 AND test_mode = 0 THEN 1 ELSE 0 END) AS reel_ok,
            SUM(CASE WHEN send_ok = 1 AND test_mode = 1 THEN 1 ELSE 0 END) AS test_ok,
            SUM(CASE WHEN send_ok = 0 THEN 1 ELSE 0 END) AS echecs,
            SUM(CASE WHEN send_ok = 1 AND delivery_status = 'delivered' THEN 1 ELSE 0 END) AS delivres
     FROM relance_tracking
     WHERE type = 'sms'
     GROUP BY scope
     ORDER BY reel_ok DESC, test_ok DESC, scope`
  )
  .all() as { scope: string; reel_ok: number; test_ok: number; echecs: number; delivres: number }[];

if (rows.length === 0) {
  console.log("Aucune ligne de suivi SMS (type='sms') en base, pour aucun Spelc.");
  process.exit(0);
}

console.log(`${rows.length} Spelc ayant au moins une tentative d'envoi SMS (réelle ou test) :\n`);
console.log("Spelc".padEnd(35), "Réel OK".padStart(8), "Test OK".padStart(8), "Échecs".padStart(8), "Délivrés".padStart(9));
for (const r of rows) {
  console.log(
    r.scope.padEnd(35),
    String(r.reel_ok).padStart(8),
    String(r.test_ok).padStart(8),
    String(r.echecs).padStart(8),
    String(r.delivres).padStart(9)
  );
}

const anyRealOk = rows.some((r) => r.reel_ok > 0);
const anyTestOk = rows.some((r) => r.test_ok > 0);
console.log("\n-- Résumé");
console.log(`Au moins un SMS réel réussi, tous Spelc confondus : ${anyRealOk ? "OUI" : "NON"}`);
console.log(`Au moins un SMS de TEST réussi, tous Spelc confondus : ${anyTestOk ? "OUI" : "NON"}`);
