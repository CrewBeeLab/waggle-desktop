import { readFile } from 'node:fs/promises';

const packageJson = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));
const version = String(packageJson.version ?? '');
if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/.test(version) || version === '0.0.0') {
  throw new Error(`Release package version must be a non-placeholder semver; received ${JSON.stringify(version)}.`);
}

const refName = process.env.GITHUB_REF_NAME?.trim();
if (refName?.startsWith('v') && refName.slice(1) !== version) {
  throw new Error(`Release tag ${refName} does not match package version v${version}.`);
}

console.log(`release version accepted: v${version}${refName ? ` (${refName})` : ''}`);
