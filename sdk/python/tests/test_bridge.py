import json
import os
from pathlib import Path
import unittest

import glitchmuseum
from glitchmuseum import GlitchMuseum


class TestSharedEvaluator(unittest.TestCase):
    def test_validate_verify_compare(self):
        root = Path(__file__).resolve().parents[3]
        engine = GlitchMuseum(os.environ.get("GLITCHMUSEUM_TEST_CLI") or root / "packages" / "cli" / "dist" / "index.js")
        fixture_root = root / "exhibits" / "GM-001"
        def data(name):
            return json.loads((fixture_root / (name + ".json")).read_text(encoding="utf-8"))
        before, after = data("failing"), data("corrected")
        bundle = {"exhibit": data("exhibit"), "failing": before, "corrected": after}
        self.assertTrue(engine.validate(bundle)["valid"])
        self.assertEqual(engine.verify(bundle, before)["status"], "fail")
        self.assertEqual(engine.verify(bundle, after)["status"], "pass")
        self.assertEqual(engine.compare(before, after, bundle=bundle)["assessment"]["after"], "pass")
        detailed = engine.compare_detailed(before, after, bundle=bundle)
        self.assertEqual(detailed["direction"], "improved")
        anomalies = engine.analyze_anomalies(before)
        self.assertEqual(anomalies["status"], "anomalies-detected")
        safety = engine.analyze_safety(after)
        self.assertEqual(safety["status"], "clear")
        synth = engine.synthesize(
            before,
            corrected=after,
            corrected_provenance={
                "source": "documented-observed-run",
                "reference": "python-sdk-test",
            },
        )
        self.assertTrue(synth["verification"]["proofValid"])
        self.assertEqual(
            synth["verification"]["correctionProvenance"], "documented-observed-run"
        )
        imported = engine.import_universal(
            json.dumps({"steps": [{"tool": "pytest", "status": "ok"}]}),
            "GM-900300",
        )
        self.assertEqual(imported["provenance"]["sourceFormat"], "evalview-trace")
        guard = engine.guard_check([bundle], after)
        self.assertEqual(guard["status"], "pass")
        diff = engine.guard_verify_baseline(
            [{"exhibitId": "GM-001", "revision": 1, "fingerprint": bundle["exhibit"]["fingerprint"]}],
            [],
        )
        self.assertEqual(diff["status"], "baseline-weakened")
        bench = engine.independent_benchmark()
        self.assertEqual(bench["totalCases"], 26)
        self.assertTrue(glitchmuseum.__version__.startswith("0.4.0"))
        corpus = engine.eval_corpus()
        self.assertEqual(corpus["totalCases"], 116)
        quality = engine.contract_quality(bundle)
        self.assertEqual(quality["status"], "strong")
        self.assertTrue(quality["discriminating"])
        with self.assertRaises(ValueError):
            engine.verify(bundle, {})
