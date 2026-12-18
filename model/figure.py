"""Regenerate the forecast comparison used in the repository overview."""

import matplotlib

matplotlib.use("Agg")
from matplotlib import pyplot as plt
from matplotlib.ticker import FuncFormatter
from .source import ROOT
import pandas as pd


def draw():
    table = pd.read_csv(ROOT / "data/backtest.csv", parse_dates=["date", "origin"])
    line = table[table.route == "VP"].rename(columns={"simulated_rides": "actual"})
    worst = line.loc[(line.forecast - line.actual).abs().idxmax()]
    focus = line[line.origin == worst.origin]
    usual = line[line.origin == line.origin.max()]
    navy, blue, muted = "#152b4a", "#2358e7", "#435c82"
    fig, panels = plt.subplots(
        1, 2, figsize=(12, 4.7), sharey=True, facecolor="#f5f8ff"
    )
    fig.subplots_adjust(left=0.075, right=0.975, bottom=0.18, top=0.72, wspace=0.11)
    fig.text(
        0.04,
        0.89,
        "Rideline   /   Visakhapatnam ↔ Parvathipuram",
        size=19,
        weight=700,
        color=navy,
    )
    fig.text(
        0.04,
        0.81,
        "14-day forecasts compared with simulated daily boardings · Both directions",
        size=12,
        color=muted,
    )
    for ax, rows in zip(panels, [usual, focus]):
        ax.set_facecolor("#f5f8ff")
        ax.spines[:].set_visible(False)
        x = range(len(rows))
        ax.fill_between(
            x, rows.low, rows.high, alpha=0.72, color="#c0d4ff", label="90% range"
        )
        ax.plot(
            x,
            rows.forecast,
            marker="o",
            ms=3,
            ls="--",
            lw=2,
            color=blue,
            label="Forecast",
        )
        ax.plot(x, rows.actual, lw=2.2, color=navy, label="Simulated rides")
        ax.set_xticks([0, 4, 9, 13], rows.date.dt.strftime("%b %d").iloc[[0, 4, 9, 13]])
        ax.yaxis.set_major_formatter(FuncFormatter(lambda t, pos: f"{t/1000:g}k"))
        ax.grid(axis="y", ls=":", color="#aec2e1")
        ax.tick_params(length=0, pad=7, labelcolor=muted)
        ax.set_ylim(0, max(usual.high.max(), focus.high.max()) * 1.12)
        ax.set_xlim(0, 13)
        ax.set_title(
            "Issued " + rows.origin.iloc[0].strftime("%d %b %Y"),
            loc="left",
            weight=600,
            color=navy,
            size=11,
        )
    offset = int((worst.date - focus.date.iloc[0]).days)
    panels[1].scatter(offset, worst.actual, s=58, c="#e75f26", zorder=5)
    panels[1].annotate(
        f"{int(worst.actual):,} simulated rides",
        xy=(offset, worst.actual),
        xytext=(1.1, 1400),
        color="#903a18",
        weight=600,
        arrowprops={"arrowstyle": "-", "color": "#ee8f54"},
    )
    fig.legend(
        *panels[0].get_legend_handles_labels(),
        loc="lower center",
        ncol=3,
        frameon=False,
        labelcolor=navy,
        bbox_to_anchor=(0.5, 0),
    )
    fig.savefig(ROOT / "comparison.png", dpi=120)
    plt.close(fig)


if __name__ == "__main__":
    draw()
