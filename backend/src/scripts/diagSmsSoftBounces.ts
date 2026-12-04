import { db } from "../db/index.js";
import { getGlobalSmsSender } from "../services/brevo.js";

/**
 * Diagnostic : le taux de softBounces (51% observé sur Gironde, 2026-12-03)
 * est-il généralisé à tous les Spelc, ou isolé ? Un taux élevé et uniforme
 * pointe plutôt vers l'ID expéditeur SMS (alphanumérique) non validé auprès
 * des opérateurs français — un seul expéditeur global est désormais
 * configuré pour tous les Spelc (voir services/brevo.ts getGlobalSmsSender),
 * donc un souci de validation toucherait tout le monde de façon uniforme.
 * Un taux très variable d'un Spelc à l'autre pointerait plutôt vers la
 * qualité des numéros de mobile saisis (mauvais format, faux numéros...).
 *
 * Usage : npx tsx src/scripts/diagSmsSoftBounces.ts
 */
console.log(`Expéditeur SMS configuré (global, tous Spelc) : "${getGlobalSmsSender() ?? "(aucun)"}"\n`);

const rows = db
  .prepare(
    `SELECT scope,
            COUNT(*) AS total,
            SUM(CASE WHEN delivery_status = 'delivered' THEN 1 ELSE 0 END) AS delivres,
            SUM(CASE WHEN delivery_status = 'softBounces' THEN 1 ELSE 0 END) AS soft_bounces,
            SUM(CASE WHEN delivery_status IN ('hardBounces', 'blocked') THEN 1 ELSE 0 END) AS hard_bounces,
            SUM(CASE WHEN delivery_status = 'sent' THEN 1 ELSE 0 END) AS sent_en_attente,
            SUM(CASE WHEN delivery_status IS NULL THEN 1 ELSE 0 END) AS sans_statut
     FROM relance_tracking
     WHERE type = 'sms' AND send_ok = 1 AND test_mode = 0
     GROUP BY scope
     HAVING total > 0
     ORDER BY total DESC`
  )
  .all() as {
  scope: string;
  total: number;
  delivres: number;
  soft_bounces: number;
  hard_bounces: number;
  sent_en_attente: number;
  sans_statut: number;
}[];

if (rows.length === 0) {
  console.log("Aucun SMS réel envoyé avec succès, pour aucun Spelc.");
  process.exit(0);
}

console.log(
  "Spelc".padEnd(35),
  "Total".padStart(6),
  "Délivrés".padStart(9),
  "% délivré".padStart(10),
  "SoftB.".padStart(7),
  "% softB.".padStart(9),
  "HardB.".padStart(7),
  "Sent".padStart(5),
  "Sans statut".padStart(12)
);
let totalAll = 0;
let delivresAll = 0;
let softAll = 0;
for (const r of rows) {
  totalAll += r.total;
  delivresAll += r.delivres;
  softAll += r.soft_bounces;
  console.log(
    r.scope.padEnd(35),
    String(r.total).padStart(6),
    String(r.delivres).padStart(9),
    `${((r.delivres / r.total) * 100).toFixed(0)}%`.padStart(10),
    String(r.soft_bounces).padStart(7),
    `${((r.soft_bounces / r.total) * 100).toFixed(0)}%`.padStart(9),
    String(r.hard_bounces).padStart(7),
    String(r.sent_en_attente).padStart(5),
    String(r.sans_statut).padStart(12)
  );
}

console.log("\n-- Résumé global");
console.log(`Total SMS réels envoyés : ${totalAll}`);
console.log(`Taux de délivrance global : ${((delivresAll / totalAll) * 100).toFixed(1)}%`);
console.log(`Taux de softBounces global : ${((softAll / totalAll) * 100).toFixed(1)}%`);

const tauxParSpelc = rows.map((r) => r.soft_bounces / r.total);
const min = Math.min(...tauxParSpelc);
const max = Math.max(...tauxParSpelc);
console.log(`Écart du taux de softBounces entre Spelc : ${(min * 100).toFixed(0)}% à ${(max * 100).toFixed(0)}%`);
console.log(
  max - min < 0.2
    ? "-> Taux relativement UNIFORME entre Spelc : cohérent avec un souci global (ex. ID expéditeur non validé en France)."
    : "-> Taux très VARIABLE selon le Spelc : regarder plutôt la qualité des numéros de mobile de ce Spelc en particulier."
);
