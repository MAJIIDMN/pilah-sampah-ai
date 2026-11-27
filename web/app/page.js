"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadClassifier, classify } from "../lib/classifier";
import { BINS, CATS, ORDER } from "../lib/categories";

const pct = (v, d = 1) => `${(v * 100).toFixed(d).replace(".", ",")}%`;

function Bin({ color, active, size = 44 }) {
  return (
    <svg width={size} height={size * 1.15} viewBox="0 0 40 46" aria-hidden="true" className={active ? "bin on" : "bin"}>
      <rect x="4" y="6" width="32" height="5" rx="2" fill={color} />
      <rect x="15" y="2" width="10" height="5" rx="2" fill={color} opacity=".7" />
      <path d="M7 13h26l-2.6 29a3 3 0 0 1-3 2.7H12.6a3 3 0 0 1-3-2.7z" fill={color} />
      <path d="M15 19v19M20 19v19M25 19v19" stroke="rgba(0,0,0,.22)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export default function Home() {
  const [status, setStatus] = useState({ phase: "idle", progress: 0, cached: false });
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [card, setCard] = useState(null);
  const [over, setOver] = useState(false);
  const fileRef = useRef(null);
  const camInputRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [camera, setCamera] = useState(false);
  const imgRef = useRef(null);
  const pending = useRef(false);

  useEffect(() => {
    fetch("/model/card.json").then((r) => r.json()).then(setCard).catch(() => {});
    setStatus((s) => ({ ...s, phase: "loading" }));
    loadClassifier((p, cached) => setStatus({ phase: "loading", progress: p, cached }))
      .then((info) => setStatus((s) => ({ ...s, phase: "ready", progress: 1, threads: info.threads })))
      .catch((e) => {
        setStatus((s) => ({ ...s, phase: "error" }));
        setError(e.message);
      });
  }, []);

  const run = useCallback(async () => {
    const img = imgRef.current;
    if (!img || !img.complete || !img.naturalWidth) return;
    setBusy(true);
    setError("");
    try {
      await loadClassifier();
      setResult(await classify(img));
      if (window.innerWidth < 900) requestAnimationFrame(() => document.querySelector(".panel")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (status.phase === "ready" && pending.current) {
      pending.current = false;
      run();
    }
  }, [status.phase, run]);

  function stopCamera() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamera(false);
  }

  useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);

  useEffect(() => {
    if (camera && videoRef.current && streamRef.current) videoRef.current.srcObject = streamRef.current;
  }, [camera]);

  async function openCamera() {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      camInputRef.current?.click();
      return;
    }
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
        audio: false,
      });
      setResult(null);
      setCamera(true);
    } catch (e) {
      if (e.name === "NotAllowedError") setError("Izin kamera ditolak. Izinkan kamera di pengaturan browser, atau pilih foto dari galeri.");
      else camInputRef.current?.click();
    }
  }

  function snap() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d").drawImage(v, 0, 0);
    stopCamera();
    pickSource(c.toDataURL("image/jpeg", 0.92));
  }

  function pickSource(src) {
    setResult(null);
    setError("");
    setPreview(src);
  }

  function onFile(f) {
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      setError("File harus berupa gambar (JPG, PNG, atau WEBP).");
      return;
    }
    pickSource(URL.createObjectURL(f));
  }

  function onImgLoad() {
    if (status.phase === "ready") run();
    else pending.current = true;
  }

  const top = result?.top;
  const cat = top ? CATS[top.label] : null;
  const bin = cat ? BINS[cat.bin] : null;
  const low = top && top.p < 0.6;
  const m = card?.metrics;

  return (
    <>
      <header className="nav band">
        <div className="in navrow">
          <a href="#" className="brand">
            <Bin color="var(--bin-green)" size={22} /> Pilah Sampah AI
          </a>
          <nav>
            <a href="#coba">Coba</a>
            <a href="#tempat">Tempat sampah</a>
            <a href="#cara">Cara kerja</a>
          </nav>
        </div>
      </header>

      <main>
        <section className="band hero" id="coba">
          <div className="in">
            <div className="intro">
              <h1>Foto sampahnya, AI tunjukkan tempat buangnya.</h1>
              <p>
                Model mengenali 8 jenis material langsung di browser kamu. Foto tidak pernah dikirim ke server.
              </p>
            </div>

            <div className="tool">
              <div
                className={`stage ${over ? "over" : ""} ${preview || camera ? "has" : ""}`}
                role="button"
                tabIndex={0}
                aria-label="Pilih atau jatuhkan foto sampah"
                onClick={() => !camera && fileRef.current?.click()}
                onKeyDown={(e) => !camera && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), fileRef.current?.click())}
                onDragOver={(e) => (e.preventDefault(), setOver(true))}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => (e.preventDefault(), setOver(false), onFile(e.dataTransfer.files[0]))}
              >
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    onFile(e.target.files[0]);
                    e.target.value = "";
                  }}
                />
                <input
                  ref={camInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  hidden
                  onChange={(e) => {
                    onFile(e.target.files[0]);
                    e.target.value = "";
                  }}
                />
                {camera ? (
                  <>
                    <video ref={videoRef} autoPlay playsInline muted className="cam" />
                    <div className="camctl" onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="ghost" onClick={stopCamera}>Batal</button>
                      <button type="button" className="shutter" onClick={snap} aria-label="Ambil foto" />
                      <span className="spacer" />
                    </div>
                  </>
                ) : preview ? (
                  <img ref={imgRef} src={preview} alt="Foto yang diklasifikasi" onLoad={onImgLoad} crossOrigin="anonymous" />
                ) : (
                  <div className="placeholder">
                    <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                      <path d="M4 8h3l2-3h6l2 3h3v11H4z" strokeLinejoin="round" />
                      <circle cx="12" cy="13" r="3.5" />
                    </svg>
                    <strong>Ambil foto atau pilih gambar</strong>
                    <span>atau seret file ke sini</span>
                  </div>
                )}
                {busy && <div className="scan" aria-hidden="true" />}
              </div>

              <div className="panel" aria-live="polite">
                {top ? (
                  <>
                    <div className="toprow">
                      <span className={`chip ${low ? "warn" : ""}`}>
                        {low ? "Kurang yakin, coba foto lebih dekat" : "Yakin"} · {pct(top.p)}
                      </span>
                      <span className="ms">{Math.round(result.ms)} ms di perangkat</span>
                    </div>
                    <div className="answer">
                      <Bin color={bin.color} active size={64} />
                      <div>
                        <p className="lab">{cat.id}</p>
                        <p className="binname" style={{ "--c": bin.color }}>Buang ke: {bin.name}</p>
                      </div>
                    </div>
                    <p className="tip">{cat.tip}</p>
                    <ul className="bars">
                      {result.ranked.map((r) => (
                        <li key={r.label}>
                          <span>{CATS[r.label].id}</span>
                          <span className="track">
                            <span className="fill" style={{ width: `${r.p * 100}%`, background: BINS[CATS[r.label].bin].color }} />
                          </span>
                          <span className="num">{pct(r.p)}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <div className="waiting">
                    {status.phase === "loading" && (
                      <>
                        <p className="lab small">{status.cached ? "Memuat model dari cache…" : "Mengunduh model AI"}</p>
                        <div className="load"><span style={{ width: `${status.progress * 100}%` }} /></div>
                        <p className="hint">
                          Sekali saja ({pct(status.progress, 0)}). Setelah itu model tersimpan di browser dan bisa dipakai offline.
                        </p>
                      </>
                    )}
                    {status.phase === "ready" && !busy && (
                      <>
                        <p className="lab small">Model siap</p>
                        <p className="hint">{camera ? "Arahkan kamera ke sampah, lalu tekan tombol bulat." : "Foto langsung dengan kamera, unggah gambar, atau ketuk salah satu contoh di bawah."}</p>
                      </>
                    )}
                    {busy && <p className="lab small">Menganalisis…</p>}
                    {status.phase === "error" && <p className="lab small">Model gagal dimuat</p>}
                  </div>
                )}
                {error && <p className="err" role="alert">{error}</p>}
              </div>
            </div>

            <div className="actions">
              <button type="button" className="btn primary" onClick={camera ? snap : openCamera}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M4 8h3l2-3h6l2 3h3v11H4z" strokeLinejoin="round" />
                  <circle cx="12" cy="13" r="3.5" />
                </svg>
                {camera ? "Ambil foto" : "Buka kamera"}
              </button>
              <button type="button" className="btn" onClick={() => (stopCamera(), fileRef.current?.click())}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M12 16V4M7 9l5-5 5 5M4 20h16" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Unggah gambar
              </button>
            </div>

            <div className="samples" aria-label="Contoh gambar">
              <span>Contoh:</span>
              {ORDER.map((c) => (
                <button key={c} onClick={() => (stopCamera(), pickSource(`/samples/${c}.jpg`))} title={CATS[c].id}>
                  <img src={`/samples/${c}.jpg`} alt={`Contoh ${CATS[c].id}`} />
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="band" id="tempat">
          <div className="in">
            <h2>Delapan material, lima tempat buang</h2>
            <div className="bins">
              {Object.entries(BINS).map(([k, b]) => {
                const items = ORDER.filter((c) => CATS[c].bin === k);
                const on = cat?.bin === k;
                return (
                  <div key={k} className={`bincard ${on ? "on" : ""}`} style={{ "--c": b.color }}>
                    <Bin color={b.color} active={on} size={40} />
                    <h3>{b.name}</h3>
                    <p>{items.map((c) => CATS[c].id).join(", ")}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="band dark" id="cara">
          <div className="in">
            <h2>Model 7B diringkas jadi 86 juta parameter</h2>
            <p className="lede">
              Model juara preliminary memakai DINOv3 ViT-7B, terlalu besar untuk ponsel. Pengetahuannya dipindahkan ke model
              yang 78 kali lebih kecil, lalu dijalankan dengan WebAssembly di browser.
            </p>
            <ol className="flow">
              <li><b>Teacher 7B</b><span>Fitur DINOv3 7B, K-Means 32 cluster, review per kelompok, kNN refine</span></li>
              <li><b>1.854 pseudo-label</b><span>Label berbobot dari data train, tanpa menyentuh data test</span></li>
              <li><b>Student ViT-B/16</b><span>Backbone DINOv3 beku + logistic regression dengan bobot sampel yang sama</span></li>
              <li><b>Browser</b><span>ONNX Runtime Web, foto diproses di perangkat, model di-cache untuk offline</span></li>
            </ol>
            <div className="stats">
              <div><b>{m ? pct(m.test_agreement_with_submitted_csv ?? m.test_agreement_with_teacher) : "97,3%"}</b><span>prediksi sama dengan model 7B di 480 gambar test</span></div>
              <div><b>{m ? pct(m.oof_acc_vs_pseudo_labels) : "97,1%"}</b><span>akurasi validasi silang 5-fold</span></div>
              <div><b>78× lebih kecil</b><span>6,7 miliar → 86 juta parameter backbone</span></div>
              <div><b>{result ? `${Math.round(result.ms)} ms` : "±0,3 s"}</b><span>waktu klasifikasi {result ? "barusan di perangkatmu" : "per gambar di laptop"}</span></div>
            </div>
          </div>
        </section>
      </main>

      <footer className="band">
        <div className="in foot">
          <span>DSC Gelar Rasa 2026 · Tim Kata Mama Gaboleh Sendiri</span>
          <span>Backbone DINOv3 © Meta, DINOv3 License</span>
        </div>
      </footer>
    </>
  );
}
