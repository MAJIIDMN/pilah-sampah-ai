"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadClassifier, classify } from "../lib/classifier";
import { CATS, ORDER } from "../lib/categories";
import Header from "../components/Header";
import AnswerPanel from "../components/AnswerPanel";
import BinGuide from "../components/BinGuide";
import About from "../components/About";

const CameraIcon = ({ className, size }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M4 8h3l2-3h6l2 3h3v11H4z" strokeLinejoin="round" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
);

export default function Home() {
  const [status, setStatus] = useState({ phase: "idle", progress: 0, cached: false });
  const [preview, setPreview] = useState(null);
  const [sample, setSample] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [card, setCard] = useState(null);
  const [over, setOver] = useState(false);
  const [camera, setCamera] = useState(false);
  const fileRef = useRef(null);
  const camInputRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const imgRef = useRef(null);
  const urlRef = useRef(null);
  const pending = useRef(false);

  const startLoading = useCallback(() => {
    setError("");
    setStatus({ phase: "loading", progress: 0, cached: false });
    loadClassifier((p, cached) => setStatus({ phase: "loading", progress: p, cached }))
      .then((info) => setStatus((s) => ({ ...s, phase: "ready", progress: 1, threads: info.threads })))
      .catch((e) => {
        setStatus((s) => ({ ...s, phase: "error" }));
        setError(e.message);
      });
  }, []);

  useEffect(() => {
    fetch("/model/card.json").then((r) => r.json()).then(setCard).catch(() => {});
    startLoading();
  }, [startLoading]);

  const run = useCallback(async () => {
    const img = imgRef.current;
    if (!img || !img.complete || !img.naturalWidth) return;
    setBusy(true);
    setError("");
    try {
      await loadClassifier();
      setResult(await classify(img));
      if (window.innerWidth < 920) {
        requestAnimationFrame(() => document.querySelector(".panel")?.scrollIntoView({ behavior: "smooth", block: "start" }));
      }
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
  useEffect(() => () => urlRef.current && URL.revokeObjectURL(urlRef.current), []);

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
    pickSource(c.toDataURL("image/jpeg", 0.92), null);
  }

  function pickSource(src, sampleKey, objectUrl = false) {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = objectUrl ? src : null;
    setResult(null);
    setError("");
    setSample(sampleKey);
    setPreview(src);
  }

  function onFile(f) {
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      setError("File harus berupa gambar (JPG, PNG, atau WEBP).");
      return;
    }
    stopCamera();
    pickSource(URL.createObjectURL(f), null, true);
  }

  function reset() {
    stopCamera();
    pending.current = false;
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setPreview(null);
    setSample(null);
    setResult(null);
    setError("");
  }

  function onImgLoad() {
    if (status.phase === "ready") run();
    else pending.current = true;
  }

  function retry() {
    startLoading();
  }

  const activeBin = result && !busy ? CATS[result.top.label].bin : null;

  return (
    <>
      <Header status={status} />

      <main>
        <section className="band hero" id="coba">
          <div className="in">
            <div className="intro">
              <h1>Foto sampahnya. Langsung tahu buang ke mana.</h1>
              <p>Mengenali 8 jenis material dari satu foto. Diproses di perangkatmu, fotomu tidak dikirim ke server mana pun.</p>
            </div>

            <div className="tool">
              <div
                className={`stage ${over ? "over" : ""} ${preview || camera ? "has" : ""}`}
                role="group"
                aria-label="Foto sampah"
                onDragOver={(e) => (e.preventDefault(), setOver(true))}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => (e.preventDefault(), setOver(false), onFile(e.dataTransfer.files[0]))}
              >
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => (onFile(e.target.files[0]), (e.target.value = ""))} />
                <input ref={camInputRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (onFile(e.target.files[0]), (e.target.value = ""))} />

                {camera ? (
                  <>
                    <video ref={videoRef} autoPlay playsInline muted className="cam" />
                    <div className="camctl">
                      <button type="button" className="ghost" onClick={stopCamera}>Batal</button>
                      <button type="button" className="shutter" onClick={snap} aria-label="Ambil foto" />
                      <span className="spacer" />
                    </div>
                  </>
                ) : preview ? (
                  <>
                    <img ref={imgRef} className="shot" src={preview} alt="Foto yang dianalisis" onLoad={onImgLoad} crossOrigin="anonymous" />
                    <button type="button" className="btn sm retake" onClick={reset}>Foto lagi</button>
                  </>
                ) : (
                  <div className="empty">
                    <CameraIcon className="camicon" size={64} />
                    <strong>Foto sampah di sini</strong>
                    <span>Taruh satu sampah di tengah, latar polos lebih baik.</span>
                    <div className="btnrow">
                      <button type="button" className="btn primary" onClick={openCamera}>
                        <CameraIcon size={18} />
                        Buka kamera
                      </button>
                      <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <path d="M12 16V4M7 9l5-5 5 5M4 20h16" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        Unggah foto
                      </button>
                    </div>
                    <span>atau seret foto ke sini</span>
                  </div>
                )}
                {busy && <div className="scan" aria-hidden="true" />}
              </div>

              <div className="samples">
                <span>Belum punya foto? Coba salah satu contoh:</span>
                <div className="srow">
                  {ORDER.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className="sample"
                      aria-pressed={sample === c}
                      aria-label={`Contoh ${CATS[c].id}`}
                      onClick={() => (stopCamera(), pickSource(`/samples/${c}.jpg`, c))}
                    >
                      <img src={`/samples/${c}.jpg`} alt="" />
                      <span>{CATS[c].id}</span>
                    </button>
                  ))}
                </div>
              </div>

              <AnswerPanel status={status} busy={busy} result={result} camera={camera} hasPhoto={!!preview} error={error} onRetry={retry} />
            </div>
          </div>
        </section>

        <BinGuide activeBin={activeBin} />
        <About metrics={card?.metrics} ms={result?.ms} />
      </main>

      <footer className="band">
        <div className="in foot">
          <span>DSC Gelar Rasa 2026 · Tim Kata Mamah Gaboleh Sendiri</span>
          <span>Backbone DINOv3 © Meta, DINOv3 License</span>
        </div>
      </footer>
    </>
  );
}
