# Serving image: ONNX Runtime on CPU, no torch. Works locally and as a Hugging Face Docker Space.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    MODEL_DIR=/app/model LOG_DIR=/tmp/logs PORT=7860

RUN useradd -m -u 1000 user
WORKDIR /app/app

COPY app/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt

COPY --chown=user app/ /app/app/
COPY --chown=user artifacts/model/ /app/model/

USER user
EXPOSE 7860
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request;urllib.request.urlopen('http://localhost:7860/api/health')"
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT}"]
