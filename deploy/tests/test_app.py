"""API contract + quality gate. Run: pytest -q (needs artifacts/model)."""
import io
import json
import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "app"))

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402

client = TestClient(main.app)
CARD = json.loads((ROOT / "artifacts" / "model" / "model_card.json").read_text())


def _jpeg(arr):
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format="JPEG")
    return buf.getvalue()


def test_health():
    assert client.get("/api/health").json()["status"] == "ok"


def test_page_and_assets():
    """The built-in page and every file it loads must be served (they ship inside the Docker image)."""
    page = client.get("/")
    assert page.status_code == 200 and "Pilah Sampah AI" in page.text
    for path in ("style.css", "app.js", "icon.svg", "fonts/lexend-latin.woff2", "samples/glass.jpg"):
        assert client.get(f"/static/{path}").status_code == 200, path


def test_predict_contract():
    img = np.random.default_rng(0).integers(0, 255, (300, 400, 3), dtype=np.uint8)
    r = client.post("/api/predict", files={"file": ("x.jpg", _jpeg(img), "image/jpeg")})
    assert r.status_code == 200
    j = r.json()
    assert j["label"] in main.wc.CLASSES
    assert abs(sum(j["probs"].values()) - 1) < 1e-2
    assert j["denoised"] is True  # random pixels are very noisy


def test_rejects_non_image():
    r = client.post("/api/predict", files={"file": ("x.txt", b"hello", "text/plain")})
    assert r.status_code == 415


def test_stats_and_metrics():
    assert client.get("/api/stats").json()["window"] >= 1
    assert "waste_requests_total" in client.get("/metrics").text


def test_quality_gate():
    """Block a release whose student drifts too far from the 7B teacher."""
    m = CARD["metrics"]
    assert m["test_agreement_with_teacher"] >= 0.90
    assert min(m["per_class_agreement"].values()) >= 0.75
    assert m["onnx_max_abs_diff"] < 1e-3
