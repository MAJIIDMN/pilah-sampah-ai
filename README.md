# Pilah Sampah AI

Klasifikasi 8 jenis sampah dari foto, langsung di browser, lengkap dengan saran tempat buangnya.

**[Coba sekarang: pilah-sampah-ai-rho.vercel.app](https://pilah-sampah-ai-rho.vercel.app)** · dibuat untuk Final Round DSC Gelar Rasa 2026 oleh Tim Kata Mama Gaboleh Sendiri.

[Hasil](#hasil) · [Web app](#jalankan-web-app) · [API](#jalankan-api) · [Cara kerja](#cara-kerja) · [Latih ulang](#latih-ulang-model) · [Batasan](#batasan)

![Halaman Pilah Sampah AI mengenali botol plastik dengan keyakinan 99,2% dan menyarankan tempat sampah anorganik daur ulang](docs/images/demo.png)

## Kenapa proyek ini ada

Model preliminary kami (DINOv3 ViT-7B + logistic regression) akurat, tetapi bobotnya sekitar 27 GB dan
butuh dua GPU T4 hanya untuk dimuat. Model sebesar itu tidak bisa dipakai di ponsel atau web.

Repo ini memindahkan pengetahuan model 7B tersebut ke model yang 78 kali lebih kecil, lalu menjalankannya
di tempat yang dipakai orang:

- **Di browser**, lewat ONNX Runtime Web. Foto tidak dikirim ke server, dan model di-cache untuk dipakai offline.
- **Sebagai API**, lewat FastAPI dan ONNX Runtime di CPU, dengan logging dan deteksi drift.

Setiap hasil dipetakan ke warna tempat sampah yang umum di Indonesia (hijau organik, kuning anorganik,
biru kertas, merah B3) beserta tips pembuangannya.

Model dan submission preliminary tidak diubah; model 7B hanya dipakai sebagai *teacher*.

## Hasil

| Metrik | Nilai |
| --- | --- |
| Prediksi student sama dengan submission 7B (480 gambar test) | 97,3% |
| Akurasi OOF 5-fold terhadap pseudo-label | 97,1% |
| Kesamaan per kelas, terendah | plastic 90,3%, metal 93,3% |
| Parameter backbone | 6,7 miliar → 86 juta |
| Ukuran model di browser (fp16) | 172 MB, prediksinya identik dengan fp32 |
| Waktu klasifikasi | ±1 detik di browser laptop, ±0,3 detik lewat API di CPU |

Angka 97,3% adalah kesamaan dengan prediksi model 7B, bukan akurasi terhadap label asli, karena label test
tidak tersedia dan tidak dipakai. Metrik lengkap ada di
[deploy/artifacts/model/model_card.json](deploy/artifacts/model/model_card.json).

## Jalankan web app

Butuh Node.js 20 atau lebih baru.

```bash
cd web
npm install
npm run dev
```

Buka <http://localhost:3000>, tunggu tulisan **Model siap**, lalu tekan **Buka kamera**, unggah gambar, atau ketuk salah satu contoh. Kamera butuh HTTPS atau `localhost`. Unduhan
model pertama sekitar 180 MB; setelah itu model diambil dari cache browser.

> [!NOTE]
> `npm run dev` tidak mengirim header COOP/COEP, jadi inferensi berjalan satu thread. Build production
> (`npm run build`) dan Vercel memakai header dari [web/vercel.json](web/vercel.json) sehingga bisa multi-thread.

## Jalankan API

Butuh Python 3.12 dan [uv](https://docs.astral.sh/uv/). File `backbone.onnx` (343 MB) tidak disimpan di
git; buat dengan langkah [Latih ulang model](#latih-ulang-model) atau ambil dari model registry.

```bash
cd deploy
uv venv .venv
uv pip install --python .venv/bin/python -r app/requirements.txt
cd app && ../.venv/bin/uvicorn main:app --port 7860
```

Kirim satu gambar:

```bash
curl -F "file=@deploy/samples/glass_009.jpg" localhost:7860/api/predict
```

Respons asli dari sesi pengujian (dipendekkan):

```json
{"label":"glass","confidence":0.9821,"margin":0.9642,"noise_sigma":2.284,"denoised":false,
 "latency_ms":228.2,"model_version":"2026.11.27","low_confidence":false,
 "probs":{"glass":0.9821,"plastic":0.0179,"textile":0.0,"paper":0.0}}
```

| Endpoint | Fungsi |
| --- | --- |
| `POST /api/predict` | label, confidence, probabilitas 8 kelas, noise σ, latensi |
| `GET /api/model` | isi model card |
| `GET /api/stats` | monitoring 500 permintaan terakhir: PSI kelas, rasio confidence rendah, latensi |
| `GET /metrics` | format Prometheus |
| `GET /api/health` | health check |

Opsi lingkungan dan cara deploy ke Hugging Face Spaces ada di [deploy/README.md](deploy/README.md).

## Cara kerja

```mermaid
flowchart LR
  data[Data train DSC] --> teacher[Teacher DINOv3 ViT-7B<br/>K-Means + review + kNN]
  teacher --> pl[1.854 pseudo-label berbobot]
  pl --> student[Student DINOv3 ViT-B/16<br/>+ logistic regression]
  student --> onnx[ONNX fp32 / fp16]
  onnx --> web[Browser<br/>ONNX Runtime Web]
  onnx --> api[FastAPI<br/>/api/predict]
  api --> mon[Log + drift<br/>/api/stats]
  mon -. confidence rendah .-> pl
```

Preprocessing di [deploy/app/waste_core.py](deploy/app/waste_core.py) dipakai bersama oleh skrip training
dan API, sehingga input saat serving sama dengan saat training. Penjelasan lengkap tiap tahap, quality gate,
dan pemicu latih ulang ada di halaman [arsitektur MLOps](deploy/docs/arsitektur_mlops.html).

## Latih ulang model

Butuh data kompetisi DSC Gelar Rasa 2026 dan embedding 7B dari notebook Kaggle (`embeddings_*.npz`).
Keduanya tidak ada di repo ini. Pelatihan student berjalan di CPU, sekitar 15 menit di laptop.

```bash
cd deploy
.venv/bin/python training/01_teacher_pseudolabels.py
.venv/bin/python training/02_train_student.py
```

Langkah pertama menjalankan ulang notebook final tanpa mengubahnya dan mengekspor pseudo-label; langkah
kedua melatih student, mengekspor `backbone.onnx`, `head.npz`, dan `model_card.json`.

<details>
<summary>Uji kontrak API dan quality gate</summary>

```bash
cd deploy
uv pip install --python .venv/bin/python pytest httpx
PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 .venv/bin/pytest -q
```

Quality gate menolak model yang kesamaannya dengan teacher di bawah 90%, ada kelas di bawah 75%, atau
selisih ONNX dan PyTorch di atas 1e-3.

</details>

<details>
<summary>Perbarui model di web app</summary>

```bash
cd web
node split_model.mjs ../deploy/artifacts/model/backbone_fp16.onnx
```

Skrip memecah model menjadi file 40 MB di `web/public/model/` dan menulis `manifest.json`. Ganti nama
cache `pilah-model-v1` di [web/lib/classifier.js](web/lib/classifier.js) agar browser mengunduh versi baru.

</details>

## CI/CD

Setiap push dan pull request menjalankan [.github/workflows/ci.yml](.github/workflows/ci.yml):

| Job | Isi |
| --- | --- |
| API tests + quality gate | pytest pada API, model direkonstruksi dari potongan fp16 di `web/public/model/` |
| Web build | `npm ci` dan `npm run build` |
| Docker smoke test | build image, health check, satu prediksi |

Deploy ditangani integrasi Git Vercel: push ke `main` langsung ke production, setiap pull request
mendapat preview deployment. Vercel tidak menunggu hasil CI, jadi periksa status CI sebelum merge.

## Struktur repo

```text
web/                    Next.js, inferensi di browser (dideploy ke Vercel)
.github/workflows/      CI: tes API, build web, smoke test Docker
deploy/
  training/             reproduksi teacher dan distilasi student
  app/                  FastAPI + halaman web sederhana
  artifacts/model/      head.npz, model_card.json
  tests/                kontrak API dan quality gate
  docs/                 halaman arsitektur MLOps
  Dockerfile            image serving tanpa PyTorch
```

## Batasan

- Model hanya mengenal 8 kelas. Foto berisi beberapa jenis sampah sekaligus akan diberi satu label.
- Belum diuji di ponsel. Model memakai sekitar 0,5–1 GB RAM di browser, jadi ponsel dengan RAM kecil bisa gagal memuatnya.

## Bantuan

Pertanyaan dan laporan bug lewat [GitHub Issues](https://github.com/MAJIIDMN/pilah-sampah-ai/issues).

## Lisensi

Kode dirilis dengan lisensi [MIT](LICENSE). Bobot backbone DINOv3 tunduk pada DINOv3 License dari Meta; lihat
`LICENSE.md` di [timm/vit_base_patch16_dinov3.lvd1689m](https://huggingface.co/timm/vit_base_patch16_dinov3.lvd1689m).
