// Shared server code for the API routes: MongoDB, signed session cookies, and the GitHub token kept
// encrypted in the users collection (it never reaches the browser).
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { MongoClient, ObjectId, type Collection } from 'mongodb';

export interface User {
  _id: ObjectId;
  githubId: number;
  login: string;
  name: string | null;
  avatarUrl: string;
  token: string; // AES-256-GCM, see seal()
  scopes: string;
  createdAt: Date;
  lastLoginAt: Date;
}

const env = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
};

// one client per warm function instance
let client: Promise<MongoClient> | undefined;
export async function users(): Promise<Collection<User>> {
  client ??= new MongoClient(env('MONGODB_URI')).connect();
  const col = (await client).db(process.env.MONGODB_DB || 'ai-coder').collection<User>('users');
  return col;
}

const key = (purpose: string) => createHash('sha256').update(`${purpose}:${env('SESSION_SECRET')}`).digest();

export function seal(text: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key('token'), iv);
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString('base64url')).join('.');
}
export function unseal(sealed: string): string {
  const [iv, tag, body] = sealed.split('.').map((s) => Buffer.from(s, 'base64url'));
  const d = createDecipheriv('aes-256-gcm', key('token'), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString('utf8');
}

const sign = (v: string) => createHmac('sha256', key('session')).update(v).digest('base64url');
const SESSION = 'session', MAX_AGE = 30 * 24 * 3600;

export function cookies(req: Request): Record<string, string> {
  return Object.fromEntries((req.headers.get('cookie') || '').split(/;\s*/).filter(Boolean).map((c) => {
    const i = c.indexOf('=');
    return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))];
  }));
}

export const cookie = (name: string, value: string, maxAge: number) =>
  `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

export function sessionCookie(userId: string): string {
  const v = `${userId}.${Math.floor(Date.now() / 1000) + MAX_AGE}`;
  return cookie(SESSION, `${v}.${sign(v)}`, MAX_AGE);
}
export const clearSession = () => cookie(SESSION, '', 0);

export async function currentUser(req: Request): Promise<User | null> {
  const raw = cookies(req)[SESSION];
  if (!raw) return null;
  const [id, exp, mac] = raw.split('.');
  const want = Buffer.from(sign(`${id}.${exp}`)), got = Buffer.from(mac || '');
  if (want.length !== got.length || !timingSafeEqual(want, got) || Number(exp) < Date.now() / 1000 || !ObjectId.isValid(id)) return null;
  return (await users()).findOne({ _id: new ObjectId(id) });
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });

// Only same-site relative paths, so the login can't be used to send people elsewhere.
export const safeReturn = (to: string | null) => (to && /^\/(?!\/)[\w\-./?=&%]*$/.test(to) ? to : '/');
