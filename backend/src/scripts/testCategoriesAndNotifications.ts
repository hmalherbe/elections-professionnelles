/**
 * Test de bout en bout, en conditions réelles (vrai serveur HTTP éphémère,
 * vrais routeurs adherents.ts/brevo.ts, vrais tokens JWT), des
 * fonctionnalités demandées le 2026-12-19 pour l'onglet "Relances
 * adhérents" :
 *   1. Import unique adhérents/sympathisants, catégorie lue dans une
 *      colonne du fichier (pas deux imports séparés) ; ciblage des
 *      relances par catégorie.
 *   2. Résolution des destinataires de l'alerte "import mis à jour"
 *      (national -> tous les admins Spelc ; académique -> seulement ceux
 *      de cette académie, y compris le cas d'un Spelc à cheval sur deux
 *      académies).
 *
 * Seed des comptes/référentiel/imports de test, exécute les contrôles,
 * puis supprime tout ce qu'il a créé, qu'il ait réussi ou échoué.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/testCategoriesAndNotifications.ts
 */
import express from "express";
import bcrypt from "bcryptjs";
import { db, migrate } from "../db/index.js";
import { signToken, type AuthUser } from "../middleware/auth.js";
import { clearDeptCache } from "../services/reference.js";
import { normalizeName } from "../lib/normalize.js";
import { resolveImportNotificationRecipients } from "../services/importNotifications.js";
import adherentsRoutes from "../routes/adherents.js";
import brevoRoutes from "../routes/brevo.js";

migrate();

let failures = 0;
function check(label: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "✅" : "❌"} ${label}${detail ? " — " + detail : ""}`);
  if (!ok) failures++;
}

const ACAD_A = "ZZ_TEST_ACAD_A";
const ACAD_B = "ZZ_TEST_ACAD_B";
const ACAD_C = "ZZ_TEST_ACAD_C";
const SPELC_A = "ZZ_TEST_SPELC_A";
const SPELC_B = "ZZ_TEST_SPELC_B";
// À cheval sur ACAD_A et ACAD_C (comme "Centre-Poitou-Charente" en réel) —
// voir spelcAcademies().
const SPELC_C = "ZZ_TEST_SPELC_C";
const EMAILS = {
  a: "test-cat-spelc-a@exemple-test.fr",
  b: "test-cat-spelc-b@exemple-test.fr",
  c: "test-cat-spelc-c@exemple-test.fr",
};

function cleanup() {
  db.prepare("DELETE FROM adherents WHERE spelc IN (?, ?, ?)").run(SPELC_A, SPELC_B, SPELC_C);
  db.prepare("DELETE FROM emargements WHERE academie IN (?, ?, ?)").run(ACAD_A, ACAD_B, ACAD_C);
  db.prepare("DELETE FROM imports WHERE academie IN (?, ?, ?)").run(ACAD_A, ACAD_B, ACAD_C);
  db.prepare(`DELETE FROM users WHERE email IN (${Object.values(EMAILS).map(() => "?").join(",")})`).run(...Object.values(EMAILS));
  db.prepare("DELETE FROM ref_departements WHERE departement IN ('97A','97B','97C1','97C2')").run();
}
cleanup();

db.prepare("INSERT INTO ref_departements (departement, spelc, academie) VALUES ('97A', ?, ?)").run(SPELC_A, ACAD_A);
db.prepare("INSERT INTO ref_departements (departement, spelc, academie) VALUES ('97B', ?, ?)").run(SPELC_B, ACAD_B);
db.prepare("INSERT INTO ref_departements (departement, spelc, academie) VALUES ('97C1', ?, ?)").run(SPELC_C, ACAD_A);
db.prepare("INSERT INTO ref_departements (departement, spelc, academie) VALUES ('97C2', ?, ?)").run(SPELC_C, ACAD_C);
clearDeptCache();

function makeUser(email: string, spelc: string): AuthUser {
  db.prepare(
    "INSERT INTO users (email, password_hash, role, academie, spelc, nom, prenom, notification_channel) VALUES (?, ?, 'admin_spelc', NULL, ?, 'TEST', 'TEST', 'email')"
  ).run(email, bcrypt.hashSync("x", 4), spelc);
  const row = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: number };
  return { id: row.id, email, role: "admin_spelc", academie: null, spelc, mustChangePassword: false };
}

const userA = makeUser(EMAILS.a, SPELC_A);
const userB = makeUser(EMAILS.b, SPELC_B);
const userC = makeUser(EMAILS.c, SPELC_C);

function authHeaders(user: AuthUser): Record<string, string> {
  return { Authorization: `Bearer ${signToken(user)}` };
}

/** Catégorie omise : teste le repli par défaut sur "Adhérent" (rowCategorie). */
function csvFor(rows: { nom: string; prenom: string; categorie?: string }[]): string {
  return [
    "Nom,Prenom,Catégorie",
    ...rows.map((r) => `${r.nom},${r.prenom},${r.categorie ?? ""}`),
  ].join("\n");
}

/** Un seul fichier, adhérents et sympathisants mélangés (distingués par la
 * colonne Catégorie) — remplace la liste ENTIÈRE du Spelc à chaque appel,
 * les deux catégories confondues (demande du 2026-12-19). */
async function uploadAdherents(base: string, user: AuthUser, rows: { nom: string; prenom: string; categorie?: string }[]) {
  const form = new FormData();
  form.append("file", new Blob([csvFor(rows)], { type: "text/csv" }), "liste.csv");
  const res = await fetch(`${base}/api/adherents/upload`, { method: "POST", headers: authHeaders(user), body: form });
  return { status: res.status, body: (await res.json()) as { count: number; countAdherents: number; countSympathisants: number } };
}

function insertAcademiqueImport(academie: string): number {
  db.prepare(
    "INSERT INTO imports (scope, academie, degre, filename, snapshot_date, row_count) VALUES ('academique', ?, '1D', 'test.json', date('now'), 0)"
  ).run(academie);
  return (db.prepare("SELECT last_insert_rowid() AS id").get() as { id: number }).id;
}

function insertEmargement(importId: number, academie: string, spelc: string, nom: string, prenom: string, votant: 0 | 1) {
  db.prepare(
    `INSERT INTO emargements (import_id, scope, academie, degre, nom, prenom, nom_norm, prenom_norm, spelc, votant, snapshot_date)
     VALUES (?, 'academique', ?, '1D', ?, ?, ?, ?, ?, ?, date('now'))`
  ).run(importId, academie, nom, prenom, normalizeName(nom), normalizeName(prenom), spelc, votant);
}

async function run() {
  const app = express();
  app.use(express.json());
  app.use("/api/adherents", adherentsRoutes);
  app.use("/api/brevo", brevoRoutes);
  const server = app.listen(0);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Échec du démarrage du serveur de test.");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    // --- Partie 1 : import unique, catégorie lue dans une colonne ------

    const up1 = await uploadAdherents(base, userA, [
      { nom: "Durand", prenom: "Alice", categorie: "Adherent" }, // casse variée
      { nom: "Martin", prenom: "Bruno", categorie: "adherent" },
      { nom: "Dupont", prenom: "Eve", categorie: "" }, // colonne vide -> défaut "Adhérent"
      { nom: "Petit", prenom: "Chloe", categorie: "Sympathisant" },
      { nom: "Leroy", prenom: "David", categorie: "sympathisant" },
    ]);
    check(
      "Upload unique (5 lignes) : 3 adhérents (dont 1 par défaut) + 2 sympathisants",
      up1.status === 201 && up1.body.count === 5 && up1.body.countAdherents === 3 && up1.body.countSympathisants === 2,
      JSON.stringify(up1.body)
    );

    interface AdherentRow {
      id: number;
      nom: string;
      prenom: string;
      categorie: "adherent" | "sympathisant";
    }
    const listAll = (await (
      await fetch(`${base}/api/adherents?spelc=${encodeURIComponent(SPELC_A)}`, { headers: authHeaders(userA) })
    ).json()) as { adherents: AdherentRow[] };
    check("5 contacts au total (3 adhérents + 2 sympathisants)", listAll.adherents.length === 5);
    check(
      "Catégorie lue correctement par ligne, y compris le repli par défaut (Dupont)",
      listAll.adherents.filter((a) => a.categorie === "adherent").length === 3 &&
        listAll.adherents.filter((a) => a.categorie === "sympathisant").length === 2 &&
        listAll.adherents.find((a) => a.nom === "Dupont")?.categorie === "adherent"
    );

    const listAdherents = (await (
      await fetch(`${base}/api/adherents?spelc=${encodeURIComponent(SPELC_A)}&categorie=adherent`, { headers: authHeaders(userA) })
    ).json()) as { adherents: AdherentRow[] };
    check(
      "Filtre ?categorie=adherent ne renvoie que les adhérents",
      listAdherents.adherents.length === 3 && listAdherents.adherents.every((a) => a.categorie === "adherent")
    );

    const listSympathisants = (await (
      await fetch(`${base}/api/adherents?spelc=${encodeURIComponent(SPELC_A)}&categorie=sympathisant`, {
        headers: authHeaders(userA),
      })
    ).json()) as { adherents: AdherentRow[] };
    check(
      "Filtre ?categorie=sympathisant ne renvoie que les sympathisants",
      listSympathisants.adherents.length === 2 && listSympathisants.adherents.every((a) => a.categorie === "sympathisant")
    );

    // Scrutin local ACAD_A : Durand (adhérent) a voté, Martin (adhérent) non,
    // Petit (sympathisante) non, Leroy (sympathisant) a voté.
    const importId = insertAcademiqueImport(ACAD_A);
    insertEmargement(importId, ACAD_A, SPELC_A, "Durand", "Alice", 1);
    insertEmargement(importId, ACAD_A, SPELC_A, "Martin", "Bruno", 0);
    insertEmargement(importId, ACAD_A, SPELC_A, "Petit", "Chloe", 0);
    insertEmargement(importId, ACAD_A, SPELC_A, "Leroy", "David", 1);

    const previewAll = (await (
      await fetch(`${base}/api/brevo/campaigns/preview`, { headers: authHeaders(userA) })
    ).json()) as { restantARelancer: number };
    check(
      "Sans filtre : 2 restants à relancer (Martin + Petit)",
      previewAll.restantARelancer === 2,
      `obtenu ${previewAll.restantARelancer}`
    );

    const previewAdherent = (await (
      await fetch(`${base}/api/brevo/campaigns/preview?categorie=adherent`, { headers: authHeaders(userA) })
    ).json()) as { restantARelancer: number };
    check(
      "Ciblage adhérents seuls : 1 restant à relancer (Martin)",
      previewAdherent.restantARelancer === 1,
      `obtenu ${previewAdherent.restantARelancer}`
    );

    const previewSympathisant = (await (
      await fetch(`${base}/api/brevo/campaigns/preview?categorie=sympathisant`, { headers: authHeaders(userA) })
    ).json()) as { restantARelancer: number };
    check(
      "Ciblage sympathisants seuls : 1 restant à relancer (Petit)",
      previewSympathisant.restantARelancer === 1,
      `obtenu ${previewSympathisant.restantARelancer}`
    );

    interface Recipient {
      nom: string;
      categorie: "adherent" | "sympathisant";
    }
    const recipientsAdherent = (await (
      await fetch(`${base}/api/brevo/campaigns/recipients?categorie=adherent`, { headers: authHeaders(userA) })
    ).json()) as { recipients: Recipient[] };
    check(
      "Détail nommé : le seul adhérent à relancer est Martin",
      recipientsAdherent.recipients.length === 1 && recipientsAdherent.recipients[0].nom === "Martin"
    );

    const recipientsSympathisant = (await (
      await fetch(`${base}/api/brevo/campaigns/recipients?categorie=sympathisant`, { headers: authHeaders(userA) })
    ).json()) as { recipients: Recipient[] };
    check(
      "Détail nommé : le seul sympathisant à relancer est Petit",
      recipientsSympathisant.recipients.length === 1 && recipientsSympathisant.recipients[0].nom === "Petit"
    );

    // Un nouvel upload remplace la liste COMPLÈTE du Spelc (adhérents ET
    // sympathisants confondus) : c'est désormais un seul et même fichier.
    const up3 = await uploadAdherents(base, userA, [{ nom: "Durand", prenom: "Alice", categorie: "Adherent" }]);
    check(
      "Réimport (1 ligne) : remplace tout, y compris les sympathisants",
      up3.status === 201 && up3.body.count === 1 && up3.body.countAdherents === 1 && up3.body.countSympathisants === 0
    );
    const afterReupload = (await (
      await fetch(`${base}/api/adherents?spelc=${encodeURIComponent(SPELC_A)}`, { headers: authHeaders(userA) })
    ).json()) as { adherents: AdherentRow[] };
    check(
      "Un seul contact restant (Durand) — les 4 autres (dont les 2 sympathisants) ont bien disparu",
      afterReupload.adherents.length === 1 && afterReupload.adherents[0].nom === "Durand"
    );

    // --- Partie 2 : résolution des destinataires de l'alerte d'import --

    const national = resolveImportNotificationRecipients({ scope: "national", academie: null, degres: [] });
    check(
      "Import national : tous les admins Spelc sont destinataires (A, B et C)",
      [userA.id, userB.id, userC.id].every((id) => national.recipientIds.includes(id))
    );

    const academiqueA = resolveImportNotificationRecipients({ scope: "academique", academie: ACAD_A, degres: ["1D"] });
    check(
      "Import académique ACAD_A : SpelcA et SpelcC (à cheval sur ACAD_A) sont destinataires, pas SpelcB",
      academiqueA.recipientIds.includes(userA.id) &&
        academiqueA.recipientIds.includes(userC.id) &&
        !academiqueA.recipientIds.includes(userB.id)
    );

    const academiqueB = resolveImportNotificationRecipients({ scope: "academique", academie: ACAD_B, degres: ["2D"] });
    check(
      "Import académique ACAD_B : seul SpelcB est destinataire",
      academiqueB.recipientIds.includes(userB.id) &&
        !academiqueB.recipientIds.includes(userA.id) &&
        !academiqueB.recipientIds.includes(userC.id)
    );

    const academiqueC = resolveImportNotificationRecipients({ scope: "academique", academie: ACAD_C, degres: ["1D"] });
    check(
      "Import académique ACAD_C : SpelcC (à cheval dessus) est destinataire, pas SpelcA ni SpelcB",
      academiqueC.recipientIds.includes(userC.id) &&
        !academiqueC.recipientIds.includes(userA.id) &&
        !academiqueC.recipientIds.includes(userB.id)
    );

    const academieInconnue = resolveImportNotificationRecipients({
      scope: "academique",
      academie: "ZZ_TEST_ACAD_INEXISTANTE",
      degres: ["1D"],
    });
    check(
      "Académie sans aucun Spelc rattaché : aucun destinataire parmi nos 3 comptes de test",
      ![userA.id, userB.id, userC.id].some((id) => academieInconnue.recipientIds.includes(id))
    );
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
    console.log("\n(Comptes, référentiel, imports, émargements et adhérents de test supprimés — aucune trace laissée en base.)");
    console.log(failures === 0 ? "\n✅ Tous les contrôles sont passés." : `\n❌ ${failures} contrôle(s) en échec.`);
    process.exit(failures === 0 ? 0 : 1);
  });
