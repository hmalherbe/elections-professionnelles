import { db } from "../db/index.js";

/**
 * Diagnostic : répartition exacte des erreurs mail (hardBounces, blocked,
 * invalid, spam, softBounces) par jour — pour voir ce qui compose le taux
 * d'erreur mail observé dans "Relances par jour et par Spelc" (carte
 * agrégée, qui ne montre que le total). Un taux de 0,2-0,6% est a priori
 * normal pour du mail (adresses obsolètes/pleines), sauf si un statut
 * particulier domine anormalement ou grossit dans le temps.
 *
 * Usage : npx tsx src/scripts/diagMailErreurs.ts
 */
const rows = db
  .prepare(
    `SELECT date(created_at) AS date,
            COALESCE(delivery_status, '(aucun statut)') AS statut,
            COUNT(*) AS n
     FROM relance_tracking
     WHERE type = 'mail' AND send_ok = 1 AND test_mode = 0
       AND delivery_status IN ('hardBounces', 'blocked', 'invalid', 'spam', 'softBounces')
     GROUP BY date(created_at), delivery_status
     ORDER BY date(created_at), n DESC`
  )
  .all() as { date: string; statut: string; n: number }[];

const totalParJour = db
  .prepare(
    `SELECT date(created_at) AS date, COUNT(*) AS n
     FROM relance_tracking
     WHERE type = 'mail' AND send_ok = 1 AND test_mode = 0
     GROUP BY date(created_at)
     ORDER BY date(created_at)`
  )
  .all() as { date: string; n: number }[];
const totalMap = new Map(totalParJour.map((r) => [r.date, r.n]));

if (rows.length === 0) {
  console.log("Aucune erreur mail (hard/soft bounce, blocked, invalid, spam) détectée.");
  process.exit(0);
}

const byDate = new Map<string, { statut: string; n: number }[]>();
for (const r of rows) {
  if (!byDate.has(r.date)) byDate.set(r.date, []);
  byDate.get(r.date)!.push({ statut: r.statut, n: r.n });
}

for (const [date, statuts] of byDate.entries()) {
  const total = totalMap.get(date) ?? 0;
  const totalErreurs = statuts.reduce((s, r) => s + r.n, 0);
  console.log(`${date} : ${totalErreurs}/${total} mails en erreur (${total > 0 ? ((totalErreurs / total) * 100).toFixed(2) : 0}%)`);
  for (const { statut, n } of statuts) {
    console.log(`   ${statut} : ${n}`);
  }
}
