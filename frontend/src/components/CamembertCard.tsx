import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Card } from "./Card";
import { COLOR_NON_VOTANT, COLOR_VOTANT, formatPercent, formatPercentOrDash } from "../lib/colors";

const RADIAN = Math.PI / 180;

function renderDonutLabel(total: number, format: "percent" | "number") {
  return (props: {
    cx?: number;
    cy?: number;
    midAngle?: number;
    outerRadius?: number;
    value?: number;
  }) => {
    const { cx = 0, cy = 0, midAngle = 0, outerRadius = 0, value = 0 } = props;
    const radius = outerRadius + 20;
    const x = cx + radius * Math.cos(-midAngle * RADIAN);
    const y = cy + radius * Math.sin(-midAngle * RADIAN);
    const text = format === "number" ? value.toLocaleString("fr-FR") : total ? formatPercent(value / total) : "--";
    return (
      <text
        x={x}
        y={y}
        textAnchor={x > cx ? "start" : "end"}
        dominantBaseline="central"
        fontSize={13}
        fill="#334155"
      >
        {text}
      </text>
    );
  };
}

export function CamembertCard({
  title,
  votants,
  nonVotants,
  labelVotants = "Votants",
  labelNonVotants = "Non votants",
  subtitle,
  valueFormat = "percent",
}: {
  title: string;
  votants: number;
  nonVotants: number;
  /** Personnalise les 2 parts de l'anneau (ex. croisement CCMMEP/local) —
   * par défaut "Votants"/"Non votants" (camembert de participation classique). */
  labelVotants?: string;
  labelNonVotants?: string;
  /** Remplace le sous-titre par défaut ("X inscrits · participation Y%"),
   * qui ne convient pas à un anneau ne représentant pas un taux de
   * participation classique (ex. part d'un groupe parmi un autre). */
  subtitle?: string;
  /** Valeur affichée sur chaque part de l'anneau — "percent" (défaut, part
   * du total) ou "number" (effectif brut), pour un anneau où le pourcentage
   * n'a pas de sens (ex. comparaison de deux scrutins différents). */
  valueFormat?: "percent" | "number";
}) {
  const total = votants + nonVotants;
  const data = [
    { name: labelVotants, value: votants },
    { name: labelNonVotants, value: nonVotants },
  ];
  const taux = total ? votants / total : 0;

  return (
    <Card
      title={title}
      subtitle={subtitle ?? `${total.toLocaleString("fr-FR")} inscrits · participation ${formatPercentOrDash(taux, total)}`}
    >
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius={55}
              outerRadius={85}
              paddingAngle={2}
              label={renderDonutLabel(total, valueFormat)}
              isAnimationActive={false}
            >
              <Cell fill={COLOR_VOTANT} />
              <Cell fill={COLOR_NON_VOTANT} />
            </Pie>
            <Tooltip formatter={(value) => Number(value).toLocaleString("fr-FR")} />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
