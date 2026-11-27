"""Waste classifier web service: ONNX DINOv3 ViT-B/16 student + NumPy logistic-regression head."""
from __future__ import annotations

import io
import json
import os
import threading
import time
import uuid
from collections import Counter, deque
from pathlib import Path

import numpy as np
import onnxruntime as ort
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles

import waste_core as wc

HERE = Path(__file__).resolve().parent
MODEL_DIR = Path(os.environ.get("MODEL_DIR", HERE.parent / "artifacts" / "model"))
LOG_DIR = Path(os.environ.get("LOG_DIR", HERE.parent / "logs"))
LOW_CONF = float(os.environ.get("LOW_CONF_THRESHOLD", "0.60"))
SAVE_LOW_CONF = os.environ.get("SAVE_LOW_CONF", "0") == "1"
MAX_BYTES = 10 * 1024 * 1024
LOG_DIR.mkdir(parents=True, exist_ok=True)

opts = ort.SessionOptions()
opts.intra_op_num_threads = int(os.environ.get("ORT_THREADS", "0"))
SESSION = ort.InferenceSession(str(MODEL_DIR / "backbone.onnx"), opts, providers=["CPUExecutionProvider"])
HEAD = wc.LinearHead(MODEL_DIR / "head.npz")
CARD = json.loads((MODEL_DIR / "model_card.json").read_text())
REF = CARD.get("reference_stats", {})

# rolling window for live monitoring
_lock = threading.Lock()
_recent: deque = deque(maxlen=500)
_total = Counter()

app = FastAPI(title="Pilah Sampah AI", version=CARD.get("version", "dev"))


def _log(rec: dict) -> None:
    with _lock:
        _recent.append(rec)
        _total["requests"] += 1
        _total[rec["label"]] += 1
        with open(LOG_DIR / "predictions.jsonl", "a") as f:
            f.write(json.dumps(rec) + "\n")


@app.post("/api/predict")
async def predict(file: UploadFile = File(...)):
    raw = await file.read()
    if not raw:
        raise HTTPException(400, "File kosong.")
    if len(raw) > MAX_BYTES:
        raise HTTPException(413, "Ukuran maksimal 10 MB.")
    try:
        img = wc.load_rgb(io.BytesIO(raw))
    except Exception:
        raise HTTPException(415, "File bukan gambar yang bisa dibaca (pakai JPG, PNG, atau WEBP).")

    t0 = time.perf_counter()
    img_clean, sigma, denoised = wc.clean(img)
    feats = SESSION.run(None, {"pixel_values": wc.to_tensor(img_clean)})[0]
    probs = HEAD.predict_proba(feats)[0]
    latency = (time.perf_counter() - t0) * 1000

    order = np.argsort(-probs)
    k = int(order[0])
    conf = float(probs[k])
    rec = {
        "id": uuid.uuid4().hex[:12],
        "ts": time.time(),
        "label": wc.CLASSES[k],
        "confidence": round(conf, 4),
        "margin": round(float(probs[k] - probs[order[1]]), 4),
        "noise_sigma": round(sigma, 3),
        "denoised": denoised,
        "latency_ms": round(latency, 1),
        "model_version": CARD.get("version"),
    }
    rec["low_confidence"] = conf < LOW_CONF
    if rec["low_confidence"] and SAVE_LOW_CONF:
        qdir = LOG_DIR / "review_queue"
        qdir.mkdir(exist_ok=True)
        img.save(qdir / f"{rec['id']}_{rec['label']}.jpg", quality=92)
    _log(rec)
    return {**rec, "probs": {wc.CLASSES[i]: round(float(probs[i]), 4) for i in order},
            "size": list(img.size)}


@app.get("/api/health")
def health():
    return {"status": "ok", "model_version": CARD.get("version")}


@app.get("/api/model")
def model_info():
    keys = ("name", "version", "classes", "teacher", "student", "metrics", "preprocessing", "training_data")
    return {k: CARD[k] for k in keys if k in CARD}


@app.get("/api/stats")
def stats():
    """Live monitoring over the last 500 requests, compared with training-time reference stats."""
    with _lock:
        rows = list(_recent)
        total = dict(_total)
    if not rows:
        return {"window": 0, "total_requests": total.get("requests", 0)}
    conf = np.array([r["confidence"] for r in rows])
    sig = np.array([r["noise_sigma"] for r in rows])
    lat = np.array([r["latency_ms"] for r in rows])
    dist = Counter(r["label"] for r in rows)
    prior = dict(zip(wc.CLASSES, REF.get("class_prior_train", [1 / 8] * 8)))
    pred_share = {c: dist.get(c, 0) / len(rows) for c in wc.CLASSES}
    # population stability index between training class prior and live predictions
    eps = 1e-4
    psi = float(sum((pred_share[c] - prior[c]) * np.log((pred_share[c] + eps) / (prior[c] + eps)) for c in wc.CLASSES))
    return {
        "window": len(rows),
        "total_requests": total.get("requests", 0),
        "confidence_mean": round(float(conf.mean()), 4),
        "low_confidence_rate": round(float((conf < LOW_CONF).mean()), 4),
        "noise_sigma_p50": round(float(np.median(sig)), 3),
        "noise_sigma_train_p50": REF.get("noise_sigma_train_p50"),
        "latency_ms_p50": round(float(np.median(lat)), 1),
        "latency_ms_p95": round(float(np.quantile(lat, 0.95)), 1),
        "prediction_share": {c: round(v, 4) for c, v in pred_share.items()},
        "class_psi": round(psi, 4),
        "drift_alert": psi > 0.25 or float((conf < LOW_CONF).mean()) > 0.30,
    }


@app.get("/metrics", response_class=PlainTextResponse)
def metrics():
    """Prometheus text format."""
    s = stats()
    lines = [f'waste_requests_total {s.get("total_requests", 0)}']
    for key in ("confidence_mean", "low_confidence_rate", "latency_ms_p50", "latency_ms_p95", "class_psi"):
        if key in s:
            lines.append(f"waste_{key} {s[key]}")
    for c, v in s.get("prediction_share", {}).items():
        lines.append(f'waste_prediction_share{{label="{c}"}} {v}')
    return "\n".join(lines) + "\n"


app.mount("/static", StaticFiles(directory=HERE / "static"), name="static")


@app.get("/")
def index():
    return FileResponse(HERE / "static" / "index.html")
