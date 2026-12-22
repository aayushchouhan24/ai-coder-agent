import type { FileSystemTree } from '@webcontainer/api'
import { getWebContainerManager } from './webcontainer'
import { github } from './auth'

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

// 404 and 409 (a repo with no commits yet) come back as null, other errors throw with GitHub's message
async function gh(path: string, init?: RequestInit): Promise<Json | null> {
  const res = await github(path, init)
  if (res.status === 404 || res.status === 409) return null
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`GitHub: ${body.message || res.status}`)
  return body
}

function base64(bytes: Uint8Array) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

function flatten(tree: FileSystemTree, prefix = '', out: { path: string; bytes: Uint8Array }[] = []) {
  for (const [name, node] of Object.entries(tree)) {
    if ('directory' in node) flatten(node.directory, prefix + name + '/', out)
    else if ('file' in node && 'contents' in node.file) {
      const c = node.file.contents
      out.push({ path: prefix + name, bytes: typeof c === 'string' ? new TextEncoder().encode(c) : c })
    }
  }
  return out
}

/**
 * Commits the workspace (without node_modules and .git) to `target` ("repo" for one of yours, or "owner/repo")
 * on its default branch, creating the repo under your account when it does not exist. Returns the repo URL.
 */
export async function pushToGitHub(target: string, message: string): Promise<string> {
  const user = (await gh('user'))!
  if (!user?.login) throw new Error('Sign in with GitHub first')
  const [owner, name] = target.includes('/') ? target.split('/') : [user.login, target]
  let repo = await gh(`repos/${owner}/${name}`)
  if (!repo) {
    if (owner !== user.login) throw new Error(`${owner}/${name} was not found, and only repos under ${user.login} can be created`)
    repo = await gh('user/repos', { method: 'POST', body: JSON.stringify({ name, auto_init: true, private: true }) })
  }
  const branch = repo!.default_branch || 'main'
  const base = `repos/${owner}/${name}/git`

  const { webcontainer } = await getWebContainerManager()
  const files = flatten(await webcontainer.export('/', { format: 'json', excludes: ['**/node_modules/**', '**/.git/**'] }))
  if (!files.length) throw new Error('The workspace has no files to push')

  // a few uploads at a time
  const entries: Json[] = []
  const queue = [...files]
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      const blob = await gh(`${base}/blobs`, { method: 'POST', body: JSON.stringify({ content: base64(f.bytes), encoding: 'base64' }) })
      entries.push({ path: f.path, mode: '100644', type: 'blob', sha: blob!.sha })
    }
  }))

  const head = await gh(`${base}/ref/heads/${branch}`)
  // no base_tree: the commit holds exactly the workspace, so files deleted here are deleted there
  const tree = await gh(`${base}/trees`, { method: 'POST', body: JSON.stringify({ tree: entries }) })
  const commit = await gh(`${base}/commits`, {
    method: 'POST', body: JSON.stringify({ message, tree: tree!.sha, parents: head ? [head.object.sha] : [] }),
  })
  if (head) await gh(`${base}/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha: commit!.sha }) })
  else await gh(`${base}/refs`, { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit!.sha }) })
  return repo!.html_url
}
