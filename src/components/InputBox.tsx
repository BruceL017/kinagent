import { Box, Text, useInput, useApp } from 'ink';
import { useState } from 'react';
import { InputHistory } from './HistoryInput.tsx';

interface InputBoxProps {
  onSubmit: (text: string) => void;
  disabled: boolean;
}

export default function InputBox({ onSubmit, disabled }: InputBoxProps) {
  const [input, setInput] = useState('');
  const { exit } = useApp();
  const [history] = useState(() => new InputHistory());

  useInput((inputChar, key) => {
    if (disabled) return;

    if (key.return) {
      if (input.trim()) {
        history.add(input);
        onSubmit(input);
        setInput('');
      }
      return;
    }

    if (key.escape) {
      exit();
      return;
    }

    if (key.upArrow) {
      setInput(history.up(input));
      return;
    }

    if (key.downArrow) {
      setInput(history.down());
      return;
    }

    if (key.backspace || key.delete) {
      setInput(prev => prev.slice(0, -1));
      return;
    }

    if (inputChar && !key.ctrl && !key.meta) {
      setInput(prev => prev + inputChar);
    }
  });

  return (
    <Box borderStyle="single" borderColor={disabled ? 'gray' : 'green'} paddingX={1} marginTop={1}>
      <Text bold color={disabled ? 'gray' : 'green'}>{disabled ? '⏳' : '>'} </Text>
      <Text>{input}</Text>
      {!disabled && <Text color="green">▌</Text>}
    </Box>
  );
}
