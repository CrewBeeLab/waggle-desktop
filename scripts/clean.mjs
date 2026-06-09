import { rmSync } from 'node:fs';

for (const path of ['dist', 'dist-electron', 'release', 'server.js']) {
  rmSync(path, { recursive: true, force: true });
}

console.log('Removed generated build artifacts.');
