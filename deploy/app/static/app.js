/* Pilah Sampah AI: halaman bawaan backend. Foto dikirim ke /api/predict di server yang sama. */
(function () {
  "use strict";

  /* ---------- data (sama dengan web/lib/categories.js) ---------- */
  var BINS = {
    organik: { name: "Organik", color: "var(--bin-green)" },
    anorganik: { name: "Anorganik daur ulang", color: "var(--bin-yellow)" },
    kertas: { name: "Kertas", color: "var(--bin-blue)" },
    b3: { name: "B3 / e-waste", color: "var(--bin-red)" },
    guna: { name: "Guna ulang", color: "var(--bin-grey)" }
  };
  var CATS = {
    cardboard: { id: "Kardus", bin: "kertas", tip: "Lipat dan ratakan, jaga tetap kering. Kardus basah atau berminyak turun nilainya di bank sampah." },
    electronic: { id: "Elektronik", bin: "b3", tip: "Jangan masuk tempat sampah biasa. Baterai dan papan sirkuit mengandung logam berat; serahkan ke dropbox e-waste atau pengepul resmi." },
    foodwaste: { id: "Sisa makanan", bin: "organik", tip: "Pisahkan dari plastik pembungkus. Cocok untuk kompos, lubang biopori, atau pakan maggot BSF." },
    glass: { id: "Kaca", bin: "anorganik", tip: "Bungkus pecahan dan beri tanda agar petugas tidak terluka. Botol utuh bisa disetor ke bank sampah." },
    metal: { id: "Logam", bin: "anorganik", tip: "Bilas kaleng lalu pipihkan. Logam termasuk material dengan harga terbaik di bank sampah." },
    paper: { id: "Kertas", bin: "kertas", tip: "Pisahkan dari kardus dan jaga kering. Kertas berlapis plastik atau minyak masuk residu." },
    plastic: { id: "Plastik", bin: "anorganik", tip: "Bilas dan keringkan. Botol PET (kode 1) dan HDPE (kode 2) paling mudah didaur ulang; kemasan saset biasanya residu." },
    textile: { id: "Tekstil", bin: "guna", tip: "Pakaian layak pakai bisa didonasikan; kain rusak bisa jadi lap atau disetor ke pengolah tekstil." }
  };
  var ORDER = ["cardboard", "electronic", "foodwaste", "glass", "metal", "paper", "plastic", "textile"];

  /* ---------- helpers ---------- */
  var $ = function (s) { return document.querySelector(s); };
  var pct = function (v, d) { return v == null ? "–" : (v * 100).toFixed(d == null ? 1 : d).replace(".", ",") + "%"; };

  function binIcon(color, extra) {
    return '<span class="binfig ' + (extra || "") + '" style="--c:' + color + '" aria-hidden="true"><svg viewBox="0 0 64 76">' +
      '<g class="lid"><rect x="6" y="10" width="52" height="9" rx="3"/><rect x="24" y="3" width="16" height="8" rx="3" opacity=".75"/></g>' +
      '<path class="body" d="M10 23h44l-4 45a5 5 0 0 1-5 4.6H19a5 5 0 0 1-5-4.6z"/>' +
      '<path d="M24 31v31M32 31v31M40 31v31" stroke="rgba(0,0,0,.22)" stroke-width="3" stroke-linecap="round" fill="none"/></svg></span>';
  }
  var CAM_ICON = '<svg class="camicon" width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.5"/></svg>';
  var CAM_SMALL = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.5"/></svg>';
  var UP_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 20h16" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var BULB = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>';
  var CHECK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';

  /* ---------- state ---------- */
  var S = {
    server: "checking",   // checking | ready | error
    file: null, preview: null, sampleKey: null, objectUrl: false,
    busy: false, result: null, pick: null, showAll: false, fb: "idle", fbPick: null,
    camera: false, error: "", model: null, stats: null
  };
  var stream = null;

  /* ---------- feedback (hanya di perangkat ini, tanpa foto) ---------- */
  function saveFeedback(predicted, confidence, corrected) {
    try {
      var list = JSON.parse(localStorage.getItem("pilah-feedback") || "[]");
      list.push({ t: Date.now(), predicted: predicted, confidence: Math.round(confidence * 1000) / 1000, corrected: corrected || null });
      localStorage.setItem("pilah-feedback", JSON.stringify(list.slice(-200)));
    } catch (e) {}
  }

  /* ---------- status di header ---------- */
  function renderStatus() {
    var pill = $("#status"), txt = $("#statustxt");
    if (S.server === "ready") {
      pill.className = "pill ready";
      txt.textContent = "Server siap" + (S.model ? " · model v" + S.model.version : "");
    } else if (S.server === "error") {
      pill.className = "pill err";
      txt.textContent = "Server tidak merespons";
    } else {
      pill.className = "pill load";
      txt.textContent = "Menghubungi server";
    }
  }

  /* ---------- kotak foto ---------- */
  function renderStage() {
    var st = $("#stage");
    st.classList.toggle("has", !!(S.preview || S.camera));
    var html;
    if (S.camera) {
      html = '<video class="cam" id="video" autoplay playsinline muted></video>' +
        '<div class="camctl"><button type="button" class="ghost" data-act="cam-cancel">Batal</button>' +
        '<button type="button" class="shutter" data-act="snap" aria-label="Ambil foto"></button><span class="spacer"></span></div>';
    } else if (S.preview) {
      html = '<img class="shot" id="shot" src="' + S.preview + '" alt="Foto yang dianalisis">' +
        '<button type="button" class="btn sm retake" data-act="reset">Foto lagi</button>';
    } else {
      html = '<div class="empty">' + CAM_ICON + '<strong>Foto sampah di sini</strong>' +
        '<span>Taruh satu sampah di tengah, latar polos lebih baik.</span>' +
        '<div class="btnrow"><button type="button" class="btn primary" data-act="open-cam">' + CAM_SMALL + 'Buka kamera</button>' +
        '<button type="button" class="btn" data-act="upload">' + UP_ICON + 'Unggah foto</button></div>' +
        '<span>atau seret foto ke sini</span></div>';
    }
    if (S.busy) html += '<div class="scan" aria-hidden="true"></div>';
    st.innerHTML = html;
    if (S.camera && stream) $("#video").srcObject = stream;
  }

  /* ---------- panel jawaban ---------- */
  function ranked() {
    return Object.keys(S.result.probs).map(function (k) { return { label: k, p: S.result.probs[k] }; }).sort(function (a, b) { return b.p - a.p; });
  }

  function renderFeedback(top) {
    if (S.fb === "done") {
      return '<div class="thanks" role="status">' + CHECK + '<span>Terima kasih. ' +
        (S.fbPick ? "Koreksimu (" + CATS[S.fbPick].id + ") " : "Jawabanmu ") +
        'disimpan di perangkat ini sebagai bahan tinjauan tim, tanpa foto.</span></div>';
    }
    if (S.fb === "wrong") {
      return '<p>Seharusnya apa?</p><div class="fbrow">' + ORDER.map(function (c) {
        return '<button type="button" class="tag" data-act="fb-pick" data-c="' + c + '">' + CATS[c].id + '</button>';
      }).join("") + '</div>';
    }
    return '<p>Hasilnya sudah benar?</p><div class="fbrow">' +
      '<button type="button" class="btn sm" data-act="fb-ok">Ya, benar</button>' +
      '<button type="button" class="btn sm" data-act="fb-no">Tidak tepat</button></div>';
  }

  function renderResult() {
    var r = S.result, rk = ranked(), top = rk[0], low = r.low_confidence;
    var cat = CATS[S.pick], bin = BINS[cat.bin];
    var rows = (S.showAll ? rk : rk.slice(0, 4)).map(function (x) {
      return '<li><span>' + CATS[x.label].id + '</span><span class="track"><span class="fill" style="width:' + (x.p * 100) + '%;--c:' + BINS[CATS[x.label].bin].color + '"></span></span><span class="num">' + pct(x.p) + '</span></li>';
    }).join("");
    var cands = "";
    if (low) {
      cands = '<div class="cands" role="group" aria-label="Pilih kemungkinan yang benar">' + rk.slice(0, 2).map(function (x) {
        var b = BINS[CATS[x.label].bin];
        return '<button type="button" class="cand" data-act="pick" data-c="' + x.label + '" aria-pressed="' + (S.pick === x.label) + '" style="--c:' + b.color + '">' +
          '<b>' + CATS[x.label].id + '</b><span><i></i>' + b.name + ' · ' + pct(x.p, 0) + '</span></button>';
      }).join("") + '</div><p class="advice">Coba foto lebih dekat, taruh sampah di tengah, dan pakai latar polos. Pilih kemungkinan yang sesuai untuk melihat tempat buangnya.</p>';
    }
    return '<div class="toprow"><span class="chip ' + (low ? "warn" : "") + '">' + (low ? "Kurang yakin" : "Yakin") + ' · ' + pct(r.confidence) + '</span>' +
      '<span class="ms">' + Math.round(r.latency_ms) + ' ms di server</span></div>' +
      (low ? '<p class="maybe">Mungkin</p>' : "") +
      '<div class="answer">' + binIcon(bin.color, "") + '<div><h2 class="cls">' + cat.id + '</h2>' +
      '<p class="binline" style="--c:' + bin.color + '"><i></i>Buang ke: ' + bin.name + '</p></div></div>' +
      cands +
      '<div class="tip">' + BULB + '<p>' + cat.tip + '</p></div>' +
      '<ul class="bars">' + rows + '</ul>' +
      '<button type="button" class="link" data-act="all">' + (S.showAll ? "Tampilkan lebih sedikit" : "Lihat semua 8 material") + '</button>' +
      '<div class="fb">' + renderFeedback(top) + '</div>';
  }

  function renderPanel() {
    var p = $("#panel"), body;
    if (S.server === "error") {
      body = '<div class="wait"><h2>Server belum merespons</h2><div class="err"><b>Tidak bisa terhubung ke server.</b>' +
        '<p class="small" style="margin-top:6px;color:inherit">Periksa koneksi lalu coba lagi.</p></div>' +
        '<div class="btnrow" style="justify-content:flex-start"><button type="button" class="btn primary" data-act="retry">Coba lagi</button></div></div>';
    } else if (S.result && !S.busy) {
      body = renderResult();
    } else if (S.busy) {
      body = '<div class="wait"><h2>Menganalisis…</h2><p class="small">Foto dikirim ke server dan dianalisis. Biasanya selesai dalam beberapa detik.</p></div>';
    } else if (S.server === "checking") {
      body = '<div class="wait"><h2>Menghubungi server</h2><div class="loadbox"><div class="load"><span style="width:40%"></span></div><p class="small">Sebentar, server sedang disiapkan.</p></div></div>';
    } else {
      body = '<div class="wait"><h2>' + (S.camera ? "Arahkan kamera" : "Siap memilah") + '</h2>' +
        (S.camera ? '<p>Arahkan kamera ke satu sampah, lalu tekan tombol bulat putih.</p>' :
          '<ol class="steps"><li><b>1</b><span>Foto satu sampah, atau pilih gambar dari galeri.</span></li>' +
          '<li><b>2</b><span>Lihat jenis materialnya dan tempat sampah yang tepat.</span></li>' +
          '<li><b>3</b><span>Ikuti tips singkat supaya sampahmu bisa didaur ulang.</span></li></ol>') +
        '<p class="small">Foto dikirim ke server untuk dianalisis dan tidak disimpan.</p></div>';
    }
    p.innerHTML = body + (S.error ? '<p class="err" role="alert" id="errmsg"></p>' : "");
    if (S.error) $("#errmsg").textContent = S.error;
    var open = p.querySelector(".answer .binfig");
    if (open) requestAnimationFrame(function () { requestAnimationFrame(function () { open.classList.add("on"); }); });
    markBin();
  }

  function markBin() {
    var active = S.result && !S.busy ? CATS[S.pick].bin : null;
    document.querySelectorAll(".bincard").forEach(function (el) {
      var on = el.dataset.bin === active;
      el.classList.toggle("on", on);
      var f = el.querySelector(".binfig"); if (f) f.classList.toggle("on", on);
    });
  }

  function renderSamples() {
    var box = $("#samples");
    if (!box.children.length) {
      box.innerHTML = ORDER.map(function (c) {
        return '<button type="button" class="sample" data-act="sample" data-c="' + c + '" aria-pressed="false" aria-label="Contoh ' + CATS[c].id + '">' +
          '<img src="/static/samples/' + c + '.jpg" alt=""><span>' + CATS[c].id + '</span></button>';
      }).join("");
    }
    box.querySelectorAll(".sample").forEach(function (b) { b.setAttribute("aria-pressed", String(S.sampleKey === b.dataset.c)); });
  }

  function renderBins() {
    $("#bins").innerHTML = Object.keys(BINS).map(function (k) {
      var b = BINS[k];
      var items = ORDER.filter(function (c) { return CATS[c].bin === k; }).map(function (c) { return "<li>" + CATS[c].id + "</li>"; }).join("");
      return '<div class="bincard" data-bin="' + k + '" style="--c:' + b.color + '">' + binIcon(b.color, "") + "<h3>" + b.name + "</h3><ul>" + items + "</ul></div>";
    }).join("");
  }

  function renderStats() {
    var m = (S.model && S.model.metrics) || {}, s = S.stats || {};
    $("#stats").innerHTML =
      "<div><b>" + pct(m.test_agreement_with_teacher != null ? m.test_agreement_with_teacher : 0.9729) + "</b><span>prediksi sama dengan model 7B pada 480 citra uji</span></div>" +
      "<div><b>" + pct(m.oof_acc_vs_pseudo_labels != null ? m.oof_acc_vs_pseudo_labels : 0.9714) + "</b><span>akurasi validasi silang 5-fold terhadap pseudo-label</span></div>" +
      "<div><b>78× lebih kecil</b><span>6,7 miliar menjadi 86 juta parameter</span></div>" +
      "<div><b>" + (s.window ? Math.round(s.latency_ms_p50) + " ms" : "±0,3 detik") + "</b><span>" +
      (s.window ? "waktu proses tengah (p50) dari " + s.total_requests + " permintaan sejak server jalan" : "per foto di CPU server") + "</span></div>";
  }

  function renderAll() { renderStatus(); renderStage(); renderPanel(); }

  /* ---------- server ---------- */
  function connect() {
    S.server = "checking"; S.error = ""; renderAll();
    fetch("/api/model").then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
      .then(function (m) { S.model = m; S.server = "ready"; renderAll(); renderStats(); loadStats(); if (S.file && !S.result && !S.busy) classify(); })
      .catch(function () { S.server = "error"; renderAll(); });
  }
  function loadStats() {
    fetch("/api/stats").then(function (r) { return r.json(); }).then(function (s) { S.stats = s; renderStats(); }).catch(function () {});
  }

  function classify() {
    if (!S.file) return;
    S.busy = true; S.result = null; S.error = ""; S.fb = "idle"; S.fbPick = null; S.showAll = false;
    renderStage(); renderPanel();
    var fd = new FormData(); fd.append("file", S.file, S.file.name || "foto.jpg");
    fetch("/api/predict", { method: "POST", body: fd })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw new Error(j.detail || "Gagal memproses gambar.");
          return j;
        });
      })
      .then(function (j) {
        S.result = j; S.pick = j.label; S.busy = false;
        renderStage(); renderPanel(); loadStats();
        if (window.innerWidth < 920) requestAnimationFrame(function () { $("#panel").scrollIntoView({ behavior: "smooth", block: "start" }); });
      })
      .catch(function (e) {
        S.busy = false; S.error = e.message || "Gagal memproses gambar.";
        renderStage(); renderPanel();
      });
  }

  /* ---------- sumber foto ---------- */
  function setSource(file, sampleKey) {
    if (S.preview && S.objectUrl) URL.revokeObjectURL(S.preview);
    S.file = file; S.preview = URL.createObjectURL(file); S.objectUrl = true;
    S.sampleKey = sampleKey || null; S.result = null; S.error = "";
    renderStage(); renderSamples();
    if (S.server === "ready") classify(); else renderPanel();
  }
  function onFile(f) {
    if (!f) return;
    if (!f.type || f.type.indexOf("image/") !== 0) { S.error = "File harus berupa gambar (JPG, PNG, atau WEBP)."; renderPanel(); return; }
    if (f.size > 10 * 1024 * 1024) { S.error = "Ukuran maksimal 10 MB."; renderPanel(); return; }
    stopCamera(); setSource(f, null);
  }
  function resetAll() {
    stopCamera();
    if (S.preview && S.objectUrl) URL.revokeObjectURL(S.preview);
    S.file = null; S.preview = null; S.sampleKey = null; S.result = null; S.busy = false; S.error = "";
    renderStage(); renderSamples(); renderPanel();
  }

  /* ---------- kamera ---------- */
  function stopCamera() {
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null; S.camera = false;
  }
  function openCamera() {
    S.error = "";
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $("#cam").click(); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false })
      .then(function (s) { stream = s; S.result = null; S.camera = true; renderStage(); renderPanel(); })
      .catch(function (e) {
        if (e && e.name === "NotAllowedError") { S.error = "Izin kamera ditolak. Izinkan kamera di pengaturan browser, atau pilih foto dari galeri."; renderPanel(); }
        else $("#cam").click();
      });
  }
  function snap() {
    var v = $("#video");
    if (!v || !v.videoWidth) return;
    var c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext("2d").drawImage(v, 0, 0);
    c.toBlob(function (blob) {
      stopCamera();
      setSource(new File([blob], "kamera.jpg", { type: "image/jpeg" }), null);
    }, "image/jpeg", 0.92);
  }
  function pickSample(c) {
    stopCamera();
    fetch("/static/samples/" + c + ".jpg").then(function (r) { return r.blob(); })
      .then(function (blob) { setSource(new File([blob], c + ".jpg", { type: "image/jpeg" }), c); })
      .catch(function () { S.error = "Gagal memuat contoh foto."; renderPanel(); });
  }

  /* ---------- peristiwa ---------- */
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-act]"); if (!t) return;
    var a = t.dataset.act;
    if (a === "upload") $("#file").click();
    else if (a === "open-cam") openCamera();
    else if (a === "cam-cancel") { stopCamera(); renderStage(); renderPanel(); }
    else if (a === "snap") snap();
    else if (a === "reset") resetAll();
    else if (a === "sample") pickSample(t.dataset.c);
    else if (a === "retry") connect();
    else if (a === "pick") { S.pick = t.dataset.c; renderPanel(); }
    else if (a === "all") { S.showAll = !S.showAll; renderPanel(); }
    else if (a === "fb-ok") { saveFeedback(S.result.label, S.result.confidence, null); S.fb = "done"; S.fbPick = null; renderPanel(); }
    else if (a === "fb-no") { S.fb = "wrong"; renderPanel(); }
    else if (a === "fb-pick") { saveFeedback(S.result.label, S.result.confidence, t.dataset.c); S.fb = "done"; S.fbPick = t.dataset.c; renderPanel(); }
  });
  $("#file").addEventListener("change", function (e) { onFile(e.target.files[0]); e.target.value = ""; });
  $("#cam").addEventListener("change", function (e) { onFile(e.target.files[0]); e.target.value = ""; });
  var stage = $("#stage");
  stage.addEventListener("dragover", function (e) { e.preventDefault(); stage.classList.add("over"); });
  stage.addEventListener("dragleave", function () { stage.classList.remove("over"); });
  stage.addEventListener("drop", function (e) { e.preventDefault(); stage.classList.remove("over"); onFile(e.dataTransfer.files[0]); });
  $("#theme").addEventListener("click", function () {
    var root = document.documentElement;
    var dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    var next = dark ? "light" : "dark";
    root.dataset.theme = next;
    try { localStorage.setItem("pilah-theme", next); } catch (e) {}
  });
  window.addEventListener("pagehide", stopCamera);

  /* ---------- mulai ---------- */
  $("#logo").innerHTML = binIcon("var(--bin-green)", "");
  renderBins(); renderSamples(); renderStats(); renderAll(); connect();
})();
