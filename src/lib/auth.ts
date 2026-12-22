// GitHub sign-in. The server keeps the GitHub token; the browser only has an HttpOnly session cookie, and
// GitHub calls for a signed-in user go through /api/gh/*. Signed out, public repos are read straight from GitHub.

export interface Me { login: string; name: string | null; avatarUrl: string }

let me: Promise<Me | null> | undefined;
export const getMe = () => (me ??= fetch('/api/me', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).catch(() => null));

export const signIn = (returnTo = location.pathname + location.search) => location.assign(`/api/auth/login?return=${encodeURIComponent(returnTo)}`);
export async function signOut() {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
  location.reload();
}

// One GitHub API call, as the signed-in user when there is one
export async function github(path: string, init: RequestInit = {}): Promise<Response> {
  if (await getMe()) {
    return fetch(`/api/gh/${path}`, { ...init, credentials: 'same-origin', headers: { ...init.headers, 'x-requested-with': 'ai-coder' } });
  }
  return fetch(`https://api.github.com/${path}`, { ...init, headers: { ...init.headers, accept: 'application/vnd.github+json' } });
}
