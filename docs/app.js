"use strict";

const $ = (id) => document.getElementById(id);
const fmt = (x) => Math.round(x).toLocaleString("en-IN");
const pct = (x) => x.toFixed(2) + "%";
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const seq = (n) => Array.from({ length: n }, (_, i) => i);
const day = (s, d = 0) =>
  new Date(Date.parse(s) + 86400000 * d).toISOString().slice(0, 10);
const pretty = (s, mode = "short") =>
  new Date(s).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    ...(mode === "long"
      ? { year: "numeric" }
      : mode === "day"
        ? { weekday: "short" }
        : {}),
  });
function span(o) {
  const first = day(o, 1),
    last = day(o, 14);
  return (
    pretty(first, first.slice(0, 4) === last.slice(0, 4) ? "short" : "long") +
    " – " +
    pretty(last, "long")
  );
}
const paths = {
  chart: "M3 3v17h18 M7 14l4-5 4 3 6-8",
  bus: "M5 18V6c0-4 14-4 14 0v12Q19 20 17 20H7Q5 20 5 18ZM5 7h14M5 13h14M8 16h.3M16 16h.3M7 20v2m10-2v2",
  calendar:
    "M6 5h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V8q0-3 3-3ZM7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2",
  layers: "M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5",
  pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4",
  people:
    "M14 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM16 4a3.5 3.5 0 0 1 0 7m1 3q5 1 5 7",
  bars: "M5 20v-6 M12 20V4 M19 20V9",
  peak: "M2 19 9 6l4 7 3-5 6 11zM7 10l2 2 2-2",
  target: "M21 12a9 9 0 1 1-9-9m5 9a5 5 0 1 1-5-5m0 5 9-9m-4 0v4h4",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v6m0-10v.3",
  github:
    "M8 21v-3q-4 1-5-3m13 6v-4q0-1-1-2c4-.5 6-2 6-6a5 5 0 0 0-1.5-3.5A5 5 0 0 0 19 2q-2 0-4 1a12 12 0 0 0-6 0Q7 2 5 2a5 5 0 0 0-.5 3.5A5 5 0 0 0 3 9q0 5 6 6-1 1-1 3",
};
const icon = (k) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="${k === "bars" ? 3 : 1.9}" fill="none"><path d="${paths[k]}"/></svg>`;
document
  .querySelectorAll("[data-i]")
  .forEach((x) => (x.innerHTML = icon(x.dataset.i)));
let data,
  codes,
  route = "VP",
  period,
  view,
  exportRows,
  chartRows,
  showBand = true,
  comparison = false;
const plan = {};
let plannedRoute;
function resetPlan() {
  plannedRoute = route;
  Object.assign(plan, {
    board: 40,
    trips: data.routes[route].departures,
    shock: 0,
    high: false,
  });
}
const nameOf = (k) => data.routes[k].name;
const cap = (label, value, sub, type, color) =>
  `<div class="metric card"><div class="metricHead"><i class="square ${color}">${icon(type)}</i>${label}</div><strong>${value}</strong><div class="meta">${sub}</div></div>`;
const baseline = (x, y) =>
  `<span class="delta ${x < y ? "negative" : ""}">${x > y ? "+" : ""}${((x / y - 1) * 100).toFixed(1)}%</span> vs prior 14 days`;
function series(k = route, p = period) {
  const r = data.routes[k],
    start = p * 14,
    o = data.origins[p];
  return seq(28).map((i) => {
    const f = start + i - 14;
    return {
      date: day(o, i - 13),
      actual: r.history[start + 14 + i],
      forecast: i >= 14 ? r.forecast[f] : undefined,
      low: r.low[f],
      high: r.high[f],
      prior: r.history[start + i],
    };
  });
}
function table(head, rows) {
  return `<div class="scroll"><table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((t) => `<td>${t}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function routeRanking() {
  const sorted = codes
    .map((k) => [
      k,
      sum(
        series(k)
          .slice(14)
          .map((x) => x.forecast),
      ),
    ])
    .sort((a, b) => b[1] - a[1]);
  return `<aside class="card ranking"><div class="sectionhead"><h2>Demand by route</h2>${route !== "all" ? '<button class="text" data-code="all">Show all</button>' : ""}</div><p class="sub">14-day forecasts · Select a corridor</p><div class="ranks">${sorted.map(([k, v]) => `<button data-code="${k}" class="rank" title="${nameOf(k)}" aria-pressed="${k === route}"><span>${data.routes[k].name.replace("Visakhapatnam", "Vizag")}</span><strong>${fmt(v)}</strong><i><em style="width:${(v / sorted[0][1]) * 100}%"></em></i></button>`).join("")}</div></aside>`;
}
function serviceDetails() {
  const r = data.routes[route];
  const heading = `<div class="sectionhead"><h2>APSRTC schedule snapshot</h2><span class="stamp">9 Nov 2026</span></div>
  <p class="sub">${nameOf(route)} · ${fmt(r.departures)} listed departures. This timetable is a historical reference only.</p>`;
  const details =
    route === "all"
      ? table(
          ["Corridor", "Outbound", "Return", "Total"],
          codes.map((k) => {
            const d = data.routes[k];
            return [d.name, ...d.directions.map((v) => v.total), d.departures];
          }),
        )
      : `<div class="split">${r.directions
          .map((d) => {
            const max = Math.max(...d.hourly);
            return `<div class="direction"><strong>From ${d.origin}</strong><span>${d.total} trips · ${d.first}–${d.last} IST</span>
    <div class="histogram" aria-hidden="true">${d.hourly.map((v, h) => `<i title="${String(h).padStart(2, "0")}:00 · ${v} departures" style="height:${(100 * v) / max}%"></i>`).join("")}</div>
    <div class="ticks"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span></div>
    <p class="sub">Most departures in one hour · ${max} from ${String(d.hourly.indexOf(max)).padStart(2, "0")}:00</p></div>`;
          })
          .join("")}</div>`;
  return `<section class="card detail">${heading}${details}<p class="sub">${Object.entries(
    r.types,
  )
    .map(
      ([t, n]) =>
        `${t.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())} ${n}`,
    )
    .join(" · ")}</p></section>`;
}

function forecast() {
  const rows = series(),
    future = rows.slice(14),
    p = future.map((x) => x.forecast),
    total = sum(p);
  const before = sum(rows.slice(0, 14).map((x) => x.actual)),
    peak = future[p.indexOf(Math.max(...p))];
  const isReplay = period < data.folds;
  const m = data.routes[route].metrics;
  const wape = isReplay
    ? (100 * sum(future.map((x) => Math.abs(x.forecast - x.actual)))) /
      sum(future.map((x) => x.actual))
    : m.wape;
  chartRows = rows;
  exportRows = [
    [
      "route",
      "corridor",
      "forecast_origin",
      "date",
      "predicted_rides",
      "low_90",
      "high_90",
      "prior_14d",
      "simulated_rides",
    ],
    ...future.map((x) => [
      route,
      nameOf(route),
      data.origins[period],
      x.date,
      x.forecast,
      x.low,
      x.high,
      x.prior,
      x.actual ?? "",
    ]),
  ];
  const metrics =
    cap(
      "Forecast rides",
      fmt(total),
      baseline(total, before),
      "people",
      "blue",
    ) +
    cap("Daily average", fmt(total / 14), "Rides per day", "bars", "purple") +
    cap(
      "Peak demand",
      fmt(peak.forecast),
      pretty(peak.date, "day"),
      "peak",
      "orange",
    ) +
    cap(
      isReplay ? "Period error" : "Test error",
      pct(wape),
      `<a href="#model">${isReplay ? "14-day" : route === "all" ? "Daily total" : "Test year"} WAPE</a>`,
      "target",
      "green",
    );
  return `<div class="metrics">${metrics}</div>
 <div class="dash"><section class="card visual">
 <div class="sectionhead"><h2>Daily demand</h2><div class="switch" aria-label="Chart period"><button data-compare="0" aria-pressed="${!comparison}">Timeline</button><button data-compare="1" aria-pressed="${comparison}">Compare</button></div></div>
 <div class="legend"><span><b></b>${comparison ? "Prior 14 days" : "Simulated"}</span><span><b></b>Forecast</span><button aria-pressed="${showBand}" id="band"><b></b>90% range</button></div>
 <div class="plot" id="plot" tabindex="0" role="group" aria-label="Daily rides. Use left and right arrow keys to inspect each date. Full numbers follow below."></div>
 <div class="note">${icon("info")}<span>${isReplay ? "Simulation replay" : "Forecast snapshot"} based on data through <strong>${pretty(data.origins[period], "long")}</strong>. ${comparison ? "Days are aligned by weekday." : isReplay ? "Compare the forecast with the simulated counts." : "Select an earlier period to replay the simulation."}</span></div>
 </section>${routeRanking()}</div>
 ${serviceDetails()}
 <section class="card detail"><div class="sectionhead"><h2>Daily breakdown</h2><a class="text" href="#planner">Plan service</a></div>${table(
   [
     "Service date",
     "Forecast",
     "90% range",
     "Prior fortnight",
     "Simulated",
     "Error¹",
   ],
   future.map((x) => [
     pretty(x.date, "day"),
     fmt(x.forecast),
     `${fmt(x.low)} – ${fmt(x.high)}`,
     fmt(x.prior),
     x.actual == null ? "—" : fmt(x.actual),
     x.actual == null ? "—" : fmt(x.forecast - x.actual),
   ]),
 )}<p class="sub">¹ Forecast minus simulated rides. A dash marks days after the simulation ends.</p></section>`;
}
function plot() {
  const el = $("plot");
  if (!el) return;
  const rows = comparison ? chartRows.slice(14) : chartRows;
  const w = el.clientWidth,
    h = el.clientHeight,
    l = w < 440 ? 38 : 52,
    r = w - 14,
    top = 22,
    b = h - 34,
    n = rows.length;
  const act = rows.map((x) => (comparison ? x.prior : x.actual)),
    pred = rows.map((x) => x.forecast);
  const values = act
    .concat(
      pred,
      showBand
        ? rows.filter((x) => x.forecast != null).flatMap((x) => [x.low, x.high])
        : [],
    )
    .filter(Number.isFinite);
  const step =
    [
      100, 200, 250, 400, 500, 1000, 2000, 2500, 4000, 5000, 10000, 15000,
      20000, 25000, 30000, 40000, 50000, 100000,
    ].find((t) => (Math.max(...values) - Math.min(...values)) / t <= 4.7) ||
    200000;
  const minimum = Math.max(
    0,
    Math.floor(Math.min(...values) / step - 0.12) * step,
  );
  const maximum = Math.ceil(Math.max(...values) / step + 0.12) * step;
  const x = (i) => l + ((r - l) * i) / (n - 1),
    y = (v) => b - ((b - top) * (v - minimum)) / (maximum - minimum);
  const point = (i, v) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`;
  const line = (vals) =>
    vals.map((v, i) => (v == null ? "" : point(i, v))).join(" ");
  const first = comparison ? 0 : 14,
    positions = seq(14).map((i) => first + i);
  const band = [
    ...positions.map((i) => point(i, rows[i].high)),
    ...positions
      .slice()
      .reverse()
      .map((i) => point(i, rows[i].low)),
  ].join(" ");
  const ls = seq(Math.round((maximum - minimum) / step) + 1).map(
    (i) => minimum + i * step,
  );
  const ticks = w < 460 ? 4 : 7;
  const join = pred.slice();
  if (!comparison) join[13] = act[13];
  el.innerHTML = `<svg width="${w}" height="${h}" aria-hidden="true"><defs><linearGradient id="gradient" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#4573ec" stop-opacity=".12"/><stop offset="1" stop-color="#4573ec" stop-opacity="0"/></linearGradient></defs>
 ${ls.map((v) => `<line x1="${l}" x2="${r}" y1="${y(v)}" y2="${y(v)}" stroke="#dce4f0" stroke-dasharray="4 4"/><text x="${l - 9}" y="${y(v) + 4}" text-anchor="end">${v / 1000}k</text>`).join("")}
 ${seq(ticks)
   .map((i) => Math.round(((n - 1) * i) / (ticks - 1)))
   .map(
     (i) =>
       `<text x="${x(i)}" y="${b + 25}" text-anchor="${i === 0 ? "start" : i === n - 1 ? "end" : "middle"}">${pretty(rows[i].date)}</text>`,
   )
   .join("")}
 <polygon fill="url(#gradient)" points="${point(0, minimum)} ${line(act)} ${point(act.filter(Number.isFinite).length - 1, minimum)}"/>
 ${showBand ? `<polygon points="${band}" fill="#b9ccff" opacity=".57"/>` : ""}
 ${comparison ? "" : `<line x1="${x(13.5)}" x2="${x(13.5)}" y1="${top - 10}" y2="${b}" stroke="#8190ab" stroke-dasharray="4 4"/>`}
 <polyline points="${line(act)}" stroke="#213957" fill="none" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.6"/>
 <polyline points="${line(join)}" stroke="#2b5ef3" stroke-dasharray="6 5" fill="none" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.8"/>
 ${positions.map((i) => `<circle r="${w < 460 ? 2.3 : 3.3}" fill="#2b5ef3" stroke="white" stroke-width="1.4" cx="${x(i)}" cy="${y(pred[i])}"/>`).join("")}
 </svg><div id="hair" hidden></div><div role="status" id="tip" hidden></div>`;
  let pos = first;
  function hover(i) {
    pos = Math.max(0, Math.min(n - 1, i));
    const a = rows[pos];
    const tip = $("tip"),
      hair = $("hair");
    tip.hidden = hair.hidden = false;
    hair.style.left = x(pos) + "px";
    tip.innerHTML = `<strong>${pretty(a.date, "day")}</strong>${act[pos] == null ? "" : `<div>${comparison ? "Prior" : "Simulated"} <b>${fmt(act[pos])}</b></div>`}${a.forecast == null ? "" : `<div>Forecast <b>${fmt(a.forecast)}</b></div>${showBand ? `<small>${fmt(a.low)} – ${fmt(a.high)}</small>` : ""}`}`;
    tip.style.left =
      Math.max(
        0,
        Math.min(
          w - tip.offsetWidth,
          x(pos) + (pos > n / 2 ? -tip.offsetWidth - 12 : 12),
        ),
      ) + "px";
  }
  el.onpointermove = (e) =>
    hover(
      Math.round(
        ((e.clientX - el.getBoundingClientRect().left - l) / (r - l)) * (n - 1),
      ),
    );
  el.onpointerdown = el.onpointermove;
  el.onfocus = () => hover(pos);
  el.onblur = el.onpointerleave = () => {
    $("hair").hidden = $("tip").hidden = true;
  };
  el.onkeydown = (e) => {
    if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
      e.preventDefault();
      hover(pos + (e.key === "ArrowRight" ? 1 : -1));
    } else if (e.key === "Escape") el.onblur();
  };
}

function planner() {
  const slider = (key, label, min, max, step, unit = "") =>
    `<label class="slider">${label}<output id="out-${key}">${plan[key]}${unit}</output><input type="range" id="${key}" min="${min}" max="${max}" step="${step}" value="${plan[key]}"></label>`;
  return `<div class="dash plan"><section class="card"><div class="sectionhead"><h2>Service assumptions</h2><button class="text" id="defaults">Reset</button></div>
 <p class="sub">For ${nameOf(route)}, the snapshot lists <strong>${data.routes[route].departures} departures</strong> in both directions combined. Adjust this reference level to test a scenario.</p>
 ${slider("board", "Boardings per trip", 15, 100, 1)}
 ${slider("trips", "Available trips per day", 1, 450, 1)}
 ${slider("shock", "Demand adjustment", -40, 60, 1, "%")}
 <label class="check"><input type="checkbox" id="high" ${plan.high ? "checked" : ""}> Plan for the upper end of the range</label>
 <p class="sub">Each trip is one departure. Boardings and demand changes are assumptions. The reference timetable is fixed at 9 Nov 2026.</p>
 </section><div id="results"></div></div>
 ${serviceDetails()}<section class="card explain"><h2>How the estimate works</h2><p>Divide adjusted daily rides by assumed boardings per trip, then round up. Extra trips are the positive gap above the scheduled count. The demand adjustment is a scenario, separate from the model.</p><p>Daily totals cannot determine peak-hour loads, direction, vehicle availability or the number of distinct buses needed. Use this for exploring options before studying a timetable.</p></section>`;
}
function updatePlan() {
  const rows = series()
    .slice(14)
    .map((x) => {
      const count = Math.round(
        (plan.high ? x.high : x.forecast) * (1 + plan.shock / 100),
      );
      const trips = Math.ceil(count / plan.board);
      return [x.date, count, trips, Math.max(0, trips - plan.trips)];
    });
  const extra = sum(rows.map((x) => x[3]));
  const peak = rows.reduce((a, b) => (a[2] >= b[2] ? a : b));
  exportRows = [
    [
      "route",
      "corridor",
      "date",
      "basis",
      "adjustment_pct",
      "boardings_per_trip",
      "assumed_available_trips",
      "adjusted_rides",
      "required_trips",
      "extra_trips",
    ],
    ...rows.map((row) => [
      route,
      nameOf(route),
      row[0],
      plan.high ? "upper" : "point",
      plan.shock,
      plan.board,
      plan.trips,
      ...row.slice(1),
    ]),
  ];
  for (const k of ["board", "trips", "shock"])
    $("out-" + k).textContent = plan[k] + (k === "shock" ? "%" : "");
  $("results").innerHTML =
    `<div class="duo">${cap("Extra trips", fmt(extra), "Over all 14 days", "bus", "blue")}${cap("Peak trips per day", fmt(peak[2]), pretty(peak[0], "day"), "peak", "orange")}</div><section class="card detail"><h2>Daily service plan</h2>${table(
      ["Date", "Adjusted rides", "Trips needed", "Extra trips"],
      rows.map(([d, c, t, e]) => [
        pretty(d, "day"),
        fmt(c),
        fmt(t),
        `<span class="${e ? "warn" : "good"}">${e ? "+" + e : "0"}</span>`,
      ]),
    )}</section>`;
}
function largestMiss() {
  const keys = route === "all" ? codes : [route];
  const misses = keys.flatMap((code) =>
    seq(data.folds).flatMap((p) =>
      series(code, p)
        .slice(14)
        .map((row) => ({
          ...row,
          p,
          code,
          error: Math.abs(row.forecast - row.actual),
        })),
    ),
  );
  return misses.reduce((worst, row) => (row.error > worst.error ? row : worst));
}
function report() {
  const miss = largestMiss();
  const scores = [
    ["Pooled route-days", data.pooled],
    ["Daily totals", data.routes.all.metrics],
    ...codes.map((k) => [nameOf(k), data.routes[k].metrics]),
  ];
  const m = route === "all" ? data.pooled : data.routes[route].metrics;
  const vals = [
    ["Rideline", m.wape],
    ["Four-week average", m.average],
    ["14-day lag", m.baseline],
  ];
  exportRows = [
    [
      "scope",
      "n",
      "MAE",
      "RMSE",
      "bias",
      "WAPE_pct",
      "avg_WAPE_pct",
      "seasonal_WAPE_pct",
      "coverage_pct",
    ],
    ...scores.map(([title, x]) => [
      title,
      x.n,
      x.mae,
      x.rmse,
      x.bias,
      x.wape,
      x.average,
      x.baseline,
      x.coverage,
    ]),
  ];
  return `<div class="metrics">${cap("Weighted error", pct(m.wape), "WAPE · lower is better", "target", "blue")}${cap("Mean absolute error", fmt(m.mae), "Rides per route-day", "bars", "purple")}${cap("Range coverage", pct(m.coverage), "Target of 90%", "layers", "green")}${cap("Test predictions", fmt(m.n), data.folds + " forecast periods", "calendar", "orange")}</div>
 <div class="dash model"><section class="card explain"><h2>Forecast error comparison</h2><p>${route === "all" ? "All route-days scored individually" : nameOf(route)} · Lower is better</p>
 ${vals.map(([k, x]) => `<div class="bar"><span>${k}</span><b>${pct(x)}</b><i><em style="width:${(x / Math.max(...vals.map((v) => v[1]))) * 100}%"></em></i></div>`).join("")}
 <p>Weighted absolute percentage error (WAPE) divides total absolute error by total simulated rides. The four-week baseline averages the same weekday 14, 21, 28 and 35 days earlier. The simpler baseline repeats the count from 14 days earlier.</p></section>
 <section class="card explain"><h2>Training and testing</h2>
 <p><strong>${fmt(data.sourceRows)} simulated counts</strong> from ${pretty(data.start, "long")} to ${pretty(data.end, "long")}. Each record covers one corridor and date.</p>
 <p>A gradient-boosted tree model adjusts typical weekday ridership for seasonal travel windows, weekday patterns and recent demand. Each forecast uses only counts at least 14 days older than the predicted day.</p>
 <p>We refit every 14 days and test on the next two weeks. Simulated counts enter training only after their forecast period has passed.</p></section></div>
 <section class="card explain"><h2>Which data is real?</h2>
    <p>We selected <strong>${fmt(data.services)} scheduled departures</strong> from the 9 Nov 2026 APSRTC Live Track snapshot collected by <a class="text" href="https://github.com/reclaimchennai/apsrtc">reclaim.city</a>. The service mix and trip counts set the scale of each corridor. The snapshot cannot tell us how many people travelled.</p>
    <p><strong>All passenger numbers are simulated.</strong> The generator assumes 28–36 boardings per departure before weekday, travel season, growth and random effects. January, summer and year-end travel peaks are assumptions. We apply this one service snapshot across the entire example. The errors above measure performance on generated data only.</p>
    <p><a class="text" href="https://github.com/Harshini1615/rideline-bus-demand-forecasting/blob/main/model/source.py">Read the simulation code</a> · <a class="text" href="https://github.com/Harshini1615/rideline-bus-demand-forecasting/blob/main/analysis.ipynb">Explore the notebook</a></p></section>
    <section class="card explain audit"><h2>Largest single-day miss</h2><p>On <strong>${pretty(miss.date, "long")}</strong>, the simulation for ${nameOf(miss.code)} produced <strong>${fmt(miss.actual)} rides</strong>. Rideline expected ${fmt(miss.forecast)}, an absolute error of ${fmt(miss.error)} rides.</p><button id="replay" class="text">Replay these two weeks</button></section>
 <section class="card detail"><h2>Errors by route</h2>${table(
   [
     "Scope",
     "WAPE",
     "14-day lag",
     "Mean absolute error",
     "RMSE",
     "Mean bias",
     "Coverage",
   ],
   scores.map(([t, x]) => [
     t,
     pct(x.wape),
     pct(x.baseline),
     fmt(x.mae),
     fmt(x.rmse),
     fmt(x.bias),
     pct(x.coverage),
   ]),
 )}<p class="sub">Daily totals combine routes before scoring, so overestimates and underestimates can cancel. RMSE gives large misses more weight. Positive bias means the model overpredicted.</p></section>
 <section class="card explain"><h2>What the range means</h2><p>We used the 90th percentile of absolute forecast errors divided by predicted rides from ${pretty(data.calibrationStart, "long")} through ${pretty(day(data.testStart, -1), "long")}. We fixed that percentage for each route and separately for the combined total before testing. Coverage is the share of simulated counts inside the band.</p><p>A 90% target is no guarantee for any one day. These ranges describe the simulation only. Real trip cancellations, weather and passenger behaviour would need separate validation.</p></section>`;
}
function display() {
  view = ["forecast", "planner", "model"].includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : "forecast";
  if (view === "planner" && route === "all") route = "VP";
  if (view === "planner" && plannedRoute !== route) resetPlan();
  $("route").options[0].disabled = view === "planner";
  $("route").value = route;
  $("period").value = period;
  $("title").textContent = {
    forecast: "Demand forecast",
    planner: "Service planner",
    model: "Model report",
  }[view];
  $("datecontrol").hidden = view === "model";
  $("sample").hidden = view !== "model";
  $("sample").textContent =
    `Test · ${pretty(data.testStart, "long")} – ${pretty(data.end, "long")}`;
  $("reset").hidden =
    view !== "forecast" || (route === "VP" && period === data.folds);
  document.querySelectorAll("nav a").forEach((a) => {
    if (a.dataset.tab === view) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  $("content").innerHTML =
    view === "planner" ? planner() : view === "model" ? report() : forecast();
  if (view === "planner") updatePlan();
  else if (view === "forecast") plot();
}
function exportCSV() {
  const csv = exportRows
    .map((row, i) => [
      ...row,
      ...(i
        ? [data.targetKind, data.snapshot]
        : ["passenger_counts", "schedule_snapshot"]),
    ])
    .map((row) =>
      row.map((s) => '"' + String(s).replaceAll('"', '""') + '"').join(","),
    )
    .join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" }),
  );
  link.download = `rideline-apsrtc-simulated-${view}-${route}-${view === "model" ? data.end : data.origins[period]}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
async function start() {
  $("export").disabled = true;
  const result = await fetch("forecast.json?v=apsrtc1");
  if (!result.ok) throw new Error("Missing model output");
  data = await result.json();
  if (data.targetKind !== "simulated" || !data.routes.VP)
    throw new Error("Unexpected forecast bundle");
  codes = Object.keys(data.routes).filter((k) => k !== "all");
  period = data.folds;
  codes.forEach((k) => $("route").add(new Option(nameOf(k), k)));
  seq(period + 1)
    .reverse()
    .forEach((i) =>
      $("period").add(new Option(span(data.origins[i]), String(i))),
    );
  $("route").onchange = (e) => {
    route = e.target.value;
    display();
  };
  $("period").onchange = (e) => {
    period = Number(e.target.value);
    display();
  };
  $("reset").onclick = () => {
    period = data.folds;
    route = "VP";
    comparison = false;
    showBand = true;
    display();
  };
  $("content").onclick = (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    if (button.dataset.code) {
      route = button.dataset.code;
      display();
      $("route").focus();
      return;
    }
    if (button.dataset.compare) {
      comparison = button.dataset.compare === "1";
      display();
      document
        .querySelector(`[data-compare="${button.dataset.compare}"]`)
        .focus({ preventScroll: true });
    }
    if (button.id === "replay") {
      const miss = largestMiss();
      route = miss.code;
      period = miss.p;
      comparison = false;
      showBand = true;
      location.hash = "forecast";
      return;
    }
    if (button.id === "band") {
      showBand = !showBand;
      button.setAttribute("aria-pressed", String(showBand));
      plot();
    }
    if (button.id === "defaults") {
      resetPlan();
      display();
    }
  };
  $("content").oninput = (e) => {
    if (Object.hasOwn(plan, e.target.id)) {
      plan[e.target.id] =
        e.target.id === "high" ? e.target.checked : Number(e.target.value);
      updatePlan();
    }
  };
  $("export").onclick = exportCSV;
  $("export").disabled = false;
  window.onhashchange = () => {
    display();
    window.scrollTo(0, 0);
  };
  window.addEventListener("resize", plot);
  display();
}
start().catch((e) => {
  console.error(e);
  $("content").innerHTML =
    '<p class="card explain">Could not load the model output. Serve the docs folder over HTTP and refresh this page.</p>';
});
