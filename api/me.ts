import { currentUser, json } from './_lib.js';

export async function GET(req: Request) {
  const u = await currentUser(req);
  return u ? json({ login: u.login, name: u.name, avatarUrl: u.avatarUrl }) : json({ error: 'Not signed in' }, 401);
}
