"use client";

import BinIcon from "./BinIcon";
import { pct } from "../lib/format";

function statusText(status) {
  if (status.phase === "ready") return "Model siap · jalan di perangkatmu";
  if (status.phase === "error") return "Model gagal dimuat";
  if (status.cached) return "Memuat model dari cache";
  if (status.phase === "loading" && status.progress > 0) return `Mengunduh model · ${pct(status.progress, 0)}`;
  return "Menyiapkan model";
}

function toggleTheme() {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  const next = dark ? "light" : "dark";
  root.dataset.theme = next;
  try {
    localStorage.setItem("pilah-theme", next);
  } catch {}
}

export default function Header({ status }) {
  const cls = status.phase === "ready" ? "ready" : status.phase === "error" ? "err" : "load";
  return (
    <header className="band nav">
      <div className="in navrow">
        <a href="#coba" className="brand">
          <BinIcon color="var(--bin-green)" /> Pilah Sampah AI
        </a>
        <div className="pillrow">
          <span className={`pill ${cls}`} role="status">
            <i className="dot" />
            {statusText(status)}
          </span>
          <button type="button" className="theme" onClick={toggleTheme} aria-label="Ganti tema terang atau gelap">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}
