import { Box, Text } from 'ink';

interface CostBarProps {
  summary: string;
}

export default function CostBar({ summary }: CostBarProps) {
  if (!summary) return null;
  return (
    <Box justifyContent="flex-end" marginTop={1}>
      <Text dimColor>{summary}</Text>
    </Box>
  );
}
