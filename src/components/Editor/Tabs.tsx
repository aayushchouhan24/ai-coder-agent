import { useState, useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface TabItem {
  id: string;
  title: string;
  path: string;
  isModified?: boolean;
}

interface TabsProps {
  tabs: TabItem[];
  activeTab?: string;
  onTabSelect: (tabId: string) => void;
  onTabClose: (tabId: string) => void;
  className?: string;
}

export function Tabs({ tabs, activeTab, onTabSelect, onTabClose, className }: TabsProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [draggedTab, setDraggedTab] = useState<string | null>(null);

  // Handle tab dragging (basic implementation)
  const handleDragStart = (tabId: string) => {
    setIsDragging(true);
    setDraggedTab(tabId);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = () => {
    setIsDragging(false);
    setDraggedTab(null);
    // In a real implementation, we would reorder tabs here
  };

  const handleDragEnd = () => {
    setIsDragging(false);
    setDraggedTab(null);
  };

  // Only select the first tab once when tabs are loaded and none is active
  const tabsInitialized = useRef(false);
  
  useEffect(() => {
    // Only select the first tab if:
    // 1. We have tabs
    // 2. No tab is currently active
    // 3. We haven't already initialized tabs
    if (tabs.length > 0 && !activeTab && !tabsInitialized.current) {
      tabsInitialized.current = true;
      onTabSelect(tabs[0].id);
    }
    
    // Reset the initialization flag when there are no tabs
    if (tabs.length === 0) {
      tabsInitialized.current = false;
    }
  }, [tabs, activeTab, onTabSelect]);

  if (tabs.length === 0) {
    return null;
  }

  return (
    <div className={cn("flex overflow-x-auto bg-[#171717]", className)}>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          draggable
          onDragStart={() => handleDragStart(tab.id)}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onDragEnd={handleDragEnd}
          className={cn(
            "flex items-center px-3 h-10 cursor-pointer border-r border-[#1e1e1e] max-w-[180px] min-w-[80px] group",
            activeTab === tab.id
              ? "bg-[#252526] text-white border border-t-zinc-500/30 border-l-gray-500/50 border-r-gray-600/50"
              : "bg-[#171717] text-gray-400 hover:bg-[#2d2d2d]",
            isDragging && draggedTab === tab.id && "opacity-50"
          )}
          onClick={() => onTabSelect(tab.id)}
        >
          <span className="truncate flex-1 ">{tab.title}</span>
          {tab.isModified && <span className="mr-1 text-[#007acc]">•</span>}
          <button
            className="ml-2 p-0.5 rounded-sm hover:bg-[#3c3c3c] opacity-0 group-hover:opacity-100 transition-opacity"
            onClick={(e) => {
              e.stopPropagation();
              onTabClose(tab.id);
            }}
            aria-label="Close tab"
            title="Close tab"
          >
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}
