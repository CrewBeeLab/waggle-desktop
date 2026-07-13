import assert from 'node:assert/strict';
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const kilobytes = (bytes) => bytes / 1024;

async function inspectRenderer(label, assetsDirectory, entryBudgetKb, runConsoleBudgetKb) {
  const directory = path.join(root, assetsDirectory);
  const files = await readdir(directory);
  const find = (pattern, description) => {
    const matches = files.filter((file) => pattern.test(file));
    assert.equal(matches.length, 1, `${label} should emit one ${description} chunk; found ${matches.join(', ') || 'none'}`);
    return matches[0];
  };
  const sizeOf = async (file) => kilobytes((await stat(path.join(directory, file))).size);

  const entry = find(/^index-[^.]+\.js$/, 'business entry');
  const runConsole = find(/^RunConsolePage-[^.]+\.js$/, 'Run Console route');
  find(/^SettingsPage-[^.]+\.js$/, 'Settings route');
  find(/^ProjectSettingsPage-[^.]+\.js$/, 'Project Settings route');
  find(/^CompatibilityPage-[^.]+\.js$/, 'Compatibility route');
  find(/^StableMarkdown-[^.]+\.js$/, 'stable Markdown renderer');
  find(/^waggle-sdk-[^.]+\.js$/, 'Waggle SDK vendor');
  find(/^react-runtime-[^.]+\.js$/, 'React runtime vendor');
  find(/^navigation-state-[^.]+\.js$/, 'navigation and state vendor');
  find(/^icons-[^.]+\.js$/, 'icon vendor');

  const entryKb = await sizeOf(entry);
  const runConsoleKb = await sizeOf(runConsole);
  assert.ok(entryKb <= entryBudgetKb, `${label} business entry is ${entryKb.toFixed(1)} KB; budget is ${entryBudgetKb} KB`);
  assert.ok(runConsoleKb <= runConsoleBudgetKb, `${label} Run Console is ${runConsoleKb.toFixed(1)} KB; budget is ${runConsoleBudgetKb} KB`);
  return { entryKb, runConsoleKb };
}

const web = await inspectRenderer('Web renderer', 'dist/assets', 300, 100);
const electron = await inspectRenderer('Electron renderer', 'dist-electron/renderer/assets', 500, 180);

console.log(`bundle budget passed: web entry ${web.entryKb.toFixed(1)} KB, web Run Console ${web.runConsoleKb.toFixed(1)} KB, Electron entry ${electron.entryKb.toFixed(1)} KB, Electron Run Console ${electron.runConsoleKb.toFixed(1)} KB`);
