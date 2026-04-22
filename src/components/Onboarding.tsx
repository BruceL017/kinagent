/** Onboarding screen for first-time users */
import { Box, Text, useInput } from 'ink';
import { useState } from 'react';

interface OnboardingProps {
  onDone: () => void;
}

const STEPS = [
  {
    title: '🤖 Welcome to Skills Agent',
    body: 'A Claude Code-inspired coding agent with Skills support, MCP integration, and persistent sessions.',
  },
  {
    title: '🔧 Tools Available',
    body: 'Bash, FileRead, FileWrite, FileEdit, Glob, Grep, LS, Think, Notebook, Memory, Agent (sub-agent), MCP, and Architect.',
  },
  {
    title: '📚 Skills System',
    body: 'Place SKILL.md files in ~/.claude/skills/ or ~/.kinagent/skills/. The agent will automatically load and use them.',
  },
  {
    title: '⌨️ Commands',
    body: 'Type /help to see all commands. Use /skills to list skills, /cost to track API usage, /compact to compress history.',
  },
  {
    title: '🔒 Permissions',
    body: 'Dangerous commands require approval. You can approve once, always, or for the entire session.',
  },
  {
    title: '✨ Ready to go!',
    body: 'Set LLM_API_KEY and start coding. Press Enter to begin.',
  },
];

export default function Onboarding({ onDone }: OnboardingProps) {
  const [step, setStep] = useState(0);

  useInput((_, key) => {
    if (key.return) {
      if (step < STEPS.length - 1) {
        setStep(step + 1);
      } else {
        onDone();
      }
    }
  });

  const current = STEPS[step];

  return (
    <Box flexDirection="column" padding={2} borderStyle="round" borderColor="cyan">
      <Text bold color="cyan">{current!.title}</Text>
      <Box marginY={1}>
        <Text>{current!.body}</Text>
      </Box>
      <Box marginTop={1}>
        <Text dimColor>Step {step + 1}/{STEPS.length} — Press Enter to continue</Text>
      </Box>
      <Box marginTop={1} flexDirection="row" gap={1}>
        {STEPS.map((_, i) => (
          <Text key={i} color={i === step ? 'cyan' : 'gray'}>●</Text>
        ))}
      </Box>
    </Box>
  );
}
