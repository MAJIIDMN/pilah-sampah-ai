// Indonesian number format: "98,2%".
export const pct = (v, d = 1) => `${(v * 100).toFixed(d).replace(".", ",")}%`;

// Below this top-class probability the UI asks for a better photo instead of giving a flat answer.
// Matches LOW_CONF_THRESHOLD (0.60) in the FastAPI service.
export const LOW_CONFIDENCE = 0.6;
