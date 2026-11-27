"""Preprocessing and head shared by training and serving, so both see identical inputs.

Mirrors the preliminary notebook: EXIF-rotate -> RGB -> noise estimate (|gray - median3|)
-> Non-Local Means denoise when noise_sigma > 6 -> resize 224 -> ImageNet normalize.
Feature = L2-normalize([CLS || mean(patch tokens)]) from a frozen DINOv3 backbone.
"""
from __future__ import annotations

import numpy as np
from PIL import Image, ImageOps

try:
    import cv2
except Exception:  # pragma: no cover
    cv2 = None

CLASSES = ["cardboard", "electronic", "foodwaste", "glass", "metal", "paper", "plastic", "textile"]
IMG_SIZE = 224
NOISE_SIGMA_THRESHOLD = 6.0
DENOISE_H = 10
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def load_rgb(fp) -> Image.Image:
    img = Image.open(fp)
    img = ImageOps.exif_transpose(img)
    img.load()
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        img = img.convert("RGBA")
        bg = Image.new("RGB", img.size, (255, 255, 255))
        bg.paste(img, mask=img.split()[-1])
        return bg
    return img.convert("RGB")


def noise_sigma(img: Image.Image) -> float:
    g = np.asarray(img.convert("L"), dtype=np.float32)
    if cv2 is not None:
        gb = cv2.medianBlur(g.astype(np.uint8), 3).astype(np.float32)
    else:
        from PIL import ImageFilter
        gb = np.asarray(img.convert("L").filter(ImageFilter.MedianFilter(3)), dtype=np.float32)
    return float(np.abs(g - gb).mean())


def denoise(img: Image.Image) -> Image.Image:
    if cv2 is None:
        from PIL import ImageFilter
        return img.filter(ImageFilter.MedianFilter(5))
    arr = cv2.cvtColor(np.asarray(img), cv2.COLOR_RGB2BGR)
    den = cv2.fastNlMeansDenoisingColored(arr, None, DENOISE_H, DENOISE_H, 7, 21)
    return Image.fromarray(cv2.cvtColor(den, cv2.COLOR_BGR2RGB))


def clean(img: Image.Image) -> tuple[Image.Image, float, bool]:
    s = noise_sigma(img)
    if s > NOISE_SIGMA_THRESHOLD:
        return denoise(img), s, True
    return img, s, False


def to_tensor(img: Image.Image) -> np.ndarray:
    """PIL RGB -> float32 [1, 3, 224, 224]."""
    x = np.asarray(img.resize((IMG_SIZE, IMG_SIZE), Image.BILINEAR), dtype=np.float32) / 255.0
    x = (x - MEAN) / STD
    return x.transpose(2, 0, 1)[None].astype(np.float32)


class LinearHead:
    """StandardScaler + multinomial logistic regression, evaluated in NumPy."""

    def __init__(self, path):
        z = np.load(path)
        self.mean, self.scale = z["mean"], z["scale"]
        self.coef, self.intercept = z["coef"], z["intercept"]

    def predict_proba(self, feats: np.ndarray) -> np.ndarray:
        x = (feats - self.mean) / self.scale
        logits = x @ self.coef.T + self.intercept
        logits -= logits.max(1, keepdims=True)
        p = np.exp(logits)
        return p / p.sum(1, keepdims=True)
