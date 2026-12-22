import { cn } from '@/lib/utils';

interface StatusBarProps {
  fileName?: string;
  language?: string;
  lineCount?: number;
  currentLine?: number;
  currentColumn?: number;
  isReadOnly?: boolean;
  saveStatus?: 'saved' | 'saving' | 'unsaved' | 'error';
  lastSavedAt?: Date | null;
  autoSaveEnabled?: boolean;
  className?: string;
}

export function StatusBar({
  fileName,
  language,
  lineCount,
  currentLine = 1,
  currentColumn = 1,
  isReadOnly = false,
  saveStatus = 'saved',
  lastSavedAt,
  autoSaveEnabled = true,
  className
}: StatusBarProps) {
  const getSaveStatusDisplay = () => {
    switch (saveStatus) {
      case 'saving':
        return { text: 'Saving...', color: 'text-yellow-300', icon: '⏳' };
      case 'unsaved':
        return { text: 'Unsaved', color: 'text-orange-300', icon: '●' };
      case 'error':
        return { text: 'Save Error', color: 'text-red-300', icon: '⚠️' };
      case 'saved':
      default: {
        const timeAgo = lastSavedAt ? formatTimeAgo(lastSavedAt) : '';
        return { 
          text: timeAgo ? `Saved ${timeAgo}` : 'Saved', 
          color: 'text-green-300', 
          icon: '✓' 
        };
      }
    }
  };

  const formatTimeAgo = (date: Date): string => {
    const now = new Date();
    const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);
    
    if (seconds < 10) return 'just now';
    if (seconds < 60) return `${seconds}s ago`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    return date.toLocaleDateString();
  };

  const saveStatusDisplay = getSaveStatusDisplay();
  return (
    <div className={cn("flex h-6 items-center px-2 text-xs bg-[#007acc] text-white", className)}>
      <div className="flex-1 flex items-center space-x-4">
        <div className="truncate">
          {fileName ? (
            <span title={fileName}>{fileName}</span>
          ) : (
            <span className="opacity-80">No file selected</span>
          )}
        </div>
        
        {/* Save Status */}
        <div className={cn("flex items-center space-x-1", saveStatusDisplay.color)}>
          <span>{saveStatusDisplay.icon}</span>
          <span className="text-xs">{saveStatusDisplay.text}</span>
          {autoSaveEnabled && saveStatus !== 'saving' && (
            <span className="text-xs opacity-70">(Auto)</span>
          )}
        </div>
        
        {isReadOnly && (
          <div className="px-1.5 py-0.5 rounded bg-[#1f8ad2] text-white">
            Read Only
          </div>
        )}
      </div>
      
      <div className="flex items-center space-x-4 ml-2">
        {language && (
          <div className="px-1.5 py-0.5 rounded hover:bg-[#1f8ad2] cursor-pointer" title="Change Language">
            {language}
          </div>
        )}
        
        <div className="flex items-center space-x-2 px-2 py-0.5 hover:bg-[#1f8ad2] rounded cursor-default">
          <span title="Current Line and Column">
            Ln {currentLine}, Col {currentColumn}
          </span>
          
          {lineCount !== undefined && (
            <span title="Total Lines">({lineCount})</span>
          )}
        </div>
      </div>
    </div>
  );
}
