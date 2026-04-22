/** Simple markdown renderer for terminal */
import { Box, Text } from 'ink';

interface MarkdownProps {
  content: string;
}

export default function Markdown({ content }: MarkdownProps) {
  const lines = content.split('\n');
  const elements: React.ReactNode[] = [];
  let inCodeBlock = false;
  let codeLang = '';
  let codeContent: string[] = [];

  const flushCode = () => {
    if (codeContent.length > 0) {
      elements.push(
        <Box key={elements.length} borderStyle="round" borderColor="gray" paddingX={1} marginY={1} flexDirection="column">
          {codeLang && <Text dimColor>{codeLang}</Text>}
          {codeContent.map((line, i) => (
            <Text key={i} color="cyan">{line}</Text>
          ))}
        </Box>
      );
      codeContent = [];
      codeLang = '';
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;

    if (line.startsWith('```')) {
      if (inCodeBlock) {
        flushCode();
        inCodeBlock = false;
      } else {
        codeLang = line.slice(3).trim();
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeContent.push(line);
      continue;
    }

    if (line.startsWith('# ')) {
      elements.push(<Text key={elements.length} bold color="cyan">{line.slice(2)}</Text>);
    } else if (line.startsWith('## ')) {
      elements.push(<Text key={elements.length} bold color="cyan">{line.slice(3)}</Text>);
    } else if (line.startsWith('### ')) {
      elements.push(<Text key={elements.length} bold>{line.slice(4)}</Text>);
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      elements.push(<Text key={elements.length}>  • {line.slice(2)}</Text>);
    } else if (line.startsWith('> ')) {
      elements.push(<Text key={elements.length} dimColor color="yellow">{line}</Text>);
    } else if (line.match(/^\d+\. /)) {
      elements.push(<Text key={elements.length}>  {line}</Text>);
    } else if (line.trim() === '') {
      elements.push(<Text key={elements.length}> </Text>);
    } else {
      // Bold and inline code
      let text = line;
      text = text.replace(/\*\*(.+?)\*\*/g, '\x1b[1m$1\x1b[0m');
      text = text.replace(/`(.+?)`/g, '\x1b[36m$1\x1b[0m');
      elements.push(<Text key={elements.length}>{text}</Text>);
    }
  }

  flushCode();

  return (
    <Box flexDirection="column">
      {elements}
    </Box>
  );
}
