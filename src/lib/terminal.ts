import { getWebContainerManager } from "./webcontainer";

/**
 * Runs a command in the WebContainer terminal and returns the output
 * @param command The command to run
 * @param args Optional arguments to pass to the command
 * @returns Promise with the command output as a string
 */
export async function runCommand(command: string, args: string[] = []): Promise<string> {
  const manager = await getWebContainerManager();
  const container = manager.webcontainer;
  
  try {
    // Create a process with the specified command and arguments
    const process = await container.spawn(command, args);
    
    // Create a buffer to collect the output
    let outputBuffer = '';
    
    // Set up a stream to collect the output
    await process.output.pipeTo(
      new WritableStream({
        write(data) {
          outputBuffer += data;
        },
      })
    );
    
    // Wait for the process to exit
    await process.exit;
    
    // Return the collected output
    return outputBuffer;
  } catch (error) {
    console.error(`Error running command '${command}':`, error);
    throw new Error(`Failed to execute command: ${command} ${args.join(' ')}`);
  }
}

/**
 * Runs a shell command in the WebContainer and returns the output
 * @param shellCommand The full shell command to run
 * @returns Promise with the command output as a string
 */
export async function runShellCommand(shellCommand: string): Promise<string> {
  const manager = await getWebContainerManager();
  const container = manager.webcontainer;
  
  try {
    // Use the shell to execute the command
    const process = await container.spawn('jsh', ['-c', shellCommand]);
    
    // Create a buffer to collect the output
    let outputBuffer = '';
    
    // Set up a stream to collect the output
    await process.output.pipeTo(
      new WritableStream({
        write(data) {
          outputBuffer += data;
        },
      })
    );
    
    // Wait for the process to exit
    await process.exit;
    
    // Return the collected output
    return outputBuffer;
  } catch (error) {
    console.error(`Error running shell command '${shellCommand}':`, error);
    throw new Error(`Failed to execute shell command: ${shellCommand}`);
  }
}

/**
 * Executes multiple commands in sequence and returns their combined output
 * @param commands Array of commands to execute in sequence
 * @returns Promise with all command outputs combined as a string
 */
export async function runCommandSequence(commands: string[]): Promise<string> {
  let combinedOutput = '';
  
  for (const cmd of commands) {
    try {
      const output = await runShellCommand(cmd);
      combinedOutput += `> ${cmd}\n${output}\n`;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      combinedOutput += `> ${cmd}\nError: ${errorMessage}\n`;
      // Continue with next command even if one fails
    }
  }
  
  return combinedOutput;
}

/**
 * Executes a command and allows for real-time output processing through a callback
 * @param command The command to run
 * @param args Optional arguments to pass to the command
 * @param onOutput Callback function that receives output chunks in real-time
 * @returns Promise that resolves when the command completes
 */
export async function runCommandWithCallback(
  command: string, 
  args: string[] = [], 
  onOutput: (data: string) => void
): Promise<number> {
  const manager = await getWebContainerManager();
  const container = manager.webcontainer;
  
  try {
    // Create a process with the specified command and arguments
    const process = await container.spawn(command, args);
    
    // Set up a stream to process the output with the callback
    await process.output.pipeTo(
      new WritableStream({
        write(data) {
          onOutput(data);
        },
      })
    );
    
    // Wait for the process to exit and return the exit code
    return await process.exit;
  } catch (error) {
    console.error(`Error running command '${command}':`, error);
    throw new Error(`Failed to execute command: ${command} ${args.join(' ')}`);
  }
}
