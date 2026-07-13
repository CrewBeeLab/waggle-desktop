const transientScreenshotErrorPatterns = [
  /timed?\s*out/i,
  /timeout/i,
  /target (?:was )?closed/i,
  /session (?:was )?closed/i,
  /connection (?:was )?closed/i,
  /not attached/i,
  /detached/i,
];

export function isTransientScreenshotError(error) {
  const message = error instanceof Error ? error.message : String(error);
  return transientScreenshotErrorPatterns.some((pattern) => pattern.test(message));
}

export async function captureScreenshotWithRetry(capture, options = {}) {
  const attempts = options.attempts ?? 2;
  const retryDelayMs = options.retryDelayMs ?? 250;

  if (!Number.isInteger(attempts) || attempts < 1) {
    throw new Error('Screenshot capture attempts must be a positive integer.');
  }

  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await capture();
    } catch (error) {
      lastError = error;
      if (attempt === attempts || !isTransientScreenshotError(error)) throw error;
      await options.onRetry?.({ attempt, error });
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }

  throw lastError;
}
