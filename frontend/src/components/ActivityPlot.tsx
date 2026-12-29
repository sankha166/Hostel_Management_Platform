import { useId } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { amount, type activityWindow, type MetricKey } from "@/lib/activity";
import { fmtDate } from "@/lib/format";

const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });

type Props = {
  chart: ReturnType<typeof activityWindow>["chart"];
  ticks: string[];
  color: string;
  metric: MetricKey;
  formatValue: (amount: number) => string;
  formatDay: (date: string) => string;
};

export default function ActivityPlot({ chart, ticks, color, metric, formatValue, formatDay }: Props) {
  const grad = useId().replace(/:/g, "");
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={chart} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={grad} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.24} />
            <stop offset="100%" stopColor={color} stopOpacity={0.01} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
        <XAxis
          dataKey="date"
          ticks={ticks}
          tickFormatter={formatDay}
          minTickGap={12}
          axisLine={false}
          tickLine={false}
          tick={{ fill: "var(--color-brand-ink2)", fontSize: 11 }}
        />
        <YAxis
          width={53}
          allowDecimals={amount(metric)}
          tickCount={5}
          tickFormatter={(n: number) =>
            amount(metric) ? "₹" + compact.format(n / 100) : compact.format(n)
          }
          axisLine={false}
          tickLine={false}
          tick={{ fill: "var(--color-brand-ink2)", fontSize: 11 }}
        />
        <Tooltip
          cursor={{ stroke: "#97adc5", strokeDasharray: "4 3" }}
          content={({ active, payload }) => {
            const p = payload?.[0]?.payload;
            return active && p ? (
              <div className="rounded-lg border border-line bg-card p-3 text-xs leading-5 shadow-lg">
                <strong>{fmtDate(p.date)}</strong>
                <p>On this day · {formatValue(p.daily)}</p>
                <p>To date · {formatValue(p.current)}</p>
                <p className="text-ink-2">
                  {formatDay(p.priorDate)} · {formatValue(p.previous)}
                </p>
              </div>
            ) : null;
          }}
        />
        <Area
          type="monotone"
          dataKey="previous"
          stroke="#98a9c2"
          strokeDasharray="5 4"
          strokeWidth={1.8}
          fill="none"
          isAnimationActive={false}
        />
        <Area
          type="monotone"
          dataKey="current"
          stroke={color}
          strokeWidth={2.5}
          fill={"url(#" + grad + ")"}
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
