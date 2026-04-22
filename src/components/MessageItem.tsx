import { Box, Text } from 'ink';
import type { Message } from '../types.ts';
import Markdown from './Markdown.tsx';

interface MessageItemProps {
  message: Message;
}

const MAX_LINES = 30;
const MAX_TOOL_LINES = 5;

export default function MessageItem({ message }: MessageItemProps) {
  if (message.role === 'user') {
    return (
      <Box marginY={1} flexDirection="column">
        <Text bold color="green">You:</Text>
        <Text>{message.content}</Text>
      </Box>
    );
  }

  if (message.role === 'assistant') {
    const lines = message.content.split('\n');
    const isLong = lines.length > MAX_LINES;
    const displayContent = isLong
      ? lines.slice(0, MAX_LINES).join('\n') + `\n\n... (${lines.length - MAX_LINES} lines truncated, use /compact to free context)`
      : message.content;

    return (
      <Box marginY={1} flexDirection="column">
        <Text bold color="cyan">Agent:</Text>
        {message.isError ? (
          <Text color="red">{displayContent}</Text>
        ) : (
          <Markdown content={displayContent} />
        )}
        {message.toolCalls && message.toolCalls.length > 0 && (
          <Box flexDirection="column" marginTop={1}>
            {message.toolCalls.map(tc => (
              <Text key={tc.id} dimColor>
                🔧 {tc.name}({Object.entries(tc.arguments).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(', ')})
              </Text>
            ))}
          </Box>
        )}
      </Box>
    );
  }

  if (message.role === 'tool') {
    const lines = message.content.split('\n');
    const isLong = lines.length > MAX_TOOL_LINES;
    const preview = isLong
      ? lines.slice(0, MAX_TOOL_LINES).join('\n') + `\n... (${lines.length - MAX_TOOL_LINES} more lines)`
      : message.content;

    return (
      <Box marginY={0} marginLeft={2} flexDirection="column">
        <Text dimColor color={message.isError ? 'red' : 'gray'}>
          {message.isError ? '❌' : '✓'} Tool result ({message.toolCallId?.slice(0, 8)})
        </Text>
        <Text dimColor wrap="truncate-end">{preview}</Text>
      </Box>
    );
  }

  return null;
}
