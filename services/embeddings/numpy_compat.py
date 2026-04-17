from __future__ import annotations

import numpy as np

_LEGACY_ALIASES: dict[str, object] = {
    "bool": np.bool_,
    "int": int,
    "float": float,
    "complex": complex,
    "object": object,
}

for alias, target in _LEGACY_ALIASES.items():
    if alias not in np.__dict__:
        setattr(np, alias, target)
