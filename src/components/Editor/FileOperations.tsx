import { RefreshCw, FilePlus, FolderPlus, Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { FileSystemAPI } from '@webcontainer/api';

interface FileOperationsProps {
    fs?: FileSystemAPI | null;
    currentPath?: string;
    onRefresh: () => Promise<void>;
    className?: string;
    onNewFile: () => void;
    onNewFolder: () => void;
    toggleSystemFiles: () => void;
    showSystemFiles: boolean;
}

export function FileOperations({ onRefresh, className, onNewFile, onNewFolder, toggleSystemFiles, showSystemFiles }: FileOperationsProps) {

    const handleRefresh = async () => {
        await onRefresh();
    };

    return (
        <div className={cn("flex items-center justify-between px-2 h-10 py-0 shadow-[0_2px_4px_0_rgba(0,0,0,0.1)] border-b border-[#1e1e1e]", className)}>
            <div className="text-xs font-semibold text-gray-300 select-none z-10">EXPLORER</div>
            <div className="flex items-center space-x-1">
                {/* New File */}
                <button
                    className="p-1 text-gray-400 rounded hover:bg-[#2a2d2e] hover:text-white"
                    onClick={toggleSystemFiles}
                    title="Toggle System Files"
                >
                    {showSystemFiles ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
                <button
                    className="p-1 text-gray-400 rounded hover:bg-[#2a2d2e] hover:text-white"
                    onClick={onNewFile}
                    title="New File"
                >
                    <FilePlus size={14} />
                </button>

                {/* New Folder */}
                <button
                    className="p-1 text-gray-400 rounded hover:bg-[#2a2d2e] hover:text-white"
                    onClick={onNewFolder}
                    title="New Folder"
                >
                    <FolderPlus size={14} />
                </button>

                {/* Refresh */}
                <button
                    className="p-1 text-gray-400 rounded hover:bg-[#2a2d2e] hover:text-white"
                    onClick={handleRefresh}
                    title="Refresh"
                >
                    <RefreshCw size={14} />
                </button>
            </div>
        </div>
    );
}
