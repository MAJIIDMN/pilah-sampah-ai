// In-browser inference: ONNX Runtime Web (WASM) runs the DINOv3 ViT-B/16 student,
// a logistic-regression head (exported from scikit-learn) turns features into 8 class probabilities.
// The photo never leaves the device.

const SIZE = 224;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
const CACHE = "pilah-model-v1";

let session = null;
let head = null;
let loading = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (window.ort) return resolve(window.ort);
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => resolve(window.ort);
    s.onerror = () => reject(new Error("Gagal memuat ONNX Runtime"));
    document.head.appendChild(s);
  });
}

async function fetchWithProgress(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Gagal mengunduh ${url} (${res.status})`);
  const reader = res.body.getReader();
  const chunks = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    onBytes(value.length);
  }
  return new Blob(chunks);
}

async function loadModelBytes(onProgress) {
  const manifest = await (await fetch("/model/manifest.json")).json();
  let cache = null;
  try {
    cache = await caches.open(CACHE);
    const hit = await cache.match(`/model/${manifest.name}`);
    if (hit) {
      onProgress(1, true);
      return new Uint8Array(await hit.arrayBuffer());
    }
  } catch {
    cache = null;
  }
  let got = 0;
  const blobs = [];
  for (const part of manifest.parts) {
    blobs.push(
      await fetchWithProgress(`/model/${part}`, (n) => {
        got += n;
        onProgress(Math.min(got / manifest.bytes, 1), false);
      })
    );
  }
  const whole = new Blob(blobs);
  if (cache) {
    try {
      await cache.put(`/model/${manifest.name}`, new Response(whole));
    } catch {}
  }
  return new Uint8Array(await whole.arrayBuffer());
}

export function loadClassifier(onProgress = () => {}) {
  if (loading) return loading;
  loading = (async () => {
    const ort = await loadScript("/ort/ort.wasm.min.js");
    ort.env.wasm.wasmPaths = "/ort/";
    ort.env.wasm.numThreads = self.crossOriginIsolated
      ? Math.min(4, navigator.hardwareConcurrency || 2)
      : 1;
    const [bytes, h] = await Promise.all([
      loadModelBytes(onProgress),
      fetch("/model/head.json").then((r) => r.json()),
    ]);
    head = h;
    session = await ort.InferenceSession.create(bytes, {
      executionProviders: ["wasm"],
      graphOptimizationLevel: "all",
    });
    return { classes: head.classes, threads: ort.env.wasm.numThreads };
  })();
  loading.catch(() => {
    loading = null;
  });
  return loading;
}

function toTensor(img) {
  const c = document.createElement("canvas");
  c.width = SIZE;
  c.height = SIZE;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, SIZE, SIZE);
  const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
  const n = SIZE * SIZE;
  const out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    for (let ch = 0; ch < 3; ch++) {
      out[ch * n + i] = (data[i * 4 + ch] / 255 - MEAN[ch]) / STD[ch];
    }
  }
  return out;
}

function applyHead(feat) {
  const { mean, scale, coef, intercept, dim, classes } = head;
  const x = new Float32Array(dim);
  for (let j = 0; j < dim; j++) x[j] = (feat[j] - mean[j]) / scale[j];
  const logits = classes.map((_, k) => {
    let s = intercept[k];
    const off = k * dim;
    for (let j = 0; j < dim; j++) s += coef[off + j] * x[j];
    return s;
  });
  const m = Math.max(...logits);
  const e = logits.map((v) => Math.exp(v - m));
  const z = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / z);
}

export async function classify(img) {
  if (!session) throw new Error("Model belum siap");
  const ort = window.ort;
  const t0 = performance.now();
  const input = new ort.Tensor("float32", toTensor(img), [1, 3, SIZE, SIZE]);
  const out = await session.run({ pixel_values: input });
  const probs = applyHead(out.features.data);
  const ms = performance.now() - t0;
  const ranked = head.classes
    .map((c, i) => ({ label: c, p: probs[i] }))
    .sort((a, b) => b.p - a.p);
  return { top: ranked[0], ranked, ms };
}
