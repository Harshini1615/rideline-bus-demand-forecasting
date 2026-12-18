# Rideline · APSRTC passenger demand forecasting

[Open the dashboard](https://harshini1615.github.io/rideline-bus-demand-forecasting/) · [Read the analysis](analysis.ipynb) · [Inspect the timetable](data/apsrtc_services.csv) · [Audit the predictions](data/backtest.csv)

How many departures might a corridor need over the next two weeks? Rideline uses **real APSRTC schedules and simulated passenger counts** to explore that question on eight corridors in northern Andhra Pradesh. The dashboard opens on **Visakhapatnam (Vizag) ↔ Parvathipuram**.

**Independent student project by Sri Harshini Botcha.** The source provides service listings without passenger totals. Every passenger count, forecast, error score and capacity scenario here belongs to a simulation. This project has no APSRTC affiliation and provides no live travel information.

![Forecasts against simulated passenger counts for two test periods on the Visakhapatnam to Parvathipuram corridor](comparison.png)

## Try one decision

1. Open the dashboard and select **Visakhapatnam ↔ Parvathipuram**. The 9 November 2026 schedule snapshot lists 79 departures from Vizag and 77 in the other direction.
2. In **Service planner**, keep the reference at 156 departures. The example forecast peaks at 6,988 boardings on 27 December. At 40 boardings per departure, that requires 175 trips, or 19 extra. At 45 boardings it takes 156.
3. In **Model report**, replay the biggest miss. On 6 April 2026 the model predicted 5,725 rides on this corridor, but the simulated series dropped to 2,965. A sudden change can fall well outside the forecast band.

The planner rounds adjusted daily demand up to whole trips. The boarding assumption is adjustable because passengers can get off along the way. Both directions are pooled. Dispatch decisions would need actual passenger flows by time and direction, bus capacity, travel times and vehicle availability.

## What comes from the timetable?

The [extraction script](model/source.py) checks the SHA-256 digest of a [pinned service-day archive](https://github.com/reclaimchennai/apsrtc/blob/390f20e6859bcd98686d6521b561b14c777c87b9/data/service_days.csv.gz). It selects **1,015 unique scheduled service records on 9 November 2026** by exact endpoint pairs. The extract excludes vehicle identifiers and GPS observations. Departure times are in IST. Services listed in the archive may have been cancelled or changed.

| Project key | Corridor, both directions | Listed departures |
| --- | --- | ---: |
| VP | Visakhapatnam ↔ Parvathipuram | 156 |
| VV | Visakhapatnam ↔ Vizianagaram | 152 |
| VS | Visakhapatnam ↔ Srikakulam | 276 |
| VN | Visakhapatnam ↔ Narsipatnam | 130 |
| VA | Visakhapatnam ↔ Anakapalli | 54 |
| PV | Parvathipuram ↔ Vizianagaram | 92 |
| PP | Parvathipuram ↔ Palakonda | 84 |
| PS | Parvathipuram ↔ Salur | 71 |

The keys are local to this analysis. VS pools the source labels SRIKAKULAM and SRIKAKULAM1, with original endpoint names retained in the CSV. Thirty listings have an unspecified service type and are labelled UNKNOWN. Hourly charts count scheduled departures separately by origin.

## How the simulation works

The [synthetic panel](data/simulated_rides.csv) covers 1 January 2023 through 17 December 2026. The generator uses a fixed seed of 1615. It applies **one reference timetable to all simulation dates**. The 11,576 corridor-day values do not reconstruct historical service or ticket sales.

- Each scheduled trip contributes an assumed 28–36 boardings on a neutral day according to service type. UNKNOWN contributes 32. No occupancy measurements were available to estimate these values.
- Two weekday profiles, annual growth and assumed travel peaks on 11–17 January, 25 April–10 June and 23–31 December create repeatable patterns.
- Shared shocks, persistent local variation, day-to-day noise and Poisson sampling generate integer counts. The model sees only past simulated counts, corridor and calendar features. The random shocks and latent demand levels stay hidden.

## Forecast and evaluation

The [Python pipeline](model/forecast.py) fits a scikit-learn histogram gradient boosting regressor. It learns a log-scale adjustment to the median count from 14, 21, 28 and 35 days earlier. Other inputs include rolling averages, annual lags and seasonal windows. A 14-day minimum lag keeps all passenger features available at forecast time, even on the last day of the horizon.

| Method | Weighted absolute percentage error on simulated data |
| --- | ---: |
| Repeat the count from 14 days earlier | 11.77% |
| Mean of four earlier matching weekdays | 10.11% |
| Rideline gradient boosting | **8.52%** |

The model refits every 14 days on an expanding history. The first 26 windows, from 20 December 2024 through 18 December 2025, calibrate the ranges. The following 26 windows, from 19 December 2025 through 17 December 2026, provide **2,912 out-of-sample predictions**. Each test block enters training only after its dates have passed. The final [forecast snapshot](data/forecast.csv) covers 18–31 December 2026 and has no simulated outcomes yet.

- WAPE divides the sum of absolute errors by total simulated boardings. The pooled mean absolute error was 402 rides per corridor-day. Summing corridors first can hide errors that cancel.
- The range uses the 90th percentile of absolute error divided by prediction on the calibration windows. Each corridor and the total have separate thresholds. The observed test coverage was 92.20% across corridor-days.
- The generator and model share seasonal assumptions. The comparison shows how the pipeline works within that scenario. Estimating real performance would require independently collected boarding histories and a new backtest.

## Run locally

Use Python 3.12. The committed schedule is sufficient for an offline rebuild once dependencies are installed. Run these commands from the repository root.

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-analysis.txt
python -m model.source
python -m model.forecast
python -m model.figure
python -m unittest discover -s tests -v
python -m http.server 8000 --directory docs
```

On Windows PowerShell, activate with `.venv\Scripts\Activate.ps1`. Visit [localhost:8000](http://localhost:8000). To audit extraction as well, use `python -m model.source --refresh` or pass `--archive path/to/service_days.csv.gz` before rebuilding the forecasts. For just the training pipeline and tests, install `requirements.txt`. Use `jupyter lab analysis.ipynb` to explore the notebook.

The dashboard runs as static HTML, CSS and JavaScript from the docs directory. It reads [precomputed predictions](docs/forecast.json) and recalculates planning scenarios in the browser. The tests check service totals, simulation reproducibility, time boundaries, baselines, ranges and agreement between browser and CSV outputs.

## Data credits

Timetable source **[reclaim.city — github.com/reclaimchennai/apsrtc](https://github.com/reclaimchennai/apsrtc)**, collected from the public APSRTC Live Track app. See the [upstream sources and limitations](https://github.com/reclaimchennai/apsrtc/tree/390f20e6859bcd98686d6521b561b14c777c87b9#sources). The extracted and derived databases are available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) with individual contents under [DbCL 1.0](https://opendatacommons.org/licenses/dbcl/1-0/). See [the source notice](data/LICENSE.txt). The dashboard uses [Inter](docs/Inter-LICENSE.txt).
