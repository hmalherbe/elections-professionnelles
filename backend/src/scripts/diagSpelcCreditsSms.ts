import { db } from "../db/index.js";
import { normalizeKey } from "../lib/normalize.js";

/**
 * Diagnostic : compare le nom d'un Spelc tel qu'il figure dans le
 * référentiel (ref_spelc) et dans la table des crédits SMS importée
 * (ref_sms_quota, voir services/reference.ts loadSmsQuotaWorkbook), pour
 * détecter un défaut de correspondance (accent, casse, espace) qui ferait
 * échouer silencieusement le rapprochement (getSmsQuota() fait un
 * WHERE spelc = ? exact, sans COLLATE NOCASE).
 *
 * Usage : npx tsx src/scripts/diagSpelcCreditsSms.ts "Grenoble"
 */
const needle = process.argv[2];
if (!needle) {
  console.error('Usage: npx tsx src/scripts/diagSpelcCreditsSms.ts "<nom du Spelc>"');
  process.exit(1);
}
const needleKey = normalizeKey(needle);

function codepoints(s: string): string {
  return Array.from(s)
    .map((c) => `${c}(U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")})`)
    .join(" ");
}

console.log(`Recherche de "${needle}"...\n`);

const refSpelc = db.prepare("SELECT spelc, academie FROM ref_spelc").all() as { spelc: string; academie: string }[];
const matchesSpelc = refSpelc.filter((r) => normalizeKey(r.spelc).includes(needleKey));
console.log(`-- ref_spelc (référentiel officiel) : ${matchesSpelc.length} correspondance(s)`);
for (const r of matchesSpelc) {
  console.log(`   spelc="${r.spelc}"  academie="${r.academie}"`);
  console.log(`     codepoints: ${codepoints(r.spelc)}`);
}

const refQuota = db.prepare("SELECT spelc, credits, updated_at FROM ref_sms_quota").all() as {
  spelc: string;
  credits: number;
  updated_at: string;
}[];
const matchesQuota = refQuota.filter((r) => normalizeKey(r.spelc).includes(needleKey));
console.log(`\n-- ref_sms_quota (fichier "Crédits SMS par Spelc" importé) : ${matchesQuota.length} correspondance(s)`);
for (const r of matchesQuota) {
  console.log(`   spelc="${r.spelc}"  credits=${r.credits}  updated_at=${r.updated_at}`);
  console.log(`     codepoints: ${codepoints(r.spelc)}`);
}

console.log("\n-- Verdict");
if (matchesSpelc.length === 0) {
  console.log(`Aucun Spelc correspondant à "${needle}" dans le référentiel (ref_spelc).`);
} else if (matchesQuota.length === 0) {
  console.log(`Aucune ligne de crédits SMS importée pour "${needle}" : getSmsQuota() renverra null (pas de plafond, pas bloquant).`);
} else {
  for (const s of matchesSpelc) {
    const exact = matchesQuota.find((q) => q.spelc === s.spelc);
    if (exact) {
      console.log(`OK : "${s.spelc}" correspond EXACTEMENT entre ref_spelc et ref_sms_quota (credits=${exact.credits}).`);
    } else {
      console.log(`MISMATCH : "${s.spelc}" (ref_spelc) n'a AUCUNE ligne strictement identique dans ref_sms_quota.`);
      console.log(`           Lignes proches trouvées dans ref_sms_quota : ${matchesQuota.map((q) => `"${q.spelc}"`).join(", ")}`);
    }
  }
}
