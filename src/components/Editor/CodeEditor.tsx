import { useEffect, useRef, useState, useCallback } from 'react';
// Configure Monaco workers for Vite
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import TsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';
import JsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import CssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker';
import HtmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker';
import * as monaco from 'monaco-editor';
import { cn } from '@/lib/utils';
import 'monaco-editor/esm/vs/editor/editor.all.js';
import 'monaco-editor/esm/vs/editor/standalone/browser/quickAccess/standaloneCommandsQuickAccess.js';
import 'monaco-editor/esm/vs/language/typescript/monaco.contribution';
import 'monaco-editor/esm/vs/language/css/monaco.contribution';
import 'monaco-editor/esm/vs/language/json/monaco.contribution';
import 'monaco-editor/esm/vs/language/html/monaco.contribution';
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution';
import 'monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution';
import 'monaco-editor/min/vs/editor/editor.main.css';

// Ensure Monaco knows how to create workers in the browser with Vite
type MonacoEnv = { getWorker: (moduleId: string, label: string) => Worker };
const globalScope = self as unknown as { MonacoEnvironment?: MonacoEnv };
globalScope.MonacoEnvironment = {
  getWorker: (_: string, label: string) => {
    if (label === 'typescript' || label === 'javascript') {
      return new TsWorker();
    }
    if (label === 'json') {
      return new JsonWorker();
    }
    if (label === 'css' || label === 'scss' || label === 'less') {
      return new CssWorker();
    }
    if (label === 'html' || label === 'handlebars' || label === 'razor') {
      return new HtmlWorker();
    }
    return new EditorWorker();
  },
};

interface CodeEditorProps {
  content: string;
  language?: string;
  onChange?: (value: string) => void;
  onCursorPositionChange?: (line: number, column: number) => void;
  onSave?: () => void;
  className?: string;
  readOnly?: boolean;
}

export function CodeEditor({
  content,
  language = 'javascript',
  onChange,
  onCursorPositionChange,
  onSave,
  className,
  readOnly = false,
}: CodeEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<monaco.editor.IStandaloneCodeEditor | null>(null);
  // Prevent feedback loop when we programmatically set the model value
  const suppressNextChangeRef = useRef(false);

  // Setup Monaco editor once on mount
  useEffect(() => {
    if (!editorRef.current) return;

    // Configure TypeScript/JavaScript defaults for better intellisense
    const compilerOptions = {
      allowJs: true,
      allowNonTsExtensions: true,
      allowSyntheticDefaultImports: true,
      esModuleInterop: true,
      moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
      target: monaco.languages.typescript.ScriptTarget.Latest,
      jsx: monaco.languages.typescript.JsxEmit.React,
    };

    monaco.languages.typescript.javascriptDefaults.setCompilerOptions(compilerOptions);
    monaco.languages.typescript.typescriptDefaults.setCompilerOptions(compilerOptions);

    // Configure editor
    const editorInstance = monaco.editor.create(editorRef.current, {
      value: content,
      language,
      theme: 'vs-dark',
      automaticLayout: true,
      minimap: { enabled: true },
      scrollBeyondLastLine: false,
      readOnly,
      fontSize: 14,
      lineNumbers: 'on',
      wordWrap: 'on',
      tabSize: 2,
      scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
      suggestOnTriggerCharacters: true,
      quickSuggestions: true,
      quickSuggestionsDelay: 100,
      parameterHints: { enabled: true },
      codeLens: true,
      formatOnPaste: true,
      formatOnType: true,
      bracketPairColorization: { enabled: true },
      linkedEditing: true,
    });

    // Add keyboard shortcut for save
    editorInstance.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      if (onSave) {
        onSave();
      } else if (onChange) {
        onChange(editorInstance.getValue());
      }
    });

    setEditor(editorInstance);

    return () => {
      editorInstance.dispose();
    };
    // Intentionally run only once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update language when it changes
  useEffect(() => {
    if (!editor) return;
    
    const model = editor.getModel();
    if (model) {
      monaco.editor.setModelLanguage(model, language);
    }
  }, [language, editor]);

  // Update readOnly when it changes
  useEffect(() => {
    if (!editor) return;
    editor.updateOptions({ readOnly });
  }, [editor, readOnly]);

  // Update content when it changes from outside (avoid triggering onChange)
  useEffect(() => {
    if (!editor) return;
    const model = editor.getModel();
    if (!model) return;

    const current = model.getValue();
    if (current !== content) {
      suppressNextChangeRef.current = true;
      editor.setValue(content);
    }
  }, [content, editor]);

  // Track content changes (ignore programmatic updates)
  useEffect(() => {
    if (!editor || !onChange) return;

    const disposable = editor.onDidChangeModelContent(() => {
      if (suppressNextChangeRef.current) {
        suppressNextChangeRef.current = false;
        return;
      }
      const value = editor.getValue();
      onChange(value);
    });

    return () => {
      disposable.dispose();
    };
  }, [editor, onChange]);

  // Track cursor position changes
  useEffect(() => {
    if (!editor || !onCursorPositionChange) return;
    
    const disposable = editor.onDidChangeCursorPosition((e) => {
      onCursorPositionChange(e.position.lineNumber, e.position.column);
    });

    return () => {
      disposable.dispose();
    };
  }, [editor, onCursorPositionChange]);

  // Add linting and error checking (stateless)
  const validateCode = useCallback(() => {
    if (!editor) return;
    const model = editor.getModel();
    if (!model) return;

    if (language === 'javascript' || language === 'typescript') {
      const value = model.getValue();
      const errors: monaco.editor.IMarkerData[] = [];

      try {
        const openBrackets = (value.match(/\{/g) || []).length;
        const closeBrackets = (value.match(/\}/g) || []).length;
        const openParens = (value.match(/\(/g) || []).length;
        const closeParens = (value.match(/\)/g) || []).length;

        if (openBrackets > closeBrackets) {
          errors.push({
            startLineNumber: 1,
            startColumn: 1,
            endLineNumber: model.getLineCount(),
            endColumn: model.getLineMaxColumn(model.getLineCount()),
            message: `Unclosed curly brackets (${openBrackets - closeBrackets} missing)`,
            severity: monaco.MarkerSeverity.Error,
          });
        }

        if (openParens > closeParens) {
          errors.push({
            startLineNumber: 1,
            startColumn: 1,
            endLineNumber: model.getLineCount(),
            endColumn: model.getLineMaxColumn(model.getLineCount()),
            message: `Unclosed parentheses (${openParens - closeParens} missing)`,
            severity: monaco.MarkerSeverity.Error,
          });
        }
      } catch {
        // Ignore errors in the validation process
      }

      monaco.editor.setModelMarkers(model, 'owner', errors);
    } else {
      // Clear markers for other languages
      monaco.editor.setModelMarkers(model, 'owner', []);
    }
  }, [editor, language]);

  // Run validation when content changes
  useEffect(() => {
    if (!editor) return;
    const disposable = editor.onDidChangeModelContent(validateCode);
    // Initial validation
    validateCode();
    return () => {
      disposable.dispose();
    };
  }, [editor, validateCode]);

  return (
    <div className={cn("h-full w-full overflow-hidden", className)}>
      <div ref={editorRef} className="h-full w-full" />
    </div>
  );
}
