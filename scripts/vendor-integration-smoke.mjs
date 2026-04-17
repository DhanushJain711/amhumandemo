#!/usr/bin/env node
/**
 * Vendor integration smoke checks against a running API.
 * Run with API up: `pnpm test:vendor-smoke`
 *
 * Env:
 *   API_URL — base URL (default http://localhost:4000)
 *   VENDOR_TEST_PUBLISHABLE_KEY — optional; if set, runs initiate + status with test_approve path
 *   VENDOR_SECRET_KEY — optional; if set with a valid token, runs validate (usually skip in smoke)
 */

const API = (process.env.API_URL || 'http://localhost:4000').replace(/\/+$/, '');

async function req(path, init) {
    const url = `${API}${path}`;
    let res;
    try {
        res = await fetch(url, init);
    } catch (e) {
        const code = e?.cause?.code ?? e?.code;
        if (code === 'ECONNREFUSED') {
            const err = new Error('SKIP');
            err._skipApi = true;
            throw err;
        }
        throw e;
    }
    const text = await res.text();
    let json;
    try {
        json = JSON.parse(text);
    } catch {
        json = { _raw: text };
    }
    return { res, json };
}

function fail(msg) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
}

async function main() {
    console.log(`Vendor integration smoke — API ${API}\n`);

    // 1. POST /api/verify/initiate — no X-Client-Key → 401
    {
        const { res, json } = await req('/api/verify/initiate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ handle: 'test_approve', purpose: 'smoke' }),
        });
        if (res.status !== 401) fail(`initiate without key: expected 401, got ${res.status}: ${JSON.stringify(json)}`);
        console.log('OK  initiate without key → 401');
    }

    // 2. Invalid client key → 401
    {
        const { res } = await req('/api/verify/initiate', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Client-Key': 'iah_pk_invalid000000000000000000000000',
            },
            body: JSON.stringify({ handle: 'test_approve', purpose: 'smoke' }),
        });
        if (res.status !== 401) fail(`initiate invalid key: expected 401, got ${res.status}`);
        console.log('OK  initiate invalid key → 401');
    }

    const testPk = process.env.VENDOR_TEST_PUBLISHABLE_KEY?.trim();
    if (!testPk) {
        console.log(
            '\nSkip  initiate happy path (set VENDOR_TEST_PUBLISHABLE_KEY to run).\nSmoke checks passed for unauthenticated cases.\n',
        );
        return;
    }

    // 3. Test publishable key — 201 + requestId (test keys skip Origin)
    {
        const { res, json } = await req('/api/verify/initiate', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Client-Key': testPk,
            },
            body: JSON.stringify({ handle: 'test_approve', purpose: 'smoke' }),
        });
        if (res.status !== 201 && res.status !== 200) {
            fail(`initiate with test key: expected 200/201, got ${res.status}: ${JSON.stringify(json)}`);
        }
        const requestId = json?.data?.requestId;
        if (!requestId) fail(`initiate: missing data.requestId: ${JSON.stringify(json)}`);
        console.log(`OK  initiate with test key → ${requestId}`);

        // 4. GET /api/verify/status/:requestId
        const st = await req(`/api/verify/status/${encodeURIComponent(requestId)}`);
        if (!st.res.ok) fail(`status: ${st.res.status} ${JSON.stringify(st.json)}`);
        if (!st.json?.data?.requestId) fail(`status: unexpected body ${JSON.stringify(st.json)}`);
        console.log(`OK  GET status/${requestId.slice(0, 8)}… → ${st.json.data.status}`);
    }

    const sk = process.env.VENDOR_SECRET_KEY?.trim();
    if (sk) {
        const { res, json } = await req('/api/verify/validate', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-API-Key': sk,
            },
            body: JSON.stringify({ token: 'amh_vtok_invalid_for_smoke' }),
        });
        if (!res.ok) fail(`validate (expect 200 with valid:false): ${res.status} ${JSON.stringify(json)}`);
        if (json?.data?.valid !== false) fail(`validate: expected data.valid false for bad token ${JSON.stringify(json)}`);
        console.log('OK  validate invalid token → data.valid false');
    } else {
        console.log('Skip  validate secret-key check (set VENDOR_SECRET_KEY to run invalid-token validate).');
    }

    console.log('\nSmoke checks passed.\n');
}

main().catch((e) => {
    if (e?._skipApi) {
        console.warn(`\nSKIP: API not reachable at ${API} (start the API, then re-run pnpm test:vendor-smoke).\n`);
        process.exit(0);
    }
    console.error(e);
    process.exit(1);
});
