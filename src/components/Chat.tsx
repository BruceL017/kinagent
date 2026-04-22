import { Box, Text } from 'ink';
import { useEffect, useRef } from 'react';
import type { Message } from '../types.ts';
import MessageItem from './MessageItem.tsx';

interface ChatProps {
  messages: Message[];
  status: string;
}

export default function Chat({ messages, status }: ChatProps) {
  useRef<null | HTMLDivElement>(null); // scroll anchor

  // Auto-scroll effect
  useEffect(() => {
    // In terminal, we rely on rendering order
  }, [messages]);

  const visibleMessages = messages.filter(m => m.role !== 'tool');

  return (
    <Box flexDirection="column" flexGrow={1} overflow="hidden">
      <Box flexDirection="column" flexGrow={1}>
        {visibleMessages.length === 0 && (
          <Box marginY={2} justifyContent="center">
            <Text dimColor>Type your message below to start...</Text>
          </Box>
        )}
        {visibleMessages.map(msg => (
          <MessageItem key={msg.id} message={msg} />
        ))}
      </Box>
      {status && (
        <Box marginTop={1}>
          <Text dimColor>{status}</Text>
        </Box>
      )}
    </Box>
  );
}
