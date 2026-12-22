import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { getRunningServers, getWebContainerManager } from '@/lib/webcontainer';
import { ExternalLink, RefreshCw, Globe, AlertCircle } from 'lucide-react';

/**
 * PreviewFrame Component - Shows preview of running servers
 */
export function PreviewFrame() {
  const [serverUrl, setServerUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [availableServers, setAvailableServers] = useState<Array<{
    id: string;
    name: string;
    url: string | null;
    type: string;
  }>>([]);

  // Check for server URLs
  const checkForServers = async () => {
    try {
      setIsLoading(true);
      setError(null);

      // Get running servers
      const servers = await getRunningServers();
      const serversWithUrls = servers.filter(s => s.url && s.status === 'running');
      
      setAvailableServers(serversWithUrls.map(s => ({
        id: s.id,
        name: s.name,
        url: s.url,
        type: s.type
      })));

      // Try to get the main server URL from WebContainer manager
      try {
        const manager = await getWebContainerManager();
        if (manager.serverUrl) {
          setServerUrl(manager.serverUrl);
        } else if (serversWithUrls.length > 0) {
          // Use the first available server URL
          const frontendServer = serversWithUrls.find(s => s.type === 'frontend');
          const firstServer = frontendServer || serversWithUrls[0];
          setServerUrl(firstServer.url);
        } else {
          setServerUrl(null);
        }
      } catch (managerError) {
        console.error('Error getting WebContainer manager:', managerError);
      }

    } catch (err) {
      console.error('Error checking for servers:', err);
      setError('Failed to check server status');
    } finally {
      setIsLoading(false);
    }
  };

  // Auto-refresh servers
  useEffect(() => {
    checkForServers();
    const interval = setInterval(checkForServers, 3000);
    return () => clearInterval(interval);
  }, []);

  // Handle server selection
  const selectServer = (url: string) => {
    setServerUrl(url);
  };

  // Open in new tab
  const openInNewTab = () => {
    if (serverUrl) {
      window.open(serverUrl, '_blank');
    }
  };

  if (isLoading) {
    return (
      <div className="h-full flex flex-col">
        <div className="flex items-center justify-between p-3 bg-zinc-100 border-b">
          <div className="flex items-center space-x-2 text-sm text-zinc-600">
            <div className="w-3 h-3 bg-orange-500 rounded-full animate-pulse"></div>
            <span>Live Preview</span>
            <span className="text-zinc-400">•</span>
            <span className="font-mono text-xs">Checking for servers...</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={checkForServers}
            className="text-zinc-600 hover:text-zinc-900"
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex-1 flex items-center justify-center bg-gradient-to-br from-zinc-50 to-zinc-100">
          <div className="text-center text-zinc-600">
            <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
            <p>Looking for development servers...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex flex-col">
        <div className="flex items-center justify-between p-3 bg-card border-b">
          <div className="flex items-center space-x-2 text-sm text-zinc-600">
            <div className="w-3 h-3 bg-red-500 rounded-full"></div>
            <span>Live Preview</span>
            <span className="text-zinc-400">•</span>
            <span className="font-mono text-xs">Error</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={checkForServers}
            className="text-zinc-600 hover:text-zinc-900"
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex-1 flex items-center justify-center bg-gradient-to-br from-red-50 to-red-100">
          <div className="text-center text-red-600">
            <AlertCircle className="h-12 w-12 mx-auto mb-4" />
            <h3 className="font-semibold mb-2">Preview Error</h3>
            <p className="text-sm">{error}</p>
            <Button onClick={checkForServers} className="mt-4">
              Try Again
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!serverUrl && availableServers.length === 0) {
    return (
      <div className="h-full flex flex-col">
        <div className="flex items-center justify-between p-3 bg-card border-b">
          <div className="flex items-center space-x-2 text-sm text-zinc-600">
            <div className="w-3 h-3 bg-gray-500 rounded-full"></div>
            <span>Live Preview</span>
            <span className="text-zinc-400">•</span>
            <span className="font-mono text-xs">No servers running</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={checkForServers}
            className="text-zinc-600 hover:text-zinc-900"
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex-1 flex items-center justify-center bg-gradient-to-br from-zinc-50 to-zinc-100">
          <div className="text-center text-zinc-600 max-w-md">
            <Globe className="h-16 w-16 mx-auto mb-4 text-zinc-400" />
            <h3 className="text-xl font-semibold mb-3 text-zinc-800">No Servers Running</h3>
            <p className="text-zinc-600 mb-4 leading-relaxed">
              Load a GitHub project or start a development server to see the preview here.
            </p>
            <p className="text-sm text-zinc-500">
              Go to the <strong>Servers</strong> tab to start development servers.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between p-3 bg-card/40 border-b">
        <div className="flex items-center space-x-2 text-sm text-zinc-600">
          <div className="w-3 h-3 bg-green-500 rounded-full"></div>
          <span>Live Preview</span>
          <span className="text-zinc-400">•</span>
          <span className="font-mono text-xs">{serverUrl}</span>
        </div>
        <div className="flex items-center space-x-2">
          {/* Server Selector */}
          {availableServers.length > 1 && (
            <select 
              className="text-xs border rounded px-2 py-1"
              value={serverUrl || ''}
              onChange={(e) => selectServer(e.target.value)}
              title="Select server to preview"
            >
              {availableServers.map(server => (
                <option key={server.id} value={server.url || ''}>
                  {server.name} ({server.url})
                </option>
              ))}
            </select>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={openInNewTab}
            className="text-zinc-600 hover:text-zinc-900"
          >
            <ExternalLink className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={checkForServers}
            className="text-zinc-600 hover:text-zinc-900"
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Preview Frame */}
      <div className="flex-1">
        {serverUrl ? (
          <iframe
            src={serverUrl}
            className="w-full h-full border-none"
            title="Live Preview"
            sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-modals"
          />
        ) : (
          <div className="h-full flex items-center justify-center bg-gradient-to-br from-zinc-50 to-zinc-100">
            <div className="text-center text-zinc-600">
              <Globe className="h-16 w-16 mx-auto mb-4 text-zinc-400" />
              <h3 className="text-xl font-semibold mb-3 text-zinc-800">Preparing Preview</h3>
              <p className="text-zinc-600">Server URL will appear here once ready...</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default PreviewFrame;
