import { useEffect, useRef, useState } from 'react';
import { Terminal } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import { WebLinksAddon } from 'xterm-addon-web-links';
import { cn } from '@/lib/utils';
import 'xterm/css/xterm.css';

interface TerminalProps {
  container: import('@webcontainer/api').WebContainer | null;
  className?: string;
}

export function TerminalComponent({ container, className }: TerminalProps) {
  const terminalRef = useRef<HTMLDivElement>(null);
  const [terminal, setTerminal] = useState<Terminal | null>(null);
  const [fitAddon, setFitAddon] = useState<FitAddon | null>(null);

  // Initialize terminal
  useEffect(() => {
    if (!terminalRef.current) return;

    const term = new Terminal({
      fontFamily: 'Menlo, Monaco, Consolas, "Courier New", monospace',
      fontSize: 14,
      theme: {
        background: '#1e1e1e',
        foreground: '#d4d4d4',
        cursor: '#ffffff',
        cursorAccent: '#000000',
        selectionBackground: 'rgba(255, 255, 255, 0.3)',
      },
      cursorBlink: true,
    });

    const fit = new FitAddon();
    const webLinks = new WebLinksAddon();

    term.loadAddon(fit);
    term.loadAddon(webLinks);

    term.open(terminalRef.current);
    fit.fit();

    setTerminal(term);
    setFitAddon(fit);

    return () => {
      term.dispose();
    };
  }, []);

  // Connect to WebContainer shell when container is available
  useEffect(() => {
    if (!terminal || !container) return;

    let shellProcess: { output: ReadableStream; input: WritableStream; kill: () => void } | null = null;

    const startShell = async () => {
      try {
        shellProcess = await container.spawn('jsh');

        shellProcess.output.pipeTo(
          new WritableStream({
            write(data) {
              terminal.write(data);
            },
          })
        );

        // Create input stream
        const input = new ReadableStream({
          start(controller) {
            terminal.onData((data) => {
              controller.enqueue(data);
            });
          },
        });

        input.pipeTo(shellProcess.input);
        terminal.focus();
      } catch (error) {
        console.error('Failed to start shell:', error);
        terminal.write('\r\n\x1b[1;31mFailed to start shell. Using basic terminal.\x1b[0m\r\n');
      }
    };

    startShell();

    return () => {
      if (shellProcess) {
        shellProcess.kill();
      }
    };
  }, [terminal, container]);

  // Resize terminal when window is resized
  useEffect(() => {
    if (!fitAddon) return;

    const handleResize = () => {
      fitAddon.fit();
    };

    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [fitAddon]);

  return (
    <div className={cn("flex flex-col h-full bg-[#171717]", className)}>
      <div className="flex-1 p-1 overflow-hidden bg" ref={terminalRef} />
    </div>
  );
}
