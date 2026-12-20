/**
 * Test de bout en bout, en conditions réelles (vrai serveur HTTP éphémère,
 * vrais routeurs adherents.ts/stats.ts, vrais tokens JWT), des deux
 * évolutions demandées le 2026-12-19 pour l'onglet "Scrutins" (compte admin
 * Spelc) :
 *   1. Responsable local du suivi : assigné à l'import, filtrable, présent
 *      dans l'export Excel.
 *   2. Filtre de statut étendu : Adhérents / Sympathisants /
 *      Adhérents-sympathisants / Non adhérents, également dans l'export.
 *
 * Seed des comptes/référentiel/imports/émargements de test, exécute les
 * contrôles, puis supprime tout ce qu'il a créé, qu'il ait réussi ou
 * échoué.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/testScrutinsResponsableEtCategories.ts
 */
import express from "express";
import bcrypt from "bcryptjs";
import ExcelJS from "exceljs";
import { db, migrate } from "../db/index.js";
import { signToken, type AuthUser } from "../middleware/auth.js";
import { clearDeptCache } from "../services/reference.js";
import { normalizeName } from "../lib/normalize.js";
import adherentsRoutes from "../routes/adherents.js";
import statsRoutes from "../routes/stats.js";

migrate();

let failures = 0;
function check(label: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "✅" : "❌"} ${label}${detail ? " — " + detail : ""}`);
  if (!ok) failures++;
}

const ACAD = "ZZ_TEST_ACAD_SCR";
const SPELC = "ZZ_TEST_SPELC_SCR";
const EMAIL = "test-scrutins-resp@exemple-test.fr";
const ETABLISSEMENT = "Lycée Test Scrutins";

function cleanup() {
  db.prepare("DELETE FROM adherents WHERE spelc = ?").run(SPELC);
  db.prepare("DELETE FROM emargements WHERE academie = ?").run(ACAD);
  db.prepare("DELETE FROM imports WHERE academie = ?").run(ACAD);
  db.prepare("DELETE FROM users WHERE email = ?").run(EMAIL);
  db.prepare("DELETE FROM ref_departements WHERE departement = '97SCR'").run();
}
cleanup();

db.prepare("INSERT INTO ref_departements (departement, spelc, academie) VALUES ('97SCR', ?, ?)").run(SPELC, ACAD);
clearDeptCache();

db.prepare(
  "INSERT INTO users (email, password_hash, role, academie, spelc, nom, prenom, notification_channel) VALUES (?, ?, 'admin_spelc', NULL, ?, 'TEST', 'TEST', 'none')"
).run(EMAIL, bcrypt.hashSync("x", 4), SPELC);
const userRow = db.prepare("SELECT id FROM users WHERE email = ?").get(EMAIL) as { id: number };
const user: AuthUser = { id: userRow.id, email: EMAIL, role: "admin_spelc", academie: null, spelc: SPELC, mustChangePassword: false };

function authHeaders(): Record<string, string> {
  return { Authorization: `Bearer ${signToken(user)}` };
}

function csvFor(rows: { nom: string; prenom: string; responsable?: string }[]): string {
  return ["Nom,Prenom,Responsable", ...rows.map((r) => `${r.nom},${r.prenom},${r.responsable ?? ""}`)].join("\n");
}

async function uploadAdherents(base: string, categorie: string, rows: { nom: string; prenom: string; responsable?: string }[]) {
  const form = new FormData();
  form.append("file", new Blob([csvFor(rows)], { type: "text/csv" }), "liste.csv");
  form.append("categorie", categorie);
  const res = await fetch(`${base}/api/adherents/upload`, { method: "POST", headers: authHeaders(), body: form });
  return { status: res.status, body: (await res.json()) as { count: number } };
}

function insertAcademiqueImport(): number {
  db.prepare(
    "INSERT INTO imports (scope, academie, degre, filename, snapshot_date, row_count) VALUES ('academique', ?, '1D', 'test.json', date('now'), 0)"
  ).run(ACAD);
  return (db.prepare("SELECT last_insert_rowid() AS id").get() as { id: number }).id;
}

function insertEmargement(importId: number, nom: string, prenom: string, votant: 0 | 1) {
  db.prepare(
    `INSERT INTO emargements (import_id, scope, academie, degre, nom, prenom, nom_norm, prenom_norm, affectation, spelc, votant, snapshot_date)
     VALUES (?, 'academique', ?, '1D', ?, ?, ?, ?, ?, ?, ?, date('now'))`
  ).run(importId, ACAD, nom, prenom, normalizeName(nom), normalizeName(prenom), ETABLISSEMENT, SPELC, votant);
}

interface ScrutinsRow {
  nom: string;
  prenom: string;
  categorie: "adherent" | "sympathisant" | "adherent_sympathisant" | null;
  responsable: string | null;
}
interface ScrutinsByEtablissementResult {
  etablissements: { etablissement: string; rows: ScrutinsRow[] }[];
  responsableOptions: string[];
  totalRows: number;
}

function allRows(data: ScrutinsByEtablissementResult): ScrutinsRow[] {
  return data.etablissements.flatMap((e) => e.rows);
}

async function run() {
  const app = express();
  app.use(express.json());
  app.use("/api/adherents", adherentsRoutes);
  app.use("/api/stats", statsRoutes);
  const server = app.listen(0);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Échec du démarrage du serveur de test.");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    // --- Seed : 2 adhérents + 2 sympathisants, responsables variés -----
    const up1 = await uploadAdherents(base, "adherent", [
      { nom: "Durand", prenom: "Alice", responsable: "Resp1" },
      { nom: "Martin", prenom: "Bruno", responsable: "Resp2" },
    ]);
    check("Upload adhérents (2, avec responsable)", up1.status === 201 && up1.body.count === 2);

    const up2 = await uploadAdherents(base, "sympathisant", [
      { nom: "Petit", prenom: "Chloe", responsable: "Resp1" },
      { nom: "Leroy", prenom: "David" }, // pas de responsable
    ]);
    check("Upload sympathisants (2, dont 1 sans responsable)", up2.status === 201 && up2.body.count === 2);

    const importId = insertAcademiqueImport();
    insertEmargement(importId, "Durand", "Alice", 1);
    insertEmargement(importId, "Martin", "Bruno", 0);
    insertEmargement(importId, "Petit", "Chloe", 0);
    insertEmargement(importId, "Leroy", "David", 1);
    // Électeur sans aucune correspondance adhérents/sympathisants — pour le
    // filtre "non" et pour distinguer "Tous" de "Adhérents-sympathisants".
    insertEmargement(importId, "Inconnu", "Zoe", 0);

    async function fetchScrutins(extra: string): Promise<ScrutinsByEtablissementResult> {
      const res = await fetch(`${base}/api/stats/scrutins-par-etablissement?scope=academique&spelc=${encodeURIComponent(SPELC)}${extra}`, {
        headers: authHeaders(),
      });
      return (await res.json()) as ScrutinsByEtablissementResult;
    }

    const tous = await fetchScrutins("");
    check("Sans filtre : les 5 électeurs sont présents", allRows(tous).length === 5, `obtenu ${allRows(tous).length}`);

    const oui = await fetchScrutins("&adherent=oui");
    check(
      "Filtre « Adhérents » : Durand + Martin uniquement",
      allRows(oui)
        .map((r) => r.nom)
        .sort()
        .join(",") === "Durand,Martin"
    );
    check(
      "Leur catégorie affichée est bien « adherent »",
      allRows(oui).every((r) => r.categorie === "adherent")
    );

    const sympa = await fetchScrutins("&adherent=sympathisant");
    check(
      "Filtre « Sympathisants » : Petit + Leroy uniquement",
      allRows(sympa)
        .map((r) => r.nom)
        .sort()
        .join(",") === "Leroy,Petit"
    );

    const adhSympa = await fetchScrutins("&adherent=adherent_sympathisant");
    check(
      "Filtre « Adhérents-sympathisants » : les 4 correspondances, pas Inconnu",
      allRows(adhSympa)
        .map((r) => r.nom)
        .sort()
        .join(",") === "Durand,Leroy,Martin,Petit"
    );

    const nonAdh = await fetchScrutins("&adherent=non");
    check(
      "Filtre « Non adhérents » : Inconnu uniquement",
      allRows(nonAdh).length === 1 && allRows(nonAdh)[0].nom === "Inconnu"
    );

    check(
      "Options de responsable disponibles : Resp1 et Resp2, pas de doublon ni de vide",
      tous.responsableOptions.slice().sort().join(",") === "Resp1,Resp2"
    );

    const parResp1 = await fetchScrutins("&responsable=Resp1");
    check(
      "Filtre « Responsable = Resp1 » : Durand (adhérent) + Petit (sympathisante)",
      allRows(parResp1)
        .map((r) => r.nom)
        .sort()
        .join(",") === "Durand,Petit"
    );

    const ouiEtResp1 = await fetchScrutins("&adherent=oui&responsable=Resp1");
    check(
      "Combinaison « Adhérents » + « Resp1 » : Durand uniquement",
      allRows(ouiEtResp1).length === 1 && allRows(ouiEtResp1)[0].nom === "Durand"
    );

    // --- Export Excel : colonnes Catégorie/Responsable présentes et correctes --
    const exportRes = await fetch(
      `${base}/api/stats/scrutins-par-etablissement/export?scope=academique&spelc=${encodeURIComponent(SPELC)}`,
      { headers: authHeaders() }
    );
    check("Export Excel : statut 200", exportRes.status === 200);
    const buffer = Buffer.from(await exportRes.arrayBuffer());
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
    const sheet = wb.worksheets[0];
    const headerRow = sheet.getRow(1).values as unknown[];
    const headers = headerRow.slice(1).map((v) => String(v));
    check(
      "Export Excel : colonnes « Catégorie » et « Responsable du suivi » présentes",
      headers.includes("Catégorie") && headers.includes("Responsable du suivi")
    );
    const catCol = headers.indexOf("Catégorie") + 1;
    const respCol = headers.indexOf("Responsable du suivi") + 1;
    const nomCol = headers.indexOf("Nom") + 1;
    let martinRow: ExcelJS.Row | null = null;
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber > 1 && row.getCell(nomCol).value === "Martin") martinRow = row;
    });
    check(
      "Export Excel : la ligne de Martin indique « Adhérent » / « Resp2 »",
      Boolean(martinRow) &&
        (martinRow as unknown as ExcelJS.Row).getCell(catCol).value === "Adhérent" &&
        (martinRow as unknown as ExcelJS.Row).getCell(respCol).value === "Resp2"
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
