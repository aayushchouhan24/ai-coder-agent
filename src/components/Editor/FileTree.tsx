import { useState, useRef } from 'react';
import { Folder, File, ChevronRight, ChevronDown, FileCode, FileJson, FileText } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FileOperations } from './FileOperations';
import type { FileSystemAPI } from '@webcontainer/api';

export interface FileSystemEntry {
  name: string;
  type: 'file' | 'directory';
  path: string;
  children?: FileSystemEntry[];
}

interface FileTreeProps {
  files: FileSystemEntry[];
  onFileSelect: (path: string) => void;
  selectedFile?: string;
  className?: string;
  fs: FileSystemAPI | null;
  onRefreshFiles: () => Promise<void>;
}

// New types for inline file operations
export type NewItemType = 'file' | 'folder' | null;

const FileIcon = ({ fileName }: { fileName: string }) => {
  const extension = fileName.split('.').pop()?.toLowerCase();

  switch (extension) {
    case 'js':
    case 'jsx':
    case 'ts':
    case 'tsx':
      return <FileCode size={16} className="mr-1.5 text-yellow-400" />;
    case 'json':
      return <FileJson size={16} className="mr-1.5 text-orange-400" />;
    case 'md':
    case 'txt':
      return <FileText size={16} className="mr-1.5 text-gray-400" />;
    case 'html':
      return <FileCode size={16} className="mr-1.5 text-orange-500" />;
    case 'css':
      return <FileCode size={16} className="mr-1.5 text-blue-500" />;
    default:
      return <File size={16} className="mr-1.5 text-blue-400" />;
  }
};

interface FileTreeItemProps {
  entry: FileSystemEntry;
  depth?: number;
  onFileSelect: (path: string) => void;
  selectedFile?: string;
  selectedFolder?: string; // Selected folder path
  onContextMenu: (event: React.MouseEvent, entry: FileSystemEntry) => void;
  onFolderSelect: (path: string) => void; // New prop for folder selection
}

const FileTreeItem = ({ entry, depth = 0, onFileSelect, selectedFile, selectedFolder, onContextMenu, onFolderSelect, }: FileTreeItemProps) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const isSelected = selectedFile === entry.path;

  const handleClick = () => {
    if (entry.type === 'directory') {
      setIsExpanded(!isExpanded);
      onFolderSelect(entry.path); // Update selected folder
    } else {
      onFileSelect(entry.path);
    }
  };

  return (
    <div className="select-none">
      <div
        style={{ paddingLeft: `${(depth * 12) + 4}px` }}
        className={cn(
          'flex items-center py-1 px-2 text-sm cursor-pointer hover:bg-[#2a2d2e]',
          isSelected && 'bg-[#37373d] text-white',
          entry.type === 'directory' && entry.path === selectedFolder && !isSelected && 'bg-[#2a2d2e80]'
        )}
        onClick={handleClick}
        onContextMenu={(e) => onContextMenu(e, entry)}
      >
        {entry.type === 'directory' && (
          <span className="mr-1">
            {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          </span>
        )}
        {entry.type === 'directory' ? (
          <Folder size={16} className="mr-1.5 text-[#c09553]" />
        ) : (
          <FileIcon fileName={entry.name} />
        )}
        <span className="truncate">{entry.name}</span>
      </div>
      {entry.type === 'directory' && isExpanded && entry.children && (
        <div>
          {entry.children.map((child) => (
            <FileTreeItem
              key={child.path}
              entry={child}
              depth={depth + 1}
              onFileSelect={onFileSelect}
              selectedFile={selectedFile}
              selectedFolder={selectedFolder}
              onContextMenu={onContextMenu}
              onFolderSelect={onFolderSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export function FileTree({ files, onFileSelect, selectedFile, className, fs, onRefreshFiles }: FileTreeProps) {
  const [contextMenuVisible, setContextMenuVisible] = useState(false);
  const [contextMenuPosition, setContextMenuPosition] = useState({ x: 0, y: 0 });
  const [selectedEntry, setSelectedEntry] = useState<FileSystemEntry | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const [showSystemFiles, setShowSystemFiles] = useState(false); // Toggle for system folders
  const [selectedFolder, setSelectedFolder] = useState<string>('/'); // Track selected folder

  // New state for inline file creation
  const [newItemType, setNewItemType] = useState<NewItemType>(null);
  const [newItemParentPath, setNewItemParentPath] = useState<string>('/');
  const [newItemName, setNewItemName] = useState<string>('');
  const newItemInputRef = useRef<HTMLInputElement>(null);

  const handleContextMenu = (event: React.MouseEvent, entry: FileSystemEntry) => {
    event.preventDefault();
    setContextMenuPosition({ x: event.clientX, y: event.clientY });
    setContextMenuVisible(true);
    setSelectedEntry(entry);

    // Update both the context menu path and the selected folder
    const entryPath = entry.type === 'directory' ? entry.path : entry.path.substring(0, entry.path.lastIndexOf('/'));
    setSelectedFolder(entryPath);
  };

  const handleRename = async () => {
    // Implement rename functionality
    setContextMenuVisible(false);
  };

  const handleDelete = async () => {
    if (!fs || !selectedEntry) return;

    try {
      if (selectedEntry.type === 'file') {
        await fs.rm(selectedEntry.path);
      } else {
        await fs.rm(selectedEntry.path, { recursive: true });
      }

      await onRefreshFiles();
    } catch (error) {
      console.error('Failed to delete item:', error);
    }

    setContextMenuVisible(false);
  };

  // Close context menu when clicking outside
  const handleDocumentClick = () => {
    setContextMenuVisible(false);
  };

  // Filter out system folders and files
  const filterSystemFolders = (entries: FileSystemEntry[]): FileSystemEntry[] => {
    // List of folders and files to hide
    const systemFoldersAndFiles = [
      'node_modules',
      '.git',
      '.github',
      '.vscode',
      '.next',
      '.DS_Store',
      'dist',
      'build',
      '.env',
      '.env.local'
    ];

    return entries.filter(entry => {
      // Filter out system folders/files when showSystemFiles is false
      if (!showSystemFiles && systemFoldersAndFiles.includes(entry.name)) {
        return false;
      }

      return true;
    }).map(entry => {
      // Apply the filter recursively to children if it's a directory
      if (entry.type === 'directory' && entry.children) {
        return {
          ...entry,
          children: filterSystemFolders(entry.children)
        };
      }

      return entry;
    });
  };

  const filteredFiles = filterSystemFolders(files);

  const toggleSystemFiles = () => {
    setShowSystemFiles(prev => !prev);
  };

  // Function to handle creating new files and folders
  const handleCreateNewFile = () => {
    startNewItemCreation('file', selectedFolder);
  };

  const handleCreateNewFolder = () => {
    startNewItemCreation('folder', selectedFolder);
  };

  // Helper function to normalize paths
  const normalizePath = (path: string): string => {
    // Ensure path starts with a slash
    if (!path.startsWith('/')) {
      path = '/' + path;
    }

    // Remove trailing slash except for root
    if (path.length > 1 && path.endsWith('/')) {
      path = path.slice(0, -1);
    }

    return path;
  };

  // Create new item (file or folder) functions
  const startNewItemCreation = (type: NewItemType, parentPath: string = '/') => {
    setNewItemType(type);
    setNewItemParentPath(normalizePath(parentPath));
    setNewItemName('');

    // Give time for the input to render before focusing
    setTimeout(() => {
      if (newItemInputRef.current) {
        newItemInputRef.current.focus();
      }
    }, 50);
  };

  // Handle submit for new file creation
  const submitNewFile = async () => {
    if (!fs || !newItemName.trim()) {
      setNewItemType(null);
      return;
    }

    try {
      // Handle nested path creation
      let path = newItemParentPath === '/'
        ? `/${newItemName}`
        : `${newItemParentPath}/${newItemName}`;

      // Support for nested directories like "folder/subfolder/file.js"
      if (newItemName.includes('/')) {
        // Use the full path directly with a leading slash if needed
        path = newItemName.startsWith('/') ? newItemName :
          (newItemParentPath === '/' ? `/${newItemName}` : `${newItemParentPath}/${newItemName}`);

        // Extract directory path
        const dirPath = path.substring(0, path.lastIndexOf('/'));

        // Create necessary directories first
        if (dirPath) {
          await fs.mkdir(dirPath, { recursive: true });
        }
      }

      await fs.writeFile(path, '');
      await onRefreshFiles();
      setNewItemType(null);
    } catch (error) {
      console.error('Failed to create file:', error);
    }
  };

  // Handle submit for new folder creation
  const submitNewFolder = async () => {
    if (!fs || !newItemName.trim()) {
      setNewItemType(null);
      return;
    }

    try {
      // Handle nested path creation
      let path = newItemParentPath === '/'
        ? `/${newItemName}`
        : `${newItemParentPath}/${newItemName}`;

      // Support for nested folders like "folder/subfolder/subsubfolder"
      if (newItemName.includes('/')) {
        // Use the full path directly with a leading slash if needed
        path = newItemName.startsWith('/') ? newItemName :
          (newItemParentPath === '/' ? `/${newItemName}` : `${newItemParentPath}/${newItemName}`);
      }

      await fs.mkdir(path, { recursive: true });
      await onRefreshFiles();
      setNewItemType(null);
    } catch (error) {
      console.error('Failed to create folder:', error);
    }
  };

  // Handle keyboard input for file/folder creation
  const handleNewItemKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      if (newItemType === 'file') {
        submitNewFile();
      } else if (newItemType === 'folder') {
        submitNewFolder();
      }
    } else if (e.key === 'Escape') {
      setNewItemType(null);
    }
  };

  // This section intentionally left empty to remove duplicate functions

  return (
    <div className={cn("flex flex-col text-gray-300 h-full overflow-auto bg-[#121212]", className)}>
      <FileOperations
        onRefresh={onRefreshFiles}
        onNewFile={handleCreateNewFile}
        onNewFolder={handleCreateNewFolder}
        toggleSystemFiles={toggleSystemFiles}
        showSystemFiles={showSystemFiles}
      /> 
      <div className="flex-1 overflow-auto">
        {/* New File Input (VS Code style) */}
        {newItemType === 'file' && (
          <div className="flex flex-col bg-[#37373d] border-b border-[#1e1e1e]">
            <div className="text-[10px] text-gray-300 px-4 pt-1">
              {selectedFolder === '/' ? 'Creating in: / (root)' : `Creating in: ${selectedFolder}`}
            </div>
            <div className="flex items-center pl-4 py-1">
              <input
                ref={newItemInputRef}
                type="text"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                onKeyDown={handleNewItemKeyDown}
                onBlur={() => setNewItemType(null)}
                className="w-full bg-transparent border-none outline-none text-sm text-white"
                placeholder="filename.js"
                title="You can create nested files using forward slashes, e.g., folder/subfolder/file.js"
                autoFocus
              />
            </div>
            <div className="text-[10px] text-gray-400 px-4 pb-1">
              Tip: Use forward slashes to create nested files (e.g., subfolder/file.js)
            </div>
          </div>
        )}

        {/* New Folder Input (VS Code style) */}
        {newItemType === 'folder' && (
          <div className="flex flex-col bg-[#37373d] border-b border-[#1e1e1e]">
            <div className="text-[10px] text-gray-300 px-4 pt-1">
              {selectedFolder === '/' ? 'Creating in: / (root)' : `Creating in: ${selectedFolder}`}
            </div>
            <div className="flex items-center pl-4 py-1">
              <input
                ref={newItemInputRef}
                type="text"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                onKeyDown={handleNewItemKeyDown}
                onBlur={() => setNewItemType(null)}
                className="w-full bg-transparent border-none outline-none text-sm text-white"
                placeholder="foldername"
                title="You can create nested folders using forward slashes, e.g., folder/subfolder/subsubfolder"
                autoFocus
              />
            </div>
            <div className="text-[10px] text-gray-400 px-4 pb-1">
              Tip: Use forward slashes to create nested folders (e.g., subfolder/subsubfolder)
            </div>
          </div>
        )}

        {filteredFiles.map((entry) => (
          <FileTreeItem
            key={entry.path}
            entry={entry}
            onFileSelect={onFileSelect}
            selectedFile={selectedFile}
            selectedFolder={selectedFolder}
            onContextMenu={handleContextMenu}
            onFolderSelect={setSelectedFolder}
          />
        ))}
      </div>

      {/* Context Menu */}
      {contextMenuVisible && (
        <>
          <div
            className="fixed inset-0 z-10"
            onClick={handleDocumentClick}
          />
          <div
            ref={contextMenuRef}
            className="absolute z-20 w-48 py-1 bg-[#252526] border border-[#3c3c3c] shadow-lg"
            style={{ left: `${contextMenuPosition.x}px`, top: `${contextMenuPosition.y}px` }}
          >
            <button
              className="flex items-center w-full px-4 py-1.5 text-sm text-gray-300 hover:bg-[#2a2d2e]"
              onClick={handleRename}
            >
              Rename
            </button>
            <button
              className="flex items-center w-full px-4 py-1.5 text-sm text-red-400 hover:bg-[#2a2d2e]"
              onClick={handleDelete}
            >
              Delete
            </button>
          </div>
        </>
      )}
    </div>
  );
}
