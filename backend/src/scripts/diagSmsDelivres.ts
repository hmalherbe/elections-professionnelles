import { db } from "../db/index.js";
import { getBrevoApiKey, fetchSmsEvents } from "../services/brevo.js";

/**
 * Diagnostic : pourquoi la colonne "SMS délivrés" (comptages par journée)
 * reste-t-elle à 0 ? Le statut "delivered" d'un SMS n'est jamais connu à
 * l'envoi (voir services/relanceTracking.ts), il n'arrive qu'après le
 * sondage périodique de l'API Brevo (toutes les 5 min, voir index.ts) ou un
 * clic sur "Vérifier maintenant". Ce script inspecte l'état réel de
 * relance_tracking pour savoir si :
 *  (a) le sondage ne tourne pas / la clé API Brevo manque,
 *  (b) le sondage tourne mais ne trouve jamais d'évènement correspondant,
 *  (c) le sondage trouve bien un statut, mais jamais "delivered" (ex. "sent"
 *      uniquement : le DLR opérateur n'arrive jamais côté Brevo).
 *
 * Usage : npx tsx src/scripts/diagSmsDelivres.ts [scope]
 * (scope = nom du Spelc, optionnel, pour restreindre)
 */
const scope = process.argv[2] || null;

const apiKey = getBrevoApiKey();
console.log(`Clé API Brevo configurée : ${apiKey ? "oui" : "NON — rien ne peut être sondé tant qu'elle ne l'est pas."}\n`);

const whereScope = scope ? "AND scope = ?" : "";
const params = scope ? [scope] : [];

const totalSms = (
  db.prepare(`SELECT COUNT(*) AS n FROM relance_tracking WHERE type = 'sms' AND send_ok = 1 ${whereScope}`).get(...params) as {
    n: number;
  }
).n;
console.log(`SMS envoyés avec succès (send_ok=1) : ${totalSms}`);

const byStatus = db
  .prepare(
    `SELECT COALESCE(delivery_status, '(aucun statut)') AS statut, COUNT(*) AS n
     FROM relance_tracking WHERE type = 'sms' AND send_ok = 1 ${whereScope}
     GROUP BY delivery_status ORDER BY n DESC`
  )
  .all(...params) as { statut: string; n: number }[];
console.log("\nRépartition par delivery_status :");
for (const r of byStatus) console.log(`   ${r.statut} : ${r.n}`);

const noMessageId = (
  db
    .prepare(`SELECT COUNT(*) AS n FROM relance_tracking WHERE type = 'sms' AND send_ok = 1 AND message_id IS NULL ${whereScope}`)
    .get(...params) as { n: number }
).n;
console.log(`\nSMS envoyés SANS message_id (jamais sondables, exclus de pendingRows()) : ${noMessageId}`);

const neverChecked = (
  db
    .prepare(
      `SELECT COUNT(*) AS n FROM relance_tracking WHERE type = 'sms' AND send_ok = 1 AND message_id IS NOT NULL AND last_checked_at IS NULL ${whereScope}`
    )
    .get(...params) as { n: number }
).n;
console.log(`SMS avec message_id mais JAMAIS sondés (last_checked_at NULL) : ${neverChecked}`);

// Échantillon : un tag de campagne SMS récent, pour tester fetchSmsEvents() en direct.
const sample = db
  .prepare(
    `SELECT campagne_tag, message_id, contact, delivery_status, created_at, last_checked_at
     FROM relance_tracking WHERE type = 'sms' AND send_ok = 1 AND message_id IS NOT NULL ${whereScope}
     ORDER BY created_at DESC LIMIT 1`
  )
  .get(...params) as
  | { campagne_tag: string; message_id: string; contact: string; delivery_status: string | null; created_at: string; last_checked_at: string | null }
  | undefined;

if (!sample) {
  console.log("\nAucun SMS avec message_id trouvé : impossible de tester fetchSmsEvents() en direct.");
  process.exit(0);
}

const maskedContact = sample.contact.replace(/.(?=.{2})/g, "*");
console.log(
  `\nÉchantillon le plus récent : tag="${sample.campagne_tag}" contact="${maskedContact}" message_id="${sample.message_id}" delivery_status=${sample.delivery_status ?? "(aucun)"} last_checked_at=${sample.last_checked_at ?? "(jamais)"}`
);

if (!apiKey) process.exit(0);

(async () => {
  const startDate = sample.created_at.slice(0, 10);
  const endDate = new Date().toISOString().slice(0, 10);
  console.log(`\nAppel direct de fetchSmsEvents(tag="${sample.campagne_tag}", ${startDate} -> ${endDate})...`);
  const events = await fetchSmsEvents(apiKey, { tag: sample.campagne_tag, startDate, endDate, limit: 500 });
  console.log(`-> ${events.length} évènement(s) renvoyé(s) par Brevo pour ce tag.`);
  if (events.length > 0) {
    const eventTypes = new Set(events.map((e) => e.event));
    console.log(`   Types d'évènements présents : ${[...eventTypes].join(", ")}`);
    const matched = events.filter(
      (e) => (e.reference && e.reference === sample.message_id) || e.sms === sample.contact || e.phoneNumber === sample.contact
    );
    console.log(`   Évènement(s) correspondant à l'échantillon ci-dessus (par reference/sms/phoneNumber) : ${matched.length}`);
  } else {
    console.log("   (0 évènement : soit l'appel API a échoué silencieusement — voir logs serveur \"Échec récupération évènements SMS Brevo\" — soit Brevo n'a rien à publier pour ce tag/cette période.)");
  }
})();
