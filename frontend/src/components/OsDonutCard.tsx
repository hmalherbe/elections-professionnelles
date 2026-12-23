import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Card } from "./Card";
import { OS_COLORS_2026, OS_LABELS_2026 } from "../lib/ccm2026";

/**
 * Ordre d'affichage des 12 organisations SPÉCIFIQUE à ce donut (différent de
 * ALL_OS_2026, qui reste l'ordre de référence des tableaux) : la palette
 * OS_COLORS_2026 compte 3 teintes à faible chroma (STC, LAB-SLB, Autres) qui
 * échouent au test de séparation CVD si elles se retrouvent voisines dans un
 * camembert (vérifié avec le validateur du skill dataviz) — cet ordre les
 * espace pour qu'aucune paire de parts adjacentes ne tombe sous le seuil de
 * vision normale (voir skill dataviz, étape 3 : validate_palette.js).
 */
const PIE_SLICE_ORDER = [
  "CFDT",
  "SNEC-CFTC",
  "SPELC",
  "SNALC",
  "SYNEP-CFE-CGC",
  "STC",
  "CGT",
  "LAB-SLB",
  "SUNDEP",
  "Autres",
  "SNEP-UNSA",
  "FNEC FP-FO",
] as const;

export function OsDonutCard({
  title,
  valuesByOs,
  formatValue = (n: number) => n.toLocaleString("fr-FR"),
  unitLabel,
}: {
  title: string;
  /** Total par organisation (clé = code OS, ex. "CFDT"). */
  valuesByOs: Record<string, number>;
  formatValue?: (n: number) => string;
  /** Ex. "voix" / "sièges", utilisé dans le sous-titre. */
  unitLabel: string;
}) {
  const data = PIE_SLICE_ORDER.map((os) => ({ os, name: OS_LABELS_2026[os] ?? os, value: valuesByOs[os] ?? 0 })).filter(
    (d) => d.value > 0
  );
  const total = data.reduce((sum, d) => sum + d.value, 0);

  return (
    <Card title={title} subtitle={`${formatValue(total)} ${unitLabel} au total`}>
      {data.length === 0 ? (
        <p className="text-sm text-slate-400">Aucune donnée.</p>
      ) : (
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
          <div className="h-56 w-full shrink-0 sm:w-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={55}
                  outerRadius={85}
                  paddingAngle={2}
                  isAnimationActive={false}
                >
                  {data.map((d) => (
                    <Cell key={d.os} fill={OS_COLORS_2026[d.os]} stroke="#fff" strokeWidth={2} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value, name) => {
                    const n = Number(value);
                    return [`${formatValue(n)} ${unitLabel} (${total ? ((n / total) * 100).toFixed(1) : "0"} %)`, String(name)];
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="w-full min-w-0 flex-1 space-y-1">
            {data.map((d) => (
              <li key={d.os} className="flex items-center gap-2 text-xs text-slate-600">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: OS_COLORS_2026[d.os] }} />
                <span className="truncate">{d.name}</span>
                <span className="ml-auto shrink-0 tabular-nums text-slate-500">
                  {formatValue(d.value)} · {total ? ((d.value / total) * 100).toFixed(1) : "0"} %
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
