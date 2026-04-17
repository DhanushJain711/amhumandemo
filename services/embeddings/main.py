from __future__ import annotations

import io
import os
from typing import Dict, Final, Optional

from fastapi import Depends, FastAPI, File, HTTPException, UploadFile, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from PIL import Image, UnidentifiedImageError

from face_embedder import FaceEmbedder
from voice_embedder import VoiceEmbedder

app = FastAPI(title="AmHuman Embeddings Service", version="0.1.0")

# ── API Key Auth (optional — skipped if API_KEY env var is not set) ────
_API_KEY = os.environ.get("API_KEY")
_bearer_scheme = HTTPBearer(auto_error=False)


async def verify_api_key(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer_scheme),
) -> None:
    if _API_KEY is None:
        return  # No key configured — allow all (local dev)
    if credentials is None or credentials.credentials != _API_KEY:
        raise HTTPException(status_code=401, detail="Invalid or missing API key")

face_embedder = FaceEmbedder()
voice_embedder = VoiceEmbedder()

IMAGE_TYPES: Final[set[str]] = {"image/jpeg", "image/png"}
AUDIO_TYPES: Final[set[str]] = {
    "audio/wav",
    "audio/x-wav",
    "audio/webm",
    "video/webm",
    "audio/ogg",
    "application/ogg",
    "audio/mp4",
    "video/mp4",
}
MAX_IMAGE_BYTES: Final[int] = 2 * 1024 * 1024
MAX_AUDIO_BYTES: Final[int] = 5 * 1024 * 1024

AUDIO_EXTENSION_MAP: Final[Dict[str, str]] = {
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/webm": "webm",
    "video/webm": "webm",
    "audio/ogg": "ogg",
    "application/ogg": "ogg",
    "audio/mp4": "mp4",
    "video/mp4": "mp4",
}


@app.get("/health")
def health() -> Dict[str, object]:
    return {
        "status": "ok",
        "models_loaded": face_embedder.is_ready and voice_embedder.is_ready,
    }


def _raise(detail: str, status_code: int = status.HTTP_422_UNPROCESSABLE_ENTITY) -> None:
    raise HTTPException(status_code=status_code, detail=detail)


def _read_upload(upload: UploadFile, limit: int, allowed_types: set[str]) -> bytes:
    if upload.content_type not in allowed_types:
        _raise(f"Unsupported content type: {upload.content_type}", status.HTTP_415_UNSUPPORTED_MEDIA_TYPE)

    data = upload.file.read(limit + 1)
    if len(data) > limit:
        _raise("Uploaded file is too large")
    if not data:
        _raise("Uploaded file is empty")
    return data


def _infer_extension(upload: UploadFile) -> str:
    if upload.filename:
        name = upload.filename
        if "." in name:
            return name.rsplit(".", 1)[1]
    return AUDIO_EXTENSION_MAP.get(upload.content_type or "", "wav")


@app.post("/embed/face", dependencies=[Depends(verify_api_key)])
def embed_face(file: UploadFile = File(...)) -> Dict[str, object]:
    payload = _read_upload(file, MAX_IMAGE_BYTES, IMAGE_TYPES)
    try:
        image = Image.open(io.BytesIO(payload))
    except UnidentifiedImageError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid image file") from exc

    embedding = face_embedder.extract(image)
    if embedding is None:
        _raise("No face detected in image")

    return {
        "embedding": embedding,
        "dimensions": len(embedding),
        "model": "arcface_r100",
    }


@app.post("/embed/voice", dependencies=[Depends(verify_api_key)])
def embed_voice(file: UploadFile = File(...)) -> Dict[str, object]:
    payload = _read_upload(file, MAX_AUDIO_BYTES, AUDIO_TYPES)
    extension = _infer_extension(file)

    embedding = voice_embedder.extract(payload, extension)
    if embedding is None:
        _raise("Audio too short or contains no discernible speech")

    return {
        "embedding": list(embedding),
        "dimensions": len(embedding),
        "model": "resemblyzer",
    }
