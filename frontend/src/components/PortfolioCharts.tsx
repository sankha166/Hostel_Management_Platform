import { inr } from "@/lib/format";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export function RevenueChart({ data }: { data: { month: string; revenue: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ left: -10, right: 8, top: 8 }}>
        <defs>
          <linearGradient id="rv" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-brand)" stopOpacity={0.35} />
            <stop offset="100%" stopColor="var(--color-brand)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-brand-line)" vertical={false} />
        <XAxis
          dataKey="month"
          tick={{ fontSize: 11, fill: "var(--color-brand-ink2)" }}
          tickFormatter={(m: string) => m.split(" ")[0]}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fontSize: 11, fill: "var(--color-brand-ink2)" }}
          tickFormatter={(v: number) => `₹${Math.round(v / 1000)}k`}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip formatter={(v: number) => [inr(v), "Revenue"]} />
        <Area
          type="monotone"
          dataKey="revenue"
          stroke="var(--color-brand)"
          strokeWidth={2.5}
          fill="url(#rv)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function OccupancyDonut({ occupied, total }: { occupied: number; total: number }) {
  const pct = total ? Math.round((occupied / total) * 100) : 0;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-4">
      <div className="relative h-36 w-36 shrink-0">
        <ResponsiveContainer>
          <PieChart>
            <Pie
              data={[{ v: occupied }, { v: Math.max(0, total - occupied) }]}
              dataKey="v"
              innerRadius={45}
              outerRadius={64}
              startAngle={90}
              endAngle={-270}
              stroke="none"
            >
              <Cell fill="var(--color-brand)" />
              <Cell fill="var(--color-brand-bg2)" />
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <span
          className="absolute inset-0 flex items-center justify-center text-xl font-extrabold text-ink"
          data-testid="occupancy-donut-pct"
        >
          {pct}%
        </span>
      </div>
      <div className="min-w-0 space-y-2 text-sm">
        <p className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-violet-brand" />
          Occupied <b className="ml-2">{occupied}</b>
        </p>
        <p className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-lav-2" />
          Vacant <b className="ml-4">{total - occupied}</b>
        </p>
      </div>
    </div>
  );
}
