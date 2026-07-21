const packagePath = (name: string) => `/node_modules/${name}/`;

export function rendererManualChunks(id: string) {
  const moduleId = id.replaceAll('\\', '/');

  if (moduleId.endsWith('/src/app/state/composer-preferences.ts')) return 'composer-preferences';
  if (moduleId.endsWith('/src/features/runs/use-composer-draft.ts')) return 'composer-drafts';
  if (moduleId.endsWith('/src/shared/waggle/project-location.ts')) return 'project-location';
  if (moduleId.endsWith('/src/shared/waggle/live-update-view-model.ts')) return 'live-update-view-model';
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
