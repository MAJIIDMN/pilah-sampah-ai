"""Distill the 7B teacher into a deployable student: DINOv3 ViT-B/16 (frozen) + logistic regression.

Teacher knowledge = the preliminary pseudo-labels and sample weights (01_teacher_pseudolabels.py).
The student uses the same recipe as the teacher (frozen DINOv3, [CLS || mean-patch], L2,
StandardScaler -> LogisticRegression C=1 with sample weights), only on an 86M backbone.

Outputs (artifacts/model/):
  backbone.onnx    image [N,3,224,224] -> feature [N,1536]
  head.npz         scaler + logistic regression weights (NumPy inference, no sklearn at serve time)
  model_card.json  metrics, data lineage, versions, file hashes
"""
import hashlib
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
import timm
import torch
import torch.nn.functional as F
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix
from sklearn.model_selection import StratifiedKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "app"))
import waste_core as wc  # noqa: E402

DATA = Path("/home/majiidkun/Majiid/Gelar rasa/Dataset/Dataset")
TEACHER = ROOT / "artifacts" / "teacher"
OUT = ROOT / "artifacts" / "model"
CACHE = ROOT / "artifacts" / "cache"
OUT.mkdir(parents=True, exist_ok=True)
CACHE.mkdir(parents=True, exist_ok=True)

BACKBONE = "vit_base_patch16_dinov3.lvd1689m"
SEED = 42
torch.set_num_threads(max(1, torch.get_num_threads()))


class Embedder(torch.nn.Module):
    def __init__(self, name):
        super().__init__()
        self.m = timm.create_model(name, pretrained=True, num_classes=0).eval()
        self.np = self.m.num_prefix_tokens

    def forward(self, x):
        t = self.m.forward_features(x)
        return F.normalize(torch.cat([t[:, 0], t[:, self.np:].mean(1)], dim=1), dim=1)


def embed(model, paths, tag, bs=16):
    cache = CACHE / f"{tag}.npz"
    if cache.exists():
        z = np.load(cache, allow_pickle=True)
        if list(z["paths"]) == [str(p) for p in paths]:
            return z["feats"], z["sigma"]
    feats, sigmas, t0 = [], [], time.time()
    for i in range(0, len(paths), bs):
        xs = []
        for p in paths[i:i + bs]:
            img, s, _ = wc.clean(wc.load_rgb(p))
            xs.append(wc.to_tensor(img))
            sigmas.append(s)
        with torch.inference_mode():
            feats.append(model(torch.from_numpy(np.concatenate(xs))).numpy())
        if (i // bs) % 10 == 0:
            print(f"  [{tag}] {i + len(xs)}/{len(paths)} ({time.time() - t0:.0f}s)", flush=True)
    feats, sigmas = np.concatenate(feats).astype(np.float32), np.array(sigmas, np.float32)
    np.savez_compressed(cache, paths=np.array([str(p) for p in paths], dtype=object), feats=feats, sigma=sigmas)
    return feats, sigmas


def make_head():
    return make_pipeline(StandardScaler(), LogisticRegression(C=1.0, max_iter=3000, random_state=SEED))


def sha256(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def main():
    pl = pd.read_csv(TEACHER / "pseudo_labels.csv")
    tt = pd.read_csv(TEACHER / "teacher_test.csv")
    def by_stem(split):
        return {q.stem: q for q in (DATA / split).iterdir()}
    tr_map, te_map = by_stem("train"), by_stem("test")
    tr_paths = [tr_map[Path(f).stem] for f in pl["file"]]
    te_paths = [te_map[Path(f).stem] for f in tt["file"]]
    y = pl["label"].map(wc.CLASSES.index).values
    w = pl["weight"].values
    y_teacher_test = tt["label"].map(wc.CLASSES.index).values

    print(f"Loading {BACKBONE} ...")
    model = Embedder(BACKBONE)
    X_tr, s_tr = embed(model, tr_paths, "student_train")
    X_te, s_te = embed(model, te_paths, "student_test")
    print(f"features train {X_tr.shape} test {X_te.shape}")

    # 5-fold OOF against pseudo-labels (same protocol as the preliminary notebook)
    oof = np.zeros((len(y), len(wc.CLASSES)))
    P_te = np.zeros((len(X_te), len(wc.CLASSES)))
    skf = StratifiedKFold(5, shuffle=True, random_state=SEED)
    for k, (a, b) in enumerate(skf.split(X_tr, y)):
        h = make_head().fit(X_tr[a], y[a], logisticregression__sample_weight=w[a])
        oof[b] = h.predict_proba(X_tr[b])
        P_te += h.predict_proba(X_te) / 5
        print(f"  fold {k}: OOF acc {accuracy_score(y[b], oof[b].argmax(1)):.4f}")
    oof_acc = accuracy_score(y, oof.argmax(1))
    oof_acc_core = accuracy_score(y[w >= 1], oof[w >= 1].argmax(1))

    head = make_head().fit(X_tr, y, logisticregression__sample_weight=w)
    P_full = head.predict_proba(X_te)
    agree_full = float((P_full.argmax(1) == y_teacher_test).mean())
    agree_cv = float((P_te.argmax(1) == y_teacher_test).mean())
    per_class = {c: float((P_full.argmax(1)[y_teacher_test == i] == i).mean())
                 for i, c in enumerate(wc.CLASSES) if (y_teacher_test == i).any()}
    cm = confusion_matrix(y_teacher_test, P_full.argmax(1), labels=range(len(wc.CLASSES)))
    print(f"OOF acc vs pseudo-labels: {oof_acc:.4f} (core w=1: {oof_acc_core:.4f})")
    print(f"test agreement with 7B teacher (submitted predictions): full head {agree_full:.4f} | 5-fold avg {agree_cv:.4f}")
    print("per-class agreement:", json.dumps(per_class, indent=1))

    sc, lr = head.named_steps["standardscaler"], head.named_steps["logisticregression"]
    np.savez(OUT / "head.npz", mean=sc.mean_.astype(np.float32), scale=sc.scale_.astype(np.float32),
             coef=lr.coef_.astype(np.float32), intercept=lr.intercept_.astype(np.float32),
             classes=np.array(wc.CLASSES))
    # NumPy head must reproduce sklearn exactly
    assert np.allclose(wc.LinearHead(OUT / "head.npz").predict_proba(X_te), P_full, atol=1e-4)

    # ONNX export of the frozen backbone + pooling
    onnx_path = OUT / "backbone.onnx"
    dummy = torch.from_numpy(wc.to_tensor(wc.load_rgb(te_paths[0])))
    torch.onnx.export(model, dummy, onnx_path, input_names=["pixel_values"], output_names=["features"],
                      dynamic_axes={"pixel_values": {0: "batch"}, "features": {0: "batch"}},
                      opset_version=17, dynamo=False)
    import onnxruntime as ort
    sess = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    with torch.inference_mode():
        ref = model(dummy).numpy()
    diff = float(np.abs(sess.run(None, {"pixel_values": dummy.numpy()})[0] - ref).max())
    print(f"ONNX vs torch max abs diff: {diff:.2e}")
    assert diff < 1e-3

    card = {
        "name": "waste-classifier-student",
        "version": time.strftime("%Y.%m.%d"),
        "task": "8-class waste image classification",
        "classes": wc.CLASSES,
        "teacher": {"backbone": "facebook/dinov3-vit7b16-pretrain-lvd1689m (6.7B params, frozen)",
                    "head": "StandardScaler + LogisticRegression", "role": "preliminary-round model, unchanged"},
        "student": {"backbone": f"timm/{BACKBONE} (86M params, frozen)",
                    "feature": "L2([CLS || mean patch]) 1536-d",
                    "head": "StandardScaler + LogisticRegression(C=1) + sample weights"},
        "training_data": {"n_images": int(len(y)), "labels": "teacher pseudo-labels (cluster review + kNN refine)",
                          "class_counts": pl["label"].value_counts().to_dict()},
        "metrics": {"oof_acc_vs_pseudo_labels": round(oof_acc, 4),
                    "oof_acc_core_samples": round(oof_acc_core, 4),
                    "test_agreement_with_teacher": round(agree_full, 4),
                    "test_agreement_with_teacher_5fold": round(agree_cv, 4),
                    "per_class_agreement": {k: round(v, 4) for k, v in per_class.items()},
                    "confusion_vs_teacher": cm.tolist(),
                    "onnx_max_abs_diff": diff},
        "preprocessing": {"denoise": f"NLM h={wc.DENOISE_H} if noise_sigma > {wc.NOISE_SIGMA_THRESHOLD}",
                          "resize": wc.IMG_SIZE, "normalize": "ImageNet mean/std"},
        "versions": {"torch": torch.__version__, "timm": timm.__version__,
                     "onnxruntime": ort.__version__, "sklearn": __import__("sklearn").__version__},
        "files": {"backbone.onnx": sha256(onnx_path), "head.npz": sha256(OUT / "head.npz")},
        "reference_stats": {"noise_sigma_train_p50": float(np.median(s_tr)),
                            "noise_sigma_train_p95": float(np.quantile(s_tr, 0.95)),
                            "confidence_test_p10": float(np.quantile(P_full.max(1), 0.10)),
                            "class_prior_train": (np.bincount(y, minlength=8) / len(y)).round(4).tolist()},
    }
    json.dump(card, open(OUT / "model_card.json", "w"), indent=2)
    print(f"saved -> {OUT}")


if __name__ == "__main__":
    main()
