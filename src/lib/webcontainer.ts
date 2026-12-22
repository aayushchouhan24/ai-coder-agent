import { WebContainer } from '@webcontainer/api';
import { getMe, github } from './auth';
import type { WebContainerProcess } from '@webcontainer/api';
import { type FileSystemTree } from "@webcontainer/api";

/**
 * Interface for terminal session
 */
export interface TerminalSession {
  id: string;
  name: string;
  terminal: WebContainerProcess; // WebContainer terminal instance
  process: WebContainerProcess; // WebContainer process
}

/**
 * Interface for server instance
 */
export interface ServerInstance {
  id: string;
  name: string;
  type: 'frontend' | 'backend' | 'api' | 'other';
  workingDir: string;
  port: number | null;
  url: string | null;
  process: WebContainerProcess;
  status: 'starting' | 'running' | 'stopped' | 'error';
  logs: string[];
}

/**
 * GitHubProject interface defines the structure for GitHub project data
 */
export interface GitHubProject {
  owner: string;
  repo: string;
  branch?: string;
  path?: string;
}

/**
 * Interface for the WebContainer manager
 */
export interface WebContainerManager {
  webcontainer: WebContainer;
  terminals: TerminalSession[];
  serverUrl: string | null;
  activeTerminalId: string | null;
  fileSystem: FileSystemTree;
  mountPath: string;
  devProcess?: WebContainerProcess;
  servers: ServerInstance[];
}

// Global WebContainer instance
let webContainerManager: WebContainerManager | null = null;

/**
 * Initialize and return the WebContainer manager
 */
export async function getWebContainerManager(): Promise<WebContainerManager> {
  if (!webContainerManager) {
    const webcontainer = await WebContainer.boot();

    webContainerManager = {
      webcontainer,
      terminals: [],
      serverUrl: null,
      activeTerminalId: null,
      fileSystem: {},
      mountPath: '/',
      servers: [],
    };

    // Listen for server-ready event
    webcontainer.on('server-ready', (_port, url) => {
      webContainerManager!.serverUrl = url;
    });
  }

  return webContainerManager;
}

/**
 * Clear the WebContainer instance and all its resources
 */
export async function resetWebContainer(): Promise<void> {
  if (webContainerManager) {
    // Close all terminals
    for (const termSession of webContainerManager.terminals) {
      try {
        if (termSession.process) {
          termSession.process.kill();
        }
      } catch (e) {
        console.error(`Error killing process in terminal ${termSession.id}:`, e);
      }
    }

    // Reset the manager
    webContainerManager = null;
  }
}

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.next', 'build']);
const MAX_FILE_BYTES = 2 * 1024 * 1024;

async function githubApi<T>(path: string): Promise<T> {
  const res = await github(path);
  const signedIn = !!(await getMe());
  if (res.status === 403 || res.status === 429) throw new Error(signedIn ? 'GitHub rate limit reached. Try again in a few minutes.' : 'GitHub rate limit reached (60 requests an hour signed out). Sign in with GitHub and retry.');
  if (res.status === 404 || res.status === 401) throw new Error(signedIn ? 'Repository not found, or your GitHub account cannot read it.' : 'Repository not found. If it is private, sign in with GitHub.');
  if (!res.ok) throw new Error(`GitHub API error ${res.status}`);
  return res.json();
}

const fromBase64 = (b64: string) => Uint8Array.from(atob(b64.replace(/\n/g, '')), (c) => c.charCodeAt(0));

/**
 * Builds a WebContainer tree for a repo with two API calls (repo info + recursive tree);
 * file bodies come from raw.githubusercontent.com, which has no API rate limit.
 */
export async function fetchRepoTree(owner: string, repo: string, branch?: string, path = ''): Promise<FileSystemTree> {
  // raw.githubusercontent.com serves public repos only; signed in, bodies come as blobs through the API
  const signedIn = !!(await getMe());
  const ref = branch || (await githubApi<{ default_branch: string }>(`repos/${owner}/${repo}`)).default_branch;
  const { tree } = await githubApi<{ tree: { path: string; type: string; size?: number; sha: string }[] }>(`repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`);
  const prefix = path ? path.replace(/^\/|\/$/g, '') + '/' : '';
  const files = tree.filter((t) => t.type === 'blob' && t.path.startsWith(prefix) && (t.size ?? 0) <= MAX_FILE_BYTES
    && !t.path.split('/').some((seg) => SKIP_DIRS.has(seg)));
  const root: FileSystemTree = {};
  const queue = [...files];
  // a few fetches at a time: hundreds at once stall the browser
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      let bytes: Uint8Array;
      if (signedIn) {
        const res = await github(`repos/${owner}/${repo}/git/blobs/${f.sha}`);
        if (!res.ok) continue;
        bytes = fromBase64((await res.json()).content);
      } else {
        const res = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(ref)}/${f.path.split('/').map(encodeURIComponent).join('/')}`);
        if (!res.ok) continue;
        bytes = new Uint8Array(await res.arrayBuffer());
      }
      const parts = f.path.slice(prefix.length).split('/');
      let dir = root;
      for (const seg of parts.slice(0, -1)) {
        const node = (dir[seg] ??= { directory: {} }) as { directory: FileSystemTree };
        dir = node.directory;
      }
      dir[parts[parts.length - 1]] = { file: { contents: bytes } };
    }
  }));
  return root;
}

/**
 * Loads a project from GitHub into the WebContainer
 */
export async function loadGitHubProject(project: GitHubProject): Promise<WebContainerManager> {
  const { owner, repo, branch, path = '' } = project;

  try {
    // Initialize WebContainer if not already done
    const manager = await getWebContainerManager();

    // no repo: a blank workspace the agent builds from scratch
    const fileSystem = repo ? await fetchRepoTree(owner, repo, branch, path) : emptyFileSystem;

    // Store the file system for reference
    manager.fileSystem = fileSystem;
    manager.mountPath = path || '/';

    // Mount the file system in WebContainer
    await manager.webcontainer.mount(fileSystem);

    // Auto-detect and start development server
    if (repo) await autoStartDevServer(manager);

    return manager;
  } catch (error) {
    console.error('Error loading GitHub project:', error);
    throw error;
  }
}

/**
 * Auto-detect and start development server for common project types
 * Just runs npm install and npm run dev in each folder with package.json
 */
async function autoStartDevServer(manager: WebContainerManager): Promise<void> {
  try {
    console.log('🔍 Looking for package.json files...');
    const packageJsonFiles = await findPackageJsonFiles(manager.webcontainer);
    
    if (packageJsonFiles.length === 0) {
      console.log('❌ No package.json files found, skipping auto-start');
      return;
    }

    console.log(`✅ Found ${packageJsonFiles.length} package.json file(s)`);
    
    // Start servers in all directories with package.json
    await startMultipleServers(manager, packageJsonFiles);
    
  } catch (error) {
    console.error('❌ Error in autoStartDevServer:', error);
  }
}

/**
 * Find all package.json files in the project
 */
async function findPackageJsonFiles(container: WebContainer): Promise<Array<{
  path: string;
  content: { scripts?: Record<string, string>; [key: string]: unknown };
}>> {
  const packageFiles: Array<{ path: string; content: { scripts?: Record<string, string>; [key: string]: unknown } }> = [];

  async function scanDirectory(dirPath: string): Promise<void> {
    try {
      const entries = await container.fs.readdir(dirPath);
      
      for (const entry of entries) {
        const fullPath = dirPath === '/' ? `/${entry}` : `${dirPath}/${entry}`;
        
        try {
          // Check if it's a directory by trying to read it as a directory
          let isDirectory = false;
          try {
            await container.fs.readdir(fullPath);
            isDirectory = true;
          } catch {
            // If readdir fails, it's likely a file
            isDirectory = false;
          }
          
          if (isDirectory) {
            // Skip node_modules and other common directories
            if (!['node_modules', '.git', 'dist', 'build', '.next', 'coverage'].includes(entry)) {
              await scanDirectory(fullPath);
            }
          } else if (entry === 'package.json') {
            try {
              const content = await container.fs.readFile(fullPath, 'utf-8');
              const packageJson = JSON.parse(content);
              packageFiles.push({
                path: dirPath,
                content: packageJson
              });
            } catch (parseError) {
              console.warn(`Failed to parse package.json at ${fullPath}:`, parseError);
            }
          }
        } catch (statError) {
          console.warn(`Failed to process ${fullPath}:`, statError);
        }
      }
    } catch (readdirError) {
      console.warn(`Failed to read directory ${dirPath}:`, readdirError);
    }
  }

  await scanDirectory('/');
  return packageFiles;
}

/**
 * Start multiple servers for full-stack development
 * Simply runs npm install and npm run dev in each folder with package.json
 */
async function startMultipleServers(
  manager: WebContainerManager, 
  packageJsonFiles: Array<{ path: string; content: { scripts?: Record<string, string>; [key: string]: unknown } }>
): Promise<void> {
  console.log('🚀 Starting servers in all directories with package.json...');
  
  // Start servers in each directory that has package.json
  for (let i = 0; i < packageJsonFiles.length; i++) {
    const pkg = packageJsonFiles[i];
    const folderName = pkg.path === '/' ? 'root' : pkg.path.replace('/', '');
    
    // Add delay between server starts to prevent conflicts
    if (i > 0) {
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
    
    try {
      console.log(`📁 Processing folder: ${folderName}`);
      await startServerInFolder(manager, pkg.path, folderName);
    } catch (error) {
      console.error(`❌ Failed to start server in ${folderName}:`, error);
    }
  }

  console.log(`✅ Attempted to start ${packageJsonFiles.length} server(s)`);
}

/**
 * Start server in a specific folder - just run npm i && npm run dev
 */
async function startServerInFolder(
  manager: WebContainerManager,
  folderPath: string,
  folderName: string
): Promise<void> {
  
  const serverId = `server-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
  
  // Create server instance for tracking
  const serverInstance: ServerInstance = {
    id: serverId,
    name: `${folderName} Server`,
    type: getServerType(folderName),
    workingDir: folderPath,
    port: null,
    url: null,
    process: undefined as unknown as WebContainerProcess,
    status: 'starting',
    logs: []
  };

  manager.servers.push(serverInstance);
  console.log(`🔄 Starting server in ${folderName}...`);

  try {
    // Step 1: Run npm install
    console.log(`📦 Running npm install in ${folderName}...`);
    
    const installProcess = await manager.webcontainer.spawn('npm', ['install'], {
      cwd: folderPath === '/' ? undefined : folderPath
    });

    // Monitor install process
    installProcess.output.pipeTo(new WritableStream({
      write(data) {
        console.log(`📦 ${folderName} install:`, data);
        
        // Store install logs
        serverInstance.logs.push(`[${new Date().toLocaleTimeString()}] 📦 ${data}`);
        if (serverInstance.logs.length > 100) {
          serverInstance.logs = serverInstance.logs.slice(-100);
        }
      }
    }));

    const installExitCode = await installProcess.exit;
    
    if (installExitCode !== 0) {
      serverInstance.status = 'error';
      const errorMsg = `npm install failed with exit code: ${installExitCode}`;
      serverInstance.logs.push(`[${new Date().toLocaleTimeString()}] ❌ ${errorMsg}`);
      console.error(`❌ npm install failed in ${folderName} with exit code: ${installExitCode}`);
      return;
    }

    console.log(`✅ npm install completed in ${folderName}`);
    serverInstance.logs.push(`[${new Date().toLocaleTimeString()}] ✅ Dependencies installed successfully`);

    // Step 2: Run npm run dev
    console.log(`🚀 Running npm run dev in ${folderName}...`);
    
    const devProcess = await manager.webcontainer.spawn('npm', ['run', 'dev'], {
      cwd: folderPath === '/' ? undefined : folderPath
    });

    serverInstance.process = devProcess;
    serverInstance.status = 'running';

    // Monitor dev server output
    devProcess.output.pipeTo(new WritableStream({
      write(data) {
        console.log(`🚀 ${folderName}:`, data);
        
        // Store logs (keep last 100 lines)
        serverInstance.logs.push(`[${new Date().toLocaleTimeString()}] ${data}`);
        if (serverInstance.logs.length > 100) {
          serverInstance.logs = serverInstance.logs.slice(-100);
        }
        
        // Look for URLs in the output
        const urlPatterns = [
          /(?:Local:|http:\/\/)[^\s]*localhost:(\d+)/i,
          /Server.*localhost:(\d+)/i,
          /running.*localhost:(\d+)/i,
          /listening.*:(\d+)/i,
          /port\s*(\d+)/i
        ];

        for (const pattern of urlPatterns) {
          const match = data.match(pattern);
          if (match) {
            const port = parseInt(match[1]);
            const serverUrl = `http://localhost:${port}`;
            
            serverInstance.port = port;
            serverInstance.url = serverUrl;
            
            console.log(`🌐 ${folderName} server available at: ${serverUrl}`);
            
            // Set as main preview URL if it's the first or frontend server
            if (!manager.serverUrl || serverInstance.type === 'frontend') {
              manager.serverUrl = serverUrl;
              console.log(`🎯 Set main preview URL: ${serverUrl}`);
            }
            break;
          }
        }
      }
    }));

    // Handle process exit
    devProcess.exit.then((exitCode) => {
      console.log(`${folderName} server exited with code: ${exitCode}`);
      
      if (exitCode === 0) {
        serverInstance.status = 'stopped';
        const stopMsg = `Server stopped gracefully`;
        serverInstance.logs.push(`[${new Date().toLocaleTimeString()}] ⏹️ ${stopMsg}`);
      } else {
        serverInstance.status = 'error';
        const errorMsg = `Server exited with code ${exitCode}`;
        serverInstance.logs.push(`[${new Date().toLocaleTimeString()}] ❌ ${errorMsg}`);
      }
    });

    console.log(`✅ Started dev server in ${folderName}`);
    serverInstance.logs.push(`[${new Date().toLocaleTimeString()}] ✅ Server started successfully`);

  } catch (error) {
    console.error(`❌ Error starting server in ${folderName}:`, error);
    serverInstance.status = 'error';
    const errorMsg = `Failed to start server: ${error}`;
    serverInstance.logs.push(`[${new Date().toLocaleTimeString()}] ❌ ${errorMsg}`);
    throw error;
  }
}

/**
 * Determine server type based on folder name
 */
function getServerType(folderName: string): 'frontend' | 'backend' | 'api' | 'other' {
  const name = folderName.toLowerCase();
  
  if (name.includes('frontend') || name.includes('client') || name.includes('web') || name.includes('app') || name.includes('ui')) {
    return 'frontend';
  }
  
  if (name.includes('backend') || name.includes('server') || name.includes('api') || name.includes('service')) {
    return 'backend';
  }
  
  if (name.includes('api')) {
    return 'api';
  }
  
  return 'other';
}

/**
 * Creates a new terminal session in the WebContainer
 */
export async function createTerminal(
  name: string = 'Terminal',
  startCommand: string = ''
): Promise<TerminalSession> {
  const manager = await getWebContainerManager();

  const terminal = await manager.webcontainer.spawn('bash', {
    terminal: { cols: 80, rows: 30 },
  });

  const terminalId = `term-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  const terminalSession: TerminalSession = {
    id: terminalId,
    name,
    terminal,
    process: terminal,
  };

  // Add terminal to the list
  manager.terminals.push(terminalSession);

  // Set as active terminal if none is active
  if (!manager.activeTerminalId) {
    manager.activeTerminalId = terminalId;
  }

  // Run start command if provided
  if (startCommand) {
    const writer = terminal.input.getWriter();
    writer.write(`${startCommand}\n`);
    writer.releaseLock();
  }

  return terminalSession;
}

/**
 * Reads a file from the WebContainer
 */
export async function readFile(path: string): Promise<string> {
  const manager = await getWebContainerManager();
  const file = await manager.webcontainer.fs.readFile(path, 'utf-8');
  return file;
}

/**
 * Writes content to a file in the WebContainer
 */
export async function writeFile(path: string, content: string): Promise<void> {
  const manager = await getWebContainerManager();
  await manager.webcontainer.fs.writeFile(path, content, 'utf-8');
}

/**
 * Creates a directory in the WebContainer
 */
export async function createDirectory(path: string): Promise<void> {
  const manager = await getWebContainerManager();
  await manager.webcontainer.fs.mkdir(path, { recursive: true });
}

/**
 * Lists files in a directory
 */
export async function listFiles(path: string): Promise<string[]> {
  const manager = await getWebContainerManager();
  return await manager.webcontainer.fs.readdir(path);
}

/**
 * Check if a path is a directory
 */
export async function isDirectory(path: string): Promise<boolean> {
  const manager = await getWebContainerManager();
  try {
    // Try to read the directory to see if it's a directory
    await manager.webcontainer.fs.readdir(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Run a command in a specific terminal or create a new one
 */
export async function runCommand(
  command: string,
  terminalId?: string,
  newTerminalName?: string
): Promise<TerminalSession> {
  const manager = await getWebContainerManager();

  let terminal: TerminalSession;

  if (terminalId) {
    terminal = manager.terminals.find(t => t.id === terminalId)!;
    if (!terminal) {
      throw new Error(`Terminal with ID ${terminalId} not found`);
    }
  } else if (newTerminalName) {
    terminal = await createTerminal(newTerminalName);
  } else {
    // Use active terminal or create a new one if none exists
    terminal = manager.terminals.find(t => t.id === manager.activeTerminalId) ||
      await createTerminal('Terminal');
  }

  const writer = terminal.terminal.input.getWriter();
  writer.write(`${command}\n`);
  writer.releaseLock();
  return terminal;
}

/**
 * Creates multiple terminal sessions for different purposes (frontend, backend, etc.)
 */
export async function setupProjectEnvironment(terminals: { name: string, command: string }[]): Promise<TerminalSession[]> {
  const createdTerminals: TerminalSession[] = [];

  for (const termConfig of terminals) {
    const terminal = await createTerminal(termConfig.name, termConfig.command);
    createdTerminals.push(terminal);
  }

  return createdTerminals;
}

/**
 * Get all running servers
 */
export async function getRunningServers(): Promise<ServerInstance[]> {
  const manager = await getWebContainerManager();
  return manager.servers;
}

/**
 * Stop a specific server by ID
 */
export async function stopServer(serverId: string): Promise<void> {
  const manager = await getWebContainerManager();
  const server = manager.servers.find(s => s.id === serverId);
  
  if (!server) {
    throw new Error(`Server with ID ${serverId} not found`);
  }

  try {
    if (server.process) {
      server.process.kill();
    }
    server.status = 'stopped';
    console.log(`🛑 Stopped server: ${server.name}`);
  } catch (error) {
    console.error(`❌ Error stopping server ${server.name}:`, error);
    server.status = 'error';
    throw error;
  }
}

/**
 * Stop all running servers
 */
export async function stopAllServers(): Promise<void> {
  const manager = await getWebContainerManager();
  
  console.log('🛑 Stopping all servers...');
  
  const stopPromises = manager.servers.map(async (server) => {
    try {
      await stopServer(server.id);
    } catch (error) {
      console.error(`Failed to stop ${server.name}:`, error);
    }
  });

  await Promise.all(stopPromises);
  console.log('✅ All servers stopped');
}

/**
 * Restart a specific server by ID
 */
export async function restartServer(serverId: string): Promise<void> {
  const manager = await getWebContainerManager();
  const server = manager.servers.find(s => s.id === serverId);
  
  if (!server) {
    throw new Error(`Server with ID ${serverId} not found`);
  }

  console.log(`🔄 Restarting server: ${server.name}`);
  
  // Stop the server first
  await stopServer(serverId);
  
  // Wait a moment before restarting
  await new Promise(resolve => setTimeout(resolve, 1000));
  
  // Find the package info and restart
  try {
    const packageJsonFiles = await findPackageJsonFiles(manager.webcontainer);
    const pkg = packageJsonFiles.find(p => p.path === server.workingDir);
    
    if (!pkg) {
      throw new Error(`Package.json not found for ${server.workingDir}`);
    }

    const folderName = server.workingDir === '/' ? 'root' : server.workingDir.replace('/', '');
    await startServerInFolder(manager, server.workingDir, folderName);
    
    console.log(`✅ Restarted server: ${server.name}`);
  } catch (error) {
    console.error(`❌ Failed to restart ${server.name}:`, error);
    throw error;
  }
}

/**
 * Get server status summary
 */
export async function getServerStatus(): Promise<{
  total: number;
  running: number;
  stopped: number;
  error: number;
  servers: ServerInstance[];
}> {
  const servers = await getRunningServers();
  
  return {
    total: servers.length,
    running: servers.filter(s => s.status === 'running').length,
    stopped: servers.filter(s => s.status === 'stopped').length,
    error: servers.filter(s => s.status === 'error').length,
    servers
  };
}

/**
 * Get logs for a specific server
 */
export async function getServerLogs(serverId: string): Promise<string[]> {
  const manager = await getWebContainerManager();
  const server = manager.servers.find(s => s.id === serverId);
  
  if (!server) {
    return [`Server with ID ${serverId} not found`];
  }
  
  return server.logs || [];
}

// The blank workspace a new project starts from
export const emptyFileSystem: FileSystemTree = {
  "README.md": {
    file: {
      contents: "# New project\n\nAsk the agent to build something. Push it to your own GitHub repo when you are happy with it.\n"
    }
  }
};

/**
 * Manually start development server
 */
export async function startDevServer(): Promise<string | null> {
  try {
    const manager = await getWebContainerManager();
    
    // Check if package.json exists
    let packageJson: { scripts?: Record<string, string> } | null = null;
    try {
      const packageContent = await manager.webcontainer.fs.readFile('/package.json', 'utf-8');
      packageJson = JSON.parse(packageContent);
    } catch {
      console.log('No package.json found');
      return null;
    }

    if (!packageJson || !packageJson.scripts) {
      console.log('No scripts found in package.json');
      return null;
    }

    // Determine which dev command to run
    let command = '';
    if (packageJson.scripts.dev) {
      command = 'npm run dev';
    } else if (packageJson.scripts.start) {
      command = 'npm run start';
    } else if (packageJson.scripts.serve) {
      command = 'npm run serve';
    } else {
      console.log('No suitable dev command found in package.json');
      return null;
    }

    console.log(`Run this command in terminal: ${command}`);
    return command;
  } catch (error) {
    console.error('Error getting dev command:', error);
    return null;
  }
}
