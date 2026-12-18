/**
 * Test de bout en bout, en conditions réelles (vrai serveur HTTP éphémère,
 * vrais routeurs documents.ts/candidats.ts, vrais tokens JWT), du Centre de
 * dépôt et de partage de documents : dépôt par Spelc, récupération fédérale,
 * partage ciblé/généralisé vers les catégories en lecture seule, visibilité
 * académique, et CRUD candidats. Seed des comptes/référentiel de test,
 * exécute les contrôles, puis supprime tout ce qu'il a créé (comptes,
 * référentiel, catégorie, documents, fichiers sur disque, candidats) qu'il
 * ait réussi ou échoué.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/testDocumentCenter.ts
 */
import express from "express";
import bcrypt from "bcryptjs";
import { db, migrate } from "../db/index.js";
import { signToken, type AuthUser } from "../middleware/auth.js";
import { clearDeptCache } from "../services/reference.js";
import documentsRoutes from "../routes/documents.js";
import candidatsRoutes from "../routes/candidats.js";
import { deleteDocumentFile } from "../lib/documentStorage.js";

migrate();

let failures = 0;
function check(label: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "✅" : "❌"} ${label}${detail ? " — " + detail : ""}`);
  if (!ok) failures++;
}

const SPELC_A = "SpelcTestDocA";
const SPELC_B = "SpelcTestDocB";
const ACADEMIE_X = "AcademieTestDocX";
const ACADEMIE_Y = "AcademieTestDocY";
const EMAILS = {
  spelcA: "test-doc-spelc-a@exemple-test.fr",
  spelcB: "test-doc-spelc-b@exemple-test.fr",
  acadX: "test-doc-acad-x@exemple-test.fr",
  acadY: "test-doc-acad-y@exemple-test.fr",
  general: "test-doc-general@exemple-test.fr",
};

// Nettoyage d'un éventuel résidu d'une exécution précédente interrompue —
// documents/candidats d'abord (ils référencent users.id en clé étrangère),
// comptes de test ensuite.
function cleanup() {
  const testCategoryId = (db.prepare("SELECT id FROM document_categories WHERE name = 'Test Readonly E2E'").get() as
    | { id: number }
    | undefined)?.id;
  const orphanDocs = db
    .prepare(
      `SELECT filename FROM documents WHERE spelc IN (?, ?) OR original_name IN ('cible.txt','tous.txt') ${
        testCategoryId ? "OR category_id = ?" : ""
      }`
    )
    .all(...(testCategoryId ? [SPELC_A, SPELC_B, testCategoryId] : [SPELC_A, SPELC_B])) as { filename: string }[];
  for (const d of orphanDocs) deleteDocumentFile(d.filename);
  db.prepare("DELETE FROM documents WHERE spelc IN (?, ?) OR original_name IN ('cible.txt','tous.txt')").run(SPELC_A, SPELC_B);
  db.prepare("DELETE FROM document_categories WHERE name = 'Test Readonly E2E'").run();
  db.prepare("DELETE FROM candidats WHERE spelc IN (?, ?)").run(SPELC_A, SPELC_B);

  db.prepare(`DELETE FROM users WHERE email IN (${Object.values(EMAILS).map(() => "?").join(",")})`).run(...Object.values(EMAILS));
  db.prepare("DELETE FROM ref_departements WHERE departement IN ('99X','99Y')").run();
}
cleanup();

db.prepare("INSERT INTO ref_departements (departement, spelc, academie) VALUES ('99X', ?, ?)").run(SPELC_A, ACADEMIE_X);
db.prepare("INSERT INTO ref_departements (departement, spelc, academie) VALUES ('99Y', ?, ?)").run(SPELC_B, ACADEMIE_Y);
clearDeptCache();

function makeUser(email: string, role: AuthUser["role"], academie: string | null, spelc: string | null): AuthUser {
  db.prepare(
    "INSERT INTO users (email, password_hash, role, academie, spelc, nom, prenom, notification_channel) VALUES (?, ?, ?, ?, ?, 'TEST', 'TEST', 'none')"
  ).run(email, bcrypt.hashSync("x", 4), role, academie, spelc);
  const row = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: number };
  return { id: row.id, email, role, academie, spelc, mustChangePassword: false };
}

const spelcA = makeUser(EMAILS.spelcA, "admin_spelc", null, SPELC_A);
const spelcB = makeUser(EMAILS.spelcB, "admin_spelc", null, SPELC_B);
const acadX = makeUser(EMAILS.acadX, "admin_academique", ACADEMIE_X, null);
const acadY = makeUser(EMAILS.acadY, "admin_academique", ACADEMIE_Y, null);
const general = makeUser(EMAILS.general, "admin_general", null, null);

const app = express();
app.use(express.json());
app.use("/api/documents", documentsRoutes);
app.use("/api/candidats", candidatsRoutes);

function authHeaders(user: AuthUser): Record<string, string> {
  return { Authorization: `Bearer ${signToken(user)}` };
}

async function run() {
  const server = app.listen(0);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Échec du démarrage du serveur de test.");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Catégories : 2 catégories de dépôt déjà présentes.
    const categoriesRes = await fetch(`${base}/api/documents/categories`, { headers: authHeaders(spelcA) });
    const { categories } = (await categoriesRes.json()) as { categories: { id: number; name: string; kind: string }[] };
    const depositCats = categories.filter((c) => c.kind === "deposit");
    check("2 catégories de dépôt fixes présentes", depositCats.length === 2);
    const depositCat = depositCats[0];

    // 2. Création d'une catégorie en lecture seule par l'admin général.
    const createCatRes = await fetch(`${base}/api/documents/categories`, {
      method: "POST",
      headers: { ...authHeaders(general), "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Test Readonly E2E" }),
    });
    check("Création de catégorie en lecture seule par l'admin général", createCatRes.status === 201);
    const { id: readonlyCatId } = (await createCatRes.json()) as { id: number };

    const createCatBySpelcRes = await fetch(`${base}/api/documents/categories`, {
      method: "POST",
      headers: { ...authHeaders(spelcA), "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Interdit" }),
    });
    check("Un admin Spelc ne peut pas créer de catégorie", createCatBySpelcRes.status === 403);

    // 3. Dépôt par SpelcA dans une catégorie de dépôt.
    const depositForm = new FormData();
    depositForm.append("file", new Blob([Buffer.from("contenu de test")], { type: "text/plain" }), "photo-a.txt");
    const depositRes = await fetch(`${base}/api/documents/categories/${depositCat.id}/documents`, {
      method: "POST",
      headers: authHeaders(spelcA),
      body: depositForm,
    });
    check("Dépôt par SpelcA dans une catégorie de dépôt", depositRes.status === 201);

    const depositBySpelcBForm = new FormData();
    depositBySpelcBForm.append("file", new Blob([Buffer.from("x")], { type: "text/plain" }), "photo-b.txt");
    const depositBAttemptByGeneral = await fetch(`${base}/api/documents/categories/${depositCat.id}/documents`, {
      method: "POST",
      headers: authHeaders(general),
      body: depositBySpelcBForm,
    });
    check("L'admin général ne peut pas déposer dans une catégorie de dépôt", depositBAttemptByGeneral.status === 403);

    // 4. Isolation entre Spelcs côté dépôt.
    const listAsSpelcA = (await (
      await fetch(`${base}/api/documents/categories/${depositCat.id}/documents`, { headers: authHeaders(spelcA) })
    ).json()) as { documents: unknown[] };
    check("SpelcA voit son propre dépôt (1)", listAsSpelcA.documents.length === 1);

    const listAsSpelcB = (await (
      await fetch(`${base}/api/documents/categories/${depositCat.id}/documents`, { headers: authHeaders(spelcB) })
    ).json()) as { documents: unknown[] };
    check("SpelcB ne voit PAS le dépôt de SpelcA (isolation)", listAsSpelcB.documents.length === 0);

    const listAsGeneral = (await (
      await fetch(`${base}/api/documents/categories/${depositCat.id}/documents`, { headers: authHeaders(general) })
    ).json()) as { documents: unknown[] };
    check("L'admin général voit le dépôt de SpelcA (récupération fédérale)", listAsGeneral.documents.length === 1);

    const listAsAcadX = (await (
      await fetch(`${base}/api/documents/categories/${depositCat.id}/documents`, { headers: authHeaders(acadX) })
    ).json()) as { documents: unknown[] };
    check("Un admin académique n'a accès à aucune catégorie de dépôt", listAsAcadX.documents.length === 0);

    // 5. Partage ciblé (catégorie en lecture seule) : seulement vers SpelcA.
    const targetedForm = new FormData();
    targetedForm.append("file", new Blob([Buffer.from("ciblé")], { type: "text/plain" }), "cible.txt");
    targetedForm.append("sharedWithAll", "false");
    targetedForm.append("spelcs", JSON.stringify([SPELC_A]));
    const targetedUploadRes = await fetch(`${base}/api/documents/categories/${readonlyCatId}/documents`, {
      method: "POST",
      headers: authHeaders(general),
      body: targetedForm,
    });
    check("Partage ciblé déposé par l'admin général", targetedUploadRes.status === 201);

    const targetedBySpelcAttempt = await fetch(`${base}/api/documents/categories/${readonlyCatId}/documents`, {
      method: "POST",
      headers: authHeaders(spelcA),
      body: targetedForm,
    });
    check("Un admin Spelc ne peut pas déposer dans une catégorie en lecture seule", targetedBySpelcAttempt.status === 403);

    const readonlyAsSpelcA = (await (
      await fetch(`${base}/api/documents/categories/${readonlyCatId}/documents`, { headers: authHeaders(spelcA) })
    ).json()) as { documents: unknown[] };
    check("SpelcA (ciblé) voit le document partagé", readonlyAsSpelcA.documents.length === 1);

    const readonlyAsSpelcB = (await (
      await fetch(`${base}/api/documents/categories/${readonlyCatId}/documents`, { headers: authHeaders(spelcB) })
    ).json()) as { documents: unknown[] };
    check("SpelcB (non ciblé) ne voit PAS le document partagé", readonlyAsSpelcB.documents.length === 0);

    const readonlyAsAcadX = (await (
      await fetch(`${base}/api/documents/categories/${readonlyCatId}/documents`, { headers: authHeaders(acadX) })
    ).json()) as { documents: unknown[] };
    check("Admin académique X (académie de SpelcA ciblé) voit le document", readonlyAsAcadX.documents.length === 1);

    const readonlyAsAcadY = (await (
      await fetch(`${base}/api/documents/categories/${readonlyCatId}/documents`, { headers: authHeaders(acadY) })
    ).json()) as { documents: unknown[] };
    check("Admin académique Y (académie de SpelcB, non ciblé) ne voit PAS le document", readonlyAsAcadY.documents.length === 0);

    // 6. Partage généralisé : visible de tous.
    const broadcastForm = new FormData();
    broadcastForm.append("file", new Blob([Buffer.from("tous")], { type: "text/plain" }), "tous.txt");
    broadcastForm.append("sharedWithAll", "true");
    const broadcastRes = await fetch(`${base}/api/documents/categories/${readonlyCatId}/documents`, {
      method: "POST",
      headers: authHeaders(general),
      body: broadcastForm,
    });
    check("Partage généralisé déposé", broadcastRes.status === 201);

    const broadcastAsSpelcB = (await (
      await fetch(`${base}/api/documents/categories/${readonlyCatId}/documents`, { headers: authHeaders(spelcB) })
    ).json()) as { documents: { originalName: string }[] };
    check(
      "SpelcB voit le document généralisé (mais toujours pas le ciblé)",
      broadcastAsSpelcB.documents.some((d) => d.originalName === "tous.txt") && broadcastAsSpelcB.documents.length === 1
    );

    // 7. Suppression : SpelcA peut supprimer son propre dépôt, pas celui des autres.
    const freshListAsSpelcA = (await (
      await fetch(`${base}/api/documents/categories/${depositCat.id}/documents`, { headers: authHeaders(spelcA) })
    ).json()) as { documents: { id: number }[] };
    const ownDoc = freshListAsSpelcA.documents[0];
    const deleteOwnRes = await fetch(`${base}/api/documents/documents/${ownDoc.id}`, { method: "DELETE", headers: authHeaders(spelcA) });
    check("SpelcA peut supprimer son propre dépôt", deleteOwnRes.status === 204);

    // 8. Candidats : saisie, isolation, vue fédérale, interdiction cross-Spelc.
    const createCandidatRes = await fetch(`${base}/api/candidats`, {
      method: "POST",
      headers: { ...authHeaders(spelcA), "Content-Type": "application/json" },
      body: JSON.stringify({ scrutin: "CCMI", rang: 1, nom: "DUPONT", prenom: "Jean" }),
    });
    check("SpelcA crée un candidat", createCandidatRes.status === 201);
    const { id: candidatId } = (await createCandidatRes.json()) as { id: number };

    const candidatsAsSpelcA = (await (await fetch(`${base}/api/candidats?scrutin=CCMI`, { headers: authHeaders(spelcA) })).json()) as {
      candidats: unknown[];
    };
    check("SpelcA voit son candidat", candidatsAsSpelcA.candidats.length === 1);

    const candidatsAsSpelcB = (await (await fetch(`${base}/api/candidats?scrutin=CCMI`, { headers: authHeaders(spelcB) })).json()) as {
      candidats: unknown[];
    };
    check("SpelcB ne voit PAS le candidat de SpelcA (isolation)", candidatsAsSpelcB.candidats.length === 0);

    const candidatsAsGeneral = (await (
      await fetch(`${base}/api/candidats?spelc=${encodeURIComponent(SPELC_A)}&scrutin=CCMI`, { headers: authHeaders(general) })
    ).json()) as { candidats: unknown[] };
    check("L'admin général peut consulter les candidats de SpelcA", candidatsAsGeneral.candidats.length === 1);

    const editByOtherSpelc = await fetch(`${base}/api/candidats/${candidatId}`, {
      method: "PUT",
      headers: { ...authHeaders(spelcB), "Content-Type": "application/json" },
      body: JSON.stringify({ scrutin: "CCMI", rang: 1, nom: "HACK", prenom: "Hack" }),
    });
    check("SpelcB ne peut pas modifier le candidat de SpelcA", editByOtherSpelc.status === 403);

    const deleteByOtherSpelc = await fetch(`${base}/api/candidats/${candidatId}`, { method: "DELETE", headers: authHeaders(spelcB) });
    check("SpelcB ne peut pas supprimer le candidat de SpelcA", deleteByOtherSpelc.status === 403);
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
    console.log("\n(Comptes, référentiel, catégorie, documents et candidats de test supprimés — aucune trace laissée en base.)");
    console.log(failures === 0 ? "\n✅ Tous les contrôles sont passés." : `\n❌ ${failures} contrôle(s) en échec.`);
    process.exit(failures === 0 ? 0 : 1);
  });
