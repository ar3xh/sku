import { useEffect, useMemo, useRef, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from "recharts";
import Section from "../components/Section.jsx";
import StatCard from "../components/StatCard.jsx";
import ReportChart from "../components/ReportChart.jsx";
import { fmtInt, fmtMonth } from "../format.js";

const PINK = "#F2B8E0";
const LILAC = "#8E86B8";
const GRID = "#22222F";
const AXIS = { fontSize: 11, fill: "rgba(255,255,255,.42)" };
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

const STEPS = [
  { n: 1, title: "Business understanding", text: "Cut stockouts and overstock for 10 stores and 50 items. Goal: forecast 3 months of daily sales." },
  { n: 2, title: "Data understanding", text: "Five years of daily sales (2013–2017), 913,000 store-item-day records. Check trend, seasonality and skew." },
  { n: 3, title: "Data preparation", text: "Log-transform sales. Build calendar, lag (91 and 364 days), rolling (365–730 days) and EWMA features. 31 features selected." },
  { n: 4, title: "Modelling", text: "Train a LightGBM regressor on a chronological split. Tune with Optuna Bayesian search and time-series cross-validation." },
  { n: 5, title: "Evaluation", text: "Score on the last 90 days (holdout). MAE 6.09 units, MAPE 13.3%, RMSE 7.96, R² 0.922." },
  { n: 6, title: "Deployment", text: "Export daily forecasts per store and item. Present a simple planning range for stock decisions." },
];

// Live charts: drawn from the active dataset, so they always show current numbers.
const LIVE_REPORTS = [
  {
    id: "salesTime",
    kind: "salesTime",
    title: "Sales over time",
    text: "Monthly sales across the history, plus the forecast months.",
  },
  {
    id: "salesDay",
    kind: "salesDay",
    title: "Sales by day of week",
    text: "Average sales per record on each weekday.",
  },
  {
    id: "salesStore",
    kind: "salesStore",
    title: "Sales by store",
    text: "All-time sales units for each store in the dataset.",
  },
  {
    id: "salesItem",
    kind: "salesItem",
    title: "Top items by sales",
    text: "The 15 items with the most sales units in history.",
  },
  {
    id: "actualPred",
    kind: "actualPred",
    title: "Actual vs predicted (holdout)",
    text: "Daily total units: real sales against the model over the holdout days.",
  },
  {
    id: "residuals",
    kind: "residuals",
    title: "Residual distribution",
    text: "How far predictions land from actual sales on the holdout.",
  },
  {
    id: "featureImportance",
    kind: "featureImportance",
    title: "Feature importances",
    text: "Share of model split importance for the top 15 features.",
    originalOnly: true,
  },
  {
    id: "logHist",
    kind: "logHist",
    title: "Log transformation",
    text: "Histogram of log(1 + sales): the transform makes skewed sales more symmetric.",
  },
];

// Method diagrams: these describe the project pipeline, not the dataset numbers.
const METHOD_REPORTS = [
  {
    id: "split",
    kind: "image",
    src: "reports/time_series_split.png",
    title: "Chronological train/test split",
    text: "Last 3 months are kept out of training to mimic real forecasting.",
  },
  {
    id: "decomp",
    kind: "image",
    src: "reports/time_series_decomposition.png",
    title: "Time series decomposition",
    text: "Trend, seasonality and residual components of total sales in the original project.",
  },
  {
    id: "cv",
    kind: "image",
    src: "reports/time_series_cv.png",
    title: "Rolling-window cross-validation",
    text: "Folds with a gap between train and validation to avoid leakage.",
  },
  {
    id: "crisp",
    kind: "image",
    src: "reports/CRISP-DM.png",
    title: "CRISP-DM workflow",
    text: "The project follows the six standard data-mining phases.",
  },
];

const reportPath = (p) => `${import.meta.env.BASE_URL}${p}`;

export default function Model({ data, active, isCustom }) {
  const src = active || data;
  const { metrics, meta, featureImportances, residuals } = src;
  const base = src.baseline?.metrics;

  const [openIdx, setOpenIdx] = useState(null);
  const open = openIdx != null;
  const dialogRef = useRef(null);
  const lastFocus = useRef(null);

  const gallery = useMemo(() => {
    const live = LIVE_REPORTS.filter((g) => !g.originalOnly || (src.featureImportances || []).length > 0);
    return [...live, ...METHOD_REPORTS];
  }, [src.featureImportances]);

  // Close on Escape / move with arrows / keep Tab inside the dialog.
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        setOpenIdx(null);
        return;
      }
      if (e.key === "ArrowRight") {
        setOpenIdx((i) => (i + 1) % gallery.length);
        return;
      }
      if (e.key === "ArrowLeft") {
        setOpenIdx((i) => (i - 1 + gallery.length) % gallery.length);
        return;
      }
      if (e.key === "Tab") {
        const nodes = dialogRef.current
          ? [...dialogRef.current.querySelectorAll("button, [href], input, [tabindex]:not([tabindex='-1'])")].filter(
              (n) => !n.disabled && n.offsetParent !== null
            )
          : [];
        if (!nodes.length) return;
        e.preventDefault();
        const at = nodes.indexOf(document.activeElement);
        const next = e.shiftKey
          ? at <= 0
            ? nodes.length - 1
            : at - 1
          : at === -1 || at === nodes.length - 1
            ? 0
            : at + 1;
        nodes[next].focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, gallery.length]);

  // Move focus into the dialog, lock page scroll, and put focus back on close.
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.querySelector(".lightbox-close")?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
      const target = lastFocus.current;
      if (target && typeof target.focus === "function") target.focus();
    };
  }, [open]);

  const openAt = (e, i) => {
    lastFocus.current = e.currentTarget;
    setOpenIdx(i);
  };

  const step = (dir) => setOpenIdx((i) => (i + dir + gallery.length) % gallery.length);
  const current = open ? gallery[openIdx] : null;

  const impChart = [...featureImportances].reverse().map((f) => ({ ...f }));
  const residualChart = residuals.map((r) => ({ bin: r.bin, count: r.count }));

  const monthly = useMemo(() => {
    const hist = (src.historyMonthly || []).map((h) => ({ month: h.month, sales: h.sales }));
    const fut = (src.forecastMonthly || []).map((f) => ({ month: f.month, forecast: f.forecast }));
    return [...hist, ...fut];
  }, [src]);

  const byStore = useMemo(
    () => src.stores.map((s) => ({ name: `Store ${s.store}`, total: s.total })),
    [src]
  );

  const byItem = useMemo(
    () => [...src.items].sort((a, b) => b.total - a.total).slice(0, 15).map((i) => ({ name: `Item ${i.item}`, total: i.total })),
    [src]
  );

  return (
    <div className="page">
      <div className="page-head">
        <span className="eyebrow">Behind the forecast</span>
        <h1>Model and method</h1>
        <p>What the model does, how well it scores, and the analysis behind it.</p>
      </div>

      <div className="stat-grid four">
        <StatCard
          label="Main model"
          value={isCustom ? "Smart forecast" : "LightGBM"}
          sub={isCustom ? "Weekday average with trend, scored on your data" : "Gradient boosted decision trees, 1,000 trees"}
          accent
        />
        <StatCard label="R² score (holdout)" value={metrics.r2.toFixed(4)} sub="Share of sales variance explained" />
        <StatCard label="MAE / RMSE" value={`${metrics.mae.toFixed(2)} / ${metrics.rmse.toFixed(2)}`} sub="Units per store-item-day" />
        <StatCard label="MAPE" value={`${metrics.mape.toFixed(2)}%`} sub={`Average sales: ${meta.avgDailySales} units per record`} />
      </div>

      {base && (
        <Section
          title="Two forecast methods"
          subtitle="The app lets the user pick either method. These are their scores on the same 90-day holdout."
          className="table-panel"
        >
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Method</th>
                  <th>What it does</th>
                  <th className="num">MAE</th>
                  <th className="num">MAPE</th>
                  <th className="num">RMSE</th>
                  <th className="num">R²</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="strong">
                    <span className="store-dot" /> Smart forecast
                  </td>
                  <td>
                    {isCustom
                      ? "Weekday average of the last year, moved by the recent trend"
                      : "LightGBM trees on 31 calendar, lag, rolling and EWMA features"}
                  </td>
                  <td className="num">{metrics.mae.toFixed(2)}</td>
                  <td className="num">{metrics.mape.toFixed(1)}%</td>
                  <td className="num">{metrics.rmse.toFixed(2)}</td>
                  <td className="num">{metrics.r2.toFixed(3)}</td>
                </tr>
                <tr>
                  <td className="strong">Simple seasonal average</td>
                  <td>Average of the same weekday over the last year of sales</td>
                  <td className="num">{base.mae.toFixed(2)}</td>
                  <td className="num">{base.mape.toFixed(1)}%</td>
                  <td className="num">{base.rmse.toFixed(2)}</td>
                  <td className="num">{base.r2.toFixed(3)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Section>
      )}

      <Section
        title="Sales in the current dataset"
        subtitle={
          isCustom
            ? `Charts built from your uploaded file (${fmtInt(meta.records)} rows). Hover or tap a chart to see the numbers.`
            : "Charts built from the original dataset. Hover or tap a chart to see the numbers."
        }
      >
        <div className="chart-wrap">
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={monthly} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="histFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={LILAC} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={LILAC} stopOpacity={0} />
                </linearGradient>
                <linearGradient id="futFill" x1="0" y1="0" x2="0" y2="1">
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
                minTickGap={24}
                tickFormatter={fmtMonth}
              />
              <YAxis tick={AXIS} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => fmtInt(v)} />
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
                fill="url(#histFill)"
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="forecast"
                stroke={PINK}
                strokeWidth={2.2}
                fill="url(#futFill)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="two-col chart-pair">
          <div className="chart-wrap">
            <span className="control-label">Sales by store · next 90 days</span>
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={byStore} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                <XAxis dataKey="name" tick={AXIS} tickLine={false} axisLine={false} />
                <YAxis tick={AXIS} tickLine={false} axisLine={false} width={48} tickFormatter={(v) => fmtInt(v)} />
                <Tooltip {...TOOLTIP} formatter={(v) => [`${fmtInt(v)} units`, "Forecast"]} />
                <Bar dataKey="total" fill={PINK} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-wrap">
            <span className="control-label">Top items · next 90 days</span>
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={byItem} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                <XAxis dataKey="name" tick={AXIS} tickLine={false} axisLine={false} interval={0} angle={-35} textAnchor="end" height={50} />
                <YAxis tick={AXIS} tickLine={false} axisLine={false} width={48} tickFormatter={(v) => fmtInt(v)} />
                <Tooltip {...TOOLTIP} formatter={(v) => [`${fmtInt(v)} units`, "Forecast"]} />
                <Bar dataKey="total" fill={LILAC} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </Section>

      <div className="two-col">
        {featureImportances.length > 0 ? (
          <Section title="Top predictive features" subtitle="Share of model split importance (top 15 of 31 features).">
            <div className="chart-wrap">
              <ResponsiveContainer width="100%" height={360}>
                <BarChart data={impChart} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID} horizontal={false} />
                  <XAxis type="number" tick={AXIS} tickLine={false} axisLine={false} unit="%" />
                  <YAxis
                    type="category"
                    dataKey="feature"
                    width={185}
                    tick={{ fontSize: 10, fill: "rgba(255,255,255,.65)" }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip {...TOOLTIP} formatter={(v) => [`${v}%`, "Importance"]} />
                  <Bar dataKey="importance" fill={LILAC} radius={[0, 4, 4, 0]} barSize={14} isAnimationActive={false}>
                    {impChart.map((f, i) => (
                      <Cell key={f.feature} fill={i >= impChart.length - 4 ? PINK : LILAC} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Section>
        ) : (
          <Section title="Top predictive features" subtitle="Feature importances come from the trained project model.">
            <p className="panel-note">
              Your uploaded dataset is forecast with the weekday-average method, so there are no tree feature
              importances for it. Use the original dataset to see the top 15 features of the LightGBM model.
            </p>
          </Section>
        )}

        <Section title="Residuals on holdout" subtitle="Distribution of actual minus predicted sales across the holdout days.">
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height={360}>
              <BarChart data={residualChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                <XAxis
                  dataKey="bin"
                  tick={AXIS}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => (Math.abs(v) < 10 ? v.toFixed(1) : v.toFixed(0))}
                />
                <YAxis tick={AXIS} tickLine={false} axisLine={false} width={40} />
                <Tooltip
                  {...TOOLTIP}
                  labelFormatter={(l) => `Error ≈ ${l} units`}
                  formatter={(v) => [fmtInt(v), "Records"]}
                />
                <Bar dataKey="count" fill={PINK} fillOpacity={0.8} radius={[2, 2, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Section>
      </div>

      <Section title="How the project works" subtitle="Six CRISP-DM phases from raw sales data to an inventory forecast.">
        <div className="steps-grid">
          {STEPS.map((s) => (
            <div className="step-card" key={s.n}>
              <div className="step-num">{s.n}</div>
              <div>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Dataset and problem" subtitle="Input data used for training and evaluation.">
        <div className="info-grid">
          <div>
            <h3>The problem</h3>
            <p>
              A retail manager must stock 10 stores with 50 products. Understocking loses sales. Overstocking ties up
              capital. The project predicts daily sales for each store and item over a 90-day horizon and turns the
              predictions into expected, low and high demand.
            </p>
          </div>
          <div>
            <h3>The data</h3>
            <ul className="notes">
              <li>History: {meta.historyStart} to {meta.historyEnd} ({meta.historyDays} days)</li>
              <li>{fmtInt(meta.records)} records: date, store, item, sales</li>
              <li>Total historical sales: {fmtInt(meta.totalHistoricalSales)} units</li>
              <li>Average sales per record: {meta.avgDailySales} units (max {meta.maxDailySales})</li>
              <li>Holdout: {meta.holdoutStart} to {meta.holdoutEnd} ({meta.holdoutDays || 90} days)</li>
              <li>Forecast horizon: {meta.forecastStart} to {meta.forecastEnd} ({meta.horizonDays || 90} days)</li>
            </ul>
          </div>
        </div>
        <div className="formula">
          <strong>Feature set (31):</strong> store, item · 7 calendar fields (day of week, month, quarter, year, day of
          year, day of month, week of year) · lags 91 and 364 days · rolling mean 365/546/730 days · rolling std, min and
          max · 13 exponentially weighted means with alpha 0.5–0.95 · target transformed with log1p.
        </div>
      </Section>

      <Section
        title="Report gallery"
        subtitle={
          isCustom
            ? "Live charts use your uploaded dataset. Method diagrams are from the original project. Click any card to open it large and hover for numbers."
            : "Live charts use the current dataset. Click any card to open it large and hover for numbers."
        }
      >
        <div className="gallery">
          {gallery.map((g, i) => (
            <button
              type="button"
              className="gallery-item"
              key={g.id}
              onClick={(e) => openAt(e, i)}
              aria-label={`Open large view: ${g.title}`}
            >
              {g.kind === "image" ? (
                <img src={reportPath(g.src)} alt="" loading="lazy" />
              ) : (
                <div className="gallery-live" aria-hidden="true">
                  <ReportChart kind={g.kind} data={src} height={170} />
                </div>
              )}
              <span className="gallery-cap">
                <strong>{g.title}</strong>
                <span>{g.text}</span>
                <span className="gallery-view">Click to view large ↗</span>
              </span>
            </button>
          ))}
        </div>
      </Section>

      {current && (
        <div
          className="lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`Chart: ${current.title}`}
          onClick={() => setOpenIdx(null)}
        >
          <div className="lightbox-card" ref={dialogRef} onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="lightbox-close"
              onClick={() => setOpenIdx(null)}
              aria-label="Close chart"
            >
              ✕
            </button>
            <div className="lightbox-stage">
              <button
                type="button"
                className="lightbox-arrow"
                onClick={() => step(-1)}
                aria-label="Previous chart"
              >
                ←
              </button>
              {current.kind === "image" ? (
                <img src={reportPath(current.src)} alt={current.title} />
              ) : (
                <div className="lightbox-live">
                  <ReportChart kind={current.kind} data={src} height="100%" />
                </div>
              )}
              <button
                type="button"
                className="lightbox-arrow"
                onClick={() => step(1)}
                aria-label="Next chart"
              >
                →
              </button>
            </div>
            <div className="lightbox-cap">
              <div>
                <strong>{current.title}</strong>
                <span>{current.text}</span>
              </div>
              <span className="lightbox-count">
                {openIdx + 1} / {gallery.length}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
