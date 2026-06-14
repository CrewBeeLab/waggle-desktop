import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');

export type PackageJson = {
  dependencies?: Record<string, string>;
  scripts?: Record<string, string>;
};

export const readProjectFile = (path: string) => readFile(join(root, path), 'utf8');

export const readPackageJson = async () => JSON.parse(await readProjectFile('package.json')) as PackageJson;
