"""Extract and validate daily ridership from the City of Chicago."""

from pathlib import Path
from urllib.parse import urlencode
import argparse
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / "data/rides.csv"
ROUTES = {
    "8": "Halsted",
    "9": "Ashland",
    "22": "Clark",
    "49": "Western",
    "66": "Chicago",
    "79": "79th",
    "147": "Outer DuSable Lake Shore Express",
    "151": "Sheridan",
}
START, END = "2021-01-01", "2026-09-30"


def source_url(end):
    codes = ",".join(repr(c) for c in ROUTES)
    end = pd.Timestamp(end).date().isoformat()
    query = {
        "$where": f"date >= '{START}' AND date <= '{end}' AND route IN ({codes})",
        "$limit": 50000,
        "$order": "date,route",
    }
    return "https://data.cityofchicago.org/resource/jyb9-n7fm.csv?" + urlencode(query)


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


def prepare(source, end=END):
    df = pd.read_csv(source, parse_dates=["date"], dtype={"route": str})
    if df.duplicated(["date", "route"]).any():
        raise ValueError("Duplicate route/date")
    return validate(
        df.pivot(index="date", columns="route", values="rides")[
            list(ROUTES)
        ].sort_index(),
        end,
    )


def load():
    df = pd.read_csv(INPUT, index_col="date", parse_dates=["date"])
    return validate(df, df.index.max())


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--end", default=END, help="Last complete date, YYYY-MM-DD")
    parser.add_argument(
        "--csv", help="Local raw extract, with the same route and date filters"
    )
    args = parser.parse_args()
    df = prepare(args.csv or source_url(args.end), args.end)
    df.to_csv(INPUT)
    print(f"{df.size:,} route-days through {df.index[-1].date()}")
