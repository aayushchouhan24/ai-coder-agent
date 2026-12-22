import { useState, useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { RefreshCcw } from 'lucide-react';

interface PreviewProps {
  srcDoc?: string;
  url?: string;
  className?: string;
}

export function Preview({ srcDoc, url, className }: PreviewProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleRefresh = () => {
    if (iframeRef.current) {
      setIsLoading(true);
      // Reset src to force reload
      const currentSrc = iframeRef.current.src || '';
      iframeRef.current.src = '';
      setTimeout(() => {
        if (iframeRef.current) {
          iframeRef.current.src = currentSrc;
        }
      }, 100);
    }
  };

  useEffect(() => {
    const handleLoad = () => {
      setIsLoading(false);
    };

    const iframe = iframeRef.current;
    if (iframe) {
      iframe.addEventListener('load', handleLoad);
    }

    return () => {
      if (iframe) {
        iframe.removeEventListener('load', handleLoad);
      }
    };
  }, []);

  return (
    <div className={cn("flex flex-col h-full bg-white", className)}>
      {/* Address bar */}
      <div className="flex items-center h-12 justify-between px-2 py-1 bg-card border-b border-[#1e1e1e] text-xs">
        <div className="flex-1 flex items-center bg-[#3c3c3c] px-2 py-1 rounded text-gray-300 mr-2">
          <span className="overflow-hidden text-ellipsis line-clamp-1">{url || "about:blank"}</span>
        </div>
        <div className="flex items-center space-x-1">
          <button
            onClick={handleRefresh}
            className="p-1 text-gray-400 rounded hover:bg-[#3c3c3c] hover:text-white"
            title="Refresh"
          >
            <RefreshCcw size={14} className={cn(isLoading && "animate-spin")} />
          </button>
          <button
            onClick={() => window.open(url, '_blank')}
            className="p-1 text-gray-400 rounded hover:bg-[#3c3c3c] hover:text-white"
            title="Open in Browser"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
              <polyline points="15 3 21 3 21 9" />
              <line x1="10" y1="14" x2="21" y2="3" />
            </svg>
          </button>
          <button 
            className="p-1 text-gray-400 rounded hover:bg-[#3c3c3c] hover:text-white"
            title="Split view"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
              <line x1="12" y1="3" x2="12" y2="21" />
            </svg>
          </button>
        </div>
      </div>
      <iframe
        ref={iframeRef}
        className="w-full h-full bg-white"
        sandbox="allow-same-origin allow-scripts allow-forms"
        srcDoc={srcDoc}
        src={url}
        title="Preview content"
      />
    </div>
  );
}
