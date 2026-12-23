// Canonical ESM main-entry detection (`src/engine/is-main-entry.mjs`).
// Resolves NTFS junctions and symlinks so scripts launched through a linked
// ancestor directory (e.g. `%USERPROFILE%\.gemini -> D:\.gemini`) still
// recognize themselves as the direct Node.js entrypoint.

import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

function resolveRealPath(targetPath) {
  try {
    return typeof realpathSync.native === 'function'
      ? realpathSync.native(targetPath)
      : realpathSync(targetPath);
  } catch {
    return realpathSync(targetPath);
  }
}

export function isMainEntry(importMetaUrl, argv1 = process.argv[1]) {
  if (!importMetaUrl || !argv1) return false;
  try {
    const entryPath = resolve(String(argv1));
    if (String(importMetaUrl) === pathToFileURL(entryPath).href) return true;
    const selfReal = resolveRealPath(fileURLToPath(String(importMetaUrl)));
    const entryReal = resolveRealPath(entryPath);
    return process.platform === 'win32'
      ? selfReal.toLowerCase() === entryReal.toLowerCase()
      : selfReal === entryReal;
  } catch {
    return false;
  }
}
