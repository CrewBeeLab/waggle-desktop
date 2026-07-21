import type { RunModelRequest } from '@crewbeelab/waggle-sdk/contracts';
import type { ComposerAgentSelection, ReasoningEffort } from '@/app/state/ui-store';
import { isModelProviderInScope, type ComposerModelSelection, type ModelProviderViewModel } from '@/features/models/model-provider-catalog';
import type { CreateWorkbenchRunOptions } from '@/shared/waggle/runtime-store';
import { toRunModelReasoningEffort } from '@/shared/waggle/runtime-projections';

export const resolveComposerModel = (modelProviders: ModelProviderViewModel[], selectedModel: ComposerModelSelection, projectId?: string, userId?: string) => {
  const currentProvider = modelProviders.find((provider) => provider.id === selectedModel.providerId);
  const currentModel = currentProvider?.models.find((model) => model.modelId === selectedModel.modelId);
  const modelNeedsConnection = !currentProvider
    || !currentModel
    || currentModel.disabled
    || currentProvider.source === 'server-catalog'
    || !isModelProviderInScope(currentProvider, projectId, userId)
    || currentProvider.status === 'missing_key'
    || currentProvider.status === 'invalid_key'
    || currentProvider.status === 'disabled'
    || currentProvider.status === 'error';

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
        providerId: input.currentProvider?.providerId ?? input.selectedModel.providerId,
        connectionId: input.currentProvider?.connectionId,
        providerKind: input.currentProvider?.runtimeKind,
        modelId: input.selectedModel.modelId,
        source: input.selectedModel.source,
        baseURL: input.currentProvider?.baseURL,
        credentialEnvKey: input.currentProvider?.credentialEnvKey,
        credentialSource: input.currentProvider?.credentialSource,
        credentialRef: input.currentProvider?.credentialRef,
      },
    }),
    reasoningEffort: input.reasoningEffort,
  };
};

export const createRunModelRequest = (input: {
  model?: CreateWorkbenchRunOptions['model'];
  reasoningEffort?: CreateWorkbenchRunOptions['reasoningEffort'];
  credential?: RunModelRequest['credential'];
}): RunModelRequest | undefined => {
  if (!input.model) return undefined;
  const reasoningEffort = toRunModelReasoningEffort(input.reasoningEffort);
  const settings: NonNullable<RunModelRequest['settings']> = {
    ...(reasoningEffort ? { reasoningEffort } : {}),
  };

  if (input.model.connectionId) {
    return {
      connectionId: input.model.connectionId,
      modelId: input.model.modelId,
      settings,
    };
  }

  if (!input.model.providerId || !input.model.providerKind) {
    throw new Error('The selected device model is missing its provider or runtime adapter. Reconnect the model before sending.');
  }

  return {
    providerId: input.model.providerId,
    providerKind: input.model.providerKind,
    modelId: input.model.modelId,
    ...(input.model.baseURL ? { baseUrl: input.model.baseURL } : {}),
    ...(input.credential ? { credential: input.credential } : {}),
    settings,
    reason: input.model.credentialSource === 'waggle_auth'
      ? 'waggle_desktop_config'
      : `Waggle Desktop Direct Mode model selection (${input.model.source ?? 'session'} preference). Raw model credentials stay outside renderer state and ordinary metadata.`,
  };
};
