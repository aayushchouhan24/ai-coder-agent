import GitHubEditor from "@/components/Editor/GitHubEditor"
import ServerManager from "@/components/Editor/ServerManager"
import PreviewFrame from "@/components/Editor/PreviewFrame"
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable"
import { Button } from "@/components/ui/button"
import { useEffect, useRef, useState } from "react"
import { useLocation, useParams, useSearchParams } from "react-router-dom"
import { Code2, Eye, Server, Download, MessageSquare, KeyRound, Loader2, Github, FolderOpen, Lock, LogOut } from "lucide-react"
import { Card } from "@/components/ui/card"
import { loadAiKey, runAgent, saveAiKey, PROVIDERS, type AiKey } from "@/lib/agent"
import { getWebContainerManager } from "@/lib/webcontainer"
import { pushToGitHub } from "@/lib/github-push"
import { getMe, github, signIn, signOut, type Me } from "@/lib/auth"


// /agent/new is a blank workspace; /agent/starter opens the full-stack starter repo; /agent/:owner/:repo any GitHub repo
// (private ones once signed in with GitHub)
const STARTER = { owner: 'aayushchouhan24', repo: 'fullstack-demo' }
// full page load: a page can boot only one WebContainer, so each project gets a fresh page
const go = (path: string) => window.location.assign(import.meta.env.BASE_URL.replace(/\/$/, '') + path)

const Agent = () => {
    const params = useParams()
    const starter = useLocation().pathname.endsWith('/agent/starter')
    const owner = params.owner ?? (starter ? STARTER.owner : ''), repo = params.repo ?? (starter ? STARTER.repo : '')
    const [panel, setPanel] = useState<'open' | 'push' | null>(null)
    const [me, setMe] = useState<Me | null>(null)
    useEffect(() => { getMe().then(setMe) }, [])
    const [activeTab, setActiveTab] = useState<'code' | 'preview' | 'servers'>('code')
    const [zipping, setZipping] = useState(false)
    const [chatMessage, setChatMessage] = useState('')
    const [chatMessages, setChatMessages] = useState<{ type: 'user' | 'ai' | 'tool'; text: string }[]>([
        { type: 'ai', text: 'Hi! I can read and edit this project, and run commands in its terminal. Ask me to change something, fix a bug or add a feature.' },
    ])
    // The model's own conversation, tool calls included
    const history = useRef<Parameters<typeof runAgent>[0]>([])
    const [busy, setBusy] = useState(false)
    const [aiKey, setAiKey] = useState<AiKey | null>(() => loadAiKey())
    const [showKey, setShowKey] = useState(false)
    useEffect(() => saveAiKey(aiKey), [aiKey])

    // Callback handlers for GitHubEditor
    const [search] = useSearchParams()
    const firstPrompt = useRef(search.get('prompt'))
    const [loaded, setLoaded] = useState(false)
    const handleFilesLoaded = () => setLoaded(true);




    // A prompt from the home page is sent once the project has loaded
    useEffect(() => {
        if (loaded && firstPrompt.current) { const p = firstPrompt.current; firstPrompt.current = null; handleSendMessage(p) }
    }, [loaded]) // eslint-disable-line react-hooks/exhaustive-deps

    // The project as it is now (agent edits included), without node_modules
    const downloadZip = async () => {
        setZipping(true)
        try {
            const { webcontainer } = await getWebContainerManager()
            const zip = await webcontainer.export('.', { format: 'zip', excludes: ['**/node_modules/**', '**/.git/**'] })
            const url = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }))
            Object.assign(document.createElement('a'), { href: url, download: `${repo || 'project'}.zip` }).click()
            setTimeout(() => URL.revokeObjectURL(url), 1000)
        } finally {
            setZipping(false)
        }
    }

    const handleSendMessage = async (preset?: string) => {
        const text = (preset ?? chatMessage).trim()
        if (!text || busy) return
        if (!aiKey) { setShowKey(true); if (preset) setChatMessage(preset); return }
        setChatMessages(prev => [...prev, { type: 'user', text }])
        if (!preset) setChatMessage('')
        setBusy(true)
        try {
            history.current = await runAgent([...history.current, { role: 'user', content: text }], aiKey, (e) =>
                setChatMessages(prev => [...prev, { type: e.kind === 'tool' ? 'tool' : 'ai', text: e.text }]))
        } catch (err) {
            setChatMessages(prev => [...prev, { type: 'ai', text: (err as Error).message }])
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className="bg-[#121212] text-white h-full flex flex-col p-2 gap-2">
            {/* Top Header */}
            <div className="flex items-center justify-between px-6 py-3 border bg-card border-zinc-800 rounded ">
                <div className="flex items-center space-x-2">
                    <span className="text-zinc-400">Project</span>
                    <span className="text-zinc-500">/</span>
                    {repo
                        ? <a href={`https://github.com/${owner}/${repo}`} target="_blank" rel="noreferrer" className="text-white font-medium hover:underline">{owner}/{repo}</a>
                        : <span className="text-white font-medium">New project</span>}
                </div>

                <div className="flex items-center space-x-2">
                    {me
                        ? <span className="flex items-center gap-2 text-sm text-zinc-300">
                            <img src={me.avatarUrl} alt="" className="h-6 w-6 rounded-full" />{me.login}
                            <button title="Sign out" onClick={signOut} className="text-zinc-500 hover:text-white"><LogOut className="h-4 w-4" /></button>
                        </span>
                        : <Button variant="outline" size="sm" onClick={() => signIn()} className="border-zinc-700 bg-zinc-800 text-white hover:bg-zinc-700">
                            <Github className="h-4 w-4 mr-2" /> Sign in with GitHub
                        </Button>}
                    <Button variant="outline" size="sm" onClick={() => setPanel(p => p === 'open' ? null : 'open')}
                        className="border-zinc-700 bg-zinc-800 text-white hover:bg-zinc-700">
                        <FolderOpen className="h-4 w-4 mr-2" /> Open repo
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setPanel(p => p === 'push' ? null : 'push')} disabled={!loaded}
                        className="border-zinc-700 bg-zinc-800 text-white hover:bg-zinc-700">
                        <Github className="h-4 w-4 mr-2" /> Push to GitHub
                    </Button>
                    <Button
                        variant="outline"
                        onClick={downloadZip}
                        disabled={zipping || !loaded}
                        size="sm"
                        className="border-zinc-700 bg-zinc-800 text-white hover:bg-zinc-700"
                    >
                        {zipping ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
                        Download
                    </Button>
                </div>
            </div>
            {panel === 'open' && <OpenRepoForm me={me} />}
            {panel === 'push' && <PushForm me={me} defaultName={repo || 'my-project'} />}
            {/* Main Content */}
            <div className="flex-1 ">
                <ResizablePanelGroup direction="horizontal">
                    {/* Chat Panel */}
                    <ResizablePanel defaultSize={25} minSize={20} maxSize={40}>
                        <Card className="h-full border-r flex flex-col border bg-card border-zinc-800 rounded">
                            <div className="px-4 py-3 border-b border-zinc-800">
                                <div className="flex items-center space-x-2">
                                    <MessageSquare className="h-5 w-5 text-zinc-400" />
                                    <h2 className="text-lg font-semibold text-white font-helvetica">CHAT</h2>
                                    <button onClick={() => setShowKey(v => !v)} title="AI key" className="ml-auto flex items-center gap-1 text-xs text-zinc-400 hover:text-white">
                                        <KeyRound className="h-4 w-4" /> {aiKey ? 'AI key set' : 'Add AI key'}
                                    </button>
                                </div>
                                {showKey && <KeyForm value={aiKey} onSave={(k) => { setAiKey(k); setShowKey(false) }} />}
                            </div>
                            <div className="p-4 h-full relative flex-1">
                                <div className="space-y-4 pb-16 overflow-y-auto">
                                    {chatMessages.map((message, index) => (
                                        <div
                                            key={index}
                                            className={`rounded-lg max-w-xl ${message.type === 'tool'
                                                ? 'px-3 py-1 text-zinc-400 font-mono'
                                                : message.type === 'ai'
                                                ? 'p-3 bg-[#2222227d] border border-[#6d6d7a7d]'
                                                : 'p-3 bg-[#171717] border border-[#6d6d7a77] ml-8'
                                                }`}
                                        >
                                            <p className={`${message.type === 'tool' ? 'text-xs' : 'text-sm'} whitespace-pre-wrap`}>{message.type === 'tool' ? `→ ${message.text}` : message.text}</p>
                                        </div>
                                    ))}
                                    {busy && <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />}
                                </div>

                                <div className="absolute bottom-4 left-4 right-4">
                                    <div className="flex space-x-2">
                                        <input
                                            type="text"
                                            value={chatMessage}
                                            onChange={(e) => setChatMessage(e.target.value)}
                                            onKeyPress={(e) => e.key === 'Enter' && handleSendMessage()}
                                            placeholder="Ask me anything about your code..."
                                            className="flex-1 bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-zinc-500"
                                        />
                                        <Button
                                            size="sm"
                                            className="bg-primary text-primary-foreground hover:bg-zinc-700 hover:text-white"
                                            onClick={() => handleSendMessage()}
                                        >
                                            <MessageSquare className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        </Card>
                    </ResizablePanel>

                    <ResizableHandle className="m-0.5" />

                    {/* Code & Preview Panel */}
                    <ResizablePanel defaultSize={75}>
                        <div className="h-full flex flex-col border bg-card border-zinc-800 rounded overflow-hidden">
                            {/* Tab Headers */}
                            <div className="flex border-b border-zinc-800">
                                <button
                                    onClick={() => setActiveTab('code')}
                                    className={`flex items-center space-x-2 px-6 py-3 border-b-2 transition-colors ${activeTab === 'code'
                                        ? 'border-blue-500 bg-zinc-800 text-white'
                                        : 'border-transparent text-zinc-400 hover:text-white hover:bg-zinc-900'
                                        }`}
                                >
                                    <Code2 className="h-4 w-4" />
                                    <span className="font-medium">CODE</span>
                                </button>
                                <button
                                    onClick={() => setActiveTab('preview')}
                                    className={`flex items-center space-x-2 px-6 py-3 border-b-2 transition-colors ${activeTab === 'preview'
                                        ? 'border-blue-500 bg-zinc-800 text-white'
                                        : 'border-transparent text-zinc-400 hover:text-white hover:bg-zinc-900'
                                        }`}
                                >
                                    <Eye className="h-4 w-4" />
                                    <span className="font-medium">Preview</span>
                                </button>

                                {/* Servers Tab */}
                                <button
                                    onClick={() => setActiveTab('servers')}
                                    className={`flex items-center space-x-2 px-6 py-3 border-b-2 transition-colors ${activeTab === 'servers'
                                        ? 'border-blue-500 bg-zinc-800 text-white'
                                        : 'border-transparent text-zinc-400 hover:text-white hover:bg-zinc-900'
                                        }`}
                                >
                                    <Server className="h-4 w-4" />
                                    <span className="font-medium">Servers</span>
                                </button>
                            </div>

                            {/* Content Area */}
                            <div className="flex-1 overflow-hidden relative">
                                {/* GitHubEditor - Always mounted to prevent reloading */}
                                <div className={`h-full ${activeTab !== 'code' ? 'hidden' : ''}`}>
                                    <GitHubEditor
                                        repo={repo}
                                        owner={owner}
                                        onFilesLoaded={handleFilesLoaded}
                                    />
                                </div>

                                {/* Preview Tab */}
                                {activeTab === 'preview' && (
                                    <div className="h-full">
                                        <PreviewFrame />
                                    </div>
                                )}

                                {/* Servers Tab */}
                                {activeTab === 'servers' && (
                                    <ServerManager />
                                )}
                            </div>
                        </div>
                    </ResizablePanel>
                </ResizablePanelGroup>
            </div>
        </div>
    )
}

const bar = 'flex flex-wrap items-center gap-2 px-6 py-3 border bg-card border-zinc-800 rounded text-sm'
const input = 'bg-zinc-800 border border-zinc-700 rounded px-3 py-1.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-zinc-500'

type Repo = { full_name: string; private: boolean; description: string | null }

// "owner/repo" or a github.com URL opens that repo in a fresh workspace; signed in, your own repos are listed
function OpenRepoForm({ me }: { me: Me | null }) {
    const [v, setV] = useState('')
    const [repos, setRepos] = useState<Repo[] | null>(null)
    useEffect(() => {
        if (!me) return
        github('user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member')
            .then(r => r.ok ? r.json() : []).then(setRepos).catch(() => setRepos([]))
    }, [me])
    const m = v.trim().replace(/^https?:\/\/(www\.)?github\.com\//, '').replace(/\.git$|\/$/g, '').match(/^([\w.-]+)\/([\w.-]+)/)
    const shown = repos?.filter(r => r.full_name.toLowerCase().includes(v.trim().toLowerCase())).slice(0, 8)
    return (
        <form className={bar} onSubmit={(e) => { e.preventDefault(); if (m) go(`/agent/${m[1]}/${m[2]}`) }}>
            <span className="text-zinc-400">{me ? 'Open a GitHub repo' : 'Open a public GitHub repo'}</span>
            <input autoFocus className={`${input} flex-1 min-w-[220px]`} value={v} onChange={(e) => setV(e.target.value)} placeholder={me ? 'Search your repos, or owner/repo' : 'owner/repo or https://github.com/owner/repo'} />
            <Button size="sm" disabled={!m}>Open</Button>
            {me && <div className="w-full flex flex-wrap gap-2">
                {repos === null ? <span className="text-xs text-zinc-500">Loading your repos…</span>
                    : shown!.map(r => (
                        <button type="button" key={r.full_name} onClick={() => go(`/agent/${r.full_name}`)} title={r.description ?? ''}
                            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-700">
                            {r.private && <Lock className="h-3 w-3 text-zinc-400" />}{r.full_name}
                        </button>
                    ))}
            </div>}
            <span className="text-xs text-zinc-500 w-full">
                This replaces the current workspace. Download or push it first to keep your changes.
                {!me && <> Private repo? <button type="button" className="underline" onClick={() => signIn()}>Sign in with GitHub</button>.</>}
            </span>
        </form>
    )
}

// Commits the workspace to one of your repos (created if missing) as the signed-in GitHub user
function PushForm({ me, defaultName }: { me: Me | null; defaultName: string }) {
    const [name, setName] = useState(defaultName)
    const [msg, setMsg] = useState('Update from AI Coder')
    const [state, setState] = useState<{ busy?: boolean; url?: string; error?: string }>({})
    if (!me) return (
        <div className={bar}>
            <span className="text-zinc-400">Sign in with GitHub to push this workspace to a repo of yours.</span>
            <Button size="sm" onClick={() => signIn()}><Github className="h-4 w-4 mr-2" /> Sign in with GitHub</Button>
        </div>
    )
    const push = async () => {
        setState({ busy: true })
        try {
            setState({ url: await pushToGitHub(name.trim(), msg.trim() || 'Update from AI Coder') })
        } catch (e) {
            setState({ error: (e as Error).message })
        }
    }
    return (
        <form className={bar} onSubmit={(e) => { e.preventDefault(); push() }}>
            <span className="text-zinc-400">Push to</span>
            <input className={`${input} w-48`} value={name} onChange={(e) => setName(e.target.value)} placeholder="repo or owner/repo" />
            <input className={`${input} flex-1 min-w-[180px]`} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Commit message" />
            <Button size="sm" disabled={state.busy || !name.trim()}>
                {state.busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Github className="h-4 w-4 mr-2" />} Push
            </Button>
            <span className="text-xs text-zinc-500 w-full">
                {state.url ? <>Pushed. <a className="text-white underline" href={state.url} target="_blank" rel="noreferrer">{state.url}</a></>
                    : state.error ? <span className="text-red-400">{state.error}</span>
                    : <>Pushes as {me.login}. A repo name you don't have yet is created as a private repo under your account.</>}
            </span>
        </form>
    )
}

function KeyForm({ value, onSave }: { value: AiKey | null; onSave: (k: AiKey | null) => void }) {
    const [k, setK] = useState<AiKey>(value ?? { baseUrl: PROVIDERS[0].baseUrl, model: PROVIDERS[0].model, apiKey: '' })
    const [custom, setCustom] = useState(!!value && !PROVIDERS.some(p => p.baseUrl === value.baseUrl))
    const preset = custom ? PROVIDERS[PROVIDERS.length - 1] : PROVIDERS.find(p => p.baseUrl === k.baseUrl)
    const field = 'w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs text-white'
    return (
        <div className="px-4 py-3 border-b border-zinc-800 space-y-2 text-xs">
            <p className="text-zinc-400">Your own key, kept in this browser and sent only to the provider. Groq, Gemini and Cerebras have free tiers.</p>
            <select className={field} value={preset?.name ?? ''} onChange={(e) => { const p = PROVIDERS.find(p => p.name === e.target.value)!; setCustom(!p.baseUrl); setK({ ...k, baseUrl: p.baseUrl, model: p.model }) }}>
                {PROVIDERS.map(p => <option key={p.name} value={p.name}>{p.name}</option>)}
            </select>
            {custom && <input className={field} value={k.baseUrl} onChange={(e) => setK({ ...k, baseUrl: e.target.value })} placeholder="Base URL, e.g. https://host/v1" />}
            <input className={field} list="ai-models" value={k.model} onChange={(e) => setK({ ...k, model: e.target.value })} placeholder="Model" />
            <datalist id="ai-models">{preset?.models?.map(m => <option key={m} value={m} />)}</datalist>
            <input className={field} type="password" value={k.apiKey} onChange={(e) => setK({ ...k, apiKey: e.target.value })} placeholder="API key" />
            <div className="flex gap-2">
                <Button size="sm" disabled={!k.apiKey || !k.baseUrl || !k.model} onClick={() => onSave(k)}>Save</Button>
                {value && <Button size="sm" variant="outline" onClick={() => onSave(null)}>Remove</Button>}
            </div>
        </div>
    )
}

export default Agent
