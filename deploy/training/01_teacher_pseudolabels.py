"""Reproduce the preliminary-round teacher (DINOv3 ViT-7B + logistic regression) locally.

Runs the code cells of the final notebook unchanged, with the precomputed 7B embeddings,
then exports what the student needs:
  artifacts/teacher/pseudo_labels.csv   train file, pseudo-label, sample weight
  artifacts/teacher/teacher_test.csv    teacher prediction + probabilities on test
and checks that the reproduced predictions match the submitted CSV.

Nothing in the preliminary project is modified: outputs go to deploy/artifacts/teacher.
"""
import json
import os
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

plt.show = lambda *a, **k: plt.close("all")

PRELIM = Path("/home/majiidkun/Majiid/Gelar rasa")
NOTEBOOK = PRELIM / "gelar-rasa-final.ipynb"
SUBMITTED = Path(__file__).resolve().parents[2] / "DSC2026_Submission_Kata Mama Gaboleh Sendiri_Muhammad Nur Majiid.csv"
OUT = Path(__file__).resolve().parents[1] / "artifacts" / "teacher"
OUT.mkdir(parents=True, exist_ok=True)

# cells that only draw montages / train the diagnostic torch MLP are skipped
SKIP = {36, 38, 39, 49}
LAST = 57

cells = json.load(open(NOTEBOOK))["cells"]
g = {"__name__": "__main__", "display": print}
for i, c in enumerate(cells[: LAST + 1]):
    if c["cell_type"] != "code" or i in SKIP:
        continue
    src = "".join(c["source"])
    src = "\n".join(l for l in src.splitlines() if not l.lstrip().startswith(("!", "%")))
    print(f"\n######## cell {i}", flush=True)
    exec(compile(src, f"cell{i}", "exec"), g)
    if i == 6:  # right after CFG is defined: point I/O at local paths, logreg head only
        CFG = g["CFG"]
        CFG.OUTPUT_DIR = str(OUT / "run")
        os.makedirs(CFG.OUTPUT_DIR, exist_ok=True)
        CFG.PRECOMPUTED_EMBED_DIRS = [str(PRELIM / "work")]
        CFG.HEAD_MODELS = ["logreg"]
        CFG.AUTO_INSTALL = False

import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

CFG = g["CFG"]
pseudo_df = g["pseudo_df"]
train_df, test_df = g["train_df"], g["test_df"]
P = g["P_test_final"]

orig_name = lambda r: os.path.basename(str(r)).replace("_dn", "").split("_", 1)[-1] if "_dn" in str(r) else os.path.basename(str(r))
pl = pd.DataFrame({
    "file": [orig_name(r) for r in pseudo_df["ref"]],
    "ref": [str(r) for r in pseudo_df["ref"]],
    "label": pseudo_df["pseudo_label"].values,
    "weight": pseudo_df["w"].values,
})
pl.to_csv(OUT / "pseudo_labels.csv", index=False)

tt = pd.DataFrame(P, columns=[f"p_{c}" for c in CFG.CLASSES])
tt.insert(0, "label", [CFG.CLASSES[k] for k in P.argmax(1)])
tt.insert(0, "ref", [str(r) for r in test_df["ref"]])
tt.insert(0, "file", [orig_name(r) for r in test_df["ref"]])
tt.to_csv(OUT / "teacher_test.csv", index=False)

sub = pd.read_csv(SUBMITTED, dtype=str)
mine = dict(zip(tt["file"].str.replace(".jpg", "", regex=False), tt["label"]))
match = np.mean([mine.get(i) == l for i, l in zip(sub["image_id"], sub["waste_category"])])
print(f"\npseudo-labels: {len(pl)} | per class:\n{pl['label'].value_counts()}")
print(f"teacher reproduction vs submitted CSV: {match:.4f} agreement over {len(sub)} test images")
json.dump({"n_pseudo": len(pl), "agreement_with_submission": float(match)},
          open(OUT / "teacher_summary.json", "w"), indent=2)
