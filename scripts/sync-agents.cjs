#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const root = process.cwd();
const sourcePath = path.join(root, 'CLAUDE.md');
const targetPath = path.join(root, 'AGENTS.md');

function ensureFile(pathname) {
    if (!fs.existsSync(pathname)) {
        console.error(`✖ Source file not found: ${pathname}`);
        process.exitCode = 1;
        return false;
    }
    return true;
}

if (!ensureFile(sourcePath) || !ensureFile(targetPath)) {
    process.exit(1);
}

const source = fs.readFileSync(sourcePath, 'utf8');
const target = fs.readFileSync(targetPath, 'utf8');

if (source === target) {
    console.log('AGENTS.md already matches CLAUDE.md');
    process.exit(0);
}

fs.writeFileSync(targetPath, source, 'utf8');
console.log('Synchronized AGENTS.md with CLAUDE.md');
