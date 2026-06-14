import { useEffect, useState } from 'react';
import { ArrowRight, MessageSquarePlus } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSelectedModelLabel } from '@/features/models/components/ModelProviderControls';
import { useUIStore } from '@/app/state/ui-store';
import { ComposerSelectors } from '@/features/runs/components/ComposerSelectors';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

const quickPrompts = [
  'Explain this project and identify the key entry points.',
  'Find risky authentication or permission code.',
  'Refactor the selected file with a minimal patch.',
  'Run the relevant tests and summarize the result.',
];

export function EmptyWorkbenchPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const selectedObject = useUIStore((state) => state.selectedObject);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const selectedAgent = useUIStore((state) => state.selectedAgent);
  const selectedModel = useUIStore((state) => state.selectedModel);
  const reasoningEffort = useUIStore((state) => state.reasoningEffort);
  const modelProviders = useUIStore((state) => state.modelProviders);
  const setConnectProviderOpen = useUIStore((state) => state.setConnectProviderOpen);
  const modelLabel = useSelectedModelLabel();
  const server = useWaggleRuntimeStore((state) => state.server);
  const projects = useWaggleRuntimeStore((state) => state.projects);
  const createWorkbenchRun = useWaggleRuntimeStore((state) => state.createWorkbenchRun);
  const [text, setText] = useState('');
  const [creatingRun, setCreatingRun] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const project = projects.find((item) => item.id === projectId);
  const sessionId = selectedObject.type === 'session' && selectedObject.projectId === projectId ? selectedObject.sessionId : undefined;
  const currentProvider = modelProviders.find((provider) => provider.id === selectedModel.providerId);
  const currentModel = currentProvider?.models.find((model) => model.modelId === selectedModel.modelId);
  const modelNeedsConnection = !currentProvider || !currentModel || currentModel.disabled || currentProvider.status === 'missing_key' || currentProvider.status === 'invalid_key' || currentProvider.status === 'disabled';

  useEffect(() => {
    if (projectId && selectedObject.type === 'none') {
      setSelectedObject({ type: 'project', projectId });
    }
  }, [projectId, selectedObject.type, setSelectedObject]);

  const startTask = async () => {
    if (!projectId || !text.trim() || server.mode === 'fixture') return;
    if (modelNeedsConnection) {
      setError('Choose or connect a model before starting this task.');
      setConnectProviderOpen(true);
      return;
    }

    setCreatingRun(true);
    setError(null);
    try {
      const runId = await createWorkbenchRun(projectId, {
        agentPackageId: selectedAgent.agentPackageId,
        agentId: selectedAgent.agentId,
        teamId: selectedAgent.teamId,
        sessionId,
        task: text,
        model: {
          ...selectedModel,
          baseURL: currentProvider?.baseURL,
          credentialEnvKey: currentProvider?.credentialEnvKey,
        },
        reasoningEffort,
      });
      navigate(`/workbench/${projectId}/session/${runId.sessionId ?? sessionId ?? 'sdk'}/run/${runId.runId}`);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Unable to create AgentRun.');
    } finally {
      setCreatingRun(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-wg-bg-app">
      <div className="flex-1 overflow-y-auto p-8 flex items-center justify-center">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
          <header className="flex flex-col items-center justify-center text-center">
            <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl border border-wg-border-subtle bg-gradient-to-b from-wg-bg-surface to-wg-bg-panel shadow-sm">
              <MessageSquarePlus size={24} className="text-wg-honey" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-wg-text-primary">What can I help you build?</h1>
            <p className="mt-2 text-[14px] leading-relaxed text-wg-text-secondary max-w-md">
              Start a new task in {project?.name || 'this project'}. Waggle will analyze your files and run agents safely.
            </p>
          </header>

          <section className="grid gap-3 sm:grid-cols-2">
            {quickPrompts.map((prompt) => (
              <button key={prompt} type="button" onClick={() => setText(prompt)} className="flex items-center gap-3 rounded-xl border border-wg-border-subtle bg-wg-bg-panel/40 p-4 text-left text-sm text-wg-text-secondary transition-all hover:border-wg-border-default hover:bg-wg-bg-surface hover:text-wg-text-primary">
                <span className="flex-1 leading-snug">{prompt}</span>
                <ArrowRight size={14} className="text-wg-text-faint transition-transform group-hover:translate-x-1" />
              </button>
            ))}
          </section>
        </div>
      </div>

      <div className="flex-shrink-0 border-t border-wg-border-subtle bg-wg-bg-app p-6">
        <div className="relative mx-auto w-full max-w-3xl rounded-xl border border-wg-border-default bg-wg-bg-surface shadow-sm focus-within:border-wg-honey/50 focus-within:ring-1 focus-within:ring-wg-honey/20 transition-all">
          {error && <div className="m-3 rounded border border-wg-honey/30 bg-wg-honey/10 px-3 py-2 text-xs text-wg-honey">{error}</div>}
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="h-[84px] w-full resize-none rounded-t-xl border-0 bg-transparent py-4 pl-4 pr-12 text-[14px] text-wg-text-primary focus:outline-none placeholder:text-wg-text-muted"
            placeholder="Ask Waggle to inspect, edit, test, or explain the code..."
            disabled={server.mode === 'fixture' || creatingRun}
          />
          <button type="button" onClick={() => void startTask()} disabled={server.mode === 'fixture' || creatingRun || !text.trim() || modelNeedsConnection} title={modelNeedsConnection ? 'Choose or connect a model' : 'Start task'} className="absolute right-3 top-3 rounded-lg bg-wg-honey p-2 text-[#1a1510] transition-colors hover:bg-wg-honey-soft disabled:cursor-not-allowed disabled:opacity-50 disabled:bg-wg-bg-panel disabled:text-wg-text-muted">
            <ArrowRight size={16} />
          </button>
          <ComposerSelectors />
        </div>
        <div className="mt-4 text-center text-xs text-wg-text-muted">
          Current profile: <span className="font-medium text-wg-text-secondary">{selectedAgent.agentId ?? 'Control Plane default agent'}</span> · {modelLabel} · {reasoningEffort}
        </div>
      </div>
    </div>
  );
}
