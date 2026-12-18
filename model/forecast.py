"""Fourteen-day direct forecasts, calibration and walk-forward evaluation."""

import os

for key in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[key] = "1"
import json
from hashlib import sha256
import numpy as np
import pandas as pd
from pandas.tseries.holiday import (
    AbstractHolidayCalendar,
    Holiday,
    nearest_workday,
    USMemorialDay,
    USLaborDay,
    USThanksgivingDay,
)
from sklearn.ensemble import HistGradientBoostingRegressor
from threadpoolctl import threadpool_limits
from .source import ROOT, INPUT, ROUTES, load

H, CAL, TEST, LEVEL = 14, 26, 26, 0.90


class Calendar(AbstractHolidayCalendar):
    rules = [
        Holiday("New Year", month=1, day=1, observance=nearest_workday),
        USMemorialDay,
        Holiday("Independence", month=7, day=4, observance=nearest_workday),
        USLaborDay,
        USThanksgivingDay,
        Holiday("Christmas", month=12, day=25, observance=nearest_workday),
    ]


def features(panel):
    """Every ride-based input uses only observations at least 14 days old."""
    dates = pd.date_range(panel.index.min(), panel.index.max() + pd.Timedelta(days=H))
    holidays = Calendar().holidays(dates.min(), dates.max() + pd.Timedelta(days=7))
    parts = []
    for code in ROUTES:
        y = panel[code].reindex(dates)
        x = pd.DataFrame(index=dates)
        x["route"] = int(code)
        x["weekday"] = dates.dayofweek
        x["month"] = dates.month
        x["month_day"] = dates.day
        x["week"] = dates.isocalendar().week.astype(int)
        x["holiday"] = dates.isin(holidays).astype(int)
        for k in [-1, 1, 2]:
            x[f"holiday_offset_{k}"] = (
                (dates - pd.Timedelta(days=k)).isin(holidays).astype(int)
            )
        x["winter_break"] = ((dates.month == 12) & (dates.day >= 21)) | (
            (dates.month == 1) & (dates.day <= 5)
        )
        x["late_november"] = (dates.month == 11) & (dates.day >= 21) & (dates.day <= 30)
        x["summer"] = (
            (dates.month == 7)
            | ((dates.month == 8) & (dates.day < 20))
            | ((dates.month == 6) & (dates.day >= 15))
        )
        same = pd.concat([y.shift(H + 7 * j) for j in range(4)], axis=1)
        level = same.median(axis=1).clip(lower=1)
        for lag in (14, 21, 28, 35):
            x[f"l{lag}"] = y.shift(lag)
        x["median"] = level
        x["mean"] = same.mean(axis=1)
        x["fresh_vs_typical"] = x.l14 / level
        x["last_week_mean"] = y.shift(H).rolling(7).mean()
        x["recent_mean"] = y.shift(H).rolling(28).mean()
        x["momentum"] = x.last_week_mean / x.recent_mean.clip(lower=1)
        x["day_ratio"] = level / x.recent_mean.clip(lower=1)
        x["year_day"] = y.shift(364)
        x["year_pattern"] = x.year_day / y.shift(364 + H).rolling(28).median().clip(
            lower=1
        )
        x["year_day_holiday"] = (
            (dates - pd.Timedelta(days=364)).isin(holidays).astype(int)
        )
        x["actual"] = y
        parts.append(x.iloc[35:])
    return pd.concat(parts).sort_index(kind="stable").rename_axis("date")


def predict_block(frame, origin):
    """Refit on a growing window and correct the typical same-weekday count."""
    train = frame.loc[:origin]
    test = frame.loc[origin + pd.Timedelta(days=1) : origin + pd.Timedelta(days=H)]
    cols = frame.columns.drop("actual")
    model = HistGradientBoostingRegressor(
        max_iter=125,
        learning_rate=0.07,
        max_leaf_nodes=15,
        min_samples_leaf=32,
        l2_regularization=2.0,
        early_stopping=False,
        categorical_features=["route", "weekday"],
        random_state=42,
    )
    target = np.log((train.actual + 1) / (train["median"] + 1))
    model.fit(train[cols], target)
    forecast = np.maximum(
        0, np.exp(model.predict(test[cols])) * (test["median"] + 1) - 1
    )
    out = test[["route", "actual", "l14", "mean"]].copy()
    out["forecast"] = np.rint(forecast).astype(int)
    out["origin"] = origin
    return out.rename(columns={"l14": "seasonal", "mean": "average"}).reset_index()


def relative_q(rows):
    rel = (rows.actual - rows.forecast).abs() / rows.forecast.clip(lower=1)
    return float(rel.quantile(LEVEL, interpolation="higher"))


def add_range(rows, q):
    return rows.assign(
        low=np.floor(rows.forecast * (1 - q)).clip(lower=0).astype(int),
        high=np.ceil(rows.forecast * (1 + q)).astype(int),
    )


def score(rows):
    y = rows.actual
    err = rows.forecast - y

    def wape(col):
        return round(float((rows[col] - y).abs().sum() / y.sum() * 100), 3)

    return dict(
        n=len(y),
        mae=round(float(err.abs().mean()), 2),
        rmse=round(float(np.sqrt(np.mean(err**2))), 2),
        bias=round(float(err.mean()), 2),
        wape=wape("forecast"),
        baseline=wape("seasonal"),
        average=wape("average"),
        coverage=round(100 * float(y.between(rows.low, rows.high).mean()), 2),
    )


def bundle(panel, cal, test, future):
    def totals(rows):
        return rows.groupby(["date", "origin"], as_index=False).sum(
            numeric_only=True, min_count=1
        )

    out = dict(
        end=panel.index[-1].date().isoformat(),
        start=panel.index[0].date().isoformat(),
        sourceRows=panel.size,
        testStart=test.date.min().date().isoformat(),
        calibrationStart=cal.date.min().date().isoformat(),
        horizon=H,
        folds=TEST,
        level=LEVEL,
        pooled=score(test),
        routes={},
    )
    origins = test.origin.drop_duplicates().tolist() + [future.origin.iloc[0]]
    out["origins"] = [d.date().isoformat() for d in origins]
    all_rows = pd.concat([test, future])
    for code, name in {"all": "All 8 routes", **ROUTES}.items():
        if code == "all":
            # Forecast errors across routes may cancel, so calibrate totals separately.
            rows = add_range(totals(all_rows), relative_q(totals(cal)))
            history = panel.sum(axis=1)
        else:
            rows = all_rows[all_rows.route == int(code)]
            history = panel[code]
        first = origins[0] - pd.Timedelta(days=27)
        out["routes"][code] = dict(
            name=name,
            metrics=score(rows.dropna(subset=["actual"])),
            history=history.loc[first:].to_list(),
            forecast=rows.forecast.to_list(),
            low=rows.low.to_list(),
            high=rows.high.to_list(),
        )
    return out


def run():
    panel = load()
    frame = features(panel)
    end = panel.index.max()
    blocks = []
    for i in range(CAL + TEST, -1, -1):
        origin = end - pd.Timedelta(days=i * H)
        blocks.append(predict_block(frame, origin))
        if i % 10 == 0:
            print("Fitted through", origin.date(), flush=True)
    cal = pd.concat(blocks[:CAL], ignore_index=True)
    quantiles = {k: relative_q(r) for k, r in cal.groupby("route")}

    def intervals(rows):
        return add_range(rows, rows.route.map(quantiles))

    test = intervals(pd.concat(blocks[CAL:-1], ignore_index=True))
    future = intervals(blocks[-1])
    data = bundle(panel, cal, test, future)
    print(json.dumps(data["pooled"], indent=2))
    data["sha256"] = sha256(INPUT.read_bytes()).hexdigest()
    (ROOT / "docs/forecast.json").write_text(
        json.dumps(data, separators=(",", ":"), allow_nan=False) + "\n"
    )
    for part, label in [(test, "backtest"), (future, "forecast")]:
        table = part[
            [
                "origin",
                "date",
                "route",
                "forecast",
                "low",
                "high",
                "seasonal",
                "average",
                "actual",
            ]
        ]
        table.to_csv(ROOT / f"data/{label}.csv", index=False, float_format="%.2f")


if __name__ == "__main__":
    with threadpool_limits(limits=1):
        run()
