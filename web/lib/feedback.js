// "Hasilnya sudah benar?" answers are kept on this device only (localStorage).
// No photo and no network request is involved; the list is a source for later review.
const KEY = "pilah-feedback";
const MAX = 200;

export function saveFeedback({ predicted, confidence, corrected }) {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || "[]");
    list.push({ t: Date.now(), predicted, confidence: Math.round(confidence * 1000) / 1000, corrected: corrected || null });
    localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)));
    return true;
  } catch {
    return false;
  }
}
