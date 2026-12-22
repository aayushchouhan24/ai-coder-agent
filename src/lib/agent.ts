// The coding agent: a chat model (the user's own key) with tools that work on the project inside the
// WebContainer: list, read and write files, and run shell commands. Anthropic goes through its SDK;
// every other provider through its OpenAI-compatible endpoint.
import Anthropic from '@anthropic-ai/sdk';
import { getWebContainerManager } from './webcontainer';

export interface AiKey { baseUrl: string; model: string; apiKey: string }

export const ANTHROPIC_URL = 'https://api.anthropic.com';
// Model names are defaults; the user can type any model the provider serves.
export const PROVIDERS = [
  { name: 'Anthropic (Claude)', baseUrl: ANTHROPIC_URL, model: 'claude-opus-5-6', models: ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5', 'claude-fable-5-2'] },
  { name: 'Groq (free tier)', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
  { name: 'Google Gemini (free tier)', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash' },
  { name: 'Cerebras (free tier)', baseUrl: 'https://api.cerebras.ai/v1', model: 'llama-3.3-70b' },
  { name: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', model: 'mistral-large-latest' },
  { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { name: 'xAI (Grok)', baseUrl: 'https://api.x.ai/v1', model: 'grok-3-mini' },
  { name: 'Together AI', baseUrl: 'https://api.together.xyz/v1', model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo' },
  { name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4.1-mini' },
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4.1-mini' },
  { name: 'Ollama (local)', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5-coder' },
  { name: 'Custom (OpenAI-compatible)', baseUrl: '', model: '' },
] as { name: string; baseUrl: string; model: string; models?: string[] }[];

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

// History is kept in the OpenAI shape; an Anthropic turn also keeps its own content blocks (raw), sent back
// unchanged so thinking blocks stay valid across turns.
type Msg = { role: string; content: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[]; tool_call_id?: string; raw?: Anthropic.Beta.BetaContentBlockParam[] };
export type AgentEvent = { kind: 'tool'; text: string } | { kind: 'reply'; text: string };

const SYSTEM = `You are a coding agent working on the user's project, which runs in a WebContainer (Node.js in the browser).
Use the tools: look at the files before you change them, write whole files with write_file, and run commands to install, build or test.
Keep replies short and say what you changed.`;

export async function runAgent(history: Msg[], key: AiKey, onEvent: (e: AgentEvent) => void): Promise<Msg[]> {
  if (key.baseUrl === ANTHROPIC_URL) return runClaude(history, key, onEvent);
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

// Claude models that accept server-side refusal fallbacks
const FALLBACK = /^claude-(fable-5|opus-5|sonnet-5-[56])/;

function toClaude(history: Msg[]): Anthropic.Beta.BetaMessageParam[] {
  const out: Anthropic.Beta.BetaMessageParam[] = [];
  for (const m of history) {
    if (m.role === 'user') out.push({ role: 'user', content: m.content || '' });
    else if (m.role === 'assistant') out.push({
      role: 'assistant',
      content: m.raw ?? [
        ...(m.content ? [{ type: 'text' as const, text: m.content }] : []),
        ...(m.tool_calls ?? []).map((c) => ({ type: 'tool_use' as const, id: c.id, name: c.function.name, input: safeJson(c.function.arguments) })),
      ],
    });
    else if (m.role === 'tool') {
      const block = { type: 'tool_result' as const, tool_use_id: m.tool_call_id!, content: m.content || '' };
      const last = out[out.length - 1];
      // all results of one turn go back in a single user message
      if (last?.role === 'user' && Array.isArray(last.content) && last.content.every((b) => b.type === 'tool_result')) last.content.push(block);
      else out.push({ role: 'user', content: [block] });
    }
  }
  return out;
}
const safeJson = (s: string) => { try { return JSON.parse(s || '{}'); } catch { return {}; } };

async function runClaude(history: Msg[], key: AiKey, onEvent: (e: AgentEvent) => void): Promise<Msg[]> {
  // the key stays in this browser and goes only to Anthropic, which is why browser use is allowed here
  const client = new Anthropic({ apiKey: key.apiKey, dangerouslyAllowBrowser: true });
  const claudeTools: Anthropic.Beta.BetaTool[] = tools.map(({ function: f }) => ({ name: f.name, description: f.description, input_schema: f.parameters as Anthropic.Beta.BetaTool.InputSchema }));
  const messages = [...history];
  for (let step = 0; step < MAX_STEPS; step++) {
    let res: Anthropic.Beta.BetaMessage;
    try {
      res = await client.beta.messages.create({
        model: key.model,
        max_tokens: 16000,
        system: SYSTEM,
        tools: claudeTools,
        messages: toClaude(messages),
        ...(FALLBACK.test(key.model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
      } as Anthropic.Beta.MessageCreateParamsNonStreaming);
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new Error('Anthropic rejected the API key.');
      if (e instanceof Anthropic.RateLimitError) throw new Error('Anthropic rate limit hit. Wait a moment and try again.');
      if (e instanceof Anthropic.APIError) throw new Error(`Anthropic error ${e.status}: ${e.message.slice(0, 300)}`);
      throw e;
    }
    const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    const uses = res.content.filter((b) => b.type === 'tool_use');
    messages.push({
      role: 'assistant', content: text || null, raw: res.content as Anthropic.Beta.BetaContentBlockParam[],
      ...(uses.length ? { tool_calls: uses.map((u) => ({ id: u.id, function: { name: u.name, arguments: JSON.stringify(u.input) } })) } : {}),
    });
    if (res.stop_reason === 'refusal') {
      onEvent({ kind: 'reply', text: text || 'Claude declined this request.' });
      return messages;
    }
    if (res.stop_reason !== 'tool_use' || !uses.length) {
      onEvent({ kind: 'reply', text: text || '(no reply)' });
      return messages;
    }
    for (const u of uses) {
      const args = (u.input ?? {}) as Record<string, string>;
      onEvent({ kind: 'tool', text: `${u.name} ${args.path || args.command || ''}`.trim() });
      let result: string;
      try { result = await callTool(u.name, args); } catch (e) { result = `Error: ${(e as Error).message}`; }
      messages.push({ role: 'tool', tool_call_id: u.id, content: result });
    }
  }
  onEvent({ kind: 'reply', text: `Stopped after ${MAX_STEPS} steps. Ask me to continue.` });
  return messages;
}
