const PUBLIC_ORIGIN_KEY = 'diplomacy.publicOrigin';
const BUILD_PUBLIC_ORIGIN = (import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined) ?? '';

export function initialPublicOriginInput(): string {
  const fromQuery = new URLSearchParams(location.search).get('publicOrigin') ?? '';
  return fromQuery || localStorage.getItem(PUBLIC_ORIGIN_KEY) || BUILD_PUBLIC_ORIGIN;
}

export function savePublicOriginInput(input: string, origin: string): void {
  if (origin) localStorage.setItem(PUBLIC_ORIGIN_KEY, origin);
  else if (!input.trim()) localStorage.removeItem(PUBLIC_ORIGIN_KEY);
}

export function normalizeOrigin(value: string): string {
  const raw = value.trim();
  if (!raw) return '';
  try {
    const url = new URL(raw.includes('://') ? raw : `https://${raw}`);
    return `${url.protocol}//${url.host}`;
  } catch {
    return '';
  }
}

export function isLocalOrigin(origin: string): boolean {
  try {
    const host = new URL(origin).hostname;
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    );
  } catch {
    return false;
  }
}

