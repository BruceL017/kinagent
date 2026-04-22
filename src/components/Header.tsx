import { Box, Text } from 'ink';
import type { Session } from '../types.ts';

interface HeaderProps {
  session: Session;
  model: string;
  skillsCount: number;
}

export default function Header({ session, model, skillsCount }: HeaderProps) {
  return (
    <Box borderStyle="round" borderColor="cyan" paddingX={1} marginBottom={1}>
      <Text>
        <Text color="cyan" bold>🤖 Skills Agent</Text>
        <Text dimColor> | </Text>
        <Text>Session: </Text>
        <Text color="yellow">{session.name}</Text>
        <Text dimColor> | </Text>
        <Text>Model: </Text>
        <Text color="green">{model}</Text>
        <Text dimColor> | </Text>
        <Text>Skills: </Text>
        <Text color="magenta">{skillsCount}</Text>
      </Text>
    </Box>
  );
}
