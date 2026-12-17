/** Turn a VS Code command id into a short human label. */
export function humanizeCommand(command: string): string {
  const tail = command.split('.').pop() ?? command;
  return tail
    .replace(/[-_]/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/^\w/, (char) => char.toUpperCase());
}
