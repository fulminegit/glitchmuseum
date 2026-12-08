"""Run GlitchSpec checks with the canonical GlitchMuseum Node evaluator."""

from __future__ import annotations

from importlib import metadata as _metadata
import json
from pathlib import Path
import shutil
import subprocess
from typing import Any

try:
    __version__ = _metadata.version("glitchmuseum")
except _metadata.PackageNotFoundError:
    __version__ = "0.4.0rc4"


class GlitchMuseum:
    """Point to an installed or locally built GlitchMuseum CLI index.js."""

    def __init__(self, cli: str | Path, *, timeout: float = 10):
        self._cli = Path(cli).resolve(strict=True)
        if not self._cli.is_file() or self._cli.suffix != ".js":
            raise ValueError("Choose the trusted GlitchMuseum CLI JavaScript entry point.")
        self._node = shutil.which("node")
        if not self._node:
            raise RuntimeError("Node.js is required to run the GlitchMuseum evaluator.")
        self._timeout = timeout

    def _exchange(self, operation: str, **fields: Any) -> dict[str, Any]:
        request = json.dumps(
            {"operation": operation, **fields}, ensure_ascii=False, allow_nan=False
        ).encode("utf-8")
        if len(request) > 4 * 1024 * 1024:
            raise ValueError("Bridge request exceeds 4 MiB.")
        process = subprocess.run(
            [self._node, str(self._cli), "bridge"],
            input=request,
            capture_output=True,
            timeout=self._timeout,
            check=False,
        )
        if process.returncode:
            raise ValueError("The GlitchMuseum evaluator rejected the request.")
        return json.loads(process.stdout)

    def validate(self, bundle: dict[str, Any]) -> dict[str, Any]:
        return self._exchange("validate", bundle=bundle)

    def verify(self, bundle: dict[str, Any], fixture: dict[str, Any]) -> dict[str, Any]:
        return self._exchange("verify", bundle=bundle, fixture=fixture)

    def compare(
        self, before: dict[str, Any], after: dict[str, Any], *, bundle: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        fields: dict[str, Any] = {"before": before, "after": after}
        if bundle is not None:
            fields["bundle"] = bundle
        return self._exchange("compare", **fields)

    def compare_detailed(
        self, before: dict[str, Any], after: dict[str, Any], *, bundle: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        fields: dict[str, Any] = {"before": before, "after": after}
        if bundle is not None:
            fields["bundle"] = bundle
        return self._exchange("compare_detailed", **fields)

    def analyze_anomalies(self, fixture: dict[str, Any]) -> dict[str, Any]:
        return self._exchange("analyze_anomalies", fixture=fixture)

    def analyze_safety(self, fixture: dict[str, Any]) -> dict[str, Any]:
        return self._exchange("analyze_safety", fixture=fixture)

    def synthesize(
        self,
        failing: dict[str, Any],
        *,
        corrected: dict[str, Any] | None = None,
        corrected_provenance: dict[str, Any] | None = None,
        exhibit_id: str | None = None,
    ) -> dict[str, Any]:
        fields: dict[str, Any] = {"failing": failing}
        if corrected is not None:
            fields["corrected"] = corrected
        if corrected_provenance is not None:
            fields["correctedProvenance"] = corrected_provenance
        if exhibit_id is not None:
            fields["exhibitId"] = exhibit_id
        return self._exchange("synthesize", **fields)

    def import_universal(
        self, text: str, exhibit_id: str, *, fmt: str = "auto"
    ) -> dict[str, Any]:
        return self._exchange(
            "import_universal", text=text, exhibitId=exhibit_id, format=fmt
        )

    def guard_check(
        self, contracts: list[dict[str, Any]], fixture: dict[str, Any]
    ) -> dict[str, Any]:
        return self._exchange("guard_check", contracts=contracts, fixture=fixture)

    def guard_verify_baseline(
        self, trusted: list[dict[str, Any]], proposed: list[dict[str, Any]]
    ) -> dict[str, Any]:
        return self._exchange(
            "guard_verify_baseline", trusted=trusted, proposed=proposed
        )

    def independent_benchmark(self) -> dict[str, Any]:
        return self._exchange("independent_benchmark")

    def eval_corpus(self) -> dict[str, Any]:
        return self._exchange("eval_corpus")

    def contract_quality(self, bundle: dict[str, Any]) -> dict[str, Any]:
        return self._exchange("contract_quality", bundle=bundle)
