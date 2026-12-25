import { useEffect, useState } from "react";
import data from "./data/forecast.json";
import ForecastFlow from "./pages/ForecastFlow.jsx";
import Model from "./pages/Model.jsx";
import PixelWave from "./components/PixelWave.jsx";
import { fmtDate } from "./format.js";

const TABS = [
  { id: "forecast", label: "Forecast" },
  { id: "model", label: "Model & method" },
];

const STORAGE_KEY = "demand-forecaster:dataset:v1";
// Browser storage is about 5 MB. Only keep uploaded datasets under 3 MB of JSON.
const MAX_STORED_CHARS = 3_000_000;

function loadStoredDataset() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    const d = saved?.data;
    if (!saved?.name || !d?.meta || !d?.matrix || !Array.isArray(d?.futureDates)) return null;
    return saved;
  } catch {
    return null;
  }
}

export default function App() {
  const [tab, setTab] = useState(() => (window.location.hash === "#/method" ? "model" : "forecast"));
  const [custom, setCustom] = useState(loadStoredDataset);
  const active = custom?.data ?? data;

  useEffect(() => {
    try {
      if (!custom) {
        window.localStorage.removeItem(STORAGE_KEY);
        return;
      }
      const raw = JSON.stringify(custom);
      if (raw.length > MAX_STORED_CHARS) {
        window.localStorage.removeItem(STORAGE_KEY);
        return;
      }
      window.localStorage.setItem(STORAGE_KEY, raw);
    } catch {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        /* storage is not available; keep the dataset in memory only */
      }
    }
  }, [custom]);

  useEffect(() => {
    const onHash = () => {
      setTab(window.location.hash === "#/method" ? "model" : "forecast");
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const goTab = (id) => {
    window.location.hash = id === "model" ? "#/method" : "#/";
    setTab(id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="app">
      <PixelWave />
      <header className="topbar">
        <div className="topbar-inner">
          <button type="button" className="brand brand-btn" onClick={() => goTab("forecast")} aria-label="Demand Forecaster home">
            <span className="brand-mark" aria-hidden="true">
              <span className="brand-bars">
                <i />
                <i />
                <i />
              </span>
            </span>
            <span className="brand-name">Demand Forecaster</span>
          </button>
          <nav className="nav" aria-label="Main">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={tab === t.id ? "nav-btn active" : "nav-btn"}
                onClick={() => goTab(t.id)}
                aria-current={tab === t.id ? "page" : undefined}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="content">
        {tab === "forecast" && (
          <ForecastFlow data={data} custom={custom} setCustom={setCustom} onOpenModel={() => goTab("model")} />
        )}
        {tab === "model" && <Model data={data} active={active} isCustom={!!custom} />}
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <span>Demand Forecaster</span>
          <span>
            Forecast window: {fmtDate(data.meta.forecastStart)} – {fmtDate(data.meta.forecastEnd)}
          </span>
        </div>
      </footer>
    </div>
  );
}
