# Rideline · Smart bus demand forecasting

[**Open the interactive dashboard**](https://harshini1615.github.io/rideline-bus-demand-forecasting/)  ·  [Explore the notebook](analysis.ipynb)  ·  [Inspect every test prediction](data/backtest.csv)

How many rides should a Chicago bus route expect over the next two weeks? Rideline uses daily CTA boarding counts to predict demand across eight routes. A planner can compare dates, replay past forecasts against actual ridership and estimate the extra departures needed under different assumptions.

**Python · pandas · NumPy · scikit-learn · Matplotlib · JavaScript**

![Comparison of route 8 forecasts with actual rides in September and January 2026. Ridership on January 23 fell far below the estimated range.](comparison.png)

## What the model achieved

The evaluation covers **2,912 held-out route-days** across 26 consecutive two-week windows, from October 2, 2025 through September 30, 2026. Each forecast was generated before the actual counts in that window were used for training.

| Method | Weighted absolute percentage error ↓ |
| --- | ---: |
| Same weekday two weeks earlier | 10.09% |
| Mean of the four available matching weekdays | 8.61% |
| **Rideline · gradient-boosted trees** | **6.30%** |

The model reduced weighted error by **37.5% relative to the 14-day lag** and beat both alternatives on every route over the test year. Mean absolute error was **861 rides per route-day**. The estimated 90% ranges contained **91.9%** of test observations.

WAPE divides the sum of absolute prediction errors by the sum of actual rides. The dashboard also shows **4.89%** for the combined daily totals. Summing routes before scoring lets overestimates cancel underestimates. The 6.30% score measures route-level performance.

## Try a decision and a failure case

- **Forecast** · Choose route 66 or click any bar in the ranking. Compare its predicted daily rides with the previous fortnight. Select an earlier date range to reveal the actual observations.
- **Service planner** · Try 48 boardings per departure, 300 scheduled trips per day and a 10% demand increase. Compare against the high end of the forecast range and export the resulting trip plan. These settings are illustrative.
- **Model report** · Select all routes and choose “Replay these two weeks” under the largest miss. On January 23, 2026, route 8 recorded 6,535 rides against a forecast of 16,247. All eight routes fell below their lower bounds that day. The counts alone cannot establish why.

## Data and method

The [Chicago Transit Authority daily route dataset](https://data.cityofchicago.org/Transportation/CTA-Ridership-Bus-Routes-Daily-Totals-by-Route/jyb9-n7fm) supplies **16,792 route-days** across routes 8, 9, 22, 49, 66, 79, 147 and 151 from January 1, 2021 to September 30, 2026. The stored [panel](data/rides.csv) has one row per service day. Counts measure rides and may include repeat passengers. Rideline is an independent portfolio project.

1. **Validate.** Reject duplicate keys, missing dates or routes, invalid counts and gaps in the series.
2. **Build time-safe features.** A two-week forecast cannot rely on last week's actual rides for its second week. The freshest lag for any target is 14 days. Other inputs include 21, 28, 35 and 364-day lags, rolling averages, weekday, route, observed holidays and seasonal patterns.
3. **Fit.** A histogram gradient boosting regressor learns a log-scale correction to the median of the four matching weekdays. The inverse transformation yields nonnegative whole-ride predictions. Each window uses an expanding training set.
4. **Calibrate.** Before the test year, use 26 earlier rolling windows to measure absolute errors as a fraction of predicted rides. Freeze the 90th percentile separately for each route and the eight-route sum. This empirical range can miss unusual events.
5. **Evaluate and publish.** Refit at each cutoff, record both baselines and the actuals, then use all available history for a final [14-day forecast](data/forecast.csv). The browser reads [precomputed model output](docs/forecast.json) and performs scenario calculations locally.

### Scope

The published snapshot forecasts **October 1–14, 2026** from data through September 30. The demo has no live feed. Evaluation assumes counts are available at each cutoff, while public release dates can lag service dates. Weather, special events and service interruptions are absent from the inputs.

Required departures equal adjusted boardings divided by assumed boardings per trip, rounded up. Daily counts alone cannot determine a physical fleet size or a timetable. Direction-specific loads, peak demand, turnaround times and spare vehicles matter.

## Reproduce locally

Use Python 3.12. All training and evaluation data are included.

```bash
python -m venv .venv
# macOS and Linux
source .venv/bin/activate
# Windows PowerShell users can instead run .venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m model.forecast
python -m unittest discover -s tests -v
python -m http.server 8000 --directory docs
```

Open [localhost on port 8000](http://localhost:8000/). To preview the saved forecast, only the final command is required. GitHub Pages serves the same files from the main branch’s docs directory.

For the [analysis notebook](analysis.ipynb) and comparison figure, install the optional dependencies and run from the repository root.

```bash
python -m pip install -r requirements-analysis.txt
python -m model.figure
jupyter lab analysis.ipynb
```

To refresh, run `python -m model.source --end YYYY-MM-DD` with a complete date from the public portal, then rerun training, tests, notebook and figure. Check the revised scores before publishing. The loader requires a complete panel and does not fill missing days with zero.

## Project guide

| File | Role |
| --- | --- |
| [model/source.py](model/source.py) | Public API query, validation and reshaping |
| [model/forecast.py](model/forecast.py) | Feature engineering, backtesting, calibration and export |
| [analysis.ipynb](analysis.ipynb) | Weekday patterns, baselines, horizon errors and failure analysis |
| [tests/test_pipeline.py](tests/test_pipeline.py) | Seven checks covering chronology, input quality, future leakage and published predictions |
| [docs](docs/) | Dashboard, route filters, replay and service planning |
| [Inter license](docs/Inter-LICENSE.txt) | Local typeface under the SIL Open Font License |

**Sri Harshini Botcha** · [GitHub](https://github.com/Harshini1615)
