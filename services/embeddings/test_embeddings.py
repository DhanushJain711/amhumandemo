from __future__ import annotations

from dataclasses import dataclass
from typing import List

import numpy as np
import pytest
from PIL import Image

try:
    from services.embeddings import face_embedder as face_module
    from services.embeddings import voice_embedder as voice_module
except ImportError:
    import face_embedder as face_module  # type: ignore[no-redef]
    import voice_embedder as voice_module  # type: ignore[no-redef]


def test_numpy_compat_restores_removed_aliases(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.delattr(np, "bool", raising=False)

    try:
        from services.embeddings import numpy_compat as compat_module
    except ImportError:
        import numpy_compat as compat_module  # type: ignore[no-redef]

    import importlib

    importlib.reload(compat_module)

    assert hasattr(np, "bool")
    assert np.bool is np.bool_


@dataclass
class DummyFace:
    bbox: List[float]
    normed_embedding: np.ndarray


class DummyFaceAnalysis:
    def __init__(self, faces: List[DummyFace]):
        self._faces = faces

    def prepare(self, *_, **__) -> None:
        return None

    def get(self, _img) -> List[DummyFace]:
        return self._faces


@pytest.fixture
def face_embedder_stub(monkeypatch: pytest.MonkeyPatch) -> tuple[List[DummyFace], face_module.FaceEmbedder]:
    faces: List[DummyFace] = []

    def factory(*args, **kwargs):  # type: ignore[override]
        return DummyFaceAnalysis(faces)

    monkeypatch.setattr(face_module.insightface.app, "FaceAnalysis", factory)
    embedder = face_module.FaceEmbedder()
    return faces, embedder


def test_face_embedding_dimension_and_norm(face_embedder_stub):
    faces, embedder = face_embedder_stub
    vector = np.ones(512, dtype=np.float32) / np.sqrt(512.0)
    faces.append(DummyFace(bbox=[0, 0, 10, 10], normed_embedding=vector))

    image = Image.new("RGB", (64, 64), color="white")
    result = embedder.extract(image)
    assert result is not None
    arr = np.asarray(result, dtype=np.float32)
    assert arr.shape[0] == 512
    assert np.isclose(np.linalg.norm(arr), 1.0, atol=1e-3)


def test_face_embedding_selects_largest_face(face_embedder_stub):
    faces, embedder = face_embedder_stub
    small = np.zeros(512, dtype=np.float32)
    large = np.ones(512, dtype=np.float32)
    faces.extend([
        DummyFace(bbox=[0, 0, 5, 5], normed_embedding=small),
        DummyFace(bbox=[0, 0, 20, 20], normed_embedding=large),
    ])

    image = Image.new("RGB", (128, 128), color="white")
    result = embedder.extract(image)
    assert result is not None
    assert np.allclose(result, large)


def test_face_embedding_handles_no_face(face_embedder_stub):
    faces, embedder = face_embedder_stub
    faces.clear()

    image = Image.new("RGB", (64, 64), color="white")
    assert embedder.extract(image) is None


@pytest.fixture
def voice_embedder_stub(monkeypatch: pytest.MonkeyPatch):
    embedded = np.linspace(0, 1, 256, dtype=np.float32)
    load_calls = {"count": 0}

    class DummyEncoder:
        def embed_utterance(self, wav: np.ndarray) -> np.ndarray:
            return embedded

    def fake_load(path, sr=16000, mono=True):  # type: ignore[override]
        load_calls["count"] += 1
        return np.ones(48000, dtype=np.float32), sr

    def fake_preprocess(path):  # type: ignore[override]
        return np.ones(32000, dtype=np.float32)

    monkeypatch.setattr(voice_module, "VoiceEncoder", lambda: DummyEncoder())
    monkeypatch.setattr(voice_module.librosa, "load", fake_load)
    monkeypatch.setattr(voice_module, "preprocess_wav", fake_preprocess)
    monkeypatch.setattr(voice_module.sf, "write", lambda *args, **kwargs: None)

    embedder = voice_module.VoiceEmbedder()
    return embedder, load_calls, embedded


def test_voice_embedding_dimension(voice_embedder_stub):
    embedder, _calls, embedded = voice_embedder_stub
    result = embedder.extract(b"fake-bytes", "wav")
    assert result is not None
    assert len(result) == 256
    assert np.allclose(result, embedded)


def test_voice_embedding_converts_webm(voice_embedder_stub):
    embedder, calls, _embedded = voice_embedder_stub
    calls["count"] = 0
    result = embedder.extract(b"fake-bytes", "webm")
    assert result is not None
    assert calls["count"] == 1  # conversion triggered


def test_voice_embedding_rejects_short_audio(monkeypatch: pytest.MonkeyPatch):
    class DummyEncoder:
        def embed_utterance(self, wav: np.ndarray) -> np.ndarray:
            return np.ones(256, dtype=np.float32)

    def fake_preprocess(path):  # type: ignore[override]
        return np.ones(8000, dtype=np.float32)

    monkeypatch.setattr(voice_module, "VoiceEncoder", lambda: DummyEncoder())
    monkeypatch.setattr(voice_module, "preprocess_wav", fake_preprocess)
    monkeypatch.setattr(voice_module, "librosa", object())
    monkeypatch.setattr(voice_module.sf, "write", lambda *args, **kwargs: None)

    embedder = voice_module.VoiceEmbedder()
    assert embedder.extract(b"fake", "wav") is None
