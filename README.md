## Store Item Demand Forecaster

![Showcase of Demand Forecaster](docs/mimi.gif)

[Live Demo](https://demand-forecast-web.vercel.app/)


## Features

- **3-step flow:** select a store, choose a model, then add items and see the forecast.
- **Two models:** *Smart forecast* (learns weekday, season, and yearly growth) and *Simple average* (average of the same weekday over the last year).
- **Live results:** total expected units, a stock range, a daily forecast chart, and an actual-vs-predicted check chart.
- **Forecast window:** switch between 4, 8, and 12 weeks, and download the forecast as a CSV file.
- **Bring your own data:** upload a CSV file and the site builds the forecast in your browser. Nothing is sent to a server.
- **Report gallery:** clickable charts on the *Model & method* tab, with a lightbox view.
- **Works on phones and desktops.** No sign-up and no backend.
- **Remembers your upload** in the browser, so you do not need to upload it again.

## Install/Run

You need Node.js 18+ and either `npm` or `bun`.

```bash
bun install        # or: npm install
bun run dev        # or: npm run dev
```

Open the URL that Vite prints (usually `http://localhost:5173`).

To test the production build:

```bash
bun run build      # or: npm run build
bun run preview    # or: npm run preview
```

## Upload your own dataset

On the **Select a store** page, use **Upload your dataset** or click **Download a demo dataset (CSV)** to get a ready-to-use test file ([public/demo-sales.csv](public/demo-sales.csv)).

The CSV file must have these columns:

| Column | Example | Notes |
| --- | --- | --- |
| `date` | `2025-01-15` | Format `YYYY-MM-DD` |
| `store` | `Store 1` | Any store name |
| `item` | `Item 1` | Any item name |
| `sales` | `42` | Number of units sold |