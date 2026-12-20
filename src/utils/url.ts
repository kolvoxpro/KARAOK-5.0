export const DEFAULT_PUBLIC_BASE_URL =
  'https://ais-pre-zpcx6oattcp7qmjuiacmzl-855002600123.us-east1.run.app';

export const DEFAULT_PUBLIC_QR_URL =
  `${DEFAULT_PUBLIC_BASE_URL}/?mode=mobile&session=KARAOKE50`;

// Soft matte anti-glare background for projectors: eliminates blown-out white
// glare in smartphone cameras while preserving high (>10:1) contrast with #000000.
export const QR_DARK_COLOR = '#000000';
export const QR_LIGHT_COLOR = '#c5cbd3';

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

export function buildMobileUrl(baseUrl: string, sessionCode = 'KARAOKE50'): string {
  const cleanBase = normalizeShareableUrl(baseUrl);
  const finalSession = (sessionCode || 'KARAOKE50').trim() || 'KARAOKE50';
  if (!cleanBase) {
    return buildMobileUrl(DEFAULT_PUBLIC_BASE_URL, finalSession);
  }
  try {
    const parsed = new URL(cleanBase);
    parsed.searchParams.set('mode', 'mobile');
    parsed.searchParams.set('session', finalSession);
    const cleanPath = parsed.pathname === '/' ? '/' : parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}${parsed.search}`;
  } catch {
    const encodedSession = encodeURIComponent(finalSession);
    if (cleanBase.includes('mode=mobile')) {
      return cleanBase;
    }
    if (cleanBase.includes('?')) {
      return `${cleanBase}&mode=mobile&session=${encodedSession}`;
    }
    return `${cleanBase}/?mode=mobile&session=${encodedSession}`;
  }
}
