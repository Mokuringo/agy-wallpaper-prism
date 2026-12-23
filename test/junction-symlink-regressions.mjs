import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { isMainEntry } from '../src/engine/is-main-entry.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const LINK_TYPE = process.platform === 'win32' ? 'junction' : 'dir';

function createTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

async function waitForFile(filePath, { timeoutMs = 10000, pollMs = 50, proc = null } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc && proc.exitCode !== null) return false;
    if (existsSync(filePath)) return true;
    await new Promise((r) => setTimeout(r, pollMs));
  }
  return existsSync(filePath);
}

async function runTest(name, fn) {
  await fn();
  console.log(`[PASS] ${name}`);
}

await runTest('isMainEntry matches direct paths, ancestor junctions/symlinks, and rejects non-main/missing paths', () => {
  const tmp = createTempDir('prism-main-entry-');
  try {
    const realRoot = join(tmp, 'real_root');
    const nestedDir = join(realRoot, 'config', 'plugins', 'demo');
    const entryFile = join(nestedDir, 'entry.mjs');
    const otherFile = join(nestedDir, 'other.mjs');
    mkdirSync(nestedDir, { recursive: true });
    writeFileSync(entryFile, 'export const ok = true;\n', 'utf8');
    writeFileSync(otherFile, 'export const ok = true;\n', 'utf8');

    const linkRoot = join(tmp, 'link_root');
    symlinkSync(realRoot, linkRoot, LINK_TYPE);

    const linkedEntry = join(linkRoot, 'config', 'plugins', 'demo', 'entry.mjs');
    const entryUrl = pathToFileURL(entryFile).href;

    assert.equal(isMainEntry(entryUrl, entryFile), true, 'direct real path should match');
    assert.equal(isMainEntry(entryUrl, linkedEntry), true, 'ancestor junction/symlink path should match');
    if (process.platform === 'win32') {
      assert.equal(isMainEntry(entryUrl, linkedEntry.toLowerCase()), true, 'Windows case mismatch should match');
      assert.equal(isMainEntry(entryUrl, linkedEntry.toUpperCase()), true, 'Windows uppercase path should match');
    }

    assert.equal(isMainEntry(entryUrl, otherFile), false, 'different entrypoint file must return false');
    assert.equal(isMainEntry(entryUrl, join(linkRoot, 'missing.mjs')), false, 'non-existent argv1 must return false');
    assert.equal(isMainEntry(entryUrl, ''), false, 'empty argv1 must return false');
    assert.equal(isMainEntry(entryUrl, undefined), false, 'undefined argv1 must return false');
    assert.equal(isMainEntry('', entryFile), false, 'empty importMetaUrl must return false');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

await runTest('sidecars/prism_studio/main.mjs stays alive and serves HTTP 200 when launched through an ancestor junction/symlink', async () => {
  const tmp = createTempDir('prism-sidecar-junction-');
  let proc = null;
  try {
    const realGemini = join(tmp, 'real_gemini');
    const realPluginDir = join(realGemini, 'config', 'plugins', 'agy-wallpaper-prism');
    mkdirSync(realPluginDir, { recursive: true });

    for (const rel of ['package.json', 'plugin.json', 'src', 'sidecars']) {
      cpSync(join(REPO_ROOT, rel), join(realPluginDir, rel), { recursive: true });
    }

    const linkGemini = join(tmp, 'link_gemini');
    symlinkSync(realGemini, linkGemini, LINK_TYPE);

    const linkedSidecarDir = join(linkGemini, 'config', 'plugins', 'agy-wallpaper-prism', 'sidecars', 'prism_studio');
    const dataDir = join(linkGemini, 'antigravity', 'sidecar_data', 'agy-wallpaper-prism', 'prism_studio', 'data');
    mkdirSync(dataDir, { recursive: true });
    writeFileSync(
      join(dataDir, 'config.json'),
      JSON.stringify({ skinEnabled: false, startupMode: 'manual' }),
      'utf8',
    );

    let stderr = '';
    proc = spawn(process.execPath, ['main.mjs'], {
      cwd: linkedSidecarDir,
      env: {
        ...process.env,
        PORT: '0',
        ANTIGRAVITY_EXECUTABLE_DATA_DIR: dataDir,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    proc.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });

    const infoPath = join(dataDir, 'server_info.json');
    const ready = await waitForFile(infoPath, { timeoutMs: 10000, proc });
    assert.equal(
      ready,
      true,
      `Sidecar failed to become ready under ancestor junction/symlink (exitCode=${proc.exitCode}, stderr=${stderr})`,
    );
    assert.equal(proc.exitCode, null, 'Sidecar should remain running after boot');

    const info = JSON.parse(readFileSync(infoPath, 'utf8'));
    assert.ok(Number.isInteger(info.port) && info.port > 0, 'server_info.json should record bound port');

    const res = await fetch(`http://127.0.0.1:${info.port}/api/healthz`);
    assert.equal(res.status, 200, 'GET /api/healthz should return HTTP 200');
  } finally {
    if (proc && proc.exitCode === null) {
      proc.kill();
      await new Promise((r) => proc.once('exit', r));
    }
    rmSync(tmp, { recursive: true, force: true });
  }
});

await runTest('ESM script using isMainEntry runs via ancestor junction/symlink and stays inert when imported', async () => {
  const tmp = createTempDir('prism-script-junction-');
  try {
    const realRoot = join(tmp, 'real_root');
    const scriptsDir = join(realRoot, 'scripts');
    mkdirSync(scriptsDir, { recursive: true });

    const helperHref = pathToFileURL(join(REPO_ROOT, 'src', 'engine', 'is-main-entry.mjs')).href;
    const entryScript = join(scriptsDir, 'entry.mjs');
    const importerScript = join(scriptsDir, 'importer.mjs');

    writeFileSync(
      entryScript,
      `import { isMainEntry } from ${JSON.stringify(helperHref)};\n` +
        `export const matched = isMainEntry(import.meta.url, process.argv[1]);\n` +
        `if (matched) console.log('DIRECT_MAIN');\n`,
      'utf8',
    );
    writeFileSync(
      importerScript,
      `import { matched } from './entry.mjs';\n` +
        `console.log(matched ? 'UNEXPECTED_MAIN' : 'IMPORTED_INERT');\n`,
      'utf8',
    );

    const linkRoot = join(tmp, 'link_root');
    symlinkSync(realRoot, linkRoot, LINK_TYPE);

    const directRun = spawnSync(process.execPath, [join(linkRoot, 'scripts', 'entry.mjs')], { encoding: 'utf8' });
    assert.equal(directRun.status, 0, directRun.stderr);
    assert.equal(directRun.stdout.trim(), 'DIRECT_MAIN');

    const importRun = spawnSync(process.execPath, [join(linkRoot, 'scripts', 'importer.mjs')], { encoding: 'utf8' });
    assert.equal(importRun.status, 0, importRun.stderr);
    assert.equal(importRun.stdout.trim(), 'IMPORTED_INERT');

    // Importing the repo's 4 CLI/helper modules must stay inert and never trigger main().
    const [buildMod, installMod, packMod, cdpMod] = await Promise.all([
      import(pathToFileURL(join(REPO_ROOT, 'scripts', 'build.mjs')).href),
      import(pathToFileURL(join(REPO_ROOT, 'scripts', 'install-local.mjs')).href),
      import(pathToFileURL(join(REPO_ROOT, 'scripts', 'pack-release.mjs')).href),
      import(pathToFileURL(join(REPO_ROOT, 'test', 'cdp-browser.mjs')).href),
    ]);
    assert.equal(typeof buildMod.buildStudioBundle, 'function');
    assert.equal(typeof installMod.installLocalPlugin, 'function');
    assert.equal(typeof packMod.packReleaseBundle, 'function');
    assert.equal(typeof cdpMod.launchHeadlessBrowser, 'function');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

console.log('\nAll 3 junction/symlink entrypoint regression tests passed.');
