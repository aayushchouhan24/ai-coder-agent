# Halley Vertex: AI Coder Agent

An AI coding agent that runs entirely in the browser. It loads a GitHub project into a
[WebContainer](https://webcontainers.io) (Node.js running in the browser), gives you a Monaco
editor, terminals and a live preview, and lets an AI model read and edit the files and run
commands for you.

**Live:** https://aayushchouhan-ai-coder.vercel.app

## Features

- **Open any public GitHub repo:** paste `owner/repo` or a github.com URL on the home page.
  Or describe what to build and start from the full-stack starter
  ([fullstack-demo](https://github.com/aayushchouhan24/fullstack-demo)).
- **Real agent:** the model gets four tools (list files, read file, write file, run a
  shell command) and loops until the job is done, up to 12 steps per message.
- **Bring your own AI key:** Groq and Google Gemini (both have free tiers), OpenRouter, OpenAI,
  or any OpenAI-compatible endpoint.
- **Editor:** file tree, tabs, Monaco editor with auto-save, and an xterm terminal.
- **Live preview and server manager:** detects and starts the dev server, and shows its output.
- **Download:** exports the current project, agent edits included, as a zip (no `node_modules`).

## Privacy

- The AI key is stored in your browser's `localStorage`. It is sent only to the AI provider
  you pick, straight from the browser. There is no backend.
- Project files are fetched from GitHub and stay in the in-browser WebContainer. File
  contents are sent to your AI provider only when the agent reads them to answer you.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:5173. WebContainers need a cross-origin isolated page; `vite.config.ts`
already sends the `Cross-Origin-Embedder-Policy` and `Cross-Origin-Opener-Policy` headers.

Optional: copy `.env.example` to `.env.local` and set `VITE_GITHUB_TOKEN`. Without a token,
GitHub allows 60 API requests an hour; opening a repo uses 2. You can also paste a token in
the editor's GitHub settings.

## Deploy

Any static host that can set response headers works. On Vercel, `vercel.json` sets the two
isolation headers and the SPA rewrite:

```bash
npm run build
npx vercel deploy --prod
```

## Stack

React 19, TypeScript, Vite, Tailwind CSS 4, `@webcontainer/api`, Monaco, xterm.js,
react-resizable-panels.

## Limits

- Works best in Chromium browsers (Chrome, Edge); WebContainer support in Firefox and Safari is newer. The page
  cannot run inside an iframe on another site, because it must be cross-origin isolated.
- Files over 2 MB and `node_modules`, `.git`, `dist`, `.next` and `build` folders are not
  loaded from GitHub.
