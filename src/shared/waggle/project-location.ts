import type { FileSystemBinding, PublicProjectWorkspaceSummary } from '@crewbeelab/waggle-sdk/contracts';

export interface RuntimeProjectLocation {
  kind: 'local_folder' | 'managed_workspace' | 'product' | 'workspace';
  displayPath?: string;
  identityPath?: string;
  label?: string;
}

export const normalizeLocalWorkspacePath = (value: string) => {
  let normalized = value.trim().replace(/\\/g, '/').replace(/\/+$/, '');
  if (/^[a-z]:\//i.test(normalized) || normalized.startsWith('//')) {
    normalized = normalized.toLocaleLowerCase('en-US');
  }
  return normalized;
};

export const projectLocationFromFilesystem = (filesystem: FileSystemBinding): RuntimeProjectLocation => {
  const isLocal = filesystem.driver === 'host_local'
    || filesystem.driver === 'process_local'
    || filesystem.placement === 'desktop_local';
  if (isLocal) {
    const displayPath = filesystem.displayPath ?? filesystem.rootRef ?? filesystem.canonicalRoot;
    const identityPath = filesystem.canonicalRoot ?? filesystem.rootRef ?? filesystem.displayPath;
    return { kind: 'local_folder', displayPath, identityPath };
  }
  if (filesystem.driver === 'managed_workspace' || filesystem.driver === 'sandbox_virtual' || filesystem.placement === 'server_managed') {
    return { kind: 'managed_workspace' };
  }
  return { kind: 'workspace' };
};

export const projectLocationFromSummary = (summary?: PublicProjectWorkspaceSummary): RuntimeProjectLocation | undefined => {
  if (!summary) return undefined;
  if (summary.classification === 'local_folder') {
    return { kind: 'local_folder', displayPath: summary.displayPath, identityPath: summary.displayPath };
  }
  if (summary.classification === 'managed_workspace') {
    return { kind: 'managed_workspace', displayPath: summary.displayPath };
  }
  if (summary.classification === 'product_workspace') {
    return { kind: 'product', label: 'Product workspace' };
  }
  return { kind: 'workspace', label: 'Workspace unavailable' };
};

export const projectLocationLabel = (location?: RuntimeProjectLocation) => {
  if (!location) return '';
  if (location.kind === 'local_folder') return location.displayPath || 'Local folder';
  if (location.kind === 'managed_workspace') return 'Managed workspace';
  if (location.kind === 'product') return location.label || 'Product workspace';
  return location.label || 'Workspace';
};

export const projectLocationIdentity = (location?: RuntimeProjectLocation) => {
  if (!location) return '';
  const path = location.identityPath ?? location.displayPath;
  return `${location.kind}:${path ? normalizeLocalWorkspacePath(path) : location.label ?? ''}`;
};

export const findExistingLocalProject = <T extends { location?: RuntimeProjectLocation; updatedAt?: string }>(projects: readonly T[], folderPath: string) => {
  const target = normalizeLocalWorkspacePath(folderPath);
  if (!target) return undefined;
  return [...projects]
    .filter((project) => {
      if (project.location?.kind !== 'local_folder') return false;
      const candidate = project.location.identityPath ?? project.location.displayPath;
      return candidate ? normalizeLocalWorkspacePath(candidate) === target : false;
    })
    .sort((left, right) => Date.parse(right.updatedAt ?? '') - Date.parse(left.updatedAt ?? ''))[0];
};
