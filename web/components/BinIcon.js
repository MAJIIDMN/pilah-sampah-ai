// A colour-coded waste bin. `open` lifts the lid (used for the answer).
export default function BinIcon({ color, open = false, width }) {
  return (
    <span className={`binfig${open ? " on" : ""}`} style={{ "--c": color, ...(width ? { width } : null) }} aria-hidden="true">
      <svg viewBox="0 0 64 76">
        <g className="lid">
          <rect x="6" y="10" width="52" height="9" rx="3" />
          <rect x="24" y="3" width="16" height="8" rx="3" opacity=".75" />
        </g>
        <path className="body" d="M10 23h44l-4 45a5 5 0 0 1-5 4.6H19a5 5 0 0 1-5-4.6z" />
        <path d="M24 31v31M32 31v31M40 31v31" stroke="rgba(0,0,0,.22)" strokeWidth="3" strokeLinecap="round" fill="none" />
      </svg>
    </span>
  );
}
