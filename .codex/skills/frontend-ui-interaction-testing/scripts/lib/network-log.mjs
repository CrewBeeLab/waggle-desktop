export function safeNetworkRequest(params) {
  const rawUrl = params.request?.url ?? '';
  try {
    const parsed = new URL(rawUrl);
    const queryKeys = [...new Set(parsed.searchParams.keys())].sort();
    const origin = parsed.protocol === 'file:' ? 'file://' : parsed.origin;
    const redactedQuery = queryKeys.length > 0
      ? `?${queryKeys.map((key) => `${encodeURIComponent(key)}=%3Credacted%3E`).join('&')}`
      : '';
    return {
      url: `${origin}${parsed.pathname}${redactedQuery}`,
      pathname: parsed.pathname,
      method: params.request?.method ?? 'GET',
      resourceType: params.type ?? 'Other',
    };
  } catch {
    return {
      url: rawUrl.split('?')[0],
      pathname: rawUrl.split('?')[0],
      method: params.request?.method ?? 'GET',
      resourceType: params.type ?? 'Other',
    };
  }
}

export function matchingNetworkRequests(requests, options) {
  const pattern = new RegExp(options.urlPattern);
  return requests.filter((request) => (
    (pattern.test(request.url) || pattern.test(request.pathname))
    && (!options.method || request.method.toUpperCase() === options.method.toUpperCase())
    && (!options.resourceType || request.resourceType === options.resourceType)
  ));
}
