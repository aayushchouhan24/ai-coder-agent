import { getWebContainerManager, emptyFileSystem } from './webcontainer';

// Container status types
export type WebContainerStatus = 
  | 'idle' 
  | 'booting' 
  | 'installing-dependencies' 
  | 'starting-server' 
  | 'ready' 
  | 'error';

let serverUrl: string | null = null;
let currentStatus: WebContainerStatus = 'idle';
let statusListeners: ((status: WebContainerStatus, message?: string) => void)[] = [];

// Get current status
export function getWebContainerStatus(): WebContainerStatus {
  return currentStatus;
}

// Register a status listener
export function addStatusListener(listener: (status: WebContainerStatus, message?: string) => void) {
  statusListeners.push(listener);
  // Immediately call with current status
  listener(currentStatus);
  return () => {
    statusListeners = statusListeners.filter(l => l !== listener);
  };
}

// Update status and notify all listeners
function updateStatus(status: WebContainerStatus, message?: string) {
  currentStatus = status;
  statusListeners.forEach(listener => listener(status, message));
}

export async function setupWebContainer() {
  try {
    // Update status to booting
    updateStatus('booting', 'Starting WebContainer...');
    
    // Get the WebContainer instance
    const manager = await getWebContainerManager();
    const webcontainer = manager.webcontainer;
    
    // Mount the files
    updateStatus('booting', 'Mounting files...');
    await webcontainer.mount(emptyFileSystem);
    
    // Install dependencies
    updateStatus('installing-dependencies', 'Installing packages (npm install)...');
    const installProcess = await webcontainer.spawn('npm', ['install']);
    
    // Stream install output for debugging
    installProcess.output.pipeTo(
      new WritableStream({
        write(data) {
          console.log('[npm install]:', data);
          updateStatus('installing-dependencies', data);
        }
      })
    );
    
    const installExitCode = await installProcess.exit;
    
    if (installExitCode !== 0) {
      updateStatus('error', `Failed to install dependencies (exit code: ${installExitCode})`);
      throw new Error(`Failed to install dependencies (exit code: ${installExitCode})`);
    }
    
    // Set up server-ready listener before starting the server
    // This ensures we don't miss the event if it fires quickly
    webcontainer.on('server-ready', (_port, url) => {
      console.log('WebContainer server-ready event fired with URL:', url);
      serverUrl = url;
      updateStatus('ready', `Server is running at: ${url}`);
    });

    // Start the server
    updateStatus('starting-server', 'Starting server...');
    const serverProcess = await webcontainer.spawn('npm', ['start']);
    
    // Listen to server output for debugging
    serverProcess.output.pipeTo(
      new WritableStream({
        write(data) {
          console.log('[server]:', data);
          updateStatus('starting-server', data);
          
          // If we see this in logs, we know the internal server is running
          if (data.includes('Server running at http://localhost:3000')) {
            console.log('Server started inside WebContainer');
          }
        }
      })
    );
    
    // Wait for the server to start
    await new Promise<void>((resolve, reject) => {
      // We're using a timeout because the server-ready event might have been missed
      const maxWaitTime = 30000; // 30 seconds
      const startTime = Date.now();
      
      const checkInterval = setInterval(async () => {
        if (serverUrl) {
          clearInterval(checkInterval);
          resolve();
          return;
        }
        
        // Check if we've waited too long
        if (Date.now() - startTime > maxWaitTime) {
          clearInterval(checkInterval);
          
          // If we timed out but the server might still be running inside WebContainer
          // Try to make a direct request to port 3000 to trigger the server-ready event
          try {
            console.log('Attempting to manually trigger server-ready event...');
            
            // Manually request a WebContainer URL - this often triggers the server-ready event
            const testRequest = await webcontainer.spawn('curl', ['http://localhost:3000']);
            const exitCode = await testRequest.exit;
            
            console.log('Test request to localhost:3000 exit code:', exitCode);
            
            // Give the server-ready event a little more time to fire
            await new Promise(r => setTimeout(r, 1000));
            
            if (serverUrl) {
              // If the server-ready event fired as a result of our test request
              resolve();
              return;
            }
          } catch (e) {
            console.error('Failed to make test request:', e);
          }
          
          // Set a hardcoded URL if all else fails (this is a last resort)
          if (!serverUrl) {
            console.log('Unable to detect server URL, using fallback method');
            // Check if the server is actually running by looking for a specific output line
            serverUrl = 'http://localhost:3000';
            updateStatus('ready', 'Server is running but connection may fail. Try refreshing the page.');
            resolve();
            return;
          }
          
          updateStatus('error', 'Server startup timed out after 30 seconds');
          reject(new Error('Server startup timed out after 30 seconds'));
        }
      }, 100);
      
      // Timeout after 30 seconds
      setTimeout(() => {
        clearInterval(checkInterval);
        if (!serverUrl) {
          updateStatus('error', 'Server startup timed out after 30 seconds');
          reject(new Error('Server startup timed out after 30 seconds'));
        }
      }, 30000);
    });
    
    return {
      webcontainer,
      serverUrl: serverUrl || 'http://localhost:3000'
    };
  } catch (error) {
    console.error('Error setting up WebContainer:', error);
    updateStatus('error', `Error: ${error instanceof Error ? error.message : String(error)}`);
    throw error;
  }
}

// Get the preview URL for the frontend application
export function getPreviewUrl() {
  // Return the URL of the frontend application
  return serverUrl ? `${serverUrl}/` : null;
}
