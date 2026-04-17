from __future__ import annotations

import os
import tempfile
from pathlib import Path
from typing import Optional, Sequence

import librosa
import numpy as np
import soundfile as sf

try:
    from . import numpy_compat  # noqa: F401
except ImportError:
    import numpy_compat  # type: ignore # noqa: F401

from resemblyzer import VoiceEncoder, preprocess_wav


class VoiceEmbedder:
    """Produces 256-dimensional speaker embeddings from audio bytes."""

    _CONVERTIBLE_FORMATS = {"webm", "ogg", "mp4"}

    def __init__(self) -> None:
        self._encoder = VoiceEncoder()
        self._ready = True

    @property
    def is_ready(self) -> bool:
        return self._ready

    def extract(self, audio_bytes: bytes, file_extension: str) -> Optional[Sequence[float]]:
        extension = file_extension.lower().lstrip(".")
        if not extension:
            extension = "wav"

        temp_files: list[str] = []
        try:
            with tempfile.NamedTemporaryFile(suffix=f".{extension}", delete=False) as input_file:
                input_file.write(audio_bytes)
                input_path = input_file.name
            temp_files.append(input_path)

            path_to_process = input_path
            try:
                if extension in self._CONVERTIBLE_FORMATS:
                    audio, sr = librosa.load(input_path, sr=16000, mono=True)
                    wav_path = f"{input_path}.wav"
                    sf.write(wav_path, audio, 16000)
                    temp_files.append(wav_path)
                    path_to_process = wav_path

                wav = preprocess_wav(Path(path_to_process))
            except Exception:
                return None

            if len(wav) < 16000:
                return None

            embedding = self._encoder.embed_utterance(wav)
            return np.asarray(embedding, dtype=np.float32).tolist()
        finally:
            for temp_path in temp_files:
                try:
                    os.unlink(temp_path)
                except FileNotFoundError:
                    continue
