#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const embeddingsDir = path.join(repoRoot, 'services', 'embeddings');
const runnerPath = path.join(embeddingsDir, 'scripts', 'run-local.py');
const logDir = path.join(embeddingsDir, 'logs');
const logPath = path.join(logDir, 'dev.log');
const pidPath = path.join(logDir, 'dev.pid');

const logPrefix = '[dev]';
const defaultServiceUrl = 'http://localhost:5050';
const defaultHost = '127.0.0.1';
const defaultPort = 5050;
const skipFlag = process.env.SKIP_EMBEDDINGS_DEV === '1';
const providedServiceUrl = process.env.EMBEDDINGS_SERVICE_URL;
const serviceUrl = providedServiceUrl?.trim() ? providedServiceUrl.trim() : defaultServiceUrl;
const mode = (process.env.EMBEDDINGS_DEV_MODE || 'local').trim().toLowerCase();
const healthUrl = buildHealthUrl(serviceUrl);
const timeoutMs = getStartupTimeoutMs();
const pollIntervalMs = 1_000;

if (skipFlag) {
    console.log(`${logPrefix} SKIP_EMBEDDINGS_DEV=1 - skipping embeddings service startup.`);
    process.exit(0);
}

if (!shouldManageLocally(serviceUrl)) {
    console.log(`${logPrefix} EMBEDDINGS_SERVICE_URL=${serviceUrl} (non-localhost) - assuming remote service, skipping auto startup.`);
    process.exit(0);
}

const ensureEmbeddings = async () => {
    if (await isHealthy(healthUrl)) {
        console.log(`${logPrefix} Embeddings service already healthy at ${healthUrl}.`);
        return;
    }

    let trackedPid = null;
    if (mode === 'docker') {
        const startSucceeded = startEmbeddingsContainer();
        if (!startSucceeded) {
            exitWithError(`${logPrefix} Failed to start embeddings service with Docker. Check Docker Desktop or set EMBEDDINGS_DEV_MODE=local.`);
        }
    } else {
        trackedPid = await startLocalEmbeddingsProcess();
        if (!trackedPid) {
            exitWithError(`${logPrefix} Failed to start local embeddings service. Check ${relativePath(logPath)} for details.`);
        }
    }

    const ready = await waitForHealth(healthUrl, timeoutMs, pollIntervalMs, trackedPid);
    if (!ready) {
        const modeHint = mode === 'docker'
            ? 'Check Docker build output and retry.'
            : `Check ${relativePath(logPath)} for startup errors.`;
        exitWithError(`${logPrefix} Embeddings service did not become healthy within ${timeoutMs / 1000}s. ${modeHint}`);
    }

    console.log(`${logPrefix} Embeddings service is healthy at ${healthUrl}.`);
};

ensureEmbeddings()
    .then(() => process.exit(0))
    .catch((error) => {
        const message = error instanceof Error ? error.message : String(error);
        exitWithError(`${logPrefix} Unexpected error ensuring embeddings service: ${message}`);
    });

function shouldManageLocally(urlString) {
    try {
        const url = new URL(urlString);
        const hostname = url.hostname.toLowerCase();
        return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
    } catch {
        return false;
    }
}

function buildHealthUrl(baseUrl) {
    const trimmed = baseUrl.replace(/\/+$/, '');
    return `${trimmed}/health`;
}

function getStartupTimeoutMs() {
    const raw = process.env.EMBEDDINGS_DEV_TIMEOUT_MS?.trim();
    if (!raw) {
        return 180_000;
    }

    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 1_000) {
        console.warn(`${logPrefix} Invalid EMBEDDINGS_DEV_TIMEOUT_MS=${raw}; falling back to 180000ms.`);
        return 180_000;
    }

    return parsed;
}

async function isHealthy(url) {
    try {
        const response = await fetch(url, { signal: AbortSignal.timeout(2_000) });
        if (!response.ok) {
            return false;
        }
        const data = await response.json().catch(() => ({}));
        return data && data.status === 'ok' && data.models_loaded !== false;
    } catch {
        return false;
    }
}

async function waitForHealth(url, timeout, interval, trackedPid) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
        if (await isHealthy(url)) {
            return true;
        }
        if (trackedPid && !isProcessAlive(trackedPid)) {
            return false;
        }
        await delay(interval);
    }
    return false;
}

function readPid() {
    try {
        const raw = fs.readFileSync(pidPath, 'utf8').trim();
        const pid = Number(raw);
        return Number.isInteger(pid) && pid > 0 ? pid : null;
    } catch {
        return null;
    }
}

function isProcessAlive(pid) {
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

async function startLocalEmbeddingsProcess() {
    fs.mkdirSync(logDir, { recursive: true });

    const existingPid = readPid();
    if (existingPid && isProcessAlive(existingPid)) {
        console.log(`${logPrefix} Waiting for existing local embeddings process (${existingPid}) to become healthy...`);
        return existingPid;
    }

    if (existingPid) {
        fs.rmSync(pidPath, { force: true });
    }

    const pythonBin = resolvePythonBin();
    const out = fs.openSync(logPath, 'a');

    try {
        const child = spawn(
            pythonBin,
            [runnerPath, '--host', defaultHost, '--port', String(defaultPort)],
            {
                cwd: repoRoot,
                detached: true,
                stdio: ['ignore', out, out],
                env: {
                    ...process.env,
                    PYTHONUNBUFFERED: '1',
                },
            },
        );

        const spawned = await new Promise((resolve) => {
            child.once('spawn', () => resolve({ ok: true }));
            child.once('error', (error) => resolve({ ok: false, error }));
        });

        if (!spawned.ok || !child.pid) {
            const detail = spawned.ok ? 'unknown startup failure' : formatChildProcessError(spawned.error, pythonBin);
            console.error(`${logPrefix} ${detail}`);
            return null;
        }

        child.unref();
        fs.writeFileSync(pidPath, `${child.pid}\n`, 'utf8');
        console.log(`${logPrefix} Starting local embeddings service via ${relativePath(runnerPath)} (pid ${child.pid}). Logs: ${relativePath(logPath)}`);
        return child.pid;
    } finally {
        fs.closeSync(out);
    }
}

function resolvePythonBin() {
    const override = process.env.EMBEDDINGS_PYTHON_BIN?.trim();
    if (override) {
        return override;
    }

    return process.platform === 'win32' ? 'python' : 'python3';
}

function formatChildProcessError(error, command) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
        return `Could not find Python executable \`${command}\`. Set EMBEDDINGS_PYTHON_BIN to a valid interpreter path.`;
    }

    const message = error instanceof Error ? error.message : String(error);
    return `Failed to start local embeddings service with \`${command}\`: ${message}`;
}

function startEmbeddingsContainer() {
    const candidates = [
        { command: 'docker', args: ['compose', 'up', '-d', 'embeddings'], label: 'docker compose up -d embeddings' },
        { command: 'docker-compose', args: ['up', '-d', 'embeddings'], label: 'docker-compose up -d embeddings' },
    ];

    let sawMissingBinary = false;

    for (const candidate of candidates) {
        const result = spawnSync(candidate.command, candidate.args, { stdio: 'inherit' });

        if (result.error) {
            if (result.error.code === 'ENOENT') {
                sawMissingBinary = true;
                continue;
            }
            console.error(`${logPrefix} Failed to execute ${candidate.label}: ${result.error.message}`);
            return false;
        }

        if (typeof result.status === 'number' && result.status !== 0) {
            console.error(`${logPrefix} ${candidate.label} exited with code ${result.status}.`);
            continue;
        }

        return true;
    }

    if (sawMissingBinary) {
        console.error(`${logPrefix} Could not find \`docker compose\` or \`docker-compose\` in PATH.`);
    }

    return false;
}

function relativePath(targetPath) {
    return path.relative(repoRoot, targetPath) || targetPath;
}

function exitWithError(message) {
    console.error(message);
    process.exit(1);
}
