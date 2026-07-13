#!/usr/bin/env node
import { access, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const value = () => {
      const next = argv[index + 1];
      if (!next || next.startsWith('--')) throw new Error(`${argument} requires a value.`);
      index += 1;
      return next;
    };
    if (argument === '--project-root' || argument === '--root') options.projectRoot = value();
    else if (argument === '--cases') options.cases = value();
    else if (argument === '--suite') options.suite = value();
    else if (argument === '--discovery-url') options.discoveryUrl = value();
    else if (argument === '--title-includes') options.titleIncludes = value();
    else if (argument === '--force') options.force = true;
    else if (argument === '--help' || argument === '-h') options.help = true;
    else throw new Error(`Unknown argument: ${argument}`);
  }
  return options;
}

function printHelp() {
  console.log(`Usage: node init-ui-test-project.mjs [options]

Options:
  --project-root <dir>      Target project root (default: current directory)
  --root <dir>              Alias for --project-root
  --cases <path>            Case file relative to project root (default: tests/ui/ui.cases.json)
  --suite <name>            Human-readable suite name
  --discovery-url <url>     Chromium CDP discovery URL (default: http://127.0.0.1:9222/json)
  --title-includes <text>   Optional page-title target filter
  --force                   Replace an existing case file
  --help                    Show this help

The initializer creates only a project-owned case catalog. App launch, fixtures,
authentication, and business expectations remain the target project's responsibility.`);
}

const skillRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function portableRelativePath(from, to) {
  const relative = path.relative(from, to).replaceAll('\\', '/');
  if (path.isAbsolute(relative)) return relative;
  return relative.startsWith('.') ? relative : `./${relative}`;
}

function schemaReference(from, to) {
  if (path.parse(from).root.toLowerCase() !== path.parse(to).root.toLowerCase()) return pathToFileURL(to).href;
  return portableRelativePath(from, to);
}

function commandArgument(value) {
  return `"${value.replaceAll('"', '\\"')}"`;
}

async function fileExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function createProjectUiCaseFile(options = {}) {
  const projectRoot = path.resolve(options.projectRoot ?? process.cwd());
  const outputPath = path.resolve(projectRoot, options.cases ?? 'tests/ui/ui.cases.json');
  if (!options.force && await fileExists(outputPath)) {
    throw new Error(`Refusing to replace existing UI case file ${outputPath}. Pass --force to replace it.`);
  }

  const schemaPath = path.join(skillRoot, 'references', 'ui-case.schema.json');
  const page = options.titleIncludes ? { titleIncludes: options.titleIncludes } : undefined;
  const caseFile = {
    $schema: schemaReference(path.dirname(outputPath), schemaPath),
    version: 1,
    suite: options.suite ?? `${path.basename(projectRoot)} interaction acceptance`,
    target: {
      discoveryUrl: options.discoveryUrl ?? 'http://127.0.0.1:9222/json',
      ...(page ? { page } : {}),
    },
    defaults: {
      timeoutMs: 10_000,
      screenshotOnFailure: true,
      continueOnFailure: false,
    },
    cases: [
      {
        id: 'UI-SMOKE-01',
        title: 'Application shell is visible and horizontally bounded',
        requirement: 'The production application opens with a visible document and no viewport-level horizontal clipping.',
        risk: 'high',
        tags: ['smoke', 'layout'],
        steps: [
          { action: 'waitForSelector', selector: 'body', state: 'visible', label: 'Wait for the application shell' },
          { action: 'assertNoHorizontalOverflow', label: 'Keep the document inside the viewport' },
          { action: 'screenshot', name: 'application-shell', label: 'Capture the initial production UI' },
        ],
      },
    ],
  };

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(caseFile, null, 2)}\n`, 'utf8');

  const skillFromProject = portableRelativePath(projectRoot, skillRoot);
  const casesFromProject = portableRelativePath(projectRoot, outputPath);
  return {
    outputPath,
    caseFile,
    commands: {
      validate: `node ${commandArgument(`${skillFromProject}/scripts/validate-ui-cases.mjs`)} ${commandArgument(casesFromProject)}`,
      run: `node ${commandArgument(`${skillFromProject}/scripts/run-ui-cases.mjs`)} --cases ${commandArgument(casesFromProject)}`,
    },
  };
}

const invokedAsScript = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedAsScript) {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
      printHelp();
      process.exit(0);
    }
    const result = await createProjectUiCaseFile(options);
    console.log(`[ui-test] created: ${result.outputPath}`);
    console.log(`[ui-test] validate: ${result.commands.validate}`);
    console.log(`[ui-test] run: ${result.commands.run}`);
  } catch (error) {
    console.error(`[ui-test] init failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
