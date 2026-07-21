interface AttentionTargetClient {
  projects: {
    get(projectId: string): Promise<{ project: { status: string } }>;
  };
}

const attentionTargetErrorStatus = (error: unknown) => {
  const candidate = error as { status?: unknown; statusCode?: unknown; response?: { status?: unknown } };
  for (const value of [candidate?.status, candidate?.statusCode, candidate?.response?.status]) {
    if (typeof value === 'number' && Number.isInteger(value)) return value;
  }
  return undefined;
};

export const validateAttentionTargetAccess = async (client: AttentionTargetClient, projectId: string) => {
  try {
    const response = await client.projects.get(projectId);
    return response.project.status === 'active';
  } catch (error) {
    if ([403, 404, 410].includes(attentionTargetErrorStatus(error) ?? 0)) return false;
    throw error;
  }
};

export const formatAttentionTargetAccessError = (error: unknown) => {
  const status = attentionTargetErrorStatus(error);
  return status
    ? `Unable to verify this task with the Control Plane (${status}). Check the connection and try again.`
    : 'Unable to verify this task with the Control Plane. Check the connection and try again.';
};
