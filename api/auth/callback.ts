// GitHub sends the user back here: check state, trade the code for a token, store the user, start a session.
import { cookie, cookies, safeReturn, seal, sessionCookie, users } from '../_lib.js';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const jar = cookies(req);
  const code = url.searchParams.get('code'), state = url.searchParams.get('state');
  if (!code || !state || state !== jar.oauth_state) return new Response('Sign-in failed: the request did not match. Try again.', { status: 400 });

  const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({ client_id: process.env.GITHUB_CLIENT_ID, client_secret: process.env.GITHUB_CLIENT_SECRET, code, redirect_uri: `${url.origin}/api/auth/callback` }),
  });
  const tok = await tokenRes.json() as { access_token?: string; scope?: string; error_description?: string };
  if (!tok.access_token) return new Response(`Sign-in failed: ${tok.error_description || 'GitHub gave no token'}.`, { status: 400 });

  const ghRes = await fetch('https://api.github.com/user', { headers: { authorization: `Bearer ${tok.access_token}`, accept: 'application/vnd.github+json', 'user-agent': 'ai-coder' } });
  if (!ghRes.ok) return new Response('Sign-in failed: could not read your GitHub profile.', { status: 502 });
  const gh = await ghRes.json() as { id: number; login: string; name: string | null; avatar_url: string };

  const now = new Date();
  const user = await (await users()).findOneAndUpdate(
    { githubId: gh.id },
    { $set: { login: gh.login, name: gh.name, avatarUrl: gh.avatar_url, token: seal(tok.access_token), scopes: tok.scope || '', lastLoginAt: now }, $setOnInsert: { createdAt: now } },
    { upsert: true, returnDocument: 'after' },
  );

  const headers = new Headers({ location: safeReturn(jar.oauth_return || null) });
  headers.append('set-cookie', sessionCookie(String(user!._id)));
  headers.append('set-cookie', cookie('oauth_state', '', 0));
  headers.append('set-cookie', cookie('oauth_return', '', 0));
  return new Response(null, { status: 302, headers });
}
