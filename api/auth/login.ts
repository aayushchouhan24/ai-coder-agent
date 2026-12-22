// Starts GitHub sign-in. The state value, kept in a short-lived cookie, ties the callback to this browser.
import { randomBytes } from 'node:crypto';
import { cookie, safeReturn } from '../_lib.js';

export function GET(req: Request) {
  const url = new URL(req.url);
  const state = randomBytes(16).toString('base64url');
  const gh = new URL('https://github.com/login/oauth/authorize');
  gh.searchParams.set('client_id', process.env.GITHUB_CLIENT_ID || '');
  gh.searchParams.set('redirect_uri', `${url.origin}/api/auth/callback`);
  // repo: read and push the user's repos, private ones included
  gh.searchParams.set('scope', 'repo read:user');
  gh.searchParams.set('state', state);
  const headers = new Headers({ location: gh.toString() });
  headers.append('set-cookie', cookie('oauth_state', state, 600));
  headers.append('set-cookie', cookie('oauth_return', safeReturn(url.searchParams.get('return')), 600));
  return new Response(null, { status: 302, headers });
}
