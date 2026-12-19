/**
 * Test de bout en bout, en conditions réelles (vrai serveur HTTP éphémère,
 * vrai routeur candidats.ts, vrais tokens JWT), de l'import de liste de
 * candidats (CSV) en plus de la saisie manuelle — demande du 2026-12-19.
 * Seed des comptes de test, exécute les contrôles, puis supprime tout ce
 * qu'il a créé, qu'il ait réussi ou échoué.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/testCandidatsImport.ts
 */
import express from "express";
import bcrypt from "bcryptjs";
import { db, migrate } from "../db/index.js";
import { signToken, type AuthUser } from "../middleware/auth.js";
import candidatsRoutes from "../routes/candidats.js";

migrate();

let failures = 0;
function check(label: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "✅" : "❌"} ${label}${detail ? " — " + detail : ""}`);
  if (!ok) failures++;
}

const SPELC_A = "ZZ_TEST_CAND_A";
const SPELC_B = "ZZ_TEST_CAND_B";
const EMAILS = { a: "test-cand-import-a@exemple-test.fr", b: "test-cand-import-b@exemple-test.fr", g: "test-cand-import-g@exemple-test.fr" };

function cleanup() {
  db.prepare("DELETE FROM candidats WHERE spelc IN (?, ?)").run(SPELC_A, SPELC_B);
  db.prepare(`DELETE FROM users WHERE email IN (${Object.values(EMAILS).map(() => "?").join(",")})`).run(...Object.values(EMAILS));
}
cleanup();

function makeUser(email: string, role: "admin_spelc" | "admin_general", spelc: string | null): AuthUser {
  db.prepare(
    "INSERT INTO users (email, password_hash, role, academie, spelc, nom, prenom, notification_channel) VALUES (?, ?, ?, NULL, ?, 'TEST', 'TEST', 'none')"
  ).run(email, bcrypt.hashSync("x", 4), role, spelc);
  const row = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: number };
  return { id: row.id, email, role, academie: null, spelc, mustChangePassword: false };
}

const userA = makeUser(EMAILS.a, "admin_spelc", SPELC_A);
const userB = makeUser(EMAILS.b, "admin_spelc", SPELC_B);
const userGeneral = makeUser(EMAILS.g, "admin_general", null);

function authHeaders(user: AuthUser): Record<string, string> {
  return { Authorization: `Bearer ${signToken(user)}` };
}

async function run() {
  const app = express();
  app.use(express.json());
  app.use("/api/candidats", candidatsRoutes);
  const server = app.listen(0);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Échec du démarrage du serveur de test.");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    interface CandidatRow {
      id: number;
      spelc: string;
      scrutin: string;
      rang: number;
      nom: string;
      prenom: string;
      college: string | null;
    }

    async function listCandidats(user: AuthUser, scrutin: string): Promise<CandidatRow[]> {
      const r = await fetch(`${base}/api/candidats?scrutin=${scrutin}`, { headers: authHeaders(user) });
      return ((await r.json()) as { candidats: CandidatRow[] }).candidats;
    }

    async function importCsv(user: AuthUser, scrutin: string, csv: string) {
      const form = new FormData();
      form.append("file", new Blob([csv], { type: "text/csv" }), "liste.csv");
      form.append("scrutin", scrutin);
      const res = await fetch(`${base}/api/candidats/import`, { method: "POST", headers: authHeaders(user), body: form });
      return { status: res.status, body: (await res.json()) as { count?: number; errors?: { row: number; message: string }[]; error?: string } };
    }

    // 1. Saisie manuelle d'un candidat CCMI (doit disparaître au prochain import de ce scrutin).
    const manualRes = await fetch(`${base}/api/candidats`, {
      method: "POST",
      headers: { ...authHeaders(userA), "Content-Type": "application/json" },
      body: JSON.stringify({ scrutin: "CCMI", rang: 1, nom: "Manuel", prenom: "Ancien" }),
    });
    check("Saisie manuelle initiale acceptée (201)", manualRes.status === 201);

    // 2. Un second scrutin (CCMA) saisi à la main — ne doit JAMAIS être touché par l'import CCMI.
    await fetch(`${base}/api/candidats`, {
      method: "POST",
      headers: { ...authHeaders(userA), "Content-Type": "application/json" },
      body: JSON.stringify({ scrutin: "CCMA", rang: 1, nom: "AutreScrutin", prenom: "Intact" }),
    });

    // 3. Import CSV pour CCMI (3 candidats, dont une ligne avec collège et une ligne invalide).
    const csv = [
      "Rang,Nom,Prenom,Collège",
      "1,Durand,Alice,Collège A",
      "2,Martin,Bruno,",
      "3,Petit,Chloe,Collège B",
      ",SansRang,Invalide,", // ligne invalide : rang manquant
    ].join("\n");
    const importRes = await importCsv(userA, "CCMI", csv);
    check(
      "Import CSV : 3 candidats importés, 1 ligne invalide signalée",
      importRes.status === 201 && importRes.body.count === 3 && importRes.body.errors?.length === 1,
      JSON.stringify(importRes.body)
    );

    const afterImport = await listCandidats(userA, "CCMI");
    check(
      "La liste CCMI est entièrement remplacée (le candidat saisi manuellement a disparu)",
      afterImport.length === 3 && !afterImport.some((c) => c.nom === "Manuel")
    );
    check(
      "Les rangs/noms/collèges importés sont corrects",
      afterImport.find((c) => c.rang === 1)?.nom === "Durand" &&
        afterImport.find((c) => c.rang === 1)?.college === "Collège A" &&
        afterImport.find((c) => c.rang === 2)?.college === null &&
        afterImport.find((c) => c.rang === 3)?.nom === "Petit"
    );

    const ccmaUntouched = await listCandidats(userA, "CCMA");
    check(
      "Le scrutin CCMA (saisi à la main) n'a pas été touché par l'import CCMI",
      ccmaUntouched.length === 1 && ccmaUntouched[0].nom === "AutreScrutin"
    );

    // 4. Un second import CCMI (remplace à nouveau, confirme l'idempotence du remplacement).
    const csv2 = ["Rang,Nom,Prenom", "1,Nouveau,Candidat"].join("\n");
    const importRes2 = await importCsv(userA, "CCMI", csv2);
    check("Second import CCMI accepté (1 candidat)", importRes2.status === 201 && importRes2.body.count === 1);
    const afterImport2 = await listCandidats(userA, "CCMI");
    check(
      "Le second import a bien remplacé le premier (1 seul candidat restant)",
      afterImport2.length === 1 && afterImport2[0].nom === "Nouveau"
    );

    // 5. Isolation entre Spelcs : l'import de SpelcA ne doit jamais toucher SpelcB.
    await fetch(`${base}/api/candidats`, {
      method: "POST",
      headers: { ...authHeaders(userB), "Content-Type": "application/json" },
      body: JSON.stringify({ scrutin: "CCMI", rang: 1, nom: "SpelcB", prenom: "Intact" }),
    });
    await importCsv(userA, "CCMI", csv2);
    const spelcBList = await listCandidats(userB, "CCMI");
    check("L'import de SpelcA n'affecte pas la liste CCMI de SpelcB", spelcBList.length === 1 && spelcBList[0].nom === "SpelcB");

    // 6. L'admin général ne peut pas importer (lecture seule sur les candidats).
    const generalAttempt = await importCsv(userGeneral, "CCMI", csv2);
    check("L'admin général ne peut pas importer (403)", generalAttempt.status === 403);

    // 7. Scrutin invalide rejeté.
    const badScrutin = await importCsv(userA, "CCMX" as never, csv2);
    check("Un scrutin invalide est rejeté (400)", badScrutin.status === 400);
  } finally {
    server.close();
  }
}

run()
  .catch((err) => {
    console.error("\nErreur inattendue pendant le test :", err);
    failures++;
  })
  .finally(() => {
    cleanup();
    console.log("\n(Comptes et candidats de test supprimés — aucune trace laissée en base.)");
    console.log(failures === 0 ? "\n✅ Tous les contrôles sont passés." : `\n❌ ${failures} contrôle(s) en échec.`);
    process.exit(failures === 0 ? 0 : 1);
  });
