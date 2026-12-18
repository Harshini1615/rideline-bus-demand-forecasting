"""Extract one real APSRTC timetable snapshot and generate labelled scenario data."""

import argparse
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / "data/simulated_rides.csv"
SERVICES = ROOT / "data/apsrtc_services.csv"
REVISION = "390f20e6859bcd98686d6521b561b14c777c87b9"
URL = f"https://raw.githubusercontent.com/reclaimchennai/apsrtc/{REVISION}/data/service_days.csv.gz"
DIGEST = "76c9bd813ab75384632c86e0fa5936b93309fc77e28e92ccc79cd6363e4e9698"
SNAPSHOT = "2026-11-09"
START, END = "2023-01-01", "2026-12-17"
SEED = 1615
# These are project keys, not APSRTC route numbers. Pool both directions.
PAIRS = {
    "VP": ("Visakhapatnam", "Parvathipuram"),
    "VV": ("Visakhapatnam", "Vizianagaram"),
    "VS": ("Visakhapatnam", "Srikakulam"),
    "VN": ("Visakhapatnam", "Narsipatnam"),
    "VA": ("Visakhapatnam", "Anakapalli"),
    "PV": ("Parvathipuram", "Vizianagaram"),
    "PP": ("Parvathipuram", "Palakonda"),
    "PS": ("Parvathipuram", "Salur"),
}
ROUTES = {key: " ↔ ".join(pair) for key, pair in PAIRS.items()}
# Assumed boardings per listed departure on a neutral day. No load data in source.
LOAD = {
    "UNKNOWN": 32,
    "EXPRESS": 33,
    "METRO EXPRESS": 35,
    "PALLEVELUGU": 36,
    "ULTRA DELUXE": 30,
    "SUPER LUXURY": 28,
    "ULTRA PALLEVELUGU": 34,
}


def extract(raw):
    if sha256(raw).hexdigest() != DIGEST:
        raise ValueError("The source differs from the pinned APSRTC snapshot")
    cols = [
        "date",
        "serviceDocId",
        "origin",
        "destination",
        "serviceType",
        "sched_start",
        "sched_end",
        "n_stops",
    ]
    df = pd.read_csv(BytesIO(raw), compression="gzip", usecols=cols, dtype=str)
    df = df.loc[df.date.eq(SNAPSHOT), cols].copy()
    df["serviceType"] = df.serviceType.fillna("UNKNOWN")
    pairs = {frozenset(x.upper() for x in pair): k for k, pair in PAIRS.items()}

    def city(s):
        return "SRIKAKULAM" if s == "SRIKAKULAM1" else s

    df.insert(
        0,
        "route",
        [
            pairs.get(frozenset((city(a), city(b))))
            for a, b in zip(df.origin, df.destination)
        ],
    )
    return (
        df.dropna(subset=["route"])
        .sort_values(["route", "origin", "sched_start", "serviceDocId"])
        .reset_index(drop=True)
    )


def services():
    s = pd.read_csv(SERVICES, dtype=str)
    if (
        s.isna().any().any()
        or s.serviceDocId.duplicated().any()
        or set(s.route) != set(ROUTES)
        or not s.date.eq(SNAPSHOT).all()
        or not s.serviceType.isin(LOAD).all()
    ):
        raise ValueError("Invalid service snapshot")
    for k, (a, b) in PAIRS.items():
        rows = s.loc[s.route.eq(k), ["origin", "destination"]].replace(
            "SRIKAKULAM1", "SRIKAKULAM"
        )
        if set(map(tuple, rows.values)) != {
            (a.upper(), b.upper()),
            (b.upper(), a.upper()),
        }:
            raise ValueError(f"Wrong endpoints for {k}")
    return s


def simulate(s, seed=SEED):
    """Synthetic daily targets. The schedule fixes scale only, never historical dates."""
    rng = np.random.default_rng(seed)
    dates = pd.date_range(START, END, name="date")
    n = len(dates)
    md = dates.month * 100 + dates.day
    # Scenario windows are assumptions, not a record of actual events.
    travel = np.select(
        [(md >= 111) & (md <= 117), (md >= 425) & (md <= 610), md >= 1223],
        [1.38, 1.10, 1.19],
        default=1.0,
    )
    # The same shock can affect all corridors, with occasional large disruptions.
    shock = np.where(rng.random(n) < 0.016, rng.uniform(0.56, 0.85, n), 1.0)
    shared = rng.lognormal(0, 0.036, n) * shock
    df = pd.DataFrame(index=dates)
    for code in ROUTES:
        base = s.loc[s.route == code, "serviceType"].map(LOAD).sum()
        weekly = np.array([1.04, 0.95, 0.94, 0.97, 1.12, 1.07, 1.15])
        if code in ("VA", "VV", "PV"):
            weekly = np.array([1.13, 1.06, 1.04, 1.03, 1.09, 0.92, 0.81])
        drift = 1 + np.arange(n) / 365 * rng.uniform(0.012, 0.046)
        local = np.zeros(n)
        for i in range(1, n):
            local[i] = 0.90 * local[i - 1] + rng.normal(0, 0.025)
        noise = rng.lognormal(0, 0.06, n)
        expected = (
            base
            * weekly[dates.dayofweek]
            * travel
            * drift
            * shared
            * np.exp(local)
            * noise
        )
        df[code] = rng.poisson(expected)
    return validate(df, END)


def validate(panel, end):
    if list(panel.columns) != list(ROUTES) or not panel.index.equals(
        pd.date_range(START, end)
    ):
        raise ValueError("Unexpected route or missing dates")
    if (
        panel.isna().any().any()
        or (panel < 0).any().any()
        or (panel % 1 != 0).any().any()
    ):
        raise ValueError("Missing, negative or fractional boarding count")
    return panel.astype("int64")


def load():
    df = pd.read_csv(INPUT, index_col="date", parse_dates=["date"])
    if not df.pop("target_kind").eq("simulated").all():
        raise ValueError("Unknown target provenance")
    return validate(df, END)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    src = parser.add_mutually_exclusive_group()
    src.add_argument(
        "--refresh",
        action="store_true",
        help="Re-extract from the pinned upstream archive",
    )
    src.add_argument("--archive", type=Path, help="Local copy of service_days.csv.gz")
    args = parser.parse_args()
    if args.refresh or args.archive:
        raw = (
            args.archive.read_bytes()
            if args.archive
            else urlopen(URL, timeout=120).read()
        )
        extract(raw).to_csv(SERVICES, index=False)
    schedule = services()
    panel = simulate(schedule)
    panel.assign(target_kind="simulated").to_csv(INPUT)
    print(f"{len(schedule):,} scheduled records, {panel.size:,} simulated route-days.")
    print(schedule.groupby("route").size())
