FROM python:3.11-slim-bookworm

WORKDIR /app

ENV PYTHONUNBUFFERED=1

# System dependencies for audio processing and native Python builds
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        build-essential \
        libsndfile1 \
        ffmpeg

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && apt-get purge -y build-essential \
    && apt-get autoremove -y \
    && rm -rf /var/lib/apt/lists/*

# Pre-download models for faster startup
RUN python -c "from resemblyzer import VoiceEncoder; VoiceEncoder()"
RUN python -c "import insightface; app = insightface.app.FaceAnalysis(name='buffalo_l', providers=['CPUExecutionProvider']); app.prepare(ctx_id=0, det_size=(640, 640))"

COPY . .

EXPOSE 5050

HEALTHCHECK --interval=30s --timeout=10s --retries=3 \
    CMD python -c "import json, os, urllib.request; port=os.environ.get('PORT','5050'); data=json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/health')); assert data.get('status') == 'ok' and data.get('models_loaded') is True"

CMD uvicorn main:app --host 0.0.0.0 --port ${PORT:-5050}
