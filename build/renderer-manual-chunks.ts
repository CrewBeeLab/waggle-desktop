const packagePath = (name: string) => `/node_modules/${name}/`;

export function rendererManualChunks(id: string) {
  const moduleId = id.replaceAll('\\', '/');

  if (moduleId.includes(packagePath('@crewbeelab/waggle-sdk'))) return 'waggle-sdk';
  if (moduleId.includes(packagePath('lucide-react'))) return 'icons';
  if (
    moduleId.includes(packagePath('react'))
    || moduleId.includes(packagePath('react-dom'))
    || moduleId.includes(packagePath('scheduler'))
  ) return 'react-runtime';
  if (
    moduleId.includes(packagePath('react-router'))
    || moduleId.includes(packagePath('react-router-dom'))
    || moduleId.includes(packagePath('zustand'))
    || moduleId.includes(packagePath('use-sync-external-store'))
  ) return 'navigation-state';

  return undefined;
}
