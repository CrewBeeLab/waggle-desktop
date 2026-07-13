#!/usr/bin/env node
import { readCaseFile } from './lib/case-file.mjs';

const files = process.argv.slice(2).filter((argument) => !argument.startsWith('-'));
if (files.length === 0) {
  console.error('Usage: node validate-ui-cases.mjs <cases.json> [more-cases.json]');
  process.exit(2);
}

for (const file of files) {
  const { absolutePath, caseFile } = await readCaseFile(file);
  console.log(`[ui-test] valid: ${absolutePath} (${caseFile.cases.length} cases)`);
}
