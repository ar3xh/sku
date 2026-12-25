import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from "recharts";
import { fmtInt, fmtShort, fmtMonth } from "../format.js";

const PINK = "#F2B8E0";
const LILAC = "#8E86B8";
const GRID = "#22222F";
const AXIS = { fontSize: 10.5, fill: "rgba(255,255,255,.42)" };
const TOOLTIP = {
  contentStyle: {
    background: "#15151d",
    border: "1px solid #2a2a38",
    borderRadius: 12,
    fontSize: 12,
    color: "#fff",
  },
  labelStyle: { color: "rgba(255,255,255,.55)", marginBottom: 4 },
  itemStyle: { color: "#fff" },
};
const MARGIN = { top: 8, right: 10, left: 0, bottom: 0 };

const money = (v) => fmtShort(v);

function monthlyRows(data) {
  const hist = (data.historyMonthly || []).map((h) => ({ month: h.month, sales: h.sales }));
  const fut = (data.forecastMonthly || []).map((f) => ({ month: f.month, forecast: f.forecast }));
  return [...hist, ...fut];
}

/**
 * Live chart for one report card. Uses the active dataset (original or uploaded),
 * so the report gallery always shows the current numbers.
 * kind: salesTime | salesDay | salesStore | salesItem | actualPred | residuals | featureImportance | logHist
 */
export default function ReportChart({ kind, data, height = 240 }) {
  if (!data) return null;

  if (kind === "salesTime") {
    const rows = monthlyRows(data);
    return (
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={rows} margin={MARGIN}>
          <defs>
            <linearGradient id="rcHist" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={LILAC} stopOpacity={0.35} />
              <stop offset="100%" stopColor={LILAC} stopOpacity={0} />
            </linearGradient>
            <linearGradient id="rcFut" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={PINK} stopOpacity={0.4} />
              <stop offset="100%" stopColor={PINK} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
          <XAxis
            dataKey="month"
            tick={AXIS}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={26}
            tickFormatter={fmtMonth}
          />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={44} tickFormatter={money} />
          <Tooltip
            {...TOOLTIP}
            labelFormatter={fmtMonth}
            formatter={(v, n) => [`${fmtInt(v)} units`, n === "sales" ? "Actual sales" : "Forecast"]}
          />
          <Area
            type="monotone"
            dataKey="sales"
            stroke={LILAC}
            strokeWidth={2}
            fill="url(#rcHist)"
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="forecast"
            stroke={PINK}
            strokeWidth={2.2}
            fill="url(#rcFut)"
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    );
  }

  if (kind === "salesDay") {
    const rows = data.weekdaySales || [];
    return (
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={rows} margin={MARGIN}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
          <XAxis dataKey="day" tick={AXIS} tickLine={false} axisLine={false} interval={0} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={40} />
          <Tooltip {...TOOLTIP} formatter={(v) => [`${v} units`, "Average per record"]} />
          <Bar dataKey="avg" fill={PINK} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  if (kind === "salesStore") {
    const rows = [...data.stores]
      .sort((a, b) => a.store - b.store)
      .map((s) => ({ name: `Store ${s.store}`, units: s.historyTotal ?? s.total }));
    const labelEvery = rows.length > 14 ? Math.ceil(rows.length / 10) - 1 : 0;
    return (
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={rows} margin={MARGIN}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
          <XAxis
            dataKey="name"
            tick={AXIS}
            tickLine={false}
            axisLine={false}
            interval={labelEvery}
            tickFormatter={(v) => v.replace("Store ", "S")}
          />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={44} tickFormatter={money} />
          <Tooltip {...TOOLTIP} formatter={(v) => [`${fmtInt(v)} units`, "All-time sales"]} />
          <Bar dataKey="units" fill={PINK} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  if (kind === "salesItem") {
    const rows = [...data.items]
      .sort((a, b) => (b.historyTotal ?? b.total) - (a.historyTotal ?? a.total))
      .slice(0, 15)
      .map((i) => ({ name: `Item ${i.item}`, units: i.historyTotal ?? i.total }));
    return (
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={rows} margin={MARGIN}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
          <XAxis
            dataKey="name"
            tick={AXIS}
            tickLine={false}
            axisLine={false}
            interval={0}
            angle={-35}
            textAnchor="end"
            height={46}
            tickFormatter={(v) => v.replace("Item ", "#")}
          />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={44} tickFormatter={money} />
          <Tooltip {...TOOLTIP} formatter={(v) => [`${fmtInt(v)} units`, "All-time sales"]} />
          <Bar dataKey="units" fill={LILAC} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  if (kind === "actualPred") {
    const rows = (data.dailyHoldout || []).map((r) => ({
      label: r.date.slice(5),
      actual: r.actual,
      predicted: r.predicted,
    }));
    return (
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={rows} margin={MARGIN}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
          <XAxis
            dataKey="label"
            tick={AXIS}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={26}
          />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={52} tickFormatter={money} />
          <Tooltip
            {...TOOLTIP}
            formatter={(v, n) => [`${fmtInt(v)} units`, n === "actual" ? "Actual" : "Predicted"]}
          />
          <Line
            type="monotone"
            dataKey="actual"
            stroke="#ffffff"
            strokeOpacity={0.55}
            strokeWidth={1.6}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="predicted"
            stroke={PINK}
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    );
  }

  if (kind === "residuals") {
    const rows = data.residuals || [];
    return (
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={rows} margin={MARGIN}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
          <XAxis
            dataKey="bin"
            tick={AXIS}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => (Math.abs(v) < 10 ? v.toFixed(1) : v.toFixed(0))}
          />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={44} tickFormatter={money} />
          <Tooltip
            {...TOOLTIP}
            labelFormatter={(l) => `Error ≈ ${Number(l).toFixed(1)} units`}
            formatter={(v) => [fmtInt(v), "Records"]}
          />
          <Bar dataKey="count" fill={PINK} fillOpacity={0.8} radius={[2, 2, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  if (kind === "featureImportance") {
    const rows = [...(data.featureImportances || [])].reverse().map((f) => ({ ...f }));
    return (
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 14, left: 4, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID} horizontal={false} />
          <XAxis type="number" tick={AXIS} tickLine={false} axisLine={false} unit="%" />
          <YAxis
            type="category"
            dataKey="feature"
            width={140}
            tick={{ fontSize: 9.5, fill: "rgba(255,255,255,.65)" }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip {...TOOLTIP} formatter={(v) => [`${v}%`, "Importance"]} />
          <Bar dataKey="importance" fill={LILAC} radius={[0, 4, 4, 0]} barSize={12} isAnimationActive={false}>
            {rows.map((f, i) => (
              <Cell key={f.feature} fill={i >= rows.length - 4 ? PINK : LILAC} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    );
  }

  if (kind === "logHist") {
    const rows = data.logHist || [];
    return (
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={rows} margin={MARGIN}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
          <XAxis
            dataKey="bin"
            tick={AXIS}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={24}
            tickFormatter={(v) => fmtInt(Math.expm1(v))}
          />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={44} tickFormatter={money} />
          <Tooltip
            {...TOOLTIP}
            labelFormatter={(l) => `≈ ${fmtInt(Math.expm1(Number(l)))} units (log ${Number(l).toFixed(2)})`}
            formatter={(v) => [fmtInt(v), "Records"]}
          />
          <Bar dataKey="count" fill={LILAC} radius={[2, 2, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  return null;
}
