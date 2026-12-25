/**
 * Browser-side forecasting for a dataset the user uploads.
 *
 * Two methods, the same two the app offers for the built-in data:
 *   smart  - weekday average of the last year, moved by the recent trend
 *   simple - weekday average of the last year, no trend
 *
 * Both are scored on the last 90 days of the uploaded history, so the model
 * cards show real numbers for that dataset.
 */

const HORIZON_DAYS = 90;
const MAX_ROWS = 1500000;
const MAX_SERIES = 5000;
const MIN_ROWS = 100;
const MIN_DAYS = 30;
const WEEKDAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const norm = (s) => String(s ?? "").trim().toLowerCase().replace(/^"|"$/g, "");

function mean(arr, from, to) {
  if (to <= from) return 0;
  let s = 0;
  for (let i = from; i < to; i++) s += arr[i];
  return s / (to - from);
}

function dayOfWeek(iso) {
  return new Date(iso + "T00:00:00").getDay();
}

function addDays(iso, days) {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

export function parseDatasetCsv(text) {
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("The file is empty.");
  }
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  let header = null;
  let start = 0;
  for (let i = 0; i < Math.min(lines.length, 10); i++) {
    if (!lines[i] || !lines[i].trim()) continue;
    const cells = lines[i].split(",").map(norm);
    if (
      cells.includes("date") &&
      (cells.includes("store") || cells.includes("store_id")) &&
      (cells.includes("item") || cells.includes("item_id"))
    ) {
      header = cells;
      start = i + 1;
    }
    break;
  }
  if (!header) {
    throw new Error("No header row found. The first line must be: date, store, item, sales.");
  }

  const di = header.indexOf("date");
  const si = header.findIndex((h) => h === "store" || h === "store_id");
  const ii = header.findIndex((h) => h === "item" || h === "item_id");
  const vi = header.findIndex((h) =>
    ["sales", "units", "quantity", "qty", "demand", "value"].includes(h)
  );
  const missing = [];
  if (di < 0) missing.push("date");
  if (si < 0) missing.push("store");
  if (ii < 0) missing.push("item");
  if (vi < 0) missing.push("sales");
  if (missing.length) {
    throw new Error(
      `Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. The file needs: date, store, item, sales.`
    );
  }

  const rows = [];
  const dates = new Set();
  const pairs = new Set();
  let skipped = 0;
  let firstBadLine = 0;
  let badDate = 0;
  let badNumber = 0;
  let negative = 0;

  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    if (!line || !line.trim()) continue;
    const p = line.split(",");
    const date = norm(p[di]).slice(0, 10);
    const store = Number(norm(p[si]));
    const item = Number(norm(p[ii]));
    const sales = Number(norm(p[vi]));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(date + "T00:00:00").getTime())) {
      skipped += 1;
      badDate += 1;
      if (!firstBadLine) firstBadLine = i + 1;
      continue;
    }
    if (!Number.isFinite(store) || !Number.isFinite(item)) {
      skipped += 1;
      badNumber += 1;
      if (!firstBadLine) firstBadLine = i + 1;
      continue;
    }
    if (!Number.isFinite(sales) || sales < 0) {
      skipped += 1;
      if (Number.isFinite(sales) && sales < 0) negative += 1;
      else badNumber += 1;
      if (!firstBadLine) firstBadLine = i + 1;
      continue;
    }
    rows.push({ date, store, item, sales });
    dates.add(date);
    if (rows.length >= MAX_ROWS) {
      throw new Error(
        `Too many rows. The limit is ${MAX_ROWS.toLocaleString("en-US")} rows. Use a smaller file or a shorter date range.`
      );
    }
  }

  if (rows.length === 0) {
    throw new Error(
      "No valid rows found. Check that dates look like 2024-01-31 and that sales and store numbers are plain numbers."
    );
  }
  if (skipped > 0 && skipped > rows.length * 0.25) {
    throw new Error(
      `${skipped.toLocaleString("en-US")} rows have a bad date or number (first at line ${firstBadLine}). ` +
        "Use dates like 2024-01-31 and plain numbers for store, item and sales."
    );
  }
  if (rows.length < MIN_ROWS) {
    throw new Error(
      `Too few rows: found ${rows.length.toLocaleString("en-US")}. The file needs at least ${MIN_ROWS} daily rows.`
    );
  }
  if (dates.size < MIN_DAYS) {
    throw new Error(
      `Too few days: found ${dates.size}. The file needs at least ${MIN_DAYS} different dates so the forecast can learn from history.`
    );
  }
  for (const r of rows) {
    pairs.add(`${r.store}-${r.item}`);
    if (pairs.size > MAX_SERIES) {
      throw new Error(
        `Too many store-item pairs. The limit is ${MAX_SERIES.toLocaleString("en-US")} pairs per file.`
      );
    }
  }
  return rows;
}

export function buildForecast(rows, name = "Your dataset") {
  const dateList = [...new Set(rows.map((r) => r.date))].sort();
  const n = dateList.length;
  const dateIdx = new Map(dateList.map((d, i) => [d, i]));
  const dow = dateList.map(dayOfWeek);

  const series = new Map();
  const storeSet = new Set();
  const itemSet = new Set();
  const storeHist = new Map();
  const itemHist = new Map();
  const weekdaySum = new Array(7).fill(0);
  const weekdayCnt = new Array(7).fill(0);
  const logVals = [];
  let totalSales = 0;
  let maxSales = 0;

  for (const r of rows) {
    storeSet.add(r.store);
    itemSet.add(r.item);
    storeHist.set(r.store, (storeHist.get(r.store) || 0) + r.sales);
    itemHist.set(r.item, (itemHist.get(r.item) || 0) + r.sales);
    const wd = (dayOfWeek(r.date) + 6) % 7; // 0 = Monday
    weekdaySum[wd] += r.sales;
    weekdayCnt[wd] += 1;
    logVals.push(Math.log1p(Math.max(0, r.sales)));
    const key = `${r.store}-${r.item}`;
    let arr = series.get(key);
    if (!arr) {
      arr = new Float64Array(n);
      series.set(key, arr);
    }
    arr[dateIdx.get(r.date)] += r.sales;
    totalSales += r.sales;
    if (r.sales > maxSales) maxSales = r.sales;
  }

  const weekdaySales = WEEKDAY_NAMES.map((day, d) => ({
    day,
    avg: weekdayCnt[d] ? Math.round((weekdaySum[d] / weekdayCnt[d]) * 100) / 100 : 0,
  }));

  let logLo = Infinity;
  let logHi = -Infinity;
  for (const v of logVals) {
    if (v < logLo) logLo = v;
    if (v > logHi) logHi = v;
  }
  const logBins = 30;
  const logWidth = (logHi - logLo) / logBins || 1;
  const logCounts = new Array(logBins).fill(0);
  for (const v of logVals) {
    const b = Math.min(logBins - 1, Math.max(0, Math.floor((v - logLo) / logWidth)));
    logCounts[b] += 1;
  }
  const logHist = logCounts.map((count, b) => ({
    bin: Math.round((logLo + logWidth * (b + 0.5)) * 100) / 100,
    count,
  }));

  const storeIds = [...storeSet].sort((a, b) => a - b);
  const itemIds = [...itemSet].sort((a, b) => a - b);

  const holdoutDays = Math.min(HORIZON_DAYS, Math.max(7, Math.floor(n * 0.15)));
  const fitEnd = n - holdoutDays;
  const futureDates = Array.from({ length: HORIZON_DAYS }, (_, k) => addDays(dateList[n - 1], k + 1));
  const futureDow = futureDates.map(dayOfWeek);

  const smart = new Map();
  const simple = new Map();
  const holdSmart = new Map();
  const holdSimple = new Map();

  for (const [key, arr] of series) {
    const from = Math.max(0, fitEnd - 364);
    const sums = new Array(7).fill(0);
    const counts = new Array(7).fill(0);
    for (let t = from; t < fitEnd; t++) {
      sums[dow[t]] += arr[t];
      counts[dow[t]] += 1;
    }
    const overall = mean(arr, from, fitEnd);
    const base = sums.map((s, d) => (counts[d] ? s / counts[d] : overall));

    const last90 = mean(arr, Math.max(0, fitEnd - 90), fitEnd);
    const prev90 = mean(arr, Math.max(0, fitEnd - 180), Math.max(0, fitEnd - 90));
    let trend = prev90 > 0 ? last90 / prev90 : 1;
    trend = Math.min(1.2, Math.max(0.85, trend));

    const fSmart = new Float64Array(HORIZON_DAYS);
    const fSimple = new Float64Array(HORIZON_DAYS);
    for (let k = 0; k < HORIZON_DAYS; k++) {
      const b = base[futureDow[k]];
      fSimple[k] = b;
      fSmart[k] = b * Math.pow(trend, (k + 1) / HORIZON_DAYS);
    }
    smart.set(key, fSmart);
    simple.set(key, fSimple);

    const hS = new Float64Array(holdoutDays);
    const hP = new Float64Array(holdoutDays);
    for (let h = 0; h < holdoutDays; h++) {
      const b = base[dow[fitEnd + h]];
      hP[h] = b;
      hS[h] = b * Math.pow(trend, (h + 1) / holdoutDays);
    }
    holdSmart.set(key, hS);
    holdSimple.set(key, hP);
  }

  const score = (predMap) => {
    let ae = 0;
    let se = 0;
    let ape = 0;
    let cnt = 0;
    let sumY = 0;
    let sumY2 = 0;
    for (const [key, arr] of series) {
      const p = predMap.get(key);
      for (let h = 0; h < holdoutDays; h++) {
        const y = arr[fitEnd + h];
        const yhat = p[h];
        ae += Math.abs(y - yhat);
        se += (y - yhat) ** 2;
        if (y > 0) ape += Math.abs((y - yhat) / y);
        sumY += y;
        sumY2 += y * y;
        cnt += 1;
      }
    }
    const mae = ae / cnt;
    const rmse = Math.sqrt(se / cnt);
    const mape = (ape / cnt) * 100;
    const meanY = sumY / cnt;
    const sst = sumY2 - cnt * meanY * meanY;
    const r2 = sst > 0 ? 1 - se / sst : 0;
    return {
      mae: Math.round(mae * 10000) / 10000,
      mape: Math.round(mape * 100) / 100,
      rmse: Math.round(rmse * 10000) / 10000,
      r2: Math.round(r2 * 10000) / 10000,
    };
  };

  const metrics = score(holdSmart);
  const baseMetrics = score(holdSimple);

  const matrix = {};
  const baselineMatrix = {};
  const storeTotals = new Map(storeIds.map((s) => [s, 0]));
  const itemTotals = new Map(itemIds.map((i) => [i, 0]));
  const daily = new Float64Array(HORIZON_DAYS);

  for (const [key, f] of smart) {
    const [s, i] = key.split("-").map(Number);
    const arr = Array.from(f, (v) => Math.round(v * 10) / 10);
    matrix[key] = arr;
    baselineMatrix[key] = Array.from(simple.get(key), (v) => Math.round(v * 10) / 10);
    let t = 0;
    for (let k = 0; k < HORIZON_DAYS; k++) {
      t += arr[k];
      daily[k] += arr[k];
    }
    storeTotals.set(s, storeTotals.get(s) + t);
    itemTotals.set(i, itemTotals.get(i) + t);
  }

  const totalForecast = daily.reduce((a, b) => a + b, 0);

  const storeMae = new Map(storeIds.map((s) => [s, { ae: 0, cnt: 0 }]));
  const holdActual = new Float64Array(holdoutDays);
  const holdPred = new Float64Array(holdoutDays);
  const residuals = [];
  for (const [key, arr] of series) {
    const [s] = key.split("-").map(Number);
    const p = holdSmart.get(key);
    const acc = storeMae.get(s);
    for (let h = 0; h < holdoutDays; h++) {
      const y = arr[fitEnd + h];
      const yhat = p[h];
      holdActual[h] += y;
      holdPred[h] += yhat;
      acc.ae += Math.abs(y - yhat);
      acc.cnt += 1;
      residuals.push(y - yhat);
    }
  }

  const stores = storeIds.map((s) => {
    const total = storeTotals.get(s);
    const avg = total / HORIZON_DAYS;
    const acc = storeMae.get(s);
    const dMae = acc.cnt ? acc.ae / acc.cnt : metrics.mae;
    return {
      store: s,
      total: Math.round(total),
      dailyAvg: Math.round(avg * 10) / 10,
      dailyMae: Math.round(dMae * 10) / 10,
      worstTotal: Math.round(total - dMae * HORIZON_DAYS),
      bestTotal: Math.round(total + dMae * HORIZON_DAYS),
      worstDaily: Math.round((avg - dMae) * 10) / 10,
      bestDaily: Math.round((avg + dMae) * 10) / 10,
      share: totalForecast > 0 ? Math.round((total / totalForecast) * 10000) / 100 : 0,
      historyTotal: Math.round(storeHist.get(s) || 0),
    };
  });

  const items = itemIds
    .map((i) => ({
      item: i,
      total: Math.round(itemTotals.get(i)),
      dailyAvg: Math.round((itemTotals.get(i) / HORIZON_DAYS) * 10) / 10,
      historyTotal: Math.round(itemHist.get(i) || 0),
    }))
    .sort((a, b) => b.total - a.total);

  const dailyHoldout = dateList.slice(fitEnd).map((d, h) => ({
    date: d,
    actual: Math.round(holdActual[h]),
    predicted: Math.round(holdPred[h]),
  }));

  const dailyForecast = futureDates.map((d, k) => ({ date: d, forecast: Math.round(daily[k]) }));

  const monthTotals = new Map();
  for (let t = 0; t < n; t++) {
    const m = dateList[t].slice(0, 7);
    let sum = 0;
    for (const arr of series.values()) sum += arr[t];
    monthTotals.set(m, (monthTotals.get(m) || 0) + sum);
  }
  const historyMonthly = [...monthTotals.entries()].map(([month, sales]) => ({
    month,
    sales: Math.round(sales),
  }));

  const futMonth = new Map();
  futureDates.forEach((d, k) => {
    const m = d.slice(0, 7);
    futMonth.set(m, (futMonth.get(m) || 0) + daily[k]);
  });
  const forecastMonthly = [...futMonth.entries()].map(([month, forecast]) => ({
    month,
    forecast: Math.round(forecast),
  }));

  let lo = Infinity;
  let hi = -Infinity;
  for (const r of residuals) {
    if (r < lo) lo = r;
    if (r > hi) hi = r;
  }
  const bins = 40;
  const width = (hi - lo) / bins || 1;
  const counts = new Array(bins).fill(0);
  for (const r of residuals) {
    const b = Math.min(bins - 1, Math.max(0, Math.floor((r - lo) / width)));
    counts[b] += 1;
  }
  const residualHist = counts.map((count, i) => ({
    bin: Math.round((lo + width * (i + 0.5)) * 10) / 10,
    count,
  }));

  const dailyMae = dailyHoldout.reduce((a, r) => a + Math.abs(r.actual - r.predicted), 0) / holdoutDays;

  return {
    name,
    meta: {
      title: name,
      historyStart: dateList[0],
      historyEnd: dateList[n - 1],
      historyDays: n,
      forecastStart: futureDates[0],
      forecastEnd: futureDates[HORIZON_DAYS - 1],
      horizonDays: HORIZON_DAYS,
      stores: storeIds.length,
      items: itemIds.length,
      records: rows.length,
      holdoutStart: dateList[fitEnd],
      holdoutEnd: dateList[n - 1],
      avgDailySales: Math.round((totalSales / rows.length) * 100) / 100,
      maxDailySales: Math.round(maxSales),
      totalHistoricalSales: Math.round(totalSales),
    },
    metrics,
    overall: {
      total: Math.round(totalForecast),
      dailyAvg: Math.round((totalForecast / HORIZON_DAYS) * 10) / 10,
      dailyMae: Math.round(dailyMae * 10) / 10,
      worstTotal: Math.round(totalForecast - dailyMae * HORIZON_DAYS),
      bestTotal: Math.round(totalForecast + dailyMae * HORIZON_DAYS),
      worstDaily: Math.round((totalForecast / HORIZON_DAYS - dailyMae) * 10) / 10,
      bestDaily: Math.round((totalForecast / HORIZON_DAYS + dailyMae) * 10) / 10,
    },
    stores,
    items,
    dailyHoldout,
    dailyForecast,
    futureDates,
    matrix,
    historyMonthly,
    forecastMonthly,
    residuals: residualHist,
    weekdaySales,
    logHist,
    featureImportances: [],
    baseline: {
      metrics: baseMetrics,
      total: Math.round(
        Object.values(baselineMatrix).reduce((a, arr) => a + arr.reduce((x, y) => x + y, 0), 0)
      ),
      matrix: baselineMatrix,
    },
  };
}
