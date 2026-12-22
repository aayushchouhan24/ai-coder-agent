import { useState, useEffect, useRef } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { 
  getRunningServers, 
  stopServer, 
  stopAllServers, 
  restartServer,
  getServerLogs,
  type ServerInstance 
} from '@/lib/webcontainer';
import { 
  Server, 
  Play, 
  Square, 
  RefreshCw, 
  Terminal, 
  ChevronDown, 
  ChevronRight,
  ExternalLink,
  AlertCircle,
  CheckCircle,
  Clock,
  XCircle
} from 'lucide-react';

/**
 * Server Manager Component
 * Displays and manages multiple running servers with logs
 */
export function ServerManager() {
  const [servers, setServers] = useState<ServerInstance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedLogs, setExpandedLogs] = useState<Set<string>>(new Set());
  const [serverLogs, setServerLogs] = useState<Record<string, string[]>>({});
  const logRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Refresh server list and logs
  const refreshServers = async () => {
    try {
      setLoading(true);
      const runningServers = await getRunningServers();
      setServers(runningServers);
      
      // Fetch logs for all servers
      const logsPromises = runningServers.map(async (server) => {
        try {
          const logs = await getServerLogs(server.id);
          return { serverId: server.id, logs };
        } catch (err) {
          return { serverId: server.id, logs: [`Error fetching logs: ${err}`] };
        }
      });
      
      const logsResults = await Promise.all(logsPromises);
      const newLogs: Record<string, string[]> = {};
      logsResults.forEach(({ serverId, logs }) => {
        newLogs[serverId] = logs;
      });
      setServerLogs(newLogs);
      
      setError(null);
    } catch (err) {
      setError('Failed to fetch server status');
      console.error('Error fetching servers:', err);
    } finally {
      setLoading(false);
    }
  };

  // Auto-refresh servers every 3 seconds
  useEffect(() => {
    refreshServers();
    const interval = setInterval(refreshServers, 3000);
    return () => clearInterval(interval);
  }, []);

  // Auto-scroll logs to bottom when expanded
  useEffect(() => {
    expandedLogs.forEach(serverId => {
      const logElement = logRefs.current[serverId];
      if (logElement) {
        logElement.scrollTop = logElement.scrollHeight;
      }
    });
  }, [serverLogs, expandedLogs]);

  // Handle server actions
  const handleStopServer = async (serverId: string) => {
    try {
      await stopServer(serverId);
      await refreshServers();
    } catch (err) {
      console.error('Error stopping server:', err);
    }
  };

  const handleRestartServer = async (serverId: string) => {
    try {
      await restartServer(serverId);
      await refreshServers();
    } catch (err) {
      console.error('Error restarting server:', err);
    }
  };

  const handleStopAll = async () => {
    try {
      await stopAllServers();
      await refreshServers();
    } catch (err) {
      console.error('Error stopping all servers:', err);
    }
  };

  // Toggle log expansion
  const toggleLogs = (serverId: string) => {
    const newExpanded = new Set(expandedLogs);
    if (newExpanded.has(serverId)) {
      newExpanded.delete(serverId);
    } else {
      newExpanded.add(serverId);
    }
    setExpandedLogs(newExpanded);
  };

  // Get status icon
  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'running': return <CheckCircle className="h-4 w-4 text-green-400" />;
      case 'starting': return <Clock className="h-4 w-4 text-yellow-400" />;
      case 'stopped': return <Square className="h-4 w-4 text-gray-400" />;
      case 'error': return <XCircle className="h-4 w-4 text-red-400" />;
      default: return <AlertCircle className="h-4 w-4 text-gray-400" />;
    }
  };

  // Get server type icon
  const getTypeIcon = (type: string) => {
    switch (type) {
      case 'frontend': return '🎨';
      case 'backend': return '⚙️';
      case 'api': return '🔌';
      default: return '🖥️';
    }
  };

  if (loading && servers.length === 0) {
    return (
      <Card className="h-full bg-zinc-900 border-zinc-800 rounded-none">
        <div className="p-4 border-b border-zinc-800">
          <div className="flex items-center space-x-2">
            <Server className="h-5 w-5 text-zinc-400" />
            <h2 className="text-lg font-semibold text-white">SERVERS</h2>
          </div>
        </div>
        <div className="p-6 text-center text-zinc-500">
          <div className="animate-spin h-6 w-6 border-2 border-blue-500 border-t-transparent rounded-full mx-auto mb-3"></div>
          Loading servers...
        </div>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="h-full bg-zinc-900 border-zinc-800 rounded-none">
        <div className="p-4 border-b border-zinc-800">
          <div className="flex items-center space-x-2">
            <Server className="h-5 w-5 text-zinc-400" />
            <h2 className="text-lg font-semibold text-white">SERVERS</h2>
          </div>
        </div>
        <div className="p-6 text-center">
          <XCircle className="h-8 w-8 text-red-400 mx-auto mb-3" />
          <div className="text-red-400 font-medium mb-2">Connection Error</div>
          <div className="text-zinc-500 text-sm mb-4">{error}</div>
          <Button 
            onClick={refreshServers}
            variant="outline"
            size="sm"
            className="border-zinc-700 bg-zinc-800 text-white hover:bg-zinc-700"
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Retry
          </Button>
        </div>
      </Card>
    );
  }

  if (servers.length === 0) {
    return (
      <Card className="h-full bg-zinc-900 border-zinc-800 rounded-none">
        <div className="p-4 border-b border-zinc-800">
          <div className="flex items-center space-x-2">
            <Server className="h-5 w-5 text-zinc-400" />
            <h2 className="text-lg font-semibold text-white">SERVERS</h2>
          </div>
        </div>
        <div className="p-6 text-center text-zinc-500">
          <Server className="h-12 w-12 mx-auto mb-4 text-zinc-600" />
          <div className="font-medium mb-1 text-zinc-400">No servers running</div>
          <div className="text-sm">Load a project to start development servers</div>
        </div>
      </Card>
    );
  }

  const runningCount = servers.filter(s => s.status === 'running').length;
  const errorCount = servers.filter(s => s.status === 'error').length;

  return (
    <Card className="h-full bg-zinc-900 border-zinc-800 rounded-none">
      {/* Header */}
      <div className="p-4 border-b border-zinc-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Server className="h-5 w-5 text-zinc-400" />
            <h2 className="text-lg font-semibold text-white">SERVERS</h2>
            <span className="text-xs bg-blue-500/20 text-blue-400 px-2 py-1 rounded-full">
              {runningCount}/{servers.length}
            </span>
            {errorCount > 0 && (
              <span className="text-xs bg-red-500/20 text-red-400 px-2 py-1 rounded-full">
                {errorCount} error{errorCount > 1 ? 's' : ''}
              </span>
            )}
          </div>
          <div className="flex space-x-2">
            <Button
              onClick={refreshServers}
              variant="outline"
              size="sm"
              disabled={loading}
              className="h-8 w-8 p-0 border-zinc-700 bg-transparent text-zinc-400 hover:bg-zinc-800 hover:text-white"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </Button>
            {servers.length > 0 && (
              <Button
                onClick={handleStopAll}
                variant="outline"
                size="sm"
                className="h-8 px-3 border-zinc-700 bg-transparent text-red-400 hover:bg-red-500/20 hover:border-red-500/50"
              >
                <Square className="h-3 w-3 mr-1" />
                Stop All
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Server List */}
      <div className="flex-1 overflow-y-auto">
        <div className="p-4 space-y-3">
          {servers.map((server) => (
            <div
              key={server.id}
              className="bg-zinc-800/50 border border-zinc-700/50 rounded-lg overflow-hidden"
            >
              {/* Server Header */}
              <div className="flex items-center justify-between p-3">
                <div className="flex items-center space-x-3 flex-1">
                  <div className="flex items-center space-x-2">
                    <span className="text-lg">{getTypeIcon(server.type)}</span>
                    {getStatusIcon(server.status)}
                  </div>
                  
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm text-white truncate">
                      {server.name}
                    </div>
                    <div className="text-xs text-zinc-400 truncate">
                      {server.workingDir} {server.port && `• :${server.port}`}
                    </div>
                    {server.url && (
                      <a
                        href={server.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center text-xs text-blue-400 hover:text-blue-300 mt-1"
                      >
                        <ExternalLink className="h-3 w-3 mr-1" />
                        {server.url}
                      </a>
                    )}
                  </div>
                </div>
                
                <div className="flex items-center space-x-2">
                  <span className={`text-xs px-2 py-1 rounded-full font-medium ${
                    server.status === 'running' ? 'bg-green-500/20 text-green-400' :
                    server.status === 'starting' ? 'bg-yellow-500/20 text-yellow-400' :
                    server.status === 'error' ? 'bg-red-500/20 text-red-400' :
                    'bg-gray-500/20 text-gray-400'
                  }`}>
                    {server.status}
                  </span>
                  
                  <Button
                    onClick={() => toggleLogs(server.id)}
                    variant="outline"
                    size="sm"
                    className="h-8 w-8 p-0 border-zinc-600 bg-transparent text-zinc-400 hover:bg-zinc-700 hover:text-white"
                  >
                    {expandedLogs.has(server.id) ? 
                      <ChevronDown className="h-4 w-4" /> : 
                      <ChevronRight className="h-4 w-4" />
                    }
                  </Button>
                  
                  {server.status === 'running' && (
                    <Button
                      onClick={() => handleStopServer(server.id)}
                      variant="outline"
                      size="sm"
                      className="h-8 px-3 border-zinc-600 bg-transparent text-red-400 hover:bg-red-500/20 hover:border-red-500/50"
                    >
                      <Square className="h-3 w-3 mr-1" />
                      Stop
                    </Button>
                  )}
                  
                  {(server.status === 'stopped' || server.status === 'error') && (
                    <Button
                      onClick={() => handleRestartServer(server.id)}
                      variant="outline"
                      size="sm"
                      className="h-8 px-3 border-zinc-600 bg-transparent text-green-400 hover:bg-green-500/20 hover:border-green-500/50"
                    >
                      <Play className="h-3 w-3 mr-1" />
                      Start
                    </Button>
                  )}
                </div>
              </div>

              {/* Logs Section */}
              {expandedLogs.has(server.id) && (
                <div className="border-t border-zinc-700/50">
                  <div className="p-3">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center space-x-2">
                        <Terminal className="h-4 w-4 text-zinc-400" />
                        <span className="text-xs font-medium text-zinc-300">Server Logs</span>
                      </div>
                      <span className="text-xs text-zinc-500">
                        {serverLogs[server.id]?.length || 0} lines
                      </span>
                    </div>
                    
                    <div
                      ref={(el) => { logRefs.current[server.id] = el; }}
                      className="bg-zinc-950/50 border border-zinc-700/30 rounded p-3 h-40 overflow-y-auto font-mono text-xs"
                    >
                      {serverLogs[server.id]?.length ? (
                        <div className="space-y-1">
                          {serverLogs[server.id].map((log, index) => (
                            <div key={index} className="text-zinc-300 whitespace-pre-wrap break-words">
                              {log}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-zinc-500 text-center py-8">
                          No logs available
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Footer */}
      {servers.length > 0 && (
        <div className="p-4 border-t border-zinc-800 text-center">
          <div className="text-xs text-zinc-500">
            Full-stack development environment
          </div>
        </div>
      )}
    </Card>
  );
}

export default ServerManager;
