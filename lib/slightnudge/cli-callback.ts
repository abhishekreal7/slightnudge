export const localAccountPath = '/local-account';
export const localSessionPath = '/api/slightnudge/session';
export const loginStateCookie = 'slightnudge_cli_state';
export const loginStateOptions = { path: localSessionPath, httpOnly: true, sameSite: 'lax' as const, maxAge: 600 };

export function parseCliCallback(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048 ||
    !/^http:\/\/(?:127\.0\.0\.1|localhost):[0-9]{1,5}(?:[/?]|$)/.test(value) || /[\s\\#]/.test(value)) return;
  try {
    const url = new URL(value);
    if (url.port === '0' || url.username || url.password || url.searchParams.has('token')) return;
    return url;
  } catch {
    return;
  }
}
