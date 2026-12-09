import { Fragment, useState } from "react";
import { Card } from "./Card";
import { api } from "../lib/api";
import { formatPercentOrDash } from "../lib/colors";
import type { AcademieNode, ParticipationRow } from "../lib/types";

function Bar({ taux }: { taux: number }) {
  return (
    <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-100">
      <div className="h-full bg-emerald-600" style={{ width: `${Math.min(taux * 100, 100)}%` }} />
    </div>
  );
}

/** Effectifs exacts (votants / inscrits), affichés directement — pour les
 * colonnes CCMI/CCMA (électeurs et adhérents), trop nombreuses pour
 * toutes avoir leur propre barre comme la participation globale. Affiche
 * "--" plutôt que "0 %" quand il n'y a aucun inscrit (voir formatPercentOrDash).
 * Le pourcentage reste visible entre parenthèses, mais ce n'est plus lui
 * qu'il faut survoler pour voir les effectifs : demandé explicitement, une
 * infobulle n'étant pas assez visible pour une lecture rapide du tableau. */
function PercentCell({ taux, inscrits, votants }: { taux: number; inscrits: number; votants: number }) {
  return (
    <span>
      {votants.toLocaleString("fr-FR")} / {inscrits.toLocaleString("fr-FR")}
      {inscrits > 0 && <span className="text-slate-400"> ({formatPercentOrDash(taux, inscrits)})</span>}
    </span>
  );
}

type SortKey = "label" | "inscrits" | "votants" | "taux" | "tauxCcmi" | "tauxCcma" | "adherentsTauxCcmi" | "adherentsTauxCcma";

const NON_DETERMINE = "Non déterminé";

/**
 * Masque, pour certaines académies, des lignes Spelc visiblement mal
 * rattachées (Spelc d'une autre académie, ou spelc non résolu "Non
 * déterminé") — affichage uniquement, les émargements concernés restent en
 * base. Même principe que SPELC_EXCLUS_CREDITS_SMS (carte "Détails crédits
 * SMS par Spelc").
 */
const ACADEMIE_SPELC_EXCLUSIONS: Record<string, Set<string>> = {
  Bordeaux: new Set(["Quercy-Rouergue", NON_DETERMINE]),
  Créteil: new Set(["Paris"]),
  Dijon: new Set(["Auvergne", "Créteil"]),
  Nantes: new Set(["Ille-et-Vilaine"]),
  Normandie: new Set([NON_DETERMINE]),
  Rennes: new Set([NON_DETERMINE]),
  "La Réunion": new Set(["Mayotte"]),
};

function visibleSpelcs(academieLabel: string, spelcs: ParticipationRow[]): ParticipationRow[] {
  const excluded = ACADEMIE_SPELC_EXCLUSIONS[academieLabel];
  if (!excluded) return spelcs;
  return spelcs.filter((s) => !excluded.has(s.label));
}

function pct(num: number, den: number): number {
  return den ? num / den : 0;
}

/** Fusionne 2 lignes de participation (sommes des effectifs, taux recalculés
 * — jamais la moyenne des 2 taux, qui serait fausse dès que les 2 bases
 * diffèrent). */
function mergeParticipationRow(a: ParticipationRow, b: ParticipationRow, label: string): ParticipationRow {
  const inscrits = a.inscrits + b.inscrits;
  const votants = a.votants + b.votants;
  const inscritsCcmi = a.inscritsCcmi + b.inscritsCcmi;
  const votantsCcmi = a.votantsCcmi + b.votantsCcmi;
  const inscritsCcma = a.inscritsCcma + b.inscritsCcma;
  const votantsCcma = a.votantsCcma + b.votantsCcma;
  const adherentsInscritsCcmi = a.adherentsInscritsCcmi + b.adherentsInscritsCcmi;
  const adherentsVotantsCcmi = a.adherentsVotantsCcmi + b.adherentsVotantsCcmi;
  const adherentsInscritsCcma = a.adherentsInscritsCcma + b.adherentsInscritsCcma;
  const adherentsVotantsCcma = a.adherentsVotantsCcma + b.adherentsVotantsCcma;
  return {
    label,
    inscrits,
    votants,
    taux: pct(votants, inscrits),
    inscritsCcmi,
    votantsCcmi,
    tauxCcmi: pct(votantsCcmi, inscritsCcmi),
    inscritsCcma,
    votantsCcma,
    tauxCcma: pct(votantsCcma, inscritsCcma),
    adherentsInscritsCcmi,
    adherentsVotantsCcmi,
    adherentsTauxCcmi: pct(adherentsVotantsCcmi, adherentsInscritsCcmi),
    adherentsInscritsCcma,
    adherentsVotantsCcma,
    adherentsTauxCcma: pct(adherentsVotantsCcma, adherentsInscritsCcma),
  };
}

const EMPTY_PARTICIPATION_ROW: ParticipationRow = {
  label: "",
  inscrits: 0,
  votants: 0,
  taux: 0,
  inscritsCcmi: 0,
  votantsCcmi: 0,
  tauxCcmi: 0,
  inscritsCcma: 0,
  votantsCcma: 0,
  tauxCcma: 0,
  adherentsInscritsCcmi: 0,
  adherentsVotantsCcmi: 0,
  adherentsTauxCcmi: 0,
  adherentsInscritsCcma: 0,
  adherentsVotantsCcma: 0,
  adherentsTauxCcma: 0,
};

/**
 * "Antilles" n'est pas une académie à part entière dans le référentiel —
 * ses chiffres (et sa cascade par Spelc) sont fusionnés dans l'académie
 * "Non déterminé" plutôt que d'apparaître comme une académie à elle seule.
 */
function mergeAntillesIntoNonDetermine(tree: AcademieNode[]): AcademieNode[] {
  const antilles = tree.find((n) => n.label === "Antilles");
  if (!antilles) return tree;
  const rest = tree.filter((n) => n.label !== "Antilles" && n.label !== NON_DETERMINE);
  const nonDetermine = tree.find((n) => n.label === NON_DETERMINE);
  const merged: AcademieNode = {
    ...mergeParticipationRow(nonDetermine ?? EMPTY_PARTICIPATION_ROW, antilles, NON_DETERMINE),
    spelcs: [...(nonDetermine?.spelcs ?? []), ...antilles.spelcs],
  };
  return [...rest, merged];
}

const COLUMNS: { key: SortKey; label: string; defaultDir: "asc" | "desc" }[] = [
  { key: "label", label: "Académie / Spelc", defaultDir: "asc" },
  { key: "inscrits", label: "Inscrits", defaultDir: "desc" },
  { key: "votants", label: "Votants", defaultDir: "desc" },
  { key: "taux", label: "Taux de participation", defaultDir: "desc" },
  { key: "tauxCcmi", label: "Taux CCMI (1er degré)", defaultDir: "desc" },
  { key: "tauxCcma", label: "Taux CCMA (2nd degré)", defaultDir: "desc" },
  { key: "adherentsTauxCcmi", label: "Taux adhérents CCMI", defaultDir: "desc" },
  { key: "adherentsTauxCcma", label: "Taux adhérents CCMA", defaultDir: "desc" },
];

function sortNodes<T extends ParticipationRow>(nodes: T[], sortKey: SortKey, sortDir: "asc" | "desc"): T[] {
  const dir = sortDir === "asc" ? 1 : -1;
  return [...nodes].sort((a, b) => {
    if (sortKey === "label") return a.label.localeCompare(b.label) * dir;
    return (a[sortKey] - b[sortKey]) * dir;
  });
}

export function PivotTree({ tree }: { tree: AcademieNode[] }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [sortKey, setSortKey] = useState<SortKey>("label");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [exporting, setExporting] = useState(false);

  function toggle(label: string) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  }

  const mergedTree = mergeAntillesIntoNonDetermine(tree);
  const allOpen = mergedTree.length > 0 && mergedTree.every((n) => open.has(n.label));

  function toggleAll() {
    setOpen(allOpen ? new Set() : new Set(mergedTree.map((n) => n.label)));
  }

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(COLUMNS.find((c) => c.key === key)!.defaultDir);
    }
  }

  async function exportExcel() {
    setExporting(true);
    try {
      await api.download("/stats/participation-tree/export", "participation-par-academie.xlsx");
    } finally {
      setExporting(false);
    }
  }

  const sortedTree = sortNodes(mergedTree, sortKey, sortDir);

  return (
    <Card
      title="Participation par académie (cascade par Spelc)"
      action={
        <div className="flex gap-2">
          <button
            type="button"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-60"
            disabled={tree.length === 0}
            onClick={toggleAll}
          >
            {allOpen ? "Plier tout" : "Déplier tout"}
          </button>
          <button
            type="button"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-60"
            disabled={exporting || tree.length === 0}
            onClick={exportExcel}
          >
            {exporting ? "Export…" : "Export Excel"}
          </button>
        </div>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              {COLUMNS.map((col) => (
                <th
                  key={col.key}
                  className={`cursor-pointer select-none py-2 ${col.key === "label" ? "pr-4" : "px-4"} hover:text-slate-700`}
                  onClick={() => toggleSort(col.key)}
                >
                  {col.label}
                  <span className={`ml-1 ${sortKey === col.key ? "text-slate-400" : "text-slate-300"}`}>
                    {sortKey === col.key ? (sortDir === "asc" ? "▲" : "▼") : "⇅"}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortedTree.map((node) => (
              <Fragment key={node.label}>
                <tr className="cursor-pointer border-b border-slate-100 hover:bg-slate-50" onClick={() => toggle(node.label)}>
                  <td className="py-2 pr-4 font-medium text-slate-800">
                    <span className="mr-1 inline-block w-3 text-slate-400">{open.has(node.label) ? "▾" : "▸"}</span>
                    {node.label}
                  </td>
                  <td className="px-4 py-2 text-slate-600">{node.inscrits.toLocaleString("fr-FR")}</td>
                  <td className="px-4 py-2 text-slate-600">{node.votants.toLocaleString("fr-FR")}</td>
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-2">
                      <Bar taux={node.taux} />
                      <span className="text-slate-600">{formatPercentOrDash(node.taux, node.inscrits)}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2 text-slate-600">
                    <PercentCell taux={node.tauxCcmi} inscrits={node.inscritsCcmi} votants={node.votantsCcmi} />
                  </td>
                  <td className="px-4 py-2 text-slate-600">
                    <PercentCell taux={node.tauxCcma} inscrits={node.inscritsCcma} votants={node.votantsCcma} />
                  </td>
                  <td className="px-4 py-2 text-slate-600">
                    <PercentCell
                      taux={node.adherentsTauxCcmi}
                      inscrits={node.adherentsInscritsCcmi}
                      votants={node.adherentsVotantsCcmi}
                    />
                  </td>
                  <td className="px-4 py-2 text-slate-600">
                    <PercentCell
                      taux={node.adherentsTauxCcma}
                      inscrits={node.adherentsInscritsCcma}
                      votants={node.adherentsVotantsCcma}
                    />
                  </td>
                </tr>
                {open.has(node.label) &&
                  sortNodes(visibleSpelcs(node.label, node.spelcs), sortKey, sortDir).map((s) => (
                    <tr key={node.label + s.label} className="border-b border-slate-50 bg-slate-50/60">
                      <td className="py-1.5 pl-8 pr-4 text-slate-600">{s.label}</td>
                      <td className="px-4 py-1.5 text-slate-500">{s.inscrits.toLocaleString("fr-FR")}</td>
                      <td className="px-4 py-1.5 text-slate-500">{s.votants.toLocaleString("fr-FR")}</td>
                      <td className="px-4 py-1.5">
                        <div className="flex items-center gap-2">
                          <Bar taux={s.taux} />
                          <span className="text-slate-500">{formatPercentOrDash(s.taux, s.inscrits)}</span>
                        </div>
                      </td>
                      <td className="px-4 py-1.5 text-slate-500">
                        <PercentCell taux={s.tauxCcmi} inscrits={s.inscritsCcmi} votants={s.votantsCcmi} />
                      </td>
                      <td className="px-4 py-1.5 text-slate-500">
                        <PercentCell taux={s.tauxCcma} inscrits={s.inscritsCcma} votants={s.votantsCcma} />
                      </td>
                      <td className="px-4 py-1.5 text-slate-500">
                        <PercentCell
                          taux={s.adherentsTauxCcmi}
                          inscrits={s.adherentsInscritsCcmi}
                          votants={s.adherentsVotantsCcmi}
                        />
                      </td>
                      <td className="px-4 py-1.5 text-slate-500">
                        <PercentCell
                          taux={s.adherentsTauxCcma}
                          inscrits={s.adherentsInscritsCcma}
                          votants={s.adherentsVotantsCcma}
                        />
                      </td>
                    </tr>
                  ))}
              </Fragment>
            ))}
          </tbody>
        </table>
        {tree.length === 0 && <p className="py-4 text-sm text-slate-400">Aucune donnée importée.</p>}
      </div>
    </Card>
  );
}
