import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');

export type PackageJson = {
  version?: string;
  dependencies?: Record<string, string>;
  scripts?: Record<string, string>;
  build?: {
    win?: { icon?: string };
    mac?: { icon?: string };
    linux?: { icon?: string };
  };
};

export const readProjectFile = (path: string) => readFile(join(root, path), 'utf8');

export const readPackageJson = async () => JSON.parse(await readProjectFile('package.json')) as PackageJson;
