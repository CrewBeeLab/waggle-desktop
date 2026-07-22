import { spawnSync } from 'node:child_process';

const platformArgument = process.argv.find((argument) => argument.startsWith('--platform='));
const requestedPlatform = platformArgument?.slice('--platform='.length) ?? process.platform;
const platform = ({ win: 'win32', windows: 'win32', mac: 'darwin', macos: 'darwin', linux: 'linux' })[requestedPlatform] ?? requestedPlatform;

if (!['win32', 'darwin', 'linux'].includes(platform)) {
  console.error(`Unsupported release packaging platform: ${requestedPlatform}.`);
  process.exit(1);
}
if (platform !== process.platform) {
  console.error(`Release packaging must run on its native signing platform. Requested ${platform}, host is ${process.platform}.`);
  process.exit(1);
}

const run = (command, args) => {
  const result = spawnSync(command, args, { stdio: 'inherit', env: process.env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
};

run(process.execPath, ['scripts/tests/release-signing-prerequisites.mjs', `--platform=${platform}`]);
run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build']);

const builderArguments = platform === 'win32'
  ? ['electron-builder', '--win', 'nsis', '--publish=never', '--config.win.forceCodeSigning=true']
  : platform === 'darwin'
    ? ['electron-builder', '--mac', 'dmg', 'zip', '--publish=never', '--config.mac.forceCodeSigning=true', '--config.mac.notarize=true']
    : ['electron-builder', '--linux', 'AppImage', 'deb', '--publish=never'];
run(process.platform === 'win32' ? 'npx.cmd' : 'npx', builderArguments);
