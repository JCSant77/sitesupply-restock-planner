# SiteSupply Restock Run Planner

A static web app for planning first-aid and medical supply restock runs
across Florida construction job sites. Built as the ISM 4421 midterm
project. **All site, crew, and inventory data is simulated** for
coursework purposes — this is not a real operation.

Live URL: https://sitesupply-restock-planner.netlify.app

## What it does

SiteSupply tracks a small fleet of simulated job sites (Palm Bay Tower,
Jupiter Bridge Deck, Wellington Clinic Reno) and the first-aid/medical
supplies each one should keep on hand. It:

- Computes a **par level** (target stock) for every item at every site,
  scaled to crew size.
- Lets you enter current **on-hand counts** and immediately see the
  **restock quantity** and a color-coded **status** (OK / Low / Critical).
- Pulls a live two-day **heat forecast** for each site from Open-Meteo and
  raises heat-sensitive par levels (electrolytes, cooling towels) when a
  heat advisory is in effect.
- Scores and **ranks sites by restock priority**.
- Builds a **two-stop truck run plan** (Run 1 = the two highest-priority
  sites, Run 2 = the remaining site) with a combined pick list you can
  copy or print.
- Saves your on-hand counts in the browser so they persist between visits.

## Features

1. **Hero section** explaining the planner with a "Start planning" button
   that scrolls to the site inventory.
2. **Site cards** — one per job site, each with a table of items showing
   par level, an editable on-hand input, the computed restock quantity,
   and a status badge.
3. **Live heat check** — fetches today's and tomorrow's max temperature
   and max apparent ("feels like") temperature per site from the
   [Open-Meteo](https://open-meteo.com/) forecast API (no API key
   required). If the max apparent temperature hits 95°F or higher, the
   site is flagged with a heat advisory and its electrolyte and cooling
   towel par levels increase by 50%. If the request fails, the app shows
   a note and continues without any heat adjustment.
4. **Priority ranking** — every site gets a priority score (see below) and
   the sites are listed from most to least urgent.
5. **Truck run builder** — splits the three sites into two runs (2 stops,
   then 1 stop) based on priority, with a combined pick list per run,
   a "Copy pick list" button, and a print-friendly view.
6. **Persistent on-hand counts** — saved to `localStorage` on every edit,
   with a "Reset to sample data" button to restore the original simulated
   counts.
7. **Responsive, accessible, themeable** — mobile-first layout where
   tables collapse into stacked cards on narrow screens, labeled form
   controls, a navy/red/white palette, and a light/dark mode toggle.

## How the priority score works

For each site:

```
priority score = (Critical items × 3)
               + (Low items × 1)
               + (Heat advisory ? 4 : 0)
               + (AED pads below par ? 5 : 0)
```

- **Critical**: on-hand quantity is under 25% of par.
- **Low**: on-hand quantity is under par but at or above 25% of par.
- **Heat advisory**: today's or tomorrow's max apparent temperature at the
  site is forecast to reach 95°F or higher.
- **AED pads below par**: a dedicated bonus because AED pads are
  life-critical equipment, weighted independently of the Critical/Low
  buckets above (an AED shortfall can contribute to both).

The two sites with the highest priority score are grouped into **Run 1**;
the remaining site is **Run 2**.

## Tech used

- Plain **HTML, CSS, and JavaScript** — no frameworks, no build step, no
  npm dependencies.
- **Open-Meteo** forecast API for live heat data (no API key needed).
- **Netlify** for static hosting and deployment.
- **GitHub** for version control.

## Running locally

No build step is required. Either:

- Open `index.html` directly in a browser, or
- Serve the folder with any static file server, e.g.:

  ```bash
  npx serve .
  # or
  python3 -m http.server 8080
  ```

Then visit the served URL (or just open the file) in your browser. The
heat check calls `api.open-meteo.com` directly from the browser, so an
internet connection is needed for that feature; everything else works
offline.

## Deploying to Netlify

This repo is set up for Netlify out of the box:

- `netlify.toml` sets `publish = "."` (the whole repo is the site) and
  adds basic security headers, including a Content-Security-Policy that
  allow-lists `https://api.open-meteo.com` for the heat check fetch.
- Push to GitHub, then connect the repository in Netlify with no build
  command.

## Project structure

```
index.html      Page structure (hero, ranking, site cards, truck runs, footer)
style.css       Navy/red/white theme, light/dark variables, responsive + print styles
app.js          Site/item data, par & priority calculations, rendering, events
README.md       This file
PLAN.md         Phased improvement roadmap
netlify.toml    Netlify publish config + security headers
.gitignore
```

## Disclaimer

Job sites, crew sizes, coordinates, item lists, and on-hand counts are all
simulated for a class assignment and do not represent a real company or
operation.
