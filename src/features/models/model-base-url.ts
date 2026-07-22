export function validateModelBaseURL(baseURL: string) {
  if (!baseURL.trim()) return undefined;
  try {
    const parsed = new URL(baseURL.trim());
    const hostname = parsed.hostname.toLowerCase();
    const localHttp = parsed.protocol === 'http:'
      && (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname.endsWith('.localhost'));
    if (parsed.protocol !== 'https:' && !localHttp) return 'Use HTTPS, or HTTP only for a local endpoint.';
    if (parsed.username || parsed.password || parsed.search) return 'Remove credentials and query parameters from the Base URL.';
    if (hostname === '169.254.169.254' || hostname === 'metadata.google.internal') return 'Metadata service endpoints are not allowed.';
    return undefined;
  } catch {
    return 'Enter a complete URL such as https://api.example.com/v1.';
  }
}
