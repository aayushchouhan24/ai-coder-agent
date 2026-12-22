import { Loader2 } from 'lucide-react';
import type { WebContainerStatus } from '@/lib/webcontainerSetup';

interface LoadingScreenProps {
  status: WebContainerStatus;
  statusMessage?: string;
}

export function LoadingScreen({ status, statusMessage }: LoadingScreenProps) {
  const getStatusTitle = () => {
    switch (status) {
      case 'booting':
        return 'Starting WebContainer';
      case 'installing-dependencies':
        return 'Installing Dependencies';
      case 'starting-server':
        return 'Starting Server';
      case 'ready':
        return 'Ready!';
      case 'error':
        return 'Error';
      default:
        return 'Loading';
    }
  };

  const getProgressPercentage = () => {
    switch (status) {
      case 'idle':
        return 0;
      case 'booting':
        return 25;
      case 'installing-dependencies':
        return 50;
      case 'starting-server':
        return 75;
      case 'ready':
        return 100;
      case 'error':
        return 100;
      default:
        return 0;
    }
  };

  // Don't show loading screen if ready
  if (status === 'ready') {
    return null;
  }

  return (
    <div className="fixed inset-0 flex flex-col items-center justify-center bg-[#1e1e1e] bg-opacity-95 z-50 text-white">
      <div className="w-96 max-w-full px-4">
        <div className="text-center mb-8">
          <h2 className="text-2xl font-bold mb-2">{getStatusTitle()}</h2>
          {status === 'error' ? (
            <div className="text-red-400 text-sm mb-4">
              {statusMessage || 'An error occurred during WebContainer initialization'}
            </div>
          ) : (
            <div className="text-gray-400 text-sm">
              <p className="mb-2">{statusMessage || 'Setting up your development environment...'}</p>
              {status === 'starting-server' && (
                <div className="bg-gray-800 p-2 rounded text-xs font-mono">
                  <p>If this takes too long, the WebContainer might be experiencing connectivity issues.</p>
                  <p className="mt-1">You'll see <span className="text-green-400">Server ready at: https://...</span> when complete.</p>
                </div>
              )}
            </div>
          )}
        </div>

        {status !== 'error' && (
          <div className="flex items-center justify-center mb-6">
            <Loader2 className="w-10 h-10 text-[#007acc] animate-spin" />
          </div>
        )}

        <div className="w-full bg-[#252526] rounded-full h-2.5 mb-4">
          <div 
            className={`h-2.5 rounded-full ${status === 'error' ? 'bg-red-600' : 'bg-[#007acc]'}`} 
            style={{ width: `${getProgressPercentage()}%` }}
          ></div>
        </div>

        <div className="text-xs text-gray-400 mt-2">
          {status === 'error' ? (
            <div className="flex justify-center mt-4">
              <button 
                className="bg-[#007acc] hover:bg-[#1f8ad2] text-white px-4 py-2 rounded"
                onClick={() => window.location.reload()}
              >
                Retry
              </button>
            </div>
          ) : (
            <div>
              <p className="mb-1">WebContainers allow you to run Node.js directly in your browser.</p>
              <p>Initial startup may take a few moments as packages are installed.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
