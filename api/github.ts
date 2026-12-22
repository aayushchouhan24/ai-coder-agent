// Calls the GitHub API for the signed-in user with their stored token, so the token stays on the server.
// /api/gh/<path> is rewritten here (vercel.json) with the GitHub path in ?path=.
import { currentUser, json, unseal } from './_lib.js';

// what the app needs: the user, their repo list, and reading/writing inside one repo
const ALLOWED = /^(user|user\/repos|repos\/[\w.-]+\/[\w.-]+(\/[\w.\-/%]*)?)$/;

async function proxy(req: Request) {
  const url = new URL(req.url);
  const path = url.searchParams.get('path') || '';
  if (!ALLOWED.test(path)) return json({ error: 'Path not allowed' }, 400);
  // a header a cross-site form can't send: blocks CSRF on the cookie-authenticated writes
  if (req.method !== 'GET' && req.headers.get('x-requested-with') !== 'ai-coder') return json({ error: 'Missing header' }, 403);
  const user = await currentUser(req);
  if (!user) return json({ error: 'Sign in with GitHub first' }, 401);

  const query = new URLSearchParams(url.searchParams);
  query.delete('path');
  const res = await fetch(`https://api.github.com/${path}${query.size ? `?${query}` : ''}`, {
    method: req.method,
    headers: { authorization: `Bearer ${unseal(user.token)}`, accept: 'application/vnd.github+json', 'user-agent': 'ai-coder', 'x-github-api-version': '2022-11-28', ...(req.method !== 'GET' ? { 'content-type': 'application/json' } : {}) },
    body: req.method === 'GET' ? undefined : await req.text(),
  });
  return new Response(res.body, { status: res.status, headers: { 'content-type': res.headers.get('content-type') || 'application/json', 'cache-control': 'no-store' } });
}

export { proxy as GET, proxy as POST, proxy as PATCH, proxy as PUT };
