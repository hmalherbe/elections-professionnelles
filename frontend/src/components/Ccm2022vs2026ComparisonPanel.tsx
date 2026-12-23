import { useState } from "react";
import { CCM_2022_ACADEMIE_MAP, type CcmOsEntry } from "../data/ccm2022AcademieMap";
import { CCM_2026_ACADEMIES, CCM_2026_NATIONAL } from "../data/ccm2026Results";
import { CCMMEP_2022_NATIONAL } from "../data/ccmmep2022Results";
import { OS_COLORS, OS_LABELS, TABLE_OS, formatVotes, siegesFor, votesFor } from "../lib/ccm2022";
import { ALL_OS_2026, OS_COLORS_2026, OS_LABELS_2026, formatVotes2026, type Ccm2026OsEntry } from "../lib/ccm2026";
import { Card } from "./Card";
import { OsDonutCard } from "./OsDonutCard";

type Degre = "1D" | "2D";
type Metric = "votes" | "sieges";

// Les 4 organisations détaillées par le tableau 2022 (TABLE_OS, lib/ccm2022.ts)
// et leur code équivalent dans la nomenclature 2026 (ALL_OS_2026, plus fine) —
// "SNEC-CFTC" 2026 est la même organisation que "CFTC" en 2022 (renommage).
// Toute autre organisation 2026 (SUNDEP, SNEP-UNSA, SYNEP-CFE-CGC, FNEC FP-FO,
// SNALC, STC, LAB-SLB...) est regroupée dans "Autres", seul niveau de détail
// disponible côté 2022 (données académie par académie déjà agrégées à 5 postes
// à la source — voir ccm2022AcademieMap.ts).
const MAIN_2026_CODE: Record<string, string> = { CFDT: "CFDT", SPELC: "SPELC", CFTC: "SNEC-CFTC", CGT: "CGT" };
const MAIN_2026_CODES_SET = new Set(Object.values(MAIN_2026_CODE));

// Équivalences entre la nomenclature CCMMEP 2022 (lib/ccm2022.ts) et la
// nomenclature nationale 2026 (ALL_OS_2026) — mêmes organisations, parfois
// renommées (CFTC -> Snec-CFTC, FO -> FNEC FP-FO). Le CNMEP (2022) n'a pas
// d'équivalent explicite en 2026 : regroupé dans "Autres". Symétriquement,
// LAB-SLB (liste commune, 2026) n'existait pas en 2022 : vaut 0 côté 2022.
const CCMMEP_2022_TO_CANONICAL: Record<string, string> = {
  CFDT: "CFDT",
  SPELC: "SPELC",
  CFTC: "SNEC-CFTC",
  CGT: "CGT",
  SUNDEP: "SUNDEP",
  "SYNEP-CFE-CGC": "SYNEP-CFE-CGC",
  "SNEP-UNSA": "SNEP-UNSA",
  SNALC: "SNALC",
  FO: "FNEC FP-FO",
  STC: "STC",
  CNMEP: "Autres",
};

function entries2022For(name: string, degre: Degre): CcmOsEntry[] {
  return CCM_2022_ACADEMIE_MAP.academies[name]?.[degre] ?? CCM_2022_ACADEMIE_MAP.overseas[degre][name] ?? [];
}

function has2022Data(name: string): boolean {
  return Boolean(
    CCM_2022_ACADEMIE_MAP.academies[name] ||
      CCM_2022_ACADEMIE_MAP.overseas["1D"][name] ||
      CCM_2022_ACADEMIE_MAP.overseas["2D"][name]
  );
}

const ALL_2022_ACADEMIE_NAMES = Array.from(
  new Set([
    ...Object.keys(CCM_2022_ACADEMIE_MAP.academies),
    ...Object.keys(CCM_2022_ACADEMIE_MAP.overseas["1D"]),
    ...Object.keys(CCM_2022_ACADEMIE_MAP.overseas["2D"]),
  ])
);

/** Académies où le scrutin 2026 a déjà un résultat publié POUR CE DEGRÉ (un
 * PV peut arriver pour le 1er degré avant le 2nd, ou inversement — d'où le
 * recalcul par degré plutôt qu'une liste figée) ET qui existent dans le
 * référentiel 2022 — seules celles-ci permettent une comparaison réelle. La
 * simple présence de l'académie dans data/ccm2026Results.ts ne suffit pas :
 * elle peut n'avoir encore aucune entrée pour ce degré.*/
function comparableAcademies(degre: Degre): string[] {
  return ALL_2022_ACADEMIE_NAMES.filter(
    (name) => has2022Data(name) && (CCM_2026_ACADEMIES[name]?.[degre]?.length ?? 0) > 0
  ).sort((a, b) => a.localeCompare(b, "fr"));
}

function awaitingAcademies(degre: Degre): string[] {
  return ALL_2022_ACADEMIE_NAMES.filter(
    (name) => has2022Data(name) && (CCM_2026_ACADEMIES[name]?.[degre]?.length ?? 0) === 0
  ).sort((a, b) => a.localeCompare(b, "fr"));
}

/** Voix 2026 non communiquées pour cette académie/degré (ex. Aix-Marseille,
 * reconstitution sans voix, voir provenance "reconstitue_estime") — à
 * distinguer d'un vrai delta de voix négatif. Les sièges, eux, sont toujours
 * connus. */
function votes2026Known(entries: Ccm2026OsEntry[]): boolean {
  return entries.length === 0 || entries.every((e) => e.votes !== null);
}

function value2022(entries: CcmOsEntry[], bucket: string, metric: Metric): number {
  return metric === "votes" ? votesFor(entries, bucket) : siegesFor(entries, bucket);
}

function value2026(entries: Ccm2026OsEntry[], bucket: string, metric: Metric): number | null {
  const matches =
    bucket === "Autres" ? entries.filter((e) => !MAIN_2026_CODES_SET.has(e.os)) : entries.filter((e) => e.os === MAIN_2026_CODE[bucket]);
  if (metric === "sieges") return matches.reduce((s, e) => s + e.sieges, 0);
  if (!votes2026Known(entries)) return null;
  return matches.reduce((s, e) => s + (e.votes ?? 0), 0);
}

function formatMetric(metric: Metric, n: number): string {
  return metric === "votes" ? formatVotes(n) : n.toLocaleString("fr-FR");
}

function DeltaCell({ v22, v26, metric }: { v22: number; v26: number | null; metric: Metric }) {
  if (v26 === null) {
    return <span className="text-slate-300">n.c.</span>;
  }
  const delta = v26 - v22;
  if (delta === 0) {
    return <span className="text-slate-400">=</span>;
  }
  const gain = delta > 0;
  return (
    <span className={`font-semibold tabular-nums ${gain ? "text-emerald-600" : "text-red-600"}`}>
      {gain ? "+" : "\u2212"}
      {formatMetric(metric, Math.abs(delta))}
    </span>
  );
}

function DeltaBarChart({
  title,
  subtitle,
  rows,
  metric,
}: {
  title: string;
  subtitle: string;
  rows: Array<{ code: string; label: string; color: string; v22: number; v26: number | null }>;
  metric: Metric;
}) {
  const withKnownDelta = rows.filter((r) => r.v26 !== null).map((r) => ({ ...r, delta: (r.v26 as number) - r.v22 }));
  const known = withKnownDelta.filter((r) => r.delta !== 0).sort((a, b) => b.delta - a.delta);
  const maxAbs = Math.max(1, ...known.map((r) => Math.abs(r.delta)));
  // Deux raisons distinctes pour "pas de barre à tracer", à ne pas confondre :
  // soit aucune organisation n'a de delta connu (voir rows v26 === null — voix
  // 2026 non communiquées pour TOUTES les académies comparables), soit les
  // deltas sont connus mais tous nuls (ex. CCMMEP sièges : répartition déjà
  // identique sur les deux années) — un vrai résultat, pas une absence de donnée.
  const noDataAtAll = withKnownDelta.length === 0;

  return (
    <Card title={title} subtitle={subtitle}>
      {noDataAtAll ? (
        <p className="text-sm text-slate-400">Données 2026 non communiquées.</p>
      ) : known.length === 0 ? (
        <>
          <p className="text-sm text-slate-500">
            Aucun écart : la répartition est strictement identique sur les deux années.
          </p>
          <ul className="mt-2 space-y-1">
            {withKnownDelta
              .filter((r) => r.v22 > 0 || (r.v26 ?? 0) > 0)
              .map((r) => (
                <li key={r.code} className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: r.color }} />
                  <span className="min-w-0 flex-1 truncate" title={r.label}>
                    {r.label}
                  </span>
                  <span className="tabular-nums">{formatMetric(metric, r.v22)}</span>
                  <span className="text-slate-300">=</span>
                </li>
              ))}
          </ul>
        </>
      ) : (
        <ul className="space-y-2">
          {known.map((r) => {
            const pct = (Math.abs(r.delta) / maxAbs) * 50;
            const gain = r.delta > 0;
            const unitLabel = metric === "votes" ? "voix" : "sièges";
            const v26 = r.v22 + r.delta; // évite un cast : déjà non-null dans `known` (voir withKnownDelta)
            const tooltip = `${r.label} — ${unitLabel} : 2022 = ${formatMetric(metric, r.v22)} · 2026 = ${formatMetric(
              metric,
              v26
            )} (${gain ? "+" : "\u2212"}${formatMetric(metric, Math.abs(r.delta))})`;
            return (
              <li key={r.code} className="flex items-center gap-2 text-xs" title={tooltip}>
                <span className="flex w-40 shrink-0 items-center gap-1.5 truncate text-slate-600">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: r.color }} />
                  {r.label}
                </span>
                <div className="relative h-4 min-w-0 flex-1 cursor-default">
                  <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-slate-300" />
                  {gain ? (
                    <div className="absolute inset-y-0 left-1/2 rounded-r bg-emerald-500" style={{ width: `${pct}%` }} />
                  ) : (
                    <div className="absolute inset-y-0 right-1/2 rounded-l bg-red-500" style={{ width: `${pct}%` }} />
                  )}
                </div>
                <span className={`w-20 shrink-0 text-right font-semibold tabular-nums ${gain ? "text-emerald-600" : "text-red-600"}`}>
                  {gain ? "+" : "\u2212"}
                  {formatMetric(metric, Math.abs(r.delta))}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

export function Ccm2022vs2026ComparisonPanel() {
  const [degre, setDegre] = useState<Degre>("1D");
  const [metric, setMetric] = useState<Metric>("votes");

  const COMPARABLE_ACADEMIES = comparableAcademies(degre);
  const AWAITING_ACADEMIES = awaitingAcademies(degre);

  const academieRows = COMPARABLE_ACADEMIES.map((name) => {
    const e2022 = entries2022For(name, degre);
    const e2026 = CCM_2026_ACADEMIES[name][degre];
    const perOs = TABLE_OS.map((os) => ({ os, v22: value2022(e2022, os, metric), v26: value2026(e2026, os, metric) }));
    const total22 = TABLE_OS.reduce((s, os) => s + value2022(e2022, os, metric), 0);
    const votesKnown = metric === "sieges" || votes2026Known(e2026);
    const total26 = votesKnown ? TABLE_OS.reduce((s, os) => s + (value2026(e2026, os, metric) ?? 0), 0) : null;
    return { name, perOs, total22, total26 };
  });

  // Totaux pour la ligne "Total" du tableau, les anneaux et le graphique en barres ci-dessous : limités aux
  // académies comparables (celles ayant déjà un résultat 2026 publié), jamais
  // à la totalité des 25+ académies 2022 — comparer un total 2022 sur 25+
  // académies à un total 2026 sur 6 donnerait un delta qui ne reflète aucune
  // évolution réelle des rapports de force, juste l'avancement du dépouillement.
  // Pour les voix, une académie dont 2026 n'a reconstitué que les sièges (ex.
  // Aix-Marseille) est en plus exclue des DEUX côtés de la somme, pour que le
  // delta "voix" compare toujours les mêmes académies des deux années.
  function totalsByOs(m: Metric, deg: Degre) {
    const v22: Record<string, number> = {};
    const v26: Record<string, number> = {};
    for (const os of TABLE_OS) {
      v22[os] = 0;
      v26[os] = 0;
    }
    const used: string[] = [];
    const excludedForVotes: string[] = [];
    for (const name of COMPARABLE_ACADEMIES) {
      const e2026 = CCM_2026_ACADEMIES[name][deg];
      if (m === "votes" && !votes2026Known(e2026)) {
        excludedForVotes.push(name);
        continue;
      }
      used.push(name);
      const e2022 = entries2022For(name, deg);
      for (const os of TABLE_OS) {
        v22[os] += value2022(e2022, os, m);
        v26[os] += value2026(e2026, os, m) ?? 0;
      }
    }
    return { v22, v26, used, excludedForVotes };
  }

  const voteTotals = totalsByOs("votes", degre);
  const seatTotals = totalsByOs("sieges", degre);
  const totalsForMetric = metric === "votes" ? voteTotals : seatTotals;

  function ccmmep2022Value(canonical: string, m: Metric): number {
    return CCMMEP_2022_NATIONAL.entries
      .filter((e) => CCMMEP_2022_TO_CANONICAL[e.os] === canonical)
      .reduce((s, e) => s + (m === "votes" ? e.votes : e.sieges), 0);
  }
  function ccmmep2026Value(canonical: string, m: Metric): number {
    const e = CCM_2026_NATIONAL.entries.find((e) => e.os === canonical);
    if (!e) return 0;
    return m === "votes" ? (e.votes ?? 0) : e.sieges;
  }
  const ccmmepRows = ALL_OS_2026.map((os) => ({
    os,
    v22votes: ccmmep2022Value(os, "votes"),
    v26votes: ccmmep2026Value(os, "votes"),
    v22sieges: ccmmep2022Value(os, "sieges"),
    v26sieges: ccmmep2026Value(os, "sieges"),
  }));
  const ccmmepTotal22votes = ccmmepRows.reduce((s, r) => s + r.v22votes, 0);
  const ccmmepTotal26votes = ccmmepRows.reduce((s, r) => s + r.v26votes, 0);
  const ccmmepTotal22sieges = ccmmepRows.reduce((s, r) => s + r.v22sieges, 0);
  const ccmmepTotal26sieges = ccmmepRows.reduce((s, r) => s + r.v26sieges, 0);

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="text-sm font-semibold text-slate-800">Comparaison CCM 2022 → 2026</h3>
        <p className="mt-1 text-xs text-slate-500">
          Évolution des résultats entre le CCM 2022 (référence historique complète) et le scrutin CCM 2026 en cours
          de suivi, académie par académie puis au niveau national (CCMMEP). Gain en <span className="font-semibold text-emerald-600">vert</span>,
          perte en <span className="font-semibold text-red-600">rouge</span>.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-1">
            {(["1D", "2D"] as Degre[]).map((d) => (
              <button
                key={d}
                onClick={() => setDegre(d)}
                className={`rounded px-3 py-1 text-sm font-medium ${
                  degre === d ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {d === "1D" ? "1er degré" : "2nd degré"}
              </button>
            ))}
          </div>
          <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-1">
            {(["votes", "sieges"] as Metric[]).map((m) => (
              <button
                key={m}
                onClick={() => setMetric(m)}
                className={`rounded px-3 py-1 text-sm font-medium ${
                  metric === m ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {m === "votes" ? "Voix" : "Sièges"}
              </button>
            ))}
          </div>
        </div>
      </div>

      <Card
        title={`Tableau comparatif par académie — ${degre === "1D" ? "1er degré" : "2nd degré"}`}
        subtitle={`${COMPARABLE_ACADEMIES.length} académie${COMPARABLE_ACADEMIES.length > 1 ? "s" : ""} déjà comparable${COMPARABLE_ACADEMIES.length > 1 ? "s" : ""} (résultat 2026 publié). Chaque cellule affiche l'écart (2026 − 2022) ; survolez pour le détail. "n.c." = voix 2026 non communiquées dans la source (reconstitution sièges seuls).`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-400">
                <th className="py-1.5 pr-4 font-medium">Académie</th>
                {TABLE_OS.map((os) => (
                  <th key={os} className="px-3 py-1.5 text-right font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: OS_COLORS[os] }} />
                      {OS_LABELS[os]}
                    </span>
                  </th>
                ))}
                <th className="py-1.5 pl-3 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {academieRows.map((r) => (
                <tr key={r.name} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                  <td className="py-1.5 pr-4 text-slate-700">{r.name}</td>
                  {r.perOs.map(({ os, v22, v26 }) => (
                    <td key={os} className="px-3 py-1.5 text-right" title={`2022 : ${formatMetric(metric, v22)} · 2026 : ${v26 === null ? "n.c." : formatMetric(metric, v26)}`}>
                      <DeltaCell v22={v22} v26={v26} metric={metric} />
                    </td>
                  ))}
                  <td className="py-1.5 pl-3 text-right" title={`2022 : ${formatMetric(metric, r.total22)} · 2026 : ${r.total26 === null ? "n.c." : formatMetric(metric, r.total26)}`}>
                    <DeltaCell v22={r.total22} v26={r.total26} metric={metric} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 font-semibold text-slate-800">
                <td className="py-1.5 pr-4">Total</td>
                {TABLE_OS.map((os) => (
                  <td key={os} className="px-3 py-1.5 text-right">
                    <DeltaCell v22={totalsForMetric.v22[os]} v26={totalsForMetric.v26[os]} metric={metric} />
                  </td>
                ))}
                <td className="py-1.5 pl-3 text-right">
                  <DeltaCell
                    v22={TABLE_OS.reduce((s, os) => s + totalsForMetric.v22[os], 0)}
                    v26={TABLE_OS.reduce((s, os) => s + totalsForMetric.v26[os], 0)}
                    metric={metric}
                  />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        {totalsForMetric.excludedForVotes.length > 0 && (
          <p className="mt-3 text-xs text-amber-600">
            Total calculé hors {totalsForMetric.excludedForVotes.join(", ")} (voix 2026 non communiquées dans la
            source).
          </p>
        )}
        {AWAITING_ACADEMIES.length > 0 && (
          <p className="mt-1 text-xs text-slate-400">
            En attente d'un résultat 2026 publié ({AWAITING_ACADEMIES.length}) : {AWAITING_ACADEMIES.join(", ")}.
          </p>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <OsDonutCard
          osCodes={TABLE_OS}
          colors={OS_COLORS}
          labels={OS_LABELS}
          title={`Voix 2022 — académies comparables (${degre === "1D" ? "1er degré" : "2nd degré"})`}
          valuesByOs={voteTotals.v22}
          formatValue={formatVotes}
          unitLabel="voix"
        />
        <OsDonutCard
          osCodes={TABLE_OS}
          colors={OS_COLORS}
          labels={OS_LABELS}
          title={`Voix 2026 — mêmes académies (${degre === "1D" ? "1er degré" : "2nd degré"})`}
          valuesByOs={voteTotals.v26}
          formatValue={formatVotes}
          unitLabel="voix"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <OsDonutCard
          osCodes={TABLE_OS}
          colors={OS_COLORS}
          labels={OS_LABELS}
          title={`Sièges 2022 — académies comparables (${degre === "1D" ? "1er degré" : "2nd degré"})`}
          valuesByOs={seatTotals.v22}
          unitLabel="sièges"
        />
        <OsDonutCard
          osCodes={TABLE_OS}
          colors={OS_COLORS}
          labels={OS_LABELS}
          title={`Sièges 2026 — mêmes académies (${degre === "1D" ? "1er degré" : "2nd degré"})`}
          valuesByOs={seatTotals.v26}
          unitLabel="sièges"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DeltaBarChart
          title={`Écart de voix 2022 → 2026 — ${degre === "1D" ? "1er degré" : "2nd degré"}`}
          subtitle={`Académies comparables${voteTotals.excludedForVotes.length ? ` (hors ${voteTotals.excludedForVotes.join(", ")}, voix non communiquées)` : ""}.`}
          rows={TABLE_OS.map((os) => ({ os, code: os, label: OS_LABELS[os], color: OS_COLORS[os], v22: voteTotals.v22[os], v26: voteTotals.v26[os] }))}
          metric="votes"
        />
        <DeltaBarChart
          title={`Écart de sièges 2022 → 2026 — ${degre === "1D" ? "1er degré" : "2nd degré"}`}
          subtitle="Académies comparables."
          rows={TABLE_OS.map((os) => ({ os, code: os, label: OS_LABELS[os], color: OS_COLORS[os], v22: seatTotals.v22[os], v26: seatTotals.v26[os] }))}
          metric="sieges"
        />
      </div>

      <Card
        title="Résultats nationaux — CCMMEP : comparaison 2022 → 2026"
        subtitle="Comité consultatif ministériel des maîtres de l'enseignement privé : élection unique au niveau national, données complètes et officielles pour les deux années."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-400">
                <th rowSpan={2} className="py-1.5 pr-4 align-bottom font-medium">
                  Organisation
                </th>
                <th colSpan={3} className="px-3 pb-1 text-center font-medium">
                  Voix
                </th>
                <th colSpan={3} className="pl-3 pb-1 text-center font-medium">
                  Sièges
                </th>
              </tr>
              <tr className="border-b border-slate-200 text-right text-[10px] uppercase text-slate-400">
                <th className="px-2 py-1 font-medium">2022</th>
                <th className="px-2 py-1 font-medium">2026</th>
                <th className="px-2 py-1 font-medium">Δ</th>
                <th className="px-2 py-1 font-medium">2022</th>
                <th className="px-2 py-1 font-medium">2026</th>
                <th className="px-2 py-1 font-medium">Δ</th>
              </tr>
            </thead>
            <tbody>
              {ccmmepRows.map((r) => (
                <tr key={r.os} className="border-b border-slate-100 last:border-0">
                  <td className="flex items-center gap-2 py-1.5 pr-4">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: OS_COLORS_2026[r.os] }} />
                    {OS_LABELS_2026[r.os] ?? r.os}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{formatVotes2026(r.v22votes)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{formatVotes2026(r.v26votes)}</td>
                  <td className="px-2 py-1.5 text-right">
                    <DeltaCell v22={r.v22votes} v26={r.v26votes} metric="votes" />
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums font-semibold">{r.v22sieges}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums font-semibold">{r.v26sieges}</td>
                  <td className="px-2 py-1.5 text-right">
                    <DeltaCell v22={r.v22sieges} v26={r.v26sieges} metric="sieges" />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 font-semibold text-slate-800">
                <td className="py-1.5 pr-4">Total</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{formatVotes2026(ccmmepTotal22votes)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{formatVotes2026(ccmmepTotal26votes)}</td>
                <td className="px-2 py-1.5 text-right">
                  <DeltaCell v22={ccmmepTotal22votes} v26={ccmmepTotal26votes} metric="votes" />
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums">{ccmmepTotal22sieges}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{ccmmepTotal26sieges}</td>
                <td className="px-2 py-1.5 text-right">
                  <DeltaCell v22={ccmmepTotal22sieges} v26={ccmmepTotal26sieges} metric="sieges" />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <OsDonutCard
          osCodes={ALL_OS_2026}
          colors={OS_COLORS_2026}
          labels={OS_LABELS_2026}
          title="Voix CCMMEP 2022"
          valuesByOs={Object.fromEntries(ccmmepRows.map((r) => [r.os, r.v22votes]))}
          formatValue={formatVotes2026}
          unitLabel="voix"
        />
        <OsDonutCard
          osCodes={ALL_OS_2026}
          colors={OS_COLORS_2026}
          labels={OS_LABELS_2026}
          title="Voix CCMMEP 2026"
          valuesByOs={Object.fromEntries(ccmmepRows.map((r) => [r.os, r.v26votes]))}
          formatValue={formatVotes2026}
          unitLabel="voix"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <OsDonutCard
          osCodes={ALL_OS_2026}
          colors={OS_COLORS_2026}
          labels={OS_LABELS_2026}
          title="Sièges CCMMEP 2022"
          valuesByOs={Object.fromEntries(ccmmepRows.map((r) => [r.os, r.v22sieges]))}
          unitLabel="sièges"
        />
        <OsDonutCard
          osCodes={ALL_OS_2026}
          colors={OS_COLORS_2026}
          labels={OS_LABELS_2026}
          title="Sièges CCMMEP 2026"
          valuesByOs={Object.fromEntries(ccmmepRows.map((r) => [r.os, r.v26sieges]))}
          unitLabel="sièges"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DeltaBarChart
          title="Écart de voix CCMMEP 2022 → 2026"
          subtitle="Par organisation, élection nationale complète."
          rows={ccmmepRows.map((r) => ({ os: r.os, code: r.os, label: OS_LABELS_2026[r.os] ?? r.os, color: OS_COLORS_2026[r.os], v22: r.v22votes, v26: r.v26votes }))}
          metric="votes"
        />
        <DeltaBarChart
          title="Écart de sièges CCMMEP 2022 → 2026"
          subtitle="Par organisation, élection nationale complète."
          rows={ccmmepRows.map((r) => ({ os: r.os, code: r.os, label: OS_LABELS_2026[r.os] ?? r.os, color: OS_COLORS_2026[r.os], v22: r.v22sieges, v26: r.v26sieges }))}
          metric="sieges"
        />
      </div>

      <p className="text-xs text-slate-400">
        Les 4 organisations détaillées (Fep-CFDT, Spelc, CFTC/Snec-CFTC, CGT) sont comparées directement ; toute autre
        organisation est regroupée dans « Autres », seul niveau de détail disponible côté CCM 2022 académie par
        académie. Le tableau CCMMEP, lui, compare les 2 scrutins nationaux organisation par organisation, à
        l'exception du CNMEP (2022, sans équivalent 2026, regroupé dans « Autres ») et de LAB-SLB (liste commune
        apparue en 2026, sans équivalent 2022).
      </p>
    </div>
  );
}
