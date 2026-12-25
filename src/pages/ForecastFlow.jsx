import { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { fmtInt, fmtDate, fmtDateLong, WEEKDAYS } from "../format.js";
import { parseDatasetCsv, buildForecast } from "../forecastEngine.js";

const PINK = "#F2B8E0";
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
const FLOW_LOOP = `${import.meta.env.BASE_URL}flow.webp`;
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const HORIZONS = [
  { weeks: 4, days: 28 },
  { weeks: 8, days: 56 },
  { weeks: 12, days: 84 },
];

const HASH = {
  home: "#/",
  stores: "#/stores",
  model: "#/models",
  forecast: "#/forecast",
};

function viewFromHash() {
  const h = window.location.hash;
  if (h === HASH.stores) return "stores";
  if (h === HASH.model) return "model";
  if (h === HASH.forecast) return "forecast";
  return "home";
}

const MODELS = [
  {
    id: "lgb",
    name: "Smart forecast",
    badge: "Recommended",
    desc: "Learns from the sales history. It follows season, weekday, and yearly growth to give the most accurate forecast.",
    points: ["Best accuracy on new data", "Follows busy days and seasonal peaks"],
  },
  {
    id: "baseline",
    name: "Simple average",
    badge: "",
    desc: "Uses the average of the same weekday over the last year. Plain and steady, with no learning.",
    points: ["Easy to explain to a team", "Less accurate on trends and growth"],
  },
];

export default function ForecastFlow({ data, custom, setCustom, onOpenModel }) {
  const active = custom?.data ?? data;
  const { meta, futureDates, matrix, baseline, items, stores, metrics, dailyHoldout } = active;

  const [view, setView] = useState(viewFromHash);
  const [store, setStore] = useState(null);
  const [modelId, setModelId] = useState("lgb");
  const [selected, setSelected] = useState([]);
  const [query, setQuery] = useState("");
  const [manualItem, setManualItem] = useState("");
  const [note, setNote] = useState("");
  const [datasetNote, setDatasetNote] = useState("");
  const [datasetError, setDatasetError] = useState(false);
  const [datasetBusy, setDatasetBusy] = useState(false);
  const [weeks, setWeeks] = useState(12);
  const days = weeks * 7;

  useEffect(() => {
    const onHash = () => {
      setView(viewFromHash());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if ((view === "model" || view === "forecast") && store == null) {
      window.location.hash = HASH.stores;
    }
  }, [view, store]);

  const navigate = (next) => {
    const hash = HASH[next];
    if (window.location.hash === hash) {
      setView(next);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      window.location.hash = hash;
    }
  };

  const storeName = (id) => `Store ${id}`;
  const itemName = (id) => `Item ${id}`;

  const itemIds = useMemo(() => new Set(items.map((x) => x.item)), [items]);

  const modelMatrix = modelId === "lgb" ? matrix : baseline.matrix;
  const otherMatrix = modelId === "lgb" ? baseline.matrix : matrix;
  const activeModel = MODELS.find((m) => m.id === modelId);
  const otherModel = MODELS.find((m) => m.id !== modelId);
  const activeMetrics = modelId === "lgb" ? metrics : baseline.metrics;

  const maxStoreAvg = useMemo(() => Math.max(...stores.map((s) => s.dailyAvg), 1), [stores]);

  const series = useMemo(() => {
    if (!selected.length || store == null) return [];
    return futureDates.slice(0, days).map((d, i) => {
      let total = 0;
      for (const it of selected) total += Number(modelMatrix[`${store}-${it}`]?.[i] ?? 0);
      return { date: d, label: fmtDate(d), total: Math.round(total * 10) / 10 };
    });
  }, [selected, store, modelMatrix, futureDates, days]);

  const holdSeries = useMemo(
    () =>
      (dailyHoldout || []).map((r) => ({
        label: fmtDate(r.date),
        actual: r.actual,
        predicted: r.predicted,
      })),
    [dailyHoldout]
  );

  const summary = useMemo(() => {
    if (!series.length) return null;
    const total = series.reduce((a, r) => a + r.total, 0);
    const avg = total / series.length;
    const peak = series.reduce((a, r) => (r.total > a.total ? r : a), series[0]);
    const margin = activeMetrics.mae * selected.length * series.length;
    const dow = Array.from({ length: 7 }, () => ({ sum: 0, count: 0 }));
    series.forEach((r) => {
      const d = new Date(r.date + "T00:00:00").getDay();
      dow[d].sum += r.total;
      dow[d].count += 1;
    });
    let busiest = 0;
    for (let d = 1; d < 7; d++) {
      if (dow[d].sum / dow[d].count > dow[busiest].sum / dow[busiest].count) busiest = d;
    }
    return {
      total,
      avg,
      peak,
      low: Math.max(0, total - margin),
      high: total + margin,
      busiest: WEEKDAYS[busiest],
    };
  }, [series, activeMetrics, selected]);

  const itemRows = useMemo(() => {
    if (!selected.length || store == null) return [];
    return selected
      .map((it) => {
        const vals = futureDates.slice(0, days).map((_, i) => Number(modelMatrix[`${store}-${it}`]?.[i] ?? 0));
        const total = vals.reduce((a, b) => a + b, 0);
        return { item: it, total, dailyAvg: total / vals.length };
      })
      .sort((a, b) => b.total - a.total);
  }, [selected, store, modelMatrix, futureDates, days]);

  const otherTotal = useMemo(() => {
    let sum = 0;
    if (store == null) return 0;
    for (const it of selected) {
      for (const v of (otherMatrix[`${store}-${it}`] || []).slice(0, days)) sum += v;
    }
    return sum;
  }, [selected, store, otherMatrix, days]);

  const catalog = useMemo(
    () => [...items].sort((a, b) => a.item - b.item).map((x) => ({ item: x.item })),
    [items]
  );
  const visibleCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter((x) => String(x.item).includes(q));
  }, [catalog, query]);

  const goHome = () => navigate("home");
  const goStores = () => navigate("stores");
  const goModel = () => {
    if (store != null) navigate("model");
  };
  const goForecast = () => navigate("forecast");

  const toggleItem = (it) => {
    setSelected((prev) =>
      prev.includes(it) ? prev.filter((x) => x !== it) : [...prev, it].sort((a, b) => a - b)
    );
  };

  const addManual = () => {
    const n = Number(manualItem);
    if (!Number.isInteger(n) || !itemIds.has(n)) {
      setNote(`Enter an item number that is in the dataset.`);
      return;
    }
    if (!selected.includes(n)) setSelected((prev) => [...prev, n].sort((a, b) => a - b));
    setManualItem("");
    setNote("");
  };

  const onDataset = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setDatasetError(false);

    const fail = (message) => {
      setDatasetError(true);
      setDatasetNote(message);
      setDatasetBusy(false);
    };

    if (!/\.(csv|txt)$/i.test(file.name) && file.type && !/csv|text/.test(file.type)) {
      fail("Use a CSV file with the columns: date, store, item, sales.");
      return;
    }
    if (file.size === 0) {
      fail("That file is empty. Pick a CSV file with sales rows.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      fail(
        `That file is ${(file.size / 1048576).toFixed(1)} MB. The limit is 20 MB. Split it into smaller files or use a shorter date range.`
      );
      return;
    }

    setDatasetBusy(true);
    setDatasetNote("");
    const reader = new FileReader();
    reader.onload = () => {
      let rows;
      try {
        rows = parseDatasetCsv(String(reader.result || ""));
      } catch (err) {
        fail(err?.message || "Could not read the file.");
        return;
      }
      // Let the browser paint the "Reading…" state before the math starts.
      setTimeout(() => {
        try {
          const built = buildForecast(rows, file.name);
          setCustom({ name: file.name, data: built });
          setStore(null);
          setSelected([]);
          setDatasetNote(
            `Loaded ${file.name}: ${fmtInt(built.meta.stores)} stores, ${fmtInt(built.meta.items)} items, ${fmtInt(
              built.meta.records
            )} rows. All outputs now use this dataset.`
          );
          setDatasetError(false);
          setDatasetBusy(false);
        } catch (err) {
          fail(err?.message || "Could not build the forecast from this file.");
        }
      }, 30);
    };
    reader.onerror = () => fail("Could not read the file. Check that it is not open in another program.");
    reader.readAsText(file);
  };

  const resetDataset = () => {
    setCustom(null);
    setStore(null);
    setSelected([]);
    setDatasetNote("");
    setDatasetError(false);
  };

  const downloadCsv = () => {
    if (!series.length || store == null) return;
    const header = ["date", ...selected.map((it) => itemName(it)), "Total"];
    const lines = [header.join(",")];
    for (const row of series) {
      const cells = selected.map((it) => {
        const v = Number(modelMatrix[`${store}-${it}`]?.[futureDates.indexOf(row.date)] ?? 0);
        return String(Math.round(v * 10) / 10);
      });
      lines.push([row.date, ...cells, String(row.total)].join(","));
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `forecast-store-${store}-${weeks}weeks.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /* ---------- HOME ---------- */
  if (view === "home") {
    return (
      <div className="home screen">
        <section className="flow-center">
          <span className="eyebrow">
            <span className="live-dot" aria-hidden="true" /> Store demand forecasting
          </span>
          <h1>
            Know what will sell.
            <br />
            <span className="grad">Before you stock it.</span>
          </h1>
          <p className="flow-sub">
            Pick a store, choose a model, and add your items. See how many units you should sell over the next 90 days.
          </p>
          <div className="flow-actions-center">
            <button type="button" className="btn btn-accent btn-lg" onClick={goStores}>
              Start forecasting
            </button>
            <button type="button" className="btn btn-text" onClick={onOpenModel}>
              See how the model works →
            </button>
          </div>

          <div className="flow-demo">
            <img src={FLOW_LOOP} alt="Animated preview of a 90-day demand forecast" />
          </div>

          <div className="flow-points">
            <span>{meta.stores} stores</span>
            <span>{meta.items} items</span>
            <span>90-day forecast</span>
            <span>No sign-up</span>
          </div>
        </section>

        <div className="marquee" aria-hidden="true">
          <div className="marquee-track">
            {[0, 1].map((group) => (
              <div className="marquee-group" key={group}>
                {stores.map((s) => (
                  <span key={`${group}-${s.store}`}>{storeName(s.store)}</span>
                ))}
              </div>
            ))}
          </div>
        </div>

        <section className="about-row">
          <div className="about-copy">
            <span className="eyebrow">What this does</span>
            <h2>Turn years of sales into a simple stock plan.</h2>
            <p>
              This app uses a trained forecast model on daily sales for {meta.stores} stores and {meta.items} items.
              Pick a store, choose a model, and see expected units for the next 90 days. You can also load your own
              dataset.
            </p>
          </div>
          <div className="about-points">
            <div>
              <strong>90 days</strong>
              <span>forecast window</span>
            </div>
            <div>
              <strong>2 models</strong>
              <span>smart and simple</span>
            </div>
            <div>
              <strong>{meta.items} items</strong>
              <span>in the dataset</span>
            </div>
          </div>
        </section>

        <section className="steps-row" aria-label="How it works">
          <div className="step-mini">
            <span>01</span>
            <h3>Select a store</h3>
            <p>Pick a store, or upload your own dataset to replace the built-in one.</p>
          </div>
          <div className="step-mini">
            <span>02</span>
            <h3>Choose a model</h3>
            <p>Use the smart forecast for best accuracy, or the simple average for a plain estimate.</p>
          </div>
          <div className="step-mini">
            <span>03</span>
            <h3>See the forecast</h3>
            <p>Add your items and get expected units, a daily chart, and a simple stock range.</p>
          </div>
        </section>

        <section className="home-cta">
          <div>
            <h2>Ready to plan your stock?</h2>
            <p>Pick a store and see your forecast in a few clicks.</p>
          </div>
          <button type="button" className="btn btn-accent btn-lg" onClick={goStores}>
            Select your store →
          </button>
        </section>
      </div>
    );
  }

  /* ---------- STORE SELECT ---------- */
  if (view === "stores") {
    return (
      <div className="flow-page screen">
        <div className="flow-top">
          <button type="button" className="link-back" onClick={goHome}>
            ← Home
          </button>
          <span className="pill">Step 1 of 3</span>
        </div>

        <div className="studio-head">
          <span className="eyebrow">Step 1 · Your dataset</span>
          <h1>Select a store</h1>
          <p>Pick the store you want to forecast. The built-in dataset covers five years of daily sales.</p>
        </div>

        <section className="dataset-card">
          <div className="dataset-main">
            <span className="control-label">Dataset</span>
            <strong className="dataset-title">
              {custom ? custom.name : "Original project dataset"}
            </strong>
            <span className="dataset-meta">
              {fmtInt(meta.stores)} stores · {fmtInt(meta.items)} items · {fmtInt(meta.records)} rows ·{" "}
              {fmtDate(meta.historyStart)} to {fmtDate(meta.historyEnd)}
            </span>
          </div>
          <div className="dataset-actions">
            <label className="btn btn-ghost btn-sm file-btn">
              {datasetBusy ? "Reading…" : "Upload your dataset"}
              <input type="file" accept=".csv,text/csv" onChange={onDataset} disabled={datasetBusy} />
            </label>
            {custom && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={resetDataset}>
                Use original dataset
              </button>
            )}
          </div>
        </section>
        <p className="format-hint">
          CSV columns: date, store, item, sales. One row per store, item and day.{" "}
          <a href={`${import.meta.env.BASE_URL}demo-sales.csv`} download>
            Download a demo dataset (CSV)
          </a>
        </p>
        {datasetNote && (
          <div className={datasetError ? "note-line error" : "note-line"} role="status">
            {datasetNote}
          </div>
        )}

        <div className="store-grid">
          {stores.map((s, i) => (
            <button
              key={s.store}
              type="button"
              className={store === s.store ? "store-card selected" : "store-card"}
              style={{ animationDelay: `${0.03 * i}s` }}
              onClick={() => setStore(s.store)}
              aria-pressed={store === s.store}
            >
              <span className="store-name">{storeName(s.store)}</span>
              <span className="store-units">≈ {fmtInt(s.dailyAvg)} units / day</span>
              <span className="store-bar" aria-hidden="true">
                <span style={{ width: `${(s.dailyAvg / maxStoreAvg) * 100}%` }} />
              </span>
            </button>
          ))}
        </div>

        <div className="store-actions">
          <span className="store-note">
            {store == null ? "Pick a store to continue." : <>Selected: <strong>{storeName(store)}</strong></>}
          </span>
          <button type="button" className="btn btn-accent" onClick={goModel} disabled={store == null}>
            Continue to model →
          </button>
        </div>
      </div>
    );
  }

  /* ---------- MODEL SELECT ---------- */
  if (view === "model") {
    return (
      <div className="flow-page screen">
        <div className="flow-top">
          <button type="button" className="link-back" onClick={goStores}>
            ← Change store
          </button>
          <span className="pill">{storeName(store)}</span>
        </div>

        <div className="studio-head">
          <span className="eyebrow">Step 2 · Model</span>
          <h1>Choose your model</h1>
          <p>Both models use the same sales history for {storeName(store)}. Pick the one you trust most.</p>
        </div>

        <div className="model-grid">
          {MODELS.map((m) => {
            const mm = m.id === "lgb" ? metrics : baseline.metrics;
            const activeCard = modelId === m.id;
            return (
              <button
                key={m.id}
                type="button"
                className={activeCard ? "model-card selected" : "model-card"}
                onClick={() => setModelId(m.id)}
                aria-pressed={activeCard}
              >
                <div className="model-top">
                  <span className="model-radio" aria-hidden="true" />
                  <span className="model-name">{m.name}</span>
                  {m.badge && <span className="tag rec">{m.badge}</span>}
                </div>
                <p className="model-desc">{m.desc}</p>
                <div className="model-stats">
                  <div className="mstat">
                    <div className="mstat-value">{mm.mape.toFixed(1)}%</div>
                    <div className="mstat-label">Avg error</div>
                  </div>
                  <div className="mstat">
                    <div className="mstat-value">{mm.mae.toFixed(2)}</div>
                    <div className="mstat-label">Units error</div>
                  </div>
                  <div className="mstat">
                    <div className="mstat-value">{mm.r2.toFixed(2)}</div>
                    <div className="mstat-label">Fit score</div>
                  </div>
                </div>
                <ul className="model-points">
                  {m.points.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </button>
            );
          })}
        </div>

        <div className="flow-actions">
          <button type="button" className="btn btn-ghost" onClick={goStores}>
            ← Back
          </button>
          <button type="button" className="btn btn-accent btn-lg" onClick={goForecast}>
            See forecast for {storeName(store)} →
          </button>
        </div>
      </div>
    );
  }

  /* ---------- FORECAST ---------- */
  return (
    <div className="studio screen">
      <div className="flow-top">
        <button type="button" className="link-back" onClick={goModel}>
          ← Change model
        </button>
        <div className="flow-top-right">
          <span className="pill">{storeName(store)}</span>
          <span className="pill">{activeModel.name}</span>
          <button type="button" className="link-btn" onClick={goStores}>
            Change store
          </button>
        </div>
      </div>

      <div className="studio-head">
        <span className="eyebrow">Step 3 · Forecast</span>
        <h1>Forecast for {storeName(store)}</h1>
        <p>Add the items you sell at {storeName(store)}. Your forecast updates as you choose.</p>
      </div>

      <section className="control-card">
        <div>
          <span className="control-label">Items</span>
          <div className="catalog-bar">
            <input
              type="search"
              className="search-input"
              placeholder="Search item number…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search item number"
            />
            <span className="catalog-count">
              {selected.length === 0
                ? "Tap items to add them"
                : `${selected.length} item${selected.length > 1 ? "s" : ""} selected`}
            </span>
            {selected.length > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected([])}>
                Clear
              </button>
            )}
          </div>

          <div className="item-picker">
            {visibleCatalog.map((it) => {
              const activeItem = selected.includes(it.item);
              return (
                <button
                  key={it.item}
                  type="button"
                  className={activeItem ? "pick active" : "pick"}
                  onClick={() => toggleItem(it.item)}
                  aria-pressed={activeItem}
                >
                  <span className="pick-name">{itemName(it.item)}</span>
                </button>
              );
            })}
            {visibleCatalog.length === 0 && <div className="empty-note">No item matches “{query}”.</div>}
          </div>

          <div className="fallback-row">
            <span>Or type an item number:</span>
            <input
              type="number"
              min="1"
              placeholder="1"
              value={manualItem}
              onChange={(e) => setManualItem(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") addManual();
              }}
              aria-label="Item number"
            />
            <button type="button" className="btn btn-ghost btn-sm" onClick={addManual}>
              Add
            </button>
          </div>

          {note && <div className="note-line">{note}</div>}
          {selected.length > 0 && (
            <div className="picker-meta">
              <span>Selected: {selected.map((it) => itemName(it)).join(", ")}</span>
            </div>
          )}
        </div>
      </section>

      {selected.length === 0 || !summary ? (
        <div className="empty-result">
          <div className="empty-icon" aria-hidden="true">
            ↗
          </div>
          <h3>Your forecast will show here</h3>
          <p>Tap the items you sell. We will show how many units to expect.</p>
        </div>
      ) : (
        <div className="results">
          <div className="result-flow">
            <span className="eyebrow">
              {storeName(store)} · {selected.length} item{selected.length > 1 ? "s" : ""} · {activeModel.name}
            </span>
            <div className="big-number">
              {fmtInt(summary.total)} <span>units</span>
            </div>
            <p className="result-sub">
              expected over the next {days} days. That is about {fmtInt(summary.avg)} units per day.
            </p>
            <div className="result-controls">
              <div className="seg" role="group" aria-label="Forecast length">
                {HORIZONS.map((h) => (
                  <button
                    key={h.weeks}
                    type="button"
                    className={weeks === h.weeks ? "seg-btn active" : "seg-btn"}
                    onClick={() => setWeeks(h.weeks)}
                    aria-pressed={weeks === h.weeks}
                  >
                    {h.weeks} weeks
                  </button>
                ))}
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={downloadCsv}>
                Download CSV ↓
              </button>
            </div>
            <div className="result-facts">
              <div>
                <span>Likely range</span>
                <strong>
                  {fmtInt(summary.low)} – {fmtInt(summary.high)}
                </strong>
              </div>
              <div>
                <span>Peak day</span>
                <strong>{fmtDateLong(summary.peak.date)}</strong>
              </div>
              <div>
                <span>Busiest day</span>
                <strong>{summary.busiest}</strong>
              </div>
            </div>
            <p className="compare-line">
              The {otherModel.name} model would project {fmtInt(otherTotal)} units for the same choice.{" "}
              <button type="button" className="link-btn" onClick={onOpenModel}>
                How this works →
              </button>
            </p>
          </div>

          <section className="chart-panel">
            <div className="panel-head-row">
              <div>
                <h2>Daily forecast</h2>
                <p>Expected units per day at {storeName(store)}.</p>
              </div>
            </div>
            <div className="chart-wrap">
              <ResponsiveContainer width="100%" height={270}>
                <AreaChart data={series} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="mainFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={PINK} stopOpacity={0.34} />
                      <stop offset="100%" stopColor={PINK} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={AXIS}
                    interval="preserveStartEnd"
                    minTickGap={26}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis tick={AXIS} tickLine={false} axisLine={false} width={44} />
                  <Tooltip {...TOOLTIP} formatter={(v) => [`${fmtInt(v)} units`, "Forecast"]} />
                  <Area
                    type="monotone"
                    dataKey="total"
                    stroke={PINK}
                    strokeWidth={2.4}
                    fill="url(#mainFill)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          {holdSeries.length > 0 && (
            <section className="chart-panel">
              <div className="panel-head-row">
                <div>
                  <h2>Actual vs predicted</h2>
                  <p>
                    Total units per day over the last {holdSeries.length} days of history. This is the check chart
                    from the project.
                  </p>
                </div>
                <div className="chart-legend">
                  <span>
                    <i className="lg-actual" /> Actual
                  </span>
                  <span>
                    <i className="lg-pred" /> Predicted
                  </span>
                </div>
              </div>
              <div className="chart-wrap">
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={holdSeries} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                    <XAxis
                    dataKey="label"
                    tick={AXIS}
                    interval="preserveStartEnd"
                    minTickGap={26}
                    tickLine={false}
                    axisLine={false}
                  />
                    <YAxis tick={AXIS} tickLine={false} axisLine={false} width={44} />
                    <Tooltip {...TOOLTIP} formatter={(v, n) => [fmtInt(v), n === "actual" ? "Actual" : "Predicted"]} />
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
              </div>
            </section>
          )}

          <section className="item-list">
            <div className="item-list-head">
              <span>Item</span>
              <span>Expected · next {days} days</span>
            </div>
            {itemRows.map((r) => (
              <div className="item-line" key={r.item}>
                <div className="item-line-top">
                  <div className="item-title">
                    <strong>{itemName(r.item)}</strong>
                  </div>
                  <span>
                    {fmtInt(r.total)} units · {fmtInt(r.dailyAvg)}/day
                  </span>
                </div>
                <div className="bar">
                  <div style={{ width: `${Math.max(4, (r.total / itemRows[0].total) * 100)}%` }} />
                </div>
              </div>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
