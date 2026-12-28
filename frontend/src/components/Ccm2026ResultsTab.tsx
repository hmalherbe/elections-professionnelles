import { useEffect, useState } from "react";
import { CCM_2026_ACADEMIES } from "../data/ccm2026Results";
import { ALL_OS_2026, OS_COLORS_2026, OS_LABELS_2026, PROVENANCE_LABELS, formatVotes2026 } from "../lib/ccm2026";
import { api } from "../lib/api";
import { Card } from "./Card";
import { OsDonutCard } from "./OsDonutCard";

type Degre = "1D" | "2D";

interface Props {
  /** "academie" pour un admin académique, "spelc" pour un admin Spelc. */
  mode: "academie" | "spelc";
  /** Nom de l'académie ou du Spelc du compte connecté. */
  value: string;
}

interface DepartementSpelc {
  departement: string;
  spelc: string;
  academie: string;
}

/** Académie(s) de rattachement d'un Spelc, résolues depuis le référentiel
 * courant (pas un instantané figé) — un Spelc à cheval sur plusieurs
 * académies réelles (ex. Centre-Poitou-Charente) affiche chacune séparément,
 * jamais un total unique qui mélangerait deux élections distinctes (même
 * principe que Ccm2022MapPanel, vue "Spelc"). */
function useSpelcAcademies(spelc: string, enabled: boolean): string[] {
  const [academies, setAcademies] = useState<string[]>([]);
  useEffect(() => {
    if (!enabled) return;
    api.get<{ departements: DepartementSpelc[] }>("/stats/departements-spelc").then((r) => {
      const set = new Set(r.departements.filter((d) => d.spelc === spelc).map((d) => d.academie));
      setAcademies([...set]);
    });
  }, [spelc, enabled]);
  return academies;
}

export function Ccm2026ResultsTab({ mode, value }: Props) {
  const [degre, setDegre] = useState<Degre>("1D");
  const spelcAcademies = useSpelcAcademies(value, mode === "spelc");
  const academieNames = mode === "academie" ? [value] : spelcAcademies;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="text-sm font-semibold text-slate-800">Résultats CCM 2026 — {value}</h3>
        <p className="mt-1 text-xs text-slate-500">
          Nombre de voix et de sièges obtenus par chaque organisation syndicale
          {mode === "academie" ? " dans cette académie" : " pour l'académie de rattachement de ce Spelc"}.
        </p>
        <div className="mt-3 inline-flex rounded-md border border-slate-200 bg-slate-50 p-1">
          {(["1D", "2D"] as Degre[]).map((d) => (
            <button
              key={d}
              onClick={() => setDegre(d)}
              className={`rounded px-3 py-1 text-sm font-medium ${
                degre === d ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {d === "1D" ? "1er degré (CCMI/CCMD)" : "2nd degré (CCMA)"}
            </button>
          ))}
        </div>
      </div>

      {academieNames.length === 0 && (
        <Card>
          <p className="text-sm text-slate-400">Aucune donnée 2026 disponible pour « {value} ».</p>
        </Card>
      )}

      {academieNames.map((name) => {
        const academie = CCM_2026_ACADEMIES[name];
        if (!academie) {
          return (
            <Card key={name} title={name}>
              <p className="text-sm text-slate-400">Aucune donnée 2026 disponible pour cette académie.</p>
            </Card>
          );
        }
        const entries = academie[degre];
        return (
          <Card
            key={name}
            title={academieNames.length > 1 ? `Académie de ${name}` : degre === "1D" ? academie.label1D : academie.label2D}
          >
            <p className="mb-3 text-xs text-slate-500">
              {PROVENANCE_LABELS[degre === "1D" ? academie.provenance1D : academie.provenance2D]}
            </p>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-400">
                  <th className="py-1.5 pr-4 font-medium">Organisation</th>
                  <th className="py-1.5 px-3 text-right font-medium">Sièges</th>
                  <th className="py-1.5 pl-3 text-right font-medium">Voix</th>
                </tr>
              </thead>
              <tbody>
                {entries
                  .filter((e) => e.sieges > 0 || (e.votes ?? 0) > 0)
                  .map((e) => (
                    <tr key={e.os} className="border-b border-slate-100 last:border-0">
                      <td className="flex items-center gap-2 py-1.5 pr-4">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: OS_COLORS_2026[e.os] }} />
                        {OS_LABELS_2026[e.os] ?? e.os}
                      </td>
                      <td className="py-1.5 px-3 text-right tabular-nums">{e.sieges}</td>
                      <td className="py-1.5 pl-3 text-right tabular-nums text-slate-500">{formatVotes2026(e.votes)}</td>
                    </tr>
                  ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 font-semibold text-slate-800">
                  <td className="py-1.5 pr-4">Total</td>
                  <td className="py-1.5 px-3 text-right tabular-nums">{entries.reduce((sum, e) => sum + e.sieges, 0)}</td>
                  <td className="py-1.5 pl-3 text-right tabular-nums">
                    {formatVotes2026(entries.reduce((sum, e) => sum + (e.votes ?? 0), 0))}
                  </td>
                </tr>
              </tfoot>
            </table>
          </Card>
        );
      })}

      {academieNames.map((name) => {
        const academie = CCM_2026_ACADEMIES[name];
        if (!academie) return null;
        const entries = academie[degre];
        if (!entries.some((e) => e.sieges > 0 || (e.votes ?? 0) > 0)) return null;
        const titleSuffix = academieNames.length > 1 ? ` — ${name}` : "";
        return (
          <div key={name} className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <OsDonutCard
              osCodes={ALL_OS_2026}
              colors={OS_COLORS_2026}
              labels={OS_LABELS_2026}
              title={`Répartition des voix${titleSuffix}`}
              valuesByOs={Object.fromEntries(entries.map((e) => [e.os, e.votes ?? 0]))}
              formatValue={formatVotes2026}
              unitLabel="voix"
            />
            <OsDonutCard
              osCodes={ALL_OS_2026}
              colors={OS_COLORS_2026}
              labels={OS_LABELS_2026}
              title={`Répartition des sièges${titleSuffix}`}
              valuesByOs={Object.fromEntries(entries.map((e) => [e.os, e.sieges]))}
              unitLabel="sièges"
            />
          </div>
        );
      })}
      <p className="text-xs text-slate-400">
        Liste complète des organisations : {ALL_OS_2026.map((os) => OS_LABELS_2026[os]).join(", ")}.
      </p>
    </div>
  );
}
