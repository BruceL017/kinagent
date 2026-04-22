import { Box, Text, useInput } from 'ink';
import { useState } from 'react';
import type { ToolCall } from '../types.ts';
import Diff from './Diff.tsx';

interface DiffInfo {
  oldContent: string;
  newContent: string;
  filePath: string;
}

interface PermissionPromptProps {
  toolCall: ToolCall;
  diff?: DiffInfo;
  onDecision: (decision: 'allow' | 'deny' | 'always' | 'session') => void;
}

export default function PermissionPrompt({ toolCall, diff, onDecision }: PermissionPromptProps) {
  const [selected, setSelected] = useState(0);
  const options = [
    { key: 'allow', label: 'Yes (once)', color: 'green' as const },
    { key: 'deny', label: 'No', color: 'red' as const },
    { key: 'always', label: 'Always', color: 'yellow' as const },
    { key: 'session', label: 'Session', color: 'blue' as const },
  ];

  useInput((_, key) => {
    if (key.leftArrow || key.upArrow) {
      setSelected(prev => (prev > 0 ? prev - 1 : options.length - 1));
    }
    if (key.rightArrow || key.downArrow) {
      setSelected(prev => (prev < options.length - 1 ? prev + 1 : 0));
    }
    if (key.return) {
      const opt = options[selected];
      if (opt) onDecision(opt.key as any);
    }
  });

  return (
    <Box borderStyle="double" borderColor="yellow" padding={1} marginY={1} flexDirection="column">
      <Text bold color="yellow">🔒 Permission Required</Text>
      <Text>Tool: <Text bold>{toolCall.name}</Text></Text>
      {!diff && <Text dimColor>Args: {JSON.stringify(toolCall.arguments).slice(0, 200)}</Text>}

      {diff && (
        <Box marginTop={1} flexDirection="column">
          <Diff oldContent={diff.oldContent} newContent={diff.newContent} filePath={diff.filePath} />
        </Box>
      )}

      <Box marginTop={1} gap={2}>
        {options.map((opt, i) => (
          <Text key={opt.key} color={i === selected ? opt.color : 'gray'} bold={i === selected}>
            {i === selected ? '▶ ' : '  '}{opt.label}
          </Text>
        ))}
      </Box>
      <Box marginTop={1}><Text dimColor>Use ← → arrows + Enter to choose</Text></Box>
    </Box>
  );
}
