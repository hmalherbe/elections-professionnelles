import ExcelJS from "exceljs";
import type { ScrutinDetailResult, ScrutinStats } from "../services/stats.js";
import { SCRUTINS, scrutinLabel, type ScrutinCode } from "./scrutins.js";

function addSyntheseRows(sheet: ExcelJS.Worksheet, label: string, stats: ScrutinStats): void {
  const rows: [string, string | number][] = [
    [`${label} — Inscrits`, stats.inscrits],
    [`${label} — Votants`, stats.votants],
    [`${label} — Taux de participation`, stats.taux],
    [`${label} — Adhérents inscrits`, stats.adherentsInscrits],
    [`${label} — Adhérents votants`, stats.adherentsVotants],
    [`${label} — Taux de participation (adhérents)`, stats.adherentsTaux],
  ];
  for (const [rowLabel, value] of rows) {
    const row = sheet.addRow([rowLabel, value]);
    row.font = { name: "Arial" };
    row.getCell(1).font = { name: "Arial", bold: true };
    if (rowLabel.includes("Taux")) row.getCell(2).numFmt = "0.0%";
  }
}

/**
 * Classeur Excel du détail par établissement de l'onglet "Scrutin" (bouton
 * "Export Excel") : pour le seul scrutin actuellement filtré (`typeScrutin`,
 * toujours l'un des deux dans l'interface, jamais "les deux à la fois"),
 * une ligne d'en-tête par établissement (niveau 0) suivie d'une ligne par
 * électeur de CET établissement (niveau 1, repliable via le plan Excel
 * natif — "+"/"-" dans la marge) : même hiérarchie établissement ->
 * électeurs que le tableau de l'application, et mêmes filtres déjà
 * appliqués en amont par scrutinDetail() (établissement, statut du vote) —
 * jamais les deux scrutins côte à côte comme l'ancienne version du fichier,
 * qui n'avait plus de sens une fois un seul scrutin choisi dans les filtres.
 * Second onglet "Synthèse" : les chiffres globaux des deux scrutins, pour
 * référence — volontairement après le détail, qui est le contenu principal
 * attendu à l'ouverture du fichier.
 */
export function buildScrutinDetailWorkbook(data: ScrutinDetailResult, typeScrutin: ScrutinCode): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();

  const sheet = wb.addWorksheet("Détail par établissement", {
    properties: { outlineLevelRow: 1, outlineProperties: { summaryBelow: false, summaryRight: false } },
    views: [{ state: "frozen", ySplit: 1 }],
  });

  const headers = ["Établissement", "Nom", "Prénom", "Scrutin", "Statut", "Émargement", "Adhérent"];
  const headerRow = sheet.addRow(headers);
  headerRow.font = { name: "Arial", bold: true };
  headerRow.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
  });
  sheet.columns = [{ width: 42 }, { width: 22 }, { width: 18 }, { width: 34 }, { width: 14 }, { width: 20 }, { width: 12 }];

  function statutLabel(e: { votant: number } | null): string {
    return e == null ? "Non inscrit" : e.votant ? "Votant" : "Non votant";
  }
  function emargementLabel(e: { dateEmargement: string | null } | null): string {
    return e?.dateEmargement ? new Date(e.dateEmargement).toLocaleString("fr-FR") : "";
  }

  const label = scrutinLabel(typeScrutin);

  for (const group of data.etablissements) {
    const stats = typeScrutin === "scrutin2" ? group.scrutin2 : group.scrutin1;
    const etabRow = sheet.addRow([
      `${group.etablissement} (${(stats.taux * 100).toFixed(1)} %, ${group.rows.length} électeur${group.rows.length > 1 ? "s" : ""})`,
    ]);
    etabRow.font = { name: "Arial", bold: true };
    etabRow.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };

    for (const r of group.rows) {
      const entry = typeScrutin === "scrutin2" ? r.scrutin2 : r.scrutin1;
      const detailRow = sheet.addRow([
        "",
        r.nom,
        r.prenom,
        label,
        statutLabel(entry),
        emargementLabel(entry),
        r.isAdherent ? "Adhérent" : "Non adhérent",
      ]);
      detailRow.outlineLevel = 1;
      detailRow.font = { name: "Arial" };
    }
  }

  const syntheseSheet = wb.addWorksheet("Synthèse");
  syntheseSheet.columns = [{ width: 42 }, { width: 16 }];
  addSyntheseRows(syntheseSheet, SCRUTINS[0].label, data.global.scrutin1);
  syntheseSheet.addRow([]);
  addSyntheseRows(syntheseSheet, SCRUTINS[1].label, data.global.scrutin2);

  return wb;
}
