"""Regression and time-boundary checks for the published forecast."""

import json
import hashlib
import unittest
import pandas as pd
import numpy as np
from model.source import (
    ROOT,
    INPUT,
    ROUTES,
    load,
    validate,
    services,
    simulate,
    SERVICES,
    SNAPSHOT,
)
from model.forecast import H, TEST, features, predict_block, score


class ForecastChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.panel = load()
        cls.web = json.loads((ROOT / "docs/forecast.json").read_text())
        cls.audit = pd.read_csv(
            ROOT / "data/backtest.csv", parse_dates=["origin", "date"]
        )
        cls.next = pd.read_csv(
            ROOT / "data/forecast.csv", parse_dates=["origin", "date"]
        )

        for part in (cls.audit, cls.next):
            if not part.target_kind.eq("simulated").all():
                raise ValueError("Unmarked synthetic targets")
            part.rename(columns={"simulated_rides": "actual"}, inplace=True)

    def test_snapshot_integrity(self):
        self.assertEqual(
            hashlib.sha256(INPUT.read_bytes()).hexdigest(), self.web["sha256"]
        )
        self.assertEqual(self.panel.size, self.web["sourceRows"])

    def test_real_schedule_totals(self):
        s = services()
        self.assertEqual(len(s), 1015)
        self.assertEqual(s.serviceType.eq("UNKNOWN").sum(), 30)
        self.assertTrue(s.date.eq(SNAPSHOT).all())
        self.assertEqual(self.web["snapshot"], SNAPSHOT)
        self.assertEqual(
            self.web["servicesSHA256"],
            hashlib.sha256(SERVICES.read_bytes()).hexdigest(),
        )
        self.assertEqual(self.web["services"], len(s))
        self.assertEqual(
            [d["total"] for d in self.web["routes"]["VP"]["directions"]], [79, 77]
        )
        for k, sub in s.groupby("route"):
            r = self.web["routes"][k]
            self.assertEqual(r["departures"], len(sub))
            self.assertEqual(sum(r["types"].values()), len(sub))
            self.assertEqual(sum(x["total"] for x in r["directions"]), len(sub))
            for x in r["directions"]:
                self.assertEqual(sum(x["hourly"]), x["total"])

    def test_simulation_reproducible_and_linked_to_schedule(self):
        self.assertEqual(self.web["targetKind"], "simulated")
        pd.testing.assert_frame_equal(
            self.panel, simulate(services()), check_freq=False
        )
        reduced = services().query("route != 'VP'")
        self.assertTrue(simulate(reduced).VP.eq(0).all())

    def test_bad_inputs_fail_closed(self):
        p = self.panel.copy()
        p.iloc[-2, 2] = -1
        for df in [
            p,
            self.panel.drop(self.panel.index[22]),
            self.panel.drop(columns="VP"),
        ]:
            with self.assertRaises(ValueError):
                validate(df, self.panel.index[-1])

    def test_unknown_future_cannot_change_features(self):
        cutoff = self.panel.index[-H - 1]
        start = cutoff + pd.Timedelta(days=1)
        full = features(self.panel).loc[start : self.panel.index[-1]]
        truncated = features(self.panel.loc[:cutoff]).loc[start:]
        pd.testing.assert_frame_equal(
            full.drop(columns="actual"), truncated.drop(columns="actual")
        )
        self.assertTrue(truncated.actual.isna().all())

    def test_final_model_reproduces_export(self):
        block = predict_block(features(self.panel), self.panel.index[-1])
        np.testing.assert_array_equal(block.forecast, self.next.forecast)

    def test_chronology(self):
        self.assertEqual(len(self.audit), TEST * H * len(ROUTES))
        self.assertEqual(self.audit.origin.nunique(), TEST)
        self.assertEqual(self.audit.date.max(), self.panel.index[-1])
        self.assertTrue(self.next.actual.isna().all())
        self.assertEqual(self.next.origin.min(), self.audit.date.max())
        for df in [self.audit, self.next]:
            self.assertTrue((df.date - df.origin).dt.days.between(1, H).all())
            self.assertFalse(df.duplicated(["route", "date"]).any())
            self.assertTrue(df.groupby(["origin", "route"]).size().eq(H).all())
            self.assertTrue(df.forecast.between(df.low, df.high).all())
            self.assertTrue(df.low.ge(0).all())

    def test_scores_and_baselines(self):
        self.assertEqual(score(self.audit), self.web["pooled"])
        for k in ROUTES:
            sub = self.audit[self.audit.route == k]
            y = self.panel[k]
            np.testing.assert_array_equal(sub.actual, y.loc[sub.date])
            np.testing.assert_array_equal(sub.seasonal, y.shift(14).loc[sub.date])
            avg = sum(y.shift(n) for n in [14, 21, 28, 35]) / 4
            np.testing.assert_array_equal(sub.average, avg.loc[sub.date])

    def test_browser_matches_raw_predictions(self):
        for name, route in self.web["routes"].items():
            audit = pd.concat([self.audit, self.next], ignore_index=True)
            selected = (
                audit.groupby("date").forecast.sum()
                if name == "all"
                else audit.loc[audit.route == name, "forecast"]
            )
            np.testing.assert_array_equal(route["forecast"], selected)
            target = self.panel.sum(axis=1) if name == "all" else self.panel[name]
            np.testing.assert_array_equal(route["history"], target.tail(28 + TEST * H))


if __name__ == "__main__":
    unittest.main()
