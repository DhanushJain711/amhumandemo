from __future__ import annotations

from typing import List, Optional

import insightface
import numpy as np
from PIL import Image


class FaceEmbedder:
    """Produces 512-dimensional ArcFace embeddings from PIL images."""

    def __init__(self) -> None:
        self._app = insightface.app.FaceAnalysis(
            name="buffalo_l",
            providers=["CPUExecutionProvider"],
        )
        # Prepare loads detection + recognition models into memory.
        self._app.prepare(ctx_id=0, det_size=(640, 640))
        self._ready = True

    @property
    def is_ready(self) -> bool:
        return self._ready

    def extract(self, image: Image.Image) -> Optional[List[float]]:
        rgb = image.convert("RGB")
        img_array = np.asarray(rgb)
        if img_array.ndim != 3 or img_array.shape[2] != 3:
            return None

        img_bgr = img_array[:, :, ::-1]
        faces = self._app.get(img_bgr)
        if not faces:
            return None

        if len(faces) > 1:
            faces = sorted(
                faces,
                key=lambda face: (face.bbox[2] - face.bbox[0]) * (face.bbox[3] - face.bbox[1]),
                reverse=True,
            )

        embedding = getattr(faces[0], "normed_embedding", None)
        if embedding is None:
            return None

        return embedding.tolist()
