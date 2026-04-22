/** Structured diff preview for file edits */
import { Box, Text } from 'ink';

interface DiffProps {
  oldContent: string;
  newContent: string;
  filePath: string;
  maxContextLines?: number;
}

interface Hunk {
  type: 'same' | 'remove' | 'add';
  lines: string[];
  startLine: number;
}

export default function Diff({ oldContent, newContent, filePath, maxContextLines = 3 }: DiffProps) {
  const oldLines = oldContent.split('\n');
  const newLines = newContent.split('\n');
  const hunks = computeDiff(oldLines, newLines);

  // Truncate to show only changes + context
  const displayHunks: Hunk[] = [];
  for (let i = 0; i < hunks.length; i++) {
    const hunk = hunks[i]!;
    if (hunk.type === 'same') {
      // Show context lines around changes
      const prevIsChange = i > 0 && hunks[i - 1]!.type !== 'same';
      const nextIsChange = i < hunks.length - 1 && hunks[i + 1]!.type !== 'same';
      if (prevIsChange || nextIsChange) {
        displayHunks.push({ type: hunk.type, lines: hunk.lines.slice(0, maxContextLines), startLine: hunk.startLine });
      }
    } else {
      displayHunks.push({ type: hunk.type, lines: hunk.lines, startLine: hunk.startLine });
    }
  }

  const oldLineCount = oldLines.length;
  const newLineCount = newLines.length;

  return (
    <Box flexDirection="column" borderStyle="single" borderColor="gray" paddingX={1} marginY={1}>
      <Text bold>Diff: {filePath}</Text>
      <Text dimColor>--- {oldLineCount} lines | +++ {newLineCount} lines</Text>
      {displayHunks.map((hunk, i) => (
        <Box key={i} flexDirection="column">
          {hunk.type === 'same' && hunk.lines.map((line, j) => (
            <Text key={j} dimColor>  {truncate(line, 120)}</Text>
          ))}
          {hunk.type === 'remove' && hunk.lines.map((line, j) => (
            <Text key={j} color="red">- {truncate(line, 120)}</Text>
          ))}
          {hunk.type === 'add' && hunk.lines.map((line, j) => (
            <Text key={j} color="green">+ {truncate(line, 120)}</Text>
          ))}
        </Box>
      ))}
      {oldLines.length > 0 && displayHunks.length === 0 && (
        <Text dimColor>(No changes detected)</Text>
      )}
    </Box>
  );
}

function truncate(line: string, max: number): string {
  if (line.length <= max) return line;
  return line.slice(0, max) + '…';
}

function computeDiff(oldLines: string[], newLines: string[]): Hunk[] {
  const hunks: Hunk[] = [];
  let i = 0, j = 0;

  while (i < oldLines.length || j < newLines.length) {
    if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
      const same: string[] = [];
      while (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
        same.push(oldLines[i]!);
        i++; j++;
      }
      if (same.length > 0) hunks.push({ type: 'same', lines: same, startLine: i - same.length + 1 });
    } else {
      const removed: string[] = [];
      const added: string[] = [];

      while (i < oldLines.length && (j >= newLines.length || oldLines[i] !== newLines[j])) {
        removed.push(oldLines[i]!);
        i++;
      }
      while (j < newLines.length && (i >= oldLines.length || oldLines[i] !== newLines[j])) {
        added.push(newLines[j]!);
        j++;
      }

      if (removed.length > 0) hunks.push({ type: 'remove', lines: removed, startLine: i - removed.length + 1 });
      if (added.length > 0) hunks.push({ type: 'add', lines: added, startLine: j - added.length + 1 });
    }
  }

  return hunks;
}
