import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from '@/components/ui/resizable';
import { GitHubSettings } from '@/components/ui/github-settings';
import { FileTree } from './FileTree';
import type { FileSystemEntry } from './FileTree';
import { CodeEditor } from './CodeEditor';
import { Preview } from './Preview';
import { Tabs } from './Tabs';
import type { TabItem } from './Tabs';
import { StatusBar } from './StatusBar';
import { TerminalComponent } from './Terminal';
import { loadGitHubProject, readFile, writeFile, listFiles, isDirectory } from '../../lib/webcontainer';
import { runShellCommand } from '../../lib/terminal';
import type {
    GitHubProject
} from '../../lib/webcontainer';
import type { WebContainer } from '@webcontainer/api';
import { initializeGitHubAuth } from '../../lib/github-auto-setup';
import { cn } from '@/lib/utils';

interface GitHubEditorProps {
    repo: string;
    owner: string;
    branch?: string;
    path?: string;
    onFileChange?: (path: string, content: string) => void;
    onTerminalOutput?: (terminalId: string, output: string) => void;
    // New callbacks
    onFilesLoaded?: (files: Record<string, string>) => void; // All files with their content
    onRunCommand?: (command: string, workingDir?: string) => Promise<string>; // Run command in new terminal
    customCommands?: Array<{ name: string; command: string; workingDir: string }>; // Custom commands to run instead of auto commands
}

interface FileContent {
    path: string;
    content: string;
    language: string;
}

const GitHubEditor: React.FC<GitHubEditorProps> = ({ repo, owner, branch, path = '', onFilesLoaded, onRunCommand, customCommands }) => {
    // State
    const [files, setFiles] = useState<FileSystemEntry[]>([]);
    const [selectedFile, setSelectedFile] = useState<string | undefined>();
    const [fileContent, setFileContent] = useState<FileContent | null>(null);
    const [container, setContainer] = useState<WebContainer | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | undefined>();
    const [openTabs, setOpenTabs] = useState<TabItem[]>([]);
    const [activeTab, setActiveTab] = useState<string | undefined>();
    const [showTerminal, setShowTerminal] = useState(true);
    const [cursorPosition, setCursorPosition] = useState({ line: 1, column: 1 });
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);
    const [showSettings, setShowSettings] = useState(false);

    // Auto-save related state
    const [autoSaveEnabled, setAutoSaveEnabled] = useState(true);
    const [autoSaveDelay] = useState(2000); // 2 seconds
    const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved' | 'error'>('saved');
    const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
    const autoSaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    // Refs to prevent infinite loops
    const didInitContainer = useRef(false);
    const didSelectFirstFile = useRef(false);
    const isMounted = useRef(true);

    // Helper functions
    const getLanguageFromExtension = useCallback((extension: string): string => {
        const languageMap: Record<string, string> = {
            'js': 'javascript',
            'jsx': 'javascript',
            'ts': 'typescript',
            'tsx': 'typescript',
            'html': 'html',
            'css': 'css',
            'json': 'json',
            'md': 'markdown',
            'py': 'python',
            'java': 'java',
            'c': 'c',
            'cpp': 'cpp',
            'go': 'go',
            'rs': 'rust',
            'php': 'php',
        };

        return languageMap[extension.toLowerCase()] || 'plaintext';
    }, []);

    // Build file tree structure
    const buildFileTree = useCallback(async (dir: string = '/'): Promise<FileSystemEntry[]> => {
        const result: FileSystemEntry[] = [];
        try {
            const entries = await listFiles(dir);

            for (const entry of entries) {
                const fullPath = `${dir === '/' ? '' : dir}/${entry}`;
                const isDir = await isDirectory(fullPath);

                if (isDir) {
                    result.push({
                        name: entry,
                        type: 'directory',
                        path: fullPath,
                        children: await buildFileTree(fullPath)
                    });
                } else {
                    result.push({
                        name: entry,
                        type: 'file',
                        path: fullPath
                    });
                }
            }
        } catch {
            console.error('Error listing directory');
        }

        return result.sort((a, b) => {
            if (a.type === b.type) {
                return a.name.localeCompare(b.name);
            }
            return a.type === 'directory' ? -1 : 1;
        });
    }, []);

    // Find the first file in the tree
    const findFirstFile = useCallback((entries: FileSystemEntry[]): string | undefined => {
        // open the README when there is one; never start inside installed dependencies
        const readme = entries.find((e) => e.type === 'file' && /^readme\.md$/i.test(e.name));
        if (readme) return readme.path;
        for (const entry of entries) {
            if (entry.name === 'node_modules') continue;
            if (entry.type === 'file') {
                return entry.path;
            } else if (entry.children && entry.children.length > 0) {
                const firstFile = findFirstFile(entry.children);
                if (firstFile) {
                    return firstFile;
                }
            }
        }
        return undefined;
    }, []);

    // Get all files with their content
    const getAllFiles = useCallback(async (entries: FileSystemEntry[]): Promise<Record<string, string>> => {
        const allFiles: Record<string, string> = {};

        const processEntry = async (entry: FileSystemEntry) => {
            if (entry.type === 'file') {
                try {
                    const content = await readFile(entry.path);
                    allFiles[entry.path] = content;
                } catch (error) {
                    console.error(`Failed to read file ${entry.path}:`, error);
                    allFiles[entry.path] = ''; // Empty content for failed reads
                }
            } else if (entry.children && entry.name !== 'node_modules') {
                // Process all children in parallel
                await Promise.all(entry.children.map(processEntry));
            }
        };

        // Process all entries in parallel
        await Promise.all(entries.map(processEntry));
        return allFiles;
    }, []);

    // Run command in new terminal
    const runCommandInNewTerminal = useCallback(async (command: string, workingDir: string = '/'): Promise<string> => {
        if (!container) {
            throw new Error('Container not available');
        }

        try {
            // Build the full command with working directory
            let fullCommand = command;
            if (workingDir && workingDir !== '/') {
                fullCommand = `cd ${workingDir} && ${command}`;
            }

            console.log(`🚀 Executing command: ${fullCommand}`);

            // Run the command using the shell
            const result = await runShellCommand(fullCommand);

            console.log(`✅ Command completed: ${fullCommand}`);
            console.log(`Output: ${result || 'No output'}`);

            // Call the callback if provided
            if (onRunCommand) {
                await onRunCommand(command, workingDir);
            }

            return result || `Command "${command}" completed successfully`;
        } catch (error) {
            console.error(`Error running command "${command}":`, error);
            const errorMessage = error instanceof Error ? error.message : String(error);
            return `Error executing "${command}": ${errorMessage}`;
        }
    }, [container, onRunCommand]);

    // File selection function
    const selectFile = useCallback(async (path: string) => {
        if (!container || path === selectedFile) return;

        try {
            // Update selected file
            setSelectedFile(path);

            // Read file content
            const content = await readFile(path);
            const extension = path.split('.').pop() || '';
            const language = getLanguageFromExtension(extension);

            setFileContent({
                path,
                content,
                language
            });

            // Set active tab
            setActiveTab(path);

            // Create tab if it doesn't exist
            const fileName = path.split('/').pop() || 'untitled';
            setOpenTabs(prev => {
                if (prev.some(tab => tab.path === path)) {
                    return prev;
                }
                return [...prev, {
                    id: path,
                    title: fileName,
                    path,
                    isModified: false,
                }];
            });
        } catch (error) {
            console.error(`Failed to read file: ${path}`, error);
        }
    }, [container, getLanguageFromExtension, selectedFile]);

    // File content change handler with auto-save
    const saveFile = useCallback(async (filePath: string, content: string) => {
        if (!container) return;

        try {
            setSaveStatus('saving');
            await writeFile(filePath, content);

            // Update tab to remove modified state
            setOpenTabs(prev =>
                prev.map(tab =>
                    tab.path === filePath
                        ? { ...tab, isModified: false }
                        : tab
                )
            );

            setSaveStatus('saved');
            setLastSavedAt(new Date());
        } catch (error) {
            console.error(`Failed to save file: ${filePath}`, error);
            setSaveStatus('error');
        }
    }, [container]);

    const handleFileChange = useCallback(async (newContent: string) => {
        if (!container || !fileContent) return;

        try {
            // Update file content state
            setFileContent(prev => {
                if (!prev) return prev;
                return {
                    ...prev,
                    content: newContent
                };
            });

            // Update tab to show modified state
            setOpenTabs(prev =>
                prev.map(tab =>
                    tab.path === fileContent.path
                        ? { ...tab, isModified: true }
                        : tab
                )
            );

            // Set status to unsaved
            setSaveStatus('unsaved');

            // Clear existing auto-save timeout
            if (autoSaveTimeoutRef.current) {
                clearTimeout(autoSaveTimeoutRef.current);
            }

            // Set up auto-save if enabled
            if (autoSaveEnabled) {
                autoSaveTimeoutRef.current = setTimeout(() => {
                    saveFile(fileContent.path, newContent);
                }, autoSaveDelay);
            }
        } catch (error) {
            console.error(`Failed to handle file change: ${fileContent.path}`, error);
            setSaveStatus('error');
        }
    }, [container, fileContent, autoSaveEnabled, autoSaveDelay, saveFile]);

    // Manual save function (Ctrl+S)
    const handleManualSave = useCallback(async () => {
        if (!fileContent || !container) return;

        // Clear auto-save timeout since we're saving manually
        if (autoSaveTimeoutRef.current) {
            clearTimeout(autoSaveTimeoutRef.current);
            autoSaveTimeoutRef.current = null;
        }

        await saveFile(fileContent.path, fileContent.content);
    }, [fileContent, container, saveFile]);

    // Tab management
    const handleTabSelect = useCallback((tabId: string) => {
        setActiveTab(tabId);

        // Find tab by ID and select corresponding file
        const tab = openTabs.find(tab => tab.id === tabId);
        if (tab && tab.path !== selectedFile) {
            selectFile(tab.path);
            // Reset save status when switching files
            setSaveStatus('saved');
        }
    }, [openTabs, selectedFile, selectFile]);

    const handleTabClose = useCallback((tabId: string) => {
        // Get the tab we're closing
        const tabToClose = openTabs.find(tab => tab.id === tabId);
        if (!tabToClose) return;

        // Remove the tab
        const newTabs = openTabs.filter(tab => tab.id !== tabId);
        setOpenTabs(newTabs);

        // If we're closing the active tab, activate another one
        if (activeTab === tabId) {
            if (newTabs.length > 0) {
                // Activate the first remaining tab
                handleTabSelect(newTabs[0].id);
            } else {
                // No tabs left
                setActiveTab(undefined);
                setSelectedFile(undefined);
                setFileContent(null);
            }
        }
    }, [activeTab, openTabs, handleTabSelect]);

    // Refresh file tree
    const refreshFileTree = useCallback(async () => {
        if (!container) return;

        try {
            const entries = await buildFileTree();
            setFiles(entries);
        } catch (error) {
            console.error('Failed to refresh file tree:', error);
        }
    }, [container, buildFileTree]);

    // Files the agent writes: refresh the tree and reload the open file
    useEffect(() => {
        const onWritten = async (e: Event) => {
            const path = (e as CustomEvent<string>).detail;
            refreshFileTree();
            if (fileContent?.path === path) {
                const content = await readFile(path);
                setFileContent((prev) => (prev && prev.path === path ? { ...prev, content } : prev));
            }
        };
        window.addEventListener('agent-file-written', onWritten);
        return () => window.removeEventListener('agent-file-written', onWritten);
    }, [refreshFileTree, fileContent?.path]);

    // Handle cursor position change
    const handleCursorPositionChange = useCallback((line: number, column: number) => {
        setCursorPosition({ line, column });
    }, []);

    // Toggle terminal visibility
    const toggleTerminal = useCallback(() => {
        setShowTerminal(prev => !prev);
    }, []);

    // Load GitHub project
    useEffect(() => {
        const loadProject = async () => {
            if (didInitContainer.current) return;
            didInitContainer.current = true;

            try {
                setLoading(true);
                setError(null);

                // Auto-initialize GitHub authentication
                await initializeGitHubAuth();

                // Define the GitHub project
                const project: GitHubProject = {
                    owner,
                    repo,
                    branch,
                    path
                };

                // Load the project into WebContainer
                const manager = await loadGitHubProject(project);
                setContainer(manager.webcontainer);

                const tree = await buildFileTree();
                setFiles(tree);

                // Get all files and call the callback
                if (onFilesLoaded) {
                    try {
                        const allFiles = await getAllFiles(tree);
                        onFilesLoaded(allFiles);
                    } catch (error) {
                        console.error('Error loading all files:', error);
                    }
                }

                // Run custom commands instead of auto-starting servers if provided
                if (customCommands && customCommands.length > 0) {
                    console.log('🎯 Running custom commands instead of auto-start...');
                    for (const cmd of customCommands) {
                        try {
                            console.log(`🚀 Running: ${cmd.command} in ${cmd.workingDir}`);
                            await runCommandInNewTerminal(cmd.command, cmd.workingDir);
                        } catch (error) {
                            console.error(`❌ Failed to run command "${cmd.command}":`, error);
                        }
                    }
                } else {
                    // Default behavior - check for auto server start
                    if (manager.serverUrl) {
                        setPreviewUrl(manager.serverUrl);
                    }
                }

                // Keep checking for server URL updates (for dev servers that take time to start)
                const checkServerUrl = () => {
                    if (manager.serverUrl && !previewUrl) {
                        setPreviewUrl(manager.serverUrl);
                    }
                };

                // Check every 2 seconds for server URL updates
                const serverCheckInterval = setInterval(checkServerUrl, 2000);

                // Stop checking after 30 seconds
                setTimeout(() => {
                    clearInterval(serverCheckInterval);
                }, 30000);

                setLoading(false);
            } catch (error) {
                console.error('Error loading GitHub project:', error);
                setError(error instanceof Error ? error.message : 'Failed to load project from GitHub');
                setLoading(false);
            }
        };

        loadProject();
    }, [owner, repo, branch, path, buildFileTree, previewUrl, onFilesLoaded, getAllFiles, customCommands, runCommandInNewTerminal]);

    // Load initial files after container is initialized
    useEffect(() => {
        if (!container || !isMounted.current || files.length === 0) return;

        const loadInitialFiles = async () => {
            try {
                // Select first file if needed
                if (!didSelectFirstFile.current && files.length > 0) {
                    const firstFile = findFirstFile(files);
                    if (firstFile) {
                        console.log('Selecting first file:', firstFile);
                        didSelectFirstFile.current = true;
                        await selectFile(firstFile);
                    }
                }
            } catch (error) {
                console.error('Failed to load initial files:', error);
            }
        };

        loadInitialFiles();
    }, [container, files, findFirstFile, selectFile]);

    // Keyboard shortcuts
    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            // Ctrl+S or Cmd+S for manual save
            if ((event.ctrlKey || event.metaKey) && event.key === 's') {
                event.preventDefault();
                handleManualSave();
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [handleManualSave]);

    // Cleanup auto-save timeout on unmount or file change
    useEffect(() => {
        return () => {
            if (autoSaveTimeoutRef.current) {
                clearTimeout(autoSaveTimeoutRef.current);
            }
        };
    }, []);

    // Reset save status when selecting a new file
    useEffect(() => {
        if (selectedFile) {
            setSaveStatus('saved');
        }
    }, [selectedFile]);

    // Keep track of mounting state
    useEffect(() => {
        isMounted.current = true;
        return () => {
            isMounted.current = false;
        };
    }, []);

    if (loading) {
        return (
            <div className="h-full flex items-center justify-center bg-[#1e1e1e] text-white">
                <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-white"></div>
                <p className="ml-2">Loading GitHub project...</p>
            </div>
        );
    }

    if (error) {
        const isGitHubAPIError = error.includes('403') || error.includes('GitHub API') || error.includes('rate limit');

        return (
            <div className="h-full flex flex-col items-center justify-center bg-[#1e1e1e] text-white p-8">
                <div className="max-w-2xl w-full space-y-6">
                    <div className="text-red-400 text-center">
                        <h2 className="text-xl font-semibold mb-2">Error Loading Repository</h2>
                        <pre className="text-sm whitespace-pre-wrap text-left bg-zinc-900 p-4 rounded border border-red-500/30">
                            {error}
                        </pre>
                    </div>

                    {isGitHubAPIError && (
                        <div className="space-y-4">
                            <div className="text-center">
                                <p className="text-zinc-400 mb-4">
                                    This appears to be a GitHub API issue. Setting up a token might help:
                                </p>
                            </div>
                            <GitHubSettings
                                onTokenSaved={() => {
                                    setError(null);
                                    setLoading(true);
                                    // The useEffect will trigger a reload when error changes
                                }}
                            />
                        </div>
                    )}

                    <div className="flex justify-center space-x-4">
                        <button
                            onClick={() => window.location.reload()}
                            className="px-6 py-2 bg-blue-600 hover:bg-blue-700 rounded text-white font-medium"
                        >
                            Retry
                        </button>
                        {!isGitHubAPIError && (
                            <button
                                onClick={() => setShowSettings(true)}
                                className="px-6 py-2 bg-zinc-700 hover:bg-zinc-600 rounded text-white font-medium"
                            >
                                GitHub Settings
                            </button>
                        )}
                    </div>

                    {showSettings && !isGitHubAPIError && (
                        <GitHubSettings
                            onTokenSaved={() => {
                                setShowSettings(false);
                                setError(null);
                                setLoading(true);
                            }}
                        />
                    )}
                </div>
            </div>
        );
    }

    // Component render - GitHub project editor interface
    return (
        <div className="h-full flex flex-col bg-[#1e1e1e] text-white ">
            {/* Main Content */}
            <div className="flex-1 overflow-hidden">
                <ResizablePanelGroup direction="horizontal">
                    <ResizablePanel defaultSize={25} minSize={20} maxSize={30} className="bg-[#252526]">
                        <div className="flex flex-col h-full">
                            <div className="flex-1 overflow-auto">
                                <FileTree
                                    files={files}
                                    onFileSelect={selectFile}
                                    selectedFile={selectedFile}
                                    fs={container?.fs || null}
                                    onRefreshFiles={refreshFileTree}
                                />
                            </div>
                        </div>
                    </ResizablePanel>
                    <ResizableHandle />
                    <ResizablePanel defaultSize={80}>
                        <ResizablePanelGroup direction="vertical">
                            <ResizablePanel defaultSize={showTerminal ? 70 : 100} className="overflow-hidden flex flex-col">
                                {/* Tabs moved here, directly above editor content */}
                                <Tabs
                                    tabs={openTabs}
                                    activeTab={activeTab}
                                    onTabSelect={handleTabSelect}
                                    onTabClose={handleTabClose}
                                />
                                {/* Breadcrumb/file path bar */}
                                {fileContent && (
                                    <div className="flex items-center px-2 py-2 shadow-[0_2px_8px_0_rgba(0,0,0,0.15)] text-xs text-gray-400 border-b border-[#1e1e1e] bg-[#252526] select-none">
                                        <span className="text-[#6A9955]">src</span>
                                        <span className="mx-1">/</span>
                                        {fileContent.path.split('/').filter(Boolean).map((part, index, arr) => (
                                            <div key={index} className="flex items-center">
                                                {index > 0 && <span className="mx-1">/</span>}
                                                <span className={cn(index === arr.length - 1 ? "text-white" : "")}>
                                                    {part}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                                <div className="flex-1 overflow-hidden">
                                    <div className='h-full'>
                                        {fileContent ? (
                                            <CodeEditor
                                                content={fileContent.content}
                                                language={fileContent.language}
                                                onChange={handleFileChange}
                                                onSave={handleManualSave}
                                                onCursorPositionChange={handleCursorPositionChange}
                                                className="h-full pt-5"
                                            />
                                        ) : (
                                            <div className="flex items-center justify-center h-full text-gray-400">
                                                No file selected
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </ResizablePanel>

                            {showTerminal && (
                                <>
                                    <ResizableHandle />
                                    <ResizablePanel defaultSize={30} className="bg-[#1e1e1e] border-t border-[#252526]">
                                        <div className="p-1 px-4 text-xs text-gray-400 bg-[#252526] border-b border-[#1e1e1e]">Terminal</div>
                                        <TerminalComponent container={container} />
                                    </ResizablePanel>
                                </>
                            )}
                        </ResizablePanelGroup>
                    </ResizablePanel>
                    <ResizableHandle />
                    <ResizablePanel defaultSize={40} minSize={30}>
                        <Preview url={previewUrl} className="h-full" />
                    </ResizablePanel>
                </ResizablePanelGroup>
            </div>

            {/* Status Bar */}
            <div className="flex h-6 bg-[#007acc] text-white text-xs">
                <StatusBar
                    fileName={fileContent?.path.split('/').pop()}
                    language={fileContent?.language}
                    lineCount={fileContent?.content.split('\n').length}
                    currentLine={cursorPosition.line}
                    currentColumn={cursorPosition.column}
                    saveStatus={saveStatus}
                    lastSavedAt={lastSavedAt}
                    autoSaveEnabled={autoSaveEnabled}
                    className="flex-1 px-2"
                />

                <button
                    onClick={toggleTerminal}
                    className="px-3 text-xs bg-[#007acc] hover:bg-[#1f8ad2] flex items-center justify-center"
                    title={showTerminal ? "Hide Terminal" : "Show Terminal"}
                >
                    {showTerminal ? "Hide Terminal" : "Show Terminal"}
                </button>

                {/* Manual save button */}
                <button
                    onClick={handleManualSave}
                    disabled={!fileContent || saveStatus === 'saving'}
                    className={cn(
                        "px-3 text-xs flex items-center justify-center transition-colors",
                        !fileContent || saveStatus === 'saving'
                            ? "bg-gray-500 text-gray-300 cursor-not-allowed"
                            : saveStatus === 'unsaved'
                                ? "bg-blue-600 hover:bg-blue-700 text-white"
                                : "bg-gray-600 hover:bg-gray-700 text-white"
                    )}
                    title="Save file (Ctrl+S)"
                >
                    {saveStatus === 'saving' ? 'Saving...' : 'Save'}
                </button>

                {/* Auto-save toggle button */}
                <button
                    onClick={() => setAutoSaveEnabled(!autoSaveEnabled)}
                    className={cn(
                        "px-3 text-xs flex items-center justify-center transition-colors",
                        autoSaveEnabled
                            ? "bg-green-600 hover:bg-green-700 text-white"
                            : "bg-gray-600 hover:bg-gray-700 text-white"
                    )}
                    title={`Auto-save: ${autoSaveEnabled ? 'On' : 'Off'} (${autoSaveDelay / 1000}s delay)`}
                >
                    {autoSaveEnabled ? "Auto-save: ON" : "Auto-save: OFF"}
                </button>
            </div>
        </div>
    );
};

export default GitHubEditor;
