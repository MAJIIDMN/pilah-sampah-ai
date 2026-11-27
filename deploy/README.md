---
title: Pilah Sampah AI
emoji: ♻️
colorFrom: green
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# Pilah Sampah AI

Web app klasifikasi 8 kategori sampah (cardboard, electronic, foodwaste, glass, metal, paper, plastic,
textile) untuk implementasi lanjutan Final Round DSC Gelar Rasa 2026.

Model preliminary (DINOv3 ViT-7B/16 + logistic regression) terlalu besar untuk dideploy (~27 GB, butuh
2× T4). Folder ini **tidak mengubah** model atau submission preliminary. Model itu dipakai sebagai
*teacher*: pseudo-label dan bobot sampelnya dipakai untuk melatih *student* DINOv3 ViT-B/16 (86 juta
parameter) dengan resep head yang sama, lalu student diekspor ke ONNX dan dilayani lewat FastAPI.

## Struktur

```
deploy/
├── training/
│   ├── 01_teacher_pseudolabels.py   jalankan ulang notebook final (embedding 7B .npz) -> pseudo-label
│   └── 02_train_student.py          ekstraksi fitur ViT-B, head, evaluasi, ekspor ONNX + model card
├── app/
│   ├── waste_core.py                preprocessing + head, dipakai training DAN serving
│   ├── main.py                      FastAPI: /api/predict, /api/model, /api/stats, /metrics
│   └── static/index.html            UI web
├── artifacts/model/                 backbone.onnx, head.npz, model_card.json
├── tests/test_app.py                kontrak API + quality gate
├── Dockerfile                       image serving (ONNX Runtime, tanpa PyTorch)
└── .github/workflows/ci-cd.yml      test -> gate -> build -> deploy ke HF Space
```

## Menjalankan lokal

```bash
cd deploy
uv venv .venv && uv pip install --python .venv/bin/python -r app/requirements.txt
cd app && ../.venv/bin/uvicorn main:app --port 7860
# buka http://localhost:7860
```

Atau dengan Docker:

```bash
docker build -t pilah-sampah-ai .
docker run -p 7860:7860 pilah-sampah-ai
```

## Deploy ke Hugging Face Spaces (gratis, CPU)

1. Buat akun di huggingface.co, lalu buat token *write* di Settings → Access Tokens.
2. Login: `hf auth login` (atau `huggingface-cli login`).
3. Buat Space bertipe **Docker** lalu unggah folder ini:

```bash
hf repo create pilah-sampah-ai --repo-type space --space_sdk docker
hf upload <username>/pilah-sampah-ai . . --repo-type space \
  --exclude ".venv/*" "training/*" "tests/*" "artifacts/cache/*" "artifacts/teacher/*" "logs/*"
```

Space akan build otomatis dari `Dockerfile` (header YAML di atas README ini adalah konfigurasinya) dan
tersedia di `https://<username>-pilah-sampah-ai.hf.space`.

## Melatih ulang

```bash
.venv/bin/python training/01_teacher_pseudolabels.py   # butuh embedding 7B .npz dari Kaggle
.venv/bin/python training/02_train_student.py
.venv/bin/pytest -q                                    # quality gate
```

## API

| Endpoint | Fungsi |
|---|---|
| `POST /api/predict` (multipart `file`) | label, confidence, probabilitas 8 kelas, noise σ, latensi |
| `GET /api/model` | isi model card (teacher, student, metrik) |
| `GET /api/stats` | monitoring 500 permintaan terakhir: confidence, PSI kelas, latensi, alert drift |
| `GET /metrics` | format Prometheus |
| `GET /api/health` | health check |

Variabel lingkungan: `LOW_CONF_THRESHOLD` (default 0.60), `SAVE_LOW_CONF=1` untuk menyimpan gambar
berconfidence rendah ke `logs/review_queue/`, `ORT_THREADS`.

## Lisensi backbone

Bobot DINOv3 tunduk pada DINOv3 License dari Meta (lihat `LICENSE.md` di repo
`timm/vit_base_patch16_dinov3.lvd1689m`).
