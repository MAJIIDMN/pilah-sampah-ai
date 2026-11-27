import { pct } from "../lib/format";

// Figures come from /model/card.json when it has loaded; the fallbacks are the published values.
export default function About({ metrics, ms }) {
  const agree = metrics ? metrics.test_agreement_with_submitted_csv ?? metrics.test_agreement_with_teacher : null;
  const oof = metrics ? metrics.oof_acc_vs_pseudo_labels : null;
  return (
    <section className="band about" id="cara">
      <div className="in">
        <h2>Model raksasa, diringkas supaya muat di browser</h2>
        <p className="lede">
          Model juara awal kami terlalu besar untuk dipakai sehari-hari. Pengetahuannya dipindahkan ke model yang jauh lebih kecil,
          lalu dijalankan langsung di perangkatmu.
        </p>
        <ol className="flow">
          <li>
            <b>Teacher 7B</b>
            <span>Model besar mengelompokkan foto, lalu kelompok diperiksa manusia.</span>
          </li>
          <li>
            <b>1.854 pseudo-label</b>
            <span>Label berbobot dari data latih, tanpa menyentuh data uji.</span>
          </li>
          <li>
            <b>Student ViT-B/16</b>
            <span>Backbone beku dengan classifier ringan yang dilatih dari label itu.</span>
          </li>
          <li>
            <b>Di browser</b>
            <span>ONNX Runtime Web memproses fotomu di perangkat dan bisa dipakai offline.</span>
          </li>
        </ol>
        <div className="stats">
          <div>
            <b>{agree ? pct(agree) : "97,3%"}</b>
            <span>prediksi sama dengan model 7B pada 480 citra uji</span>
          </div>
          <div>
            <b>{oof ? pct(oof) : "97,1%"}</b>
            <span>akurasi validasi silang 5-fold terhadap pseudo-label</span>
          </div>
          <div>
            <b>78× lebih kecil</b>
            <span>6,7 miliar menjadi 86 juta parameter</span>
          </div>
          <div>
            <b>{ms ? `${Math.round(ms)} ms` : "±1 detik"}</b>
            <span>{ms ? "waktu klasifikasi barusan di perangkatmu" : "per foto di browser laptop"}</span>
          </div>
        </div>
        <p className="note">97,3% adalah kesamaan dengan model teacher, bukan akurasi terhadap label asli, karena label uji tidak tersedia.</p>
      </div>
    </section>
  );
}
