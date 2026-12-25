FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_DEFAULT_TIMEOUT=120 \
    PIP_RETRIES=10 \
    MODEL_CACHE_DIR=/models \
    MEDIA_DIR=/media \
    # Point every model library at the shared, mounted cache.
    HF_HOME=/models/huggingface \
    U2NET_HOME=/models/u2net \
    TORCH_HOME=/models/torch \
    XDG_CACHE_HOME=/models/cache

WORKDIR /app

COPY requirements.txt requirements-dev.txt ./
RUN pip install -r requirements.txt -r requirements-dev.txt

COPY . .

RUN useradd --create-home --uid 1000 app && mkdir -p /models /media && chown app:app /models /media
USER app

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
