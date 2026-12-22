// The coding agent: an OpenAI-compatible chat model (the user's own key) with tools that work on the
// project inside the WebContainer: list, read and write files, and run shell commands.
import { getWebContainerManager } from './webcontainer';

export interface AiKey { baseUrl: string; model: string; apiKey: string }

export const PROVIDERS = [
  { name: 'Groq (free tier)', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
  { name: 'Google Gemini (free tier)', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash' },
  { name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4.1-mini' },
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4.1-mini' },
];

const KEY = 'ai-coder-key';
// Kept in this browser only: the key goes straight from the browser to the provider.
export const loadAiKey = (): AiKey | null => {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
};
export const saveAiKey = (k: AiKey | null) => (k ? localStorage.setItem(KEY, JSON.stringify(k)) : localStorage.removeItem(KEY));

const SKIP = new Set(['node_modules', '.git', 'dist', '.next']);
const MAX_FILE = 20_000, MAX_OUTPUT = 8_000, MAX_STEPS = 12;

async function listTree(dir = '/', out: string[] = []): Promise<string[]> {
  const { webcontainer } = await getWebContainerManager();
  for (const e of await webcontainer.fs.readdir(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name) || out.length > 400) continue;
    const p = `${dir === '/' ? '' : dir}/${e.name}`;
    if (e.isDirectory()) await listTree(p, out); else out.push(p);
  }
  return out;
}

// Runs a shell command; a command still running after the timeout (a dev server) keeps running.
async function run(command: string, cwd = '/'): Promise<string> {
  const { webcontainer } = await getWebContainerManager();
  const proc = await webcontainer.spawn('jsh', ['-c', command], { cwd });
  let output = '';
  proc.output.pipeTo(new WritableStream({ write: (chunk) => { output += chunk; } })).catch(() => {});
  const code = await Promise.race([proc.exit, new Promise<null>((r) => setTimeout(() => r(null), 45_000))]);
  const clean = output.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').slice(-MAX_OUTPUT);
  return code === null ? `${clean}\n(still running in the background after 45 s)` : `${clean}\n(exit code ${code})`;
}

const tools = [
  { name: 'list_files', description: 'List every file in the project (node_modules and .git are skipped).', parameters: { type: 'object', properties: {} } },
  { name: 'read_file', description: 'Read a file.', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } },
  { name: 'write_file', description: 'Create or overwrite a file with the full new content.', parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] } },
  { name: 'run_command', description: 'Run a shell command (npm, node, ls…) and get its output. Long-running commands such as dev servers keep running.', parameters: { type: 'object', properties: { command: { type: 'string' }, cwd: { type: 'string', description: 'Folder to run in, e.g. /frontend' } }, required: ['command'] } },
].map((f) => ({ type: 'function', function: f }));

async function callTool(name: string, args: Record<string, string>): Promise<string> {
  const { webcontainer } = await getWebContainerManager();
  switch (name) {
    case 'list_files': return (await listTree()).join('\n');
    case 'read_file': return (await webcontainer.fs.readFile(args.path, 'utf-8')).slice(0, MAX_FILE);
    case 'write_file': {
      const dir = args.path.split('/').slice(0, -1).join('/');
      if (dir) await webcontainer.fs.mkdir(dir, { recursive: true });
      await webcontainer.fs.writeFile(args.path, args.content);
      window.dispatchEvent(new CustomEvent('agent-file-written', { detail: args.path }));
      return `Wrote ${args.path} (${args.content.length} characters).`;
    }
    case 'run_command': return run(args.command, args.cwd || '/');
    default: return `Unknown tool ${name}`;
  }
}

type Msg = { role: string; content: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[]; tool_call_id?: string };
export type AgentEvent = { kind: 'tool'; text: string } | { kind: 'reply'; text: string };

const SYSTEM = `You are a coding agent working on the user's project, which runs in a WebContainer (Node.js in the browser).
Use the tools: look at the files before you change them, write whole files with write_file, and run commands to install, build or test.
Keep replies short and say what you changed.`;

export async function runAgent(history: Msg[], key: AiKey, onEvent: (e: AgentEvent) => void): Promise<Msg[]> {
  const messages: Msg[] = [{ role: 'system', content: SYSTEM }, ...history];
  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await fetch(`${key.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key.apiKey}` },
      body: JSON.stringify({ model: key.model, messages, tools, tool_choice: 'auto' }),
    });
    if (!res.ok) throw new Error(`AI provider error ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const msg: Msg = (await res.json()).choices[0].message;
    messages.push({ role: 'assistant', content: msg.content ?? null, ...(msg.tool_calls?.length ? { tool_calls: msg.tool_calls } : {}) });
    if (!msg.tool_calls?.length) {
      onEvent({ kind: 'reply', text: msg.content || '(no reply)' });
      return messages.slice(1);
    }
    for (const call of msg.tool_calls) {
      let args: Record<string, string> = {};
      try { args = JSON.parse(call.function.arguments || '{}'); } catch { /* model sent bad JSON: the tool reports it */ }
      onEvent({ kind: 'tool', text: `${call.function.name} ${args.path || args.command || ''}`.trim() });
      let result: string;
      try { result = await callTool(call.function.name, args); } catch (e) { result = `Error: ${(e as Error).message}`; }
      messages.push({ role: 'tool', tool_call_id: call.id, content: result });
    }
  }
  onEvent({ kind: 'reply', text: `Stopped after ${MAX_STEPS} steps. Ask me to continue.` });
  return messages.slice(1);
}
