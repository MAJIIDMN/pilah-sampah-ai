"use client";

import { useEffect, useState } from "react";
import BinIcon from "./BinIcon";
import { BINS, CATS, ORDER } from "../lib/categories";
import { LOW_CONFIDENCE, pct } from "../lib/format";
import { saveFeedback } from "../lib/feedback";

const BulbIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
  </svg>
);

function Feedback({ top }) {
  // idle -> wrong (choose the right material) -> done
  const [step, setStep] = useState("idle");
  const [corrected, setCorrected] = useState(null);

  function send(label) {
    saveFeedback({ predicted: top.label, confidence: top.p, corrected: label });
    setCorrected(label);
    setStep("done");
  }

  if (step === "done") {
    return (
      <div className="thanks" role="status">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 12l5 5 9-10" />
        </svg>
        <span>
          Terima kasih. {corrected ? `Koreksimu (${CATS[corrected].id}) ` : "Jawabanmu "}
          disimpan di perangkat ini sebagai bahan tinjauan tim, tanpa foto.
        </span>
      </div>
    );
  }
  if (step === "wrong") {
    return (
      <>
        <p>Seharusnya apa?</p>
        <div className="fbrow">
          {ORDER.map((c) => (
            <button key={c} type="button" className="tag" onClick={() => send(c)}>
              {CATS[c].id}
            </button>
          ))}
        </div>
      </>
    );
  }
  return (
    <>
      <p>Hasilnya sudah benar?</p>
      <div className="fbrow">
        <button type="button" className="btn sm" onClick={() => send(null)}>Ya, benar</button>
        <button type="button" className="btn sm" onClick={() => setStep("wrong")}>Tidak tepat</button>
      </div>
    </>
  );
}

function ResultView({ result }) {
  const top = result.top;
  const low = top.p < LOW_CONFIDENCE;
  const [pick, setPick] = useState(top.label);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState(false);

  // lift the bin lid after the first paint so the animation plays
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)));
    return () => cancelAnimationFrame(id);
  }, []);

  const cat = CATS[pick];
  const bin = BINS[cat.bin];
  const rows = all ? result.ranked : result.ranked.slice(0, 4);

  return (
    <>
      <div className="toprow">
        <span className={`chip ${low ? "warn" : ""}`}>
          {low ? "Kurang yakin" : "Yakin"} · {pct(top.p)}
        </span>
        <span className="ms">{Math.round(result.ms)} ms di perangkatmu</span>
      </div>
      {low && <p className="maybe">Mungkin</p>}
      <div className="answer">
        <BinIcon color={bin.color} open={open} />
        <div>
          <h2 className="cls">{cat.id}</h2>
          <p className="binline" style={{ "--c": bin.color }}>
            <i />
            Buang ke: {bin.name}
          </p>
        </div>
      </div>
      {low && (
        <>
          <div className="cands" role="group" aria-label="Pilih kemungkinan yang benar">
            {result.ranked.slice(0, 2).map((r) => (
              <button
                key={r.label}
                type="button"
                className="cand"
                aria-pressed={pick === r.label}
                style={{ "--c": BINS[CATS[r.label].bin].color }}
                onClick={() => setPick(r.label)}
              >
                <b>{CATS[r.label].id}</b>
                <span>
                  <i />
                  {BINS[CATS[r.label].bin].name} · {pct(r.p, 0)}
                </span>
              </button>
            ))}
          </div>
          <p className="advice">
            Coba foto lebih dekat, taruh sampah di tengah, dan pakai latar polos. Pilih kemungkinan yang sesuai untuk melihat tempat buangnya.
          </p>
        </>
      )}
      <div className="tip">
        <BulbIcon />
        <p>{cat.tip}</p>
      </div>
      <ul className="bars">
        {rows.map((r) => (
          <li key={r.label}>
            <span>{CATS[r.label].id}</span>
            <span className="track">
              <span className="fill" style={{ width: `${r.p * 100}%`, "--c": BINS[CATS[r.label].bin].color }} />
            </span>
            <span className="num">{pct(r.p)}</span>
          </li>
        ))}
      </ul>
      <button type="button" className="link" onClick={() => setAll((v) => !v)}>
        {all ? "Tampilkan lebih sedikit" : "Lihat semua 8 material"}
      </button>
      <div className="fb">
        <Feedback top={top} />
      </div>
    </>
  );
}

export default function AnswerPanel({ status, busy, result, camera, hasPhoto, error, onRetry }) {
  let body;
  if (status.phase === "error") {
    body = (
      <div className="wait">
        <h2>Model belum bisa dimuat</h2>
        <div className="err">
          <b>Gagal mengunduh model.</b>
          <p className="small" style={{ marginTop: 6, color: "inherit" }}>
            Periksa internet lalu coba lagi. Setelah berhasil sekali, model tersimpan di browser dan bisa dipakai tanpa internet.
          </p>
        </div>
        <div className="btnrow" style={{ justifyContent: "flex-start" }}>
          <button type="button" className="btn primary" onClick={onRetry}>Coba lagi</button>
        </div>
      </div>
    );
  } else if (result && !busy) {
    body = <ResultView key={`${result.ms}-${result.top.label}`} result={result} />;
  } else if (busy) {
    body = (
      <div className="wait">
        <h2>Menganalisis…</h2>
        <p className="small">Foto diproses di perangkatmu, tidak dikirim ke server.</p>
      </div>
    );
  } else if (status.phase !== "ready") {
    body = (
      <div className="wait">
        <h2>{status.cached ? "Memuat model dari cache" : "Menyiapkan model AI"}</h2>
        <div className="loadbox">
          <div className="load" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(status.progress * 100)}>
            <span style={{ width: `${status.progress * 100}%` }} />
          </div>
          {status.cached ? (
            <p className="small">Model sudah tersimpan di perangkat ini.</p>
          ) : (
            <>
              <p>
                <b>{pct(status.progress, 0)}</b> dari sekitar 180 MB
              </p>
              <p className="small">Cukup sekali. Setelah itu model tersimpan di browser dan bisa dipakai offline.</p>
            </>
          )}
        </div>
        {hasPhoto && <p className="small">Fotomu sudah siap. Hasil muncul otomatis begitu model selesai dimuat.</p>}
      </div>
    );
  } else {
    body = (
      <div className="wait">
        <h2>{camera ? "Arahkan kamera" : "Siap memilah"}</h2>
        {camera ? (
          <p>Arahkan kamera ke satu sampah, lalu tekan tombol bulat putih.</p>
        ) : (
          <ol className="steps">
            <li><b>1</b><span>Foto satu sampah, atau pilih gambar dari galeri.</span></li>
            <li><b>2</b><span>Lihat jenis materialnya dan tempat sampah yang tepat.</span></li>
            <li><b>3</b><span>Ikuti tips singkat supaya sampahmu bisa didaur ulang.</span></li>
          </ol>
        )}
        <p className="small">Model siap. Semua berjalan di perangkatmu, jadi fotomu tetap milikmu.</p>
      </div>
    );
  }

  return (
    <div className="panel" aria-live="polite">
      {body}
      {error && <p className="err" role="alert">{error}</p>}
    </div>
  );
}
