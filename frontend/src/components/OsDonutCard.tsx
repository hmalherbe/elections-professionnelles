import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Card } from "./Card";

export function OsDonutCard({
  title,
  osCodes,
  colors,
  labels,
  valuesByOs,
  formatValue = (n: number) => n.toLocaleString("fr-FR"),
  unitLabel,
}: {
  title: string;
  /** Univers des codes d'organisation à considérer (ex. ALL_OS_2026, TABLE_OS). */
  osCodes: readonly string[];
  /** Couleur par code OS (ex. OS_COLORS_2026, OS_COLORS). */
  colors: Record<string, string>;
  /** Libellé complet par code OS (ex. OS_LABELS_2026, OS_LABELS). */
  labels: Record<string, string>;
  /** Total par organisation (clé = code OS, ex. "CFDT"). */
  valuesByOs: Record<string, number>;
  formatValue?: (n: number) => string;
  /** Ex. "voix" / "sièges", utilisé dans le sous-titre. */
  unitLabel: string;
}) {
  // Triées par ordre décroissant (plus grosse part en premier), légende et
  // parts du donut dans le même ordre — l'ordre dépendant des valeurs (donc
  // des données), deux parts de teintes proches peuvent s'y retrouver
  // voisines (les palettes OS_COLORS* partagées avec le reste de l'appli
  // comptent des teintes à faible chroma) : la légende par nom et le liseré
  // blanc entre chaque part (voir Cell plus bas) servent d'encodage
  // secondaire (skill dataviz) pour rester lisible même dans ce cas.
  const data = osCodes
    .map((os) => ({ os, name: labels[os] ?? os, value: valuesByOs[os] ?? 0 }))
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);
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
                    <Cell key={d.os} fill={colors[d.os]} stroke="#fff" strokeWidth={2} />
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
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: colors[d.os] }} />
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
