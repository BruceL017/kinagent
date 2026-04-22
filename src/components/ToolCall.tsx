import { Box, Text } from 'ink';
import type { ToolCall } from '../types.ts';

interface ToolCallProps {
  toolCall: ToolCall;
  status: 'running' | 'done' | 'error';
}

export default function ToolCallView({ toolCall, status }: ToolCallProps) {
  const icon = status === 'running' ? '🔧' : status === 'error' ? '❌' : '✓';
  const color = status === 'running' ? 'yellow' : status === 'error' ? 'red' : 'green';

  const args = Object.entries(toolCall.arguments)
    .map(([k, v]) => {
      const val = JSON.stringify(v);
      return `${k}=${val.length > 40 ? val.slice(0, 40) + '...' : val}`;
    })
    .join(', ');

  return (
    <Box marginLeft={2}>
      <Text dimColor color={color as any}>
        {icon} {toolCall.name}({args})
      </Text>
    </Box>
  );
}
