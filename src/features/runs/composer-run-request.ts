import type { ComposerAgentSelection, ReasoningEffort } from '@/app/state/ui-store';
import type { ComposerModelSelection, ModelProviderViewModel } from '@/features/models/model-provider-catalog';
import type { CreateWorkbenchRunOptions } from '@/shared/waggle/runtime-store';

export const resolveComposerModel = (modelProviders: ModelProviderViewModel[], selectedModel: ComposerModelSelection) => {
  const currentProvider = modelProviders.find((provider) => provider.id === selectedModel.providerId);
  const currentModel = currentProvider?.models.find((model) => model.modelId === selectedModel.modelId);
  const modelNeedsConnection = !currentProvider || !currentModel || currentModel.disabled || currentProvider.status === 'missing_key' || currentProvider.status === 'invalid_key' || currentProvider.status === 'disabled';

  return { currentProvider, currentModel, modelNeedsConnection };
};

export const createComposerRunOptions = (input: {
  selectedAgent: ComposerAgentSelection;
  selectedModel: ComposerModelSelection;
  currentProvider?: ModelProviderViewModel;
  reasoningEffort: ReasoningEffort;
  sessionId?: string;
  task: string;
}): CreateWorkbenchRunOptions => {
  const usesControlPlaneDefault = input.selectedModel.providerId === 'control-plane-default' && input.selectedModel.modelId === 'server-default';

  return {
    agentPackageId: input.selectedAgent.agentPackageId,
    agentId: input.selectedAgent.agentId,
    teamId: input.selectedAgent.teamId,
    sessionId: input.sessionId,
    task: input.task,
    ...(usesControlPlaneDefault ? {} : {
      model: {
        ...input.selectedModel,
        providerId: input.currentProvider?.providerId ?? input.selectedModel.providerId,
        connectionId: input.currentProvider?.connectionId,
        providerKind: input.currentProvider?.runtimeKind,
        baseURL: input.currentProvider?.baseURL,
        credentialEnvKey: input.currentProvider?.credentialEnvKey,
        credentialSource: input.currentProvider?.credentialSource,
        credentialRef: input.currentProvider?.credentialRef,
      },
    }),
    reasoningEffort: input.reasoningEffort,
  };
};
