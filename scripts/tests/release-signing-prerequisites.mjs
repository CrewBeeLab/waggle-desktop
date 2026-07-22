const platformArgument = process.argv.find((argument) => argument.startsWith('--platform='));
const requestedPlatform = platformArgument?.slice('--platform='.length) ?? process.platform;
const platform = ({ win: 'win32', windows: 'win32', mac: 'darwin', macos: 'darwin', linux: 'linux' })[requestedPlatform] ?? requestedPlatform;

const missing = (names) => names.filter((name) => !process.env[name]?.trim());

if (platform === 'linux') {
  console.log('releaseSigningPrerequisites=not-applicable platform=linux');
  process.exit(0);
}

if (platform === 'win32') {
  const absent = missing(['WIN_CSC_LINK', 'WIN_CSC_KEY_PASSWORD']);
  if (absent.length > 0) {
    console.error(`Release signing prerequisites are missing for Windows: ${absent.join(', ')}.`);
    process.exit(1);
  }
  console.log('releaseSigningPrerequisites=passed platform=windows credentialMode=authenticode-certificate');
  process.exit(0);
}

if (platform === 'darwin') {
  const absentCertificate = missing(['CSC_LINK', 'CSC_KEY_PASSWORD']);
  const notarizationModes = [
    ['APPLE_API_KEY', 'APPLE_API_KEY_ID', 'APPLE_API_ISSUER'],
    ['APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID'],
    ['APPLE_KEYCHAIN', 'APPLE_KEYCHAIN_PROFILE'],
  ];
  const notarizationMode = notarizationModes.find((names) => missing(names).length === 0);
  if (absentCertificate.length > 0 || !notarizationMode) {
    const requirements = [
      ...absentCertificate,
      ...(!notarizationMode ? ['complete Apple notarization credentials'] : []),
    ];
    console.error(`Release signing prerequisites are missing for macOS: ${requirements.join(', ')}.`);
    process.exit(1);
  }
  const credentialMode = notarizationMode[0] === 'APPLE_API_KEY'
    ? 'app-store-connect-api-key'
    : notarizationMode[0] === 'APPLE_ID'
      ? 'apple-id'
      : 'keychain-profile';
  console.log(`releaseSigningPrerequisites=passed platform=macos notarizationMode=${credentialMode}`);
  process.exit(0);
}

console.error(`Unsupported release signing platform: ${requestedPlatform}.`);
process.exit(1);
