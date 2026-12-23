import { useMemo, useState } from "react";
import { CCM_2022_ACADEMIE_MAP } from "../data/ccm2022AcademieMap";
import { CCM_2026_ACADEMIES, CCM_2026_NATIONAL, type Ccm2026AcademieEntry } from "../data/ccm2026Results";
import {
  ALL_OS_2026,
  MAP_OS,
  OS_COLORS_2026,
  OS_LABELS_2026,
  PROVENANCE_LABELS,
  formatVotes2026,
  hasEntry2026,
  leaderInfo2026,
  siegesFor2026,
  votesFor2026,
  type Ccm2026OsEntry,
} from "../lib/ccm2026";
import { api } from "../lib/api";
import { Card } from "./Card";
import { OsDonutCard } from "./OsDonutCard";

type Degre = "1D" | "2D";
type Metric = "votes" | "sieges";

interface MapShape {
  key: string;
  label: string;
  path: string;
  cx: number;
  cy: number;
  entries: Ccm2026OsEntry[];
}

const METRO_NAMES = Object.keys(CCM_2022_ACADEMIE_MAP.academies);

function valueFor(entries: Ccm2026OsEntry[], os: string, metric: Metric): number | null {
  return metric === "votes" ? votesFor2026(entries, os) : siegesFor2026(entries, os);
}

export function Ccm2026MapPanel() {
  const [degre, setDegre] = useState<Degre>("1D");
  const [metric, setMetric] = useState<Metric>("votes");
  const [exporting, setExporting] = useState(false);
  const [selected, setSelected] = useState<{ label: string; academie: Ccm2026AcademieEntry } | null>(null);

  const metroEntries = METRO_NAMES.filter((name) => CCM_2026_ACADEMIES[name]).map((name) => ({
    name,
    academie: CCM_2026_ACADEMIES[name],
  }));
  const overseasEntries = Object.entries(CCM_2026_ACADEMIES).filter(([name]) => !CCM_2022_ACADEMIE_MAP.academies[name]);
  const allAcademieEntries = [...metroEntries, ...overseasEntries.map(([name, academie]) => ({ name, academie }))];

  const mapShapes: MapShape[] = useMemo(
    () =>
      metroEntries.map(({ name, academie }) => {
        const geo = CCM_2022_ACADEMIE_MAP.academies[name];
        return { key: name, label: name, path: geo.path, cx: geo.cx, cy: geo.cy, entries: academie[degre] };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [degre]
  );

  async function handleExport() {
    setExporting(true);
    try {
      const headers = ["Académie", ...ALL_OS_2026.map((os) => OS_LABELS_2026[os]), "Total"];
      const rows = [...metroEntries, ...overseasEntries.map(([name, academie]) => ({ name, academie }))].map(
        ({ name, academie }) => {
          const values = ALL_OS_2026.map((os) => valueFor(academie[degre], os, metric) ?? 0);
          return [name, ...values, values.reduce((s, v) => s + v, 0)];
        }
      );
      const degreLabel = degre === "1D" ? "1er-degre" : "2nd-degre";
      const filename = `resultats-ccm-2026-${degreLabel}-${metric}.xlsx`;
      await api.download("/stats/table-export", filename, {
        filename,
        sheetName: degre === "1D" ? "1er degré" : "2nd degré",
        headers,
        rows,
      });
    } finally {
      setExporting(false);
    }
  }

  const grandTotal = allAcademieEntries.reduce(
    (sum, { academie }) => sum + ALL_OS_2026.reduce((s, os) => s + (valueFor(academie[degre], os, metric) ?? 0), 0),
    0
  );

  // Totaux par organisation pour les 2 camemberts ci-dessous — indépendants
  // du bouton Voix/Sièges du tableau (qui n'affecte que le tableau), les 2
  // métriques sont montrées côte à côte.
  function totalsByOs(m: Metric): Record<string, number> {
    const result: Record<string, number> = {};
    for (const os of ALL_OS_2026) {
      result[os] = allAcademieEntries.reduce((sum, { academie }) => sum + (valueFor(academie[degre], os, m) ?? 0), 0);
    }
    return result;
  }
  const voteTotalsByOs = totalsByOs("votes");
  const seatTotalsByOs = totalsByOs("sieges");

  // 1er et 2nd degré réunis (demande du 2026-12-23) : somme des deux degrés,
  // peu importe le bouton "1er degré/2nd degré" au-dessus (qui ne filtre que
  // le tableau et les 2 anneaux par degré ci-dessus).
  function combinedTotalsByOs(m: Metric): Record<string, number> {
    const result: Record<string, number> = {};
    for (const os of ALL_OS_2026) {
      result[os] = allAcademieEntries.reduce(
        (sum, { academie }) => sum + (valueFor(academie["1D"], os, m) ?? 0) + (valueFor(academie["2D"], os, m) ?? 0),
        0
      );
    }
    return result;
  }
  const voteTotalsByOsCombined = combinedTotalsByOs("votes");
  const seatTotalsByOsCombined = combinedTotalsByOs("sieges");

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="text-sm font-semibold text-slate-800">Résultats CCM 2026 par académie</h3>
        <p className="mt-1 text-xs text-slate-500">
          Organisation syndicale en tête et nombre de sièges obtenus, par académie — extrait des procès-verbaux
          transmis (PV officiels signés, PV officiels non scannés, ou documents reconstitués à partir d'une autre
          publication officielle quand le PV signé n'était pas disponible — voir mention sous chaque tableau). Survolez
          ou touchez la carte pour le détail complet.
        </p>
        <div className="mt-3 inline-flex rounded-md border border-slate-200 bg-slate-50 p-1">
          {(["1D", "2D"] as Degre[]).map((d) => (
            <button
              key={d}
              onClick={() => {
                setDegre(d);
                setSelected(null);
              }}
              className={`rounded px-3 py-1 text-sm font-medium ${
                degre === d ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {d === "1D" ? "1er degré (CCMI/CCMD)" : "2nd degré (CCMA)"}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-2 flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-800">
              Métropole — {degre === "1D" ? "1er degré" : "2nd degré"}
            </h4>
            <span className="text-xs text-slate-400">{mapShapes.length} académies</span>
          </div>
          <svg
            viewBox={`0 0 ${CCM_2022_ACADEMIE_MAP.width} ${CCM_2022_ACADEMIE_MAP.height}`}
            className="w-full"
            role="img"
            aria-label="Carte des académies de France métropolitaine"
          >
            <defs>
              {mapShapes
                .map((s) => ({ ...s, ...leaderInfo2026(s.entries.filter((e) => MAP_OS.includes(e.os as (typeof MAP_OS)[number]))) }))
                .filter((s) => s.tie)
                .map((s) => (
                  <pattern
                    key={s.key}
                    id={`tie2026-${s.key.replace(/[^a-zA-Z0-9]/g, "")}`}
                    width={8}
                    height={8}
                    patternUnits="userSpaceOnUse"
                    patternTransform="rotate(45)"
                  >
                    <rect width={8} height={4} fill={OS_COLORS_2026[s.leaders[0].os]} />
                    <rect y={4} width={8} height={4} fill={OS_COLORS_2026[s.leaders[1].os]} />
                  </pattern>
                ))}
            </defs>
            {mapShapes.map((s) => {
              const mapEntries = s.entries.filter((e) => MAP_OS.includes(e.os as (typeof MAP_OS)[number]));
              const { leaders, tie } = leaderInfo2026(mapEntries);
              const idSafe = s.key.replace(/[^a-zA-Z0-9]/g, "");
              const isSelected = selected?.label === s.label;
              const fill = !leaders.length ? "#eef1ec" : tie ? `url(#tie2026-${idSafe})` : OS_COLORS_2026[leaders[0].os];
              return (
                <path
                  key={s.key}
                  d={s.path}
                  fill={fill}
                  fillRule="evenodd"
                  stroke={isSelected ? "#0f172a" : "#ffffff"}
                  strokeWidth={isSelected ? 1.6 : 1.1}
                  className="cursor-pointer transition-[filter] hover:brightness-105"
                  onMouseEnter={() => setSelected({ label: s.label, academie: CCM_2026_ACADEMIES[s.key] })}
                  onFocus={() => setSelected({ label: s.label, academie: CCM_2026_ACADEMIES[s.key] })}
                  tabIndex={0}
                  onClick={() => setSelected({ label: s.label, academie: CCM_2026_ACADEMIES[s.key] })}
                >
                  <title>
                    {s.label}
                    {s.entries
                      .filter((e) => e.sieges > 0)
                      .map((e) => `\n${OS_LABELS_2026[e.os] ?? e.os} : ${e.sieges} siège${e.sieges > 1 ? "s" : ""}`)
                      .join("")}
                  </title>
                </path>
              );
            })}
            {mapShapes.map((s) => {
              const mapEntries = s.entries.filter((e) => MAP_OS.includes(e.os as (typeof MAP_OS)[number]));
              const { leaders } = leaderInfo2026(mapEntries);
              if (!leaders.length) return null;
              return (
                <text
                  key={s.key}
                  x={s.cx}
                  y={s.cy}
                  textAnchor="middle"
                  fontSize={6.5}
                  fontWeight={600}
                  fill="#fcfcfb"
                  stroke="rgba(0,0,0,0.35)"
                  strokeWidth={2}
                  paintOrder="stroke"
                  pointerEvents="none"
                >
                  {leaders[0].sieges}
                </text>
              );
            })}
          </svg>
        </div>

        <div className="flex flex-col gap-4">
          <Card title="Organisations (carte)">
            <ul className="space-y-2 text-sm">
              {MAP_OS.map((os) => (
                <li key={os} className="flex items-center gap-2">
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded"
                    style={{ backgroundColor: OS_COLORS_2026[os], boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.12)" }}
                  />
                  {OS_LABELS_2026[os]}
                </li>
              ))}
              <li className="flex items-center gap-2">
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded"
                  style={{ backgroundColor: OS_COLORS_2026.Autres, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.12)" }}
                />
                Autre organisation en tête
              </li>
            </ul>
            <p className="mt-3 text-xs text-slate-400">
              La carte se limite à ces 4 organisations + "Autre" pour rester lisible (couleurs distinguables) ; le
              tableau ci-dessous et le détail au survol listent les {ALL_OS_2026.length - 1} organisations réelles.
            </p>
          </Card>

          <Card title={selected?.label ?? "Aucune sélection"}>
            {selected ? (
              <>
                <p className="mb-2 text-xs text-slate-400">
                  {PROVENANCE_LABELS[degre === "1D" ? selected.academie.provenance1D : selected.academie.provenance2D]}
                </p>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-400">
                      <th className="pb-1.5 font-medium">Organisation</th>
                      <th className="pb-1.5 text-right font-medium">Sièges</th>
                      <th className="pb-1.5 text-right font-medium">Voix</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selected.academie[degre]
                      .filter((e) => e.sieges > 0 || (e.votes ?? 0) > 0)
                      .map((e) => (
                        <tr key={e.os} className="border-b border-slate-100 last:border-0">
                          <td className="flex items-center gap-2 py-1.5">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: OS_COLORS_2026[e.os] }} />
                            {OS_LABELS_2026[e.os] ?? e.os}
                          </td>
                          <td className="py-1.5 text-right tabular-nums">{e.sieges}</td>
                          <td className="py-1.5 text-right tabular-nums text-slate-500">{formatVotes2026(e.votes)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </>
            ) : (
              <p className="text-xs text-slate-400">Survolez la carte pour afficher le détail.</p>
            )}
          </Card>
        </div>
      </div>

      <Card title={`Tableau des résultats — ${degre === "1D" ? "1er degré" : "2nd degré"}`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            Nombre de {metric === "votes" ? "voix" : "sièges"} obtenu{metric === "votes" ? "es" : "s"} par chaque
            organisation syndicale, académie par académie (métropole et outre-mer).
          </p>
          <div className="flex shrink-0 items-center gap-2">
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
            <button
              onClick={handleExport}
              disabled={exporting}
              className={`rounded-md border px-3 py-1.5 text-sm font-medium ${
                exporting ? "cursor-not-allowed border-slate-300 text-slate-400" : "border-blue-300 text-blue-700 hover:bg-blue-50"
              }`}
            >
              {exporting ? "Export…" : "Export Excel"}
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-400">
                <th className="py-1.5 pr-2 font-medium">Académie</th>
                {ALL_OS_2026.map((os) => (
                  <th key={os} className="whitespace-nowrap px-1.5 py-1.5 text-right font-medium" title={OS_LABELS_2026[os]}>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: OS_COLORS_2026[os] }} />
                      {os}
                    </span>
                  </th>
                ))}
                <th className="py-1.5 pl-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {allAcademieEntries.map(({ name, academie }) => {
                const total = ALL_OS_2026.reduce((sum, os) => sum + (valueFor(academie[degre], os, metric) ?? 0), 0);
                return (
                  <tr key={name} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                    <td className="py-1 pr-2 text-slate-700">{name}</td>
                    {ALL_OS_2026.map((os) => {
                      const v = valueFor(academie[degre], os, metric);
                      const present = hasEntry2026(academie[degre], os);
                      return (
                        <td key={os} className={`px-1.5 py-1 text-right tabular-nums ${v ? "text-slate-700" : "text-slate-300"}`}>
                          {!present ? "–" : v === null ? "n.c." : v ? (metric === "votes" ? formatVotes2026(v) : v) : "–"}
                        </td>
                      );
                    })}
                    <td className="py-1 pl-2 text-right font-semibold tabular-nums text-slate-800">
                      {metric === "votes" ? formatVotes2026(total) : total}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-300 font-semibold text-slate-800">
                <td className="py-1.5 pr-2">Total</td>
                {ALL_OS_2026.map((os) => {
                  const colTotal = allAcademieEntries.reduce(
                    (sum, { academie }) => sum + (valueFor(academie[degre], os, metric) ?? 0),
                    0
                  );
                  return (
                    <td key={os} className="px-1.5 py-1.5 text-right tabular-nums">
                      {colTotal ? (metric === "votes" ? formatVotes2026(colTotal) : colTotal) : "–"}
                    </td>
                  );
                })}
                <td className="py-1.5 pl-2 text-right tabular-nums">
                  {metric === "votes" ? formatVotes2026(grandTotal) : grandTotal}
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
          title={`Répartition des voix — ${degre === "1D" ? "1er degré" : "2nd degré"}`}
          valuesByOs={voteTotalsByOs}
          formatValue={formatVotes2026}
          unitLabel="voix"
        />
        <OsDonutCard
          osCodes={ALL_OS_2026}
          colors={OS_COLORS_2026}
          labels={OS_LABELS_2026}
          title={`Répartition des sièges — ${degre === "1D" ? "1er degré" : "2nd degré"}`}
          valuesByOs={seatTotalsByOs}
          unitLabel="sièges"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <OsDonutCard
          osCodes={ALL_OS_2026}
          colors={OS_COLORS_2026}
          labels={OS_LABELS_2026}
          title="Répartition des voix — 1er et 2nd degré réunis"
          valuesByOs={voteTotalsByOsCombined}
          formatValue={formatVotes2026}
          unitLabel="voix"
        />
        <OsDonutCard
          osCodes={ALL_OS_2026}
          colors={OS_COLORS_2026}
          labels={OS_LABELS_2026}
          title="Répartition des sièges — 1er et 2nd degré réunis"
          valuesByOs={seatTotalsByOsCombined}
          unitLabel="sièges"
        />
      </div>

      <Card title="Outre-mer" subtitle="Académies ultramarines, non représentées sur la carte de métropole ci-dessus.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {overseasEntries.map(([name, academie]) => {
            const filtered = academie[degre].filter((e) => e.sieges > 0 || (e.votes ?? 0) > 0);
            return (
              <div key={name} className="rounded-md border border-slate-200 p-3">
                <p className="mb-2 text-sm font-semibold text-slate-800">{name}</p>
                <p className="mb-2 text-xs text-slate-400">
                  {PROVENANCE_LABELS[degre === "1D" ? academie.provenance1D : academie.provenance2D]}
                </p>
                {filtered.length ? (
                  <ul className="space-y-1">
                    {filtered.map((e) => (
                      <li key={e.os} className="flex items-center justify-between gap-2 text-xs text-slate-600">
                        <span className="flex items-center gap-1.5">
                          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: OS_COLORS_2026[e.os] }} />
                          {OS_LABELS_2026[e.os] ?? e.os}
                        </span>
                        <span className="font-semibold tabular-nums">
                          {e.sieges} siège{e.sieges > 1 ? "s" : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-400">Aucune donnée</p>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <Card
        title="Résultats nationaux — CCMMEP"
        subtitle="Comité consultatif ministériel des maîtres de l'enseignement privé : élection unique au niveau national, distincte des académies (jamais agrégée avec elles)."
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-400">
              <th className="py-1.5 pr-4 font-medium">Organisation</th>
              <th className="py-1.5 px-3 text-right font-medium">Voix</th>
              <th className="py-1.5 pl-3 text-right font-medium">Sièges</th>
            </tr>
          </thead>
          <tbody>
            {CCM_2026_NATIONAL.entries.map((e) => (
              <tr key={e.os} className="border-b border-slate-100 last:border-0">
                <td className="flex items-center gap-2 py-1.5 pr-4">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: OS_COLORS_2026[e.os] }} />
                  {OS_LABELS_2026[e.os] ?? e.os}
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums text-slate-500">{formatVotes2026(e.votes)}</td>
                <td className="py-1.5 pl-3 text-right tabular-nums font-semibold">{e.sieges}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200 font-semibold text-slate-800">
              <td className="py-1.5 pr-4">Total</td>
              <td className="px-3 py-1.5 text-right tabular-nums">
                {formatVotes2026(CCM_2026_NATIONAL.entries.reduce((s, e) => s + (e.votes ?? 0), 0))}
              </td>
              <td className="py-1.5 pl-3 text-right tabular-nums">
                {CCM_2026_NATIONAL.entries.reduce((s, e) => s + e.sieges, 0)}
              </td>
            </tr>
          </tfoot>
        </table>
        <p className="mt-2 text-xs text-slate-400">{PROVENANCE_LABELS[CCM_2026_NATIONAL.provenance]}</p>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <OsDonutCard
          osCodes={ALL_OS_2026}
          colors={OS_COLORS_2026}
          labels={OS_LABELS_2026}
          title="Répartition des voix — CCMMEP"
          valuesByOs={Object.fromEntries(CCM_2026_NATIONAL.entries.map((e) => [e.os, e.votes ?? 0]))}
          formatValue={formatVotes2026}
          unitLabel="voix"
        />
        <OsDonutCard
          osCodes={ALL_OS_2026}
          colors={OS_COLORS_2026}
          labels={OS_LABELS_2026}
          title="Répartition des sièges — CCMMEP"
          valuesByOs={Object.fromEntries(CCM_2026_NATIONAL.entries.map((e) => [e.os, e.sieges]))}
          unitLabel="sièges"
        />
      </div>

      <p className="text-xs text-slate-400">
        Source : procès-verbaux de résultats des élections professionnelles 2026 (commissions consultatives mixtes
        académiques/interdépartementales et CCMMEP), transmis par l'administrateur général. Fond de carte identique à
        celui des résultats CCM 2022 (contours académiques post-réforme 2020, inchangés).
      </p>
    </div>
  );
}
