export function normalizeShareableUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    // AI Studio private dev URLs (ais-dev-*) require owner auth and fail on guests' phones;
    // rewrite to the shareable preview URL (ais-pre-*) automatically.
    if (parsed.hostname.startsWith('ais-dev-') && parsed.hostname.endsWith('.run.app')) {
      parsed.hostname = parsed.hostname.replace(/^ais-dev-/, 'ais-pre-');
    }
    const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}${parsed.search}`;
  } catch {
    return trimmed
      .replace(/^(https?:\/\/)ais-dev-([^/?#]+\.run\.app)/i, '$1ais-pre-$2')
      .replace(/\/+$/, '');
  }
}

export function buildMobileUrl(baseUrl: string, sessionCode: string): string {
  const cleanBase = normalizeShareableUrl(baseUrl);
  const encodedSession = encodeURIComponent(sessionCode || 'KARAOKE50');
  if (!cleanBase) {
    return `/?mode=mobile&session=${encodedSession}`;
  }
  if (cleanBase.includes('?')) {
    return `${cleanBase}&mode=mobile&session=${encodedSession}`;
  }
  return `${cleanBase}/?mode=mobile&session=${encodedSession}`;
}
