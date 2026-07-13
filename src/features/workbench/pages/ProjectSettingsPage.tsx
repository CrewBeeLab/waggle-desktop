import { useEffect, useState } from 'react';
import { FolderKanban, ShieldCheck, Wrench } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { ProjectArchiveDialog } from '@/features/projects/components/ProjectArchiveDialog';
import { projectLocationLabel } from '@/shared/waggle/project-location';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function ProjectSettingsPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const developerMode = useUIStore((state) => state.developerMode);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const project = projects.find((item) => item.id === projectId);
  const [archiveOpen, setArchiveOpen] = useState(false);

  useEffect(() => {
    if (projectId) {
      setSelectedObject({ type: 'project', projectId });
    }
  }, [projectId, setSelectedObject]);

  if (!project || !projectId) {
    return <div className="flex h-full items-center justify-center p-8 text-sm text-wg-text-muted">Project not found.</div>;
  }

  return (
    <div className="h-full overflow-y-auto" data-project-settings-page>
      <div className="mx-auto max-w-4xl px-6 py-8 lg:px-8">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-wg-border-subtle pb-6">
          <div>
            <h1 className="text-xl font-semibold text-wg-text-primary">Project settings</h1>
            <p className="mt-1 max-w-2xl truncate text-sm text-wg-text-muted">{project.name}</p>
          </div>
          <button type="button" onClick={() => setDiagnosticsOpen(true)} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
            Open diagnostics
          </button>
        </header>

        <section className="border-b border-wg-border-subtle py-6" aria-labelledby="project-general-title">
          <h2 id="project-general-title" className="flex items-center gap-2 text-sm font-medium text-wg-text-primary"><FolderKanban size={15} /> General</h2>
          <dl className="mt-4 divide-y divide-wg-border-subtle border-y border-wg-border-subtle text-sm">
            <div className="grid gap-1 py-3 sm:grid-cols-[160px_1fr]"><dt className="text-wg-text-muted">Name</dt><dd className="min-w-0 truncate text-wg-text-primary">{project.name}</dd></div>
            <div className="grid gap-1 py-3 sm:grid-cols-[160px_1fr]"><dt className="text-wg-text-muted">Status</dt><dd className={project.status === 'failed' ? 'text-wg-danger' : 'text-wg-success'}>{project.status === 'failed' ? 'Needs attention' : 'Active'}</dd></div>
          </dl>
        </section>

        <section className="border-b border-wg-border-subtle py-6" aria-labelledby="project-access-title">
          <h2 id="project-access-title" className="flex items-center gap-2 text-sm font-medium text-wg-text-primary"><ShieldCheck size={15} /> Workspace access</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-wg-text-muted">The agent can only use files and tools allowed for this project. File changes are staged for review when the project policy requires confirmation.</p>
          {project.location && (
            <dl className="mt-4 divide-y divide-wg-border-subtle border-y border-wg-border-subtle text-sm">
              <div className="grid gap-1 py-3 sm:grid-cols-[160px_1fr]"><dt className="text-wg-text-muted">Workspace</dt><dd className="text-wg-text-primary">{project.location.kind === 'local_folder' ? 'Local folder' : project.location.kind === 'managed_workspace' ? 'Managed workspace' : project.location.kind === 'product' ? 'Product workspace' : 'Workspace'}</dd></div>
              {project.location.kind === 'local_folder' && projectLocationLabel(project.location) && <div className="grid gap-1 py-3 sm:grid-cols-[160px_1fr]"><dt className="text-wg-text-muted">Location</dt><dd className="min-w-0 break-all font-mono text-xs text-wg-text-secondary">{projectLocationLabel(project.location)}</dd></div>}
            </dl>
          )}
        </section>

        {developerMode && (
          <section className="border-b border-wg-border-subtle py-6" aria-labelledby="project-advanced-title">
            <h2 id="project-advanced-title" className="flex items-center gap-2 text-sm font-medium text-wg-text-primary"><Wrench size={15} /> Advanced project details</h2>
            <dl className="mt-4 divide-y divide-wg-border-subtle border-y border-wg-border-subtle text-xs">
              <div className="grid gap-1 py-3 sm:grid-cols-[160px_1fr]"><dt className="text-wg-text-muted">Project ID</dt><dd className="break-all font-mono text-wg-text-secondary">{projectId}</dd></div>
              <div className="grid gap-1 py-3 sm:grid-cols-[160px_1fr]"><dt className="text-wg-text-muted">Data source</dt><dd className="font-mono text-wg-text-secondary">{project.origin}</dd></div>
              <div className="grid gap-1 py-3 sm:grid-cols-[160px_1fr]"><dt className="text-wg-text-muted">Permission model</dt><dd className="text-wg-text-secondary">Run-scoped boundary with staged file writes</dd></div>
            </dl>
            <p className="mt-4 text-xs leading-relaxed text-wg-text-muted">For a local-folder project, the selected machine folder must be visible to the Control Plane process. A container-only path is never substituted silently.</p>
          </section>
        )}

        <section className="border-b border-wg-border-subtle py-6" aria-labelledby="project-danger-title">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 id="project-danger-title" className="text-sm font-medium text-wg-text-primary">Archive project</h2>
              <p className="mt-1 text-xs text-wg-text-muted">Remove this project from the active list without presenting its recorded history as deleted.</p>
            </div>
            <button type="button" onClick={() => setArchiveOpen(true)} className="rounded border border-wg-danger/35 bg-wg-danger/10 px-3 py-1.5 text-xs font-medium text-wg-danger transition-colors hover:bg-wg-danger/15">Archive project</button>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 py-6">
          <div className="text-xs text-wg-text-muted">Connection and model preferences apply across projects.</div>
          <Link to="/settings" className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
            Desktop settings
          </Link>
        </div>
      </div>
      <ProjectArchiveDialog project={archiveOpen ? project : undefined} onClose={() => setArchiveOpen(false)} onArchived={() => navigate('/start')} />
    </div>
  );
}
