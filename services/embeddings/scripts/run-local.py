#!/usr/bin/env python3

from __future__ import annotations

import argparse
import hashlib
import os
import shutil
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
VENV_DIR = ROOT / ".venv"
STAMP_FILE = VENV_DIR / ".requirements.stamp"
REQUIREMENTS_FILE = ROOT / "requirements.txt"
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 5050


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run embeddings service locally without Docker.")
    parser.add_argument("--ensure-only", action="store_true", help="Create venv and install deps, then exit.")
    parser.add_argument("--host", default=DEFAULT_HOST, help="Host to bind uvicorn to (default: %(default)s).")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="Port to bind uvicorn to (default: %(default)s).")
    return parser.parse_args()


def compute_checksum(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def resolve_python_bin() -> str:
    override = os.environ.get("EMBEDDINGS_PYTHON_BIN")
    if override:
        return override

    candidates = [
        "python3.12",
        "python3.11",
        "python3.10",
        "python3.9",
        "python3",
        sys.executable,
    ]

    for candidate in candidates:
        try:
            result = subprocess.run(
                [candidate, "-c", "import sys; print(f'{sys.version_info[0]}.{sys.version_info[1]}')"],
                check=True,
                capture_output=True,
                text=True,
            )
        except (FileNotFoundError, subprocess.CalledProcessError):
            continue

        version = result.stdout.strip()
        if version in {"3.9", "3.10", "3.11", "3.12"}:
            return candidate

    return sys.executable


def venv_python_path() -> Path:
    if os.name == "nt":
        return VENV_DIR / "Scripts" / "python.exe"
    return VENV_DIR / "bin" / "python"


def ensure_venv(python_bin: str) -> None:
    if not VENV_DIR.exists():
        print("[embeddings] Creating local venv...", flush=True)
        subprocess.run([python_bin, "-m", "venv", str(VENV_DIR)], check=True)
        return

    current_python = venv_python_path()
    if not current_python.exists():
        print("[embeddings] Recreating broken local venv...", flush=True)
        shutil.rmtree(VENV_DIR, ignore_errors=True)
        subprocess.run([python_bin, "-m", "venv", str(VENV_DIR)], check=True)
        return

    target_version = get_python_version(python_bin)
    current_version = get_python_version(str(current_python))

    if target_version != current_version:
        print(
            f"[embeddings] Recreating local venv to use Python {target_version} instead of {current_version}...",
            flush=True,
        )
        shutil.rmtree(VENV_DIR, ignore_errors=True)
        subprocess.run([python_bin, "-m", "venv", str(VENV_DIR)], check=True)
        STAMP_FILE.unlink(missing_ok=True)


def get_python_version(python_bin: str) -> str:
    result = subprocess.run(
        [python_bin, "-c", "import sys; print(f'{sys.version_info[0]}.{sys.version_info[1]}')"],
        check=True,
        capture_output=True,
        text=True,
    )
    return result.stdout.strip()


def build_native_python_env() -> dict[str, str]:
    env = os.environ.copy()

    if os.name == "nt":
        return env

    try:
        sdk_path = (
            subprocess.run(
                ["xcrun", "--show-sdk-path"],
                check=True,
                capture_output=True,
                text=True,
            )
            .stdout.strip()
        )
    except (FileNotFoundError, subprocess.CalledProcessError):
        return env

    if not sdk_path:
        return env

    cxx_include = Path(sdk_path) / "usr" / "include" / "c++" / "v1"
    if not cxx_include.exists():
        return env

    env.setdefault("SDKROOT", sdk_path)
    env["CPLUS_INCLUDE_PATH"] = append_env_path(env.get("CPLUS_INCLUDE_PATH"), str(cxx_include))

    compiler_flags = f"-isysroot {sdk_path} -I{cxx_include}"
    env["CPPFLAGS"] = append_env_flags(env.get("CPPFLAGS"), compiler_flags)
    env["CFLAGS"] = append_env_flags(env.get("CFLAGS"), compiler_flags)
    env["CXXFLAGS"] = append_env_flags(env.get("CXXFLAGS"), compiler_flags)
    return env


def append_env_path(existing: str | None, value: str) -> str:
    if not existing:
        return value

    paths = existing.split(os.pathsep)
    if value in paths:
        return existing
    return os.pathsep.join([existing, value])


def append_env_flags(existing: str | None, value: str) -> str:
    if not existing:
        return value
    if value in existing:
        return existing
    return f"{existing} {value}"


def ensure_requirements() -> None:
    checksum = compute_checksum(REQUIREMENTS_FILE)
    if STAMP_FILE.exists() and STAMP_FILE.read_text().strip() == checksum:
        return

    python_in_venv = venv_python_path()
    build_env = build_native_python_env()
    print("[embeddings] Installing Python dependencies...", flush=True)
    subprocess.run([str(python_in_venv), "-m", "pip", "install", "--upgrade", "pip"], check=True, env=build_env)
    subprocess.run(
        [str(python_in_venv), "-m", "pip", "install", "--no-cache-dir", "-r", str(REQUIREMENTS_FILE)],
        check=True,
        env=build_env,
    )
    STAMP_FILE.write_text(checksum)


def exec_uvicorn(host: str, port: int) -> int:
    python_in_venv = venv_python_path()
    env = os.environ.copy()
    env.setdefault("PYTHONUNBUFFERED", "1")
    os.chdir(ROOT)
    print(f"[embeddings] Launching uvicorn on http://{host}:{port}...", flush=True)
    os.execvpe(
        str(python_in_venv),
        [
            str(python_in_venv),
            "-m",
            "uvicorn",
            "main:app",
            "--host",
            host,
            "--port",
            str(port),
        ],
        env,
    )


def main() -> int:
    args = parse_args()
    python_bin = resolve_python_bin()
    ensure_venv(python_bin)
    ensure_requirements()
    if args.ensure_only:
        return 0
    return exec_uvicorn(args.host, args.port)


if __name__ == "__main__":
    raise SystemExit(main())
