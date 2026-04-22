import { Box, useApp, useInput } from 'ink';
import { useState, useCallback, useEffect, useRef } from 'react';
import { readFileSync, existsSync } from 'fs';
import Header from './Header.tsx';
import Chat from './Chat.tsx';
import InputBox from './InputBox.tsx';
import PermissionPrompt from './PermissionPrompt.tsx';
import CostBar from './CostBar.tsx';
import Spinner from './Spinner.tsx';
import Onboarding from './Onboarding.tsx';
import { Agent } from '../agent.ts';
import { SkillRegistry } from '../skills/registry.ts';
import { loadSkills } from '../skills/loader.ts';
import { createSession, loadMessages, getSessions } from '../db/store.ts';
import { PermissionManager } from '../permissions.ts';
import { getToolByName, ALL_TOOLS } from '../tools/index.ts';
import { getConfigValue, setConfigValue, getGlobalConfig, saveGlobalConfig } from '../config.ts';

import { listMCPServers, addMcpServer, removeMcpServer, clearMCPCache } from '../mcp/client.ts';
import { PersistentShell } from '../shell/persistent.ts';
import { setTheme, getTheme } from '../theme.ts';
import { resolvePathInWorkspace } from '../utils/workspace-path.ts';
import type { Message, ToolCall } from '../types.ts';
import type { AgentEvent } from '../agent.ts';

interface AppProps {
  initialPrompt?: string;
  model: string;
  apiKey: string;
  baseURL?: string;
  maxTokens?: number;
  provider?: 'openai-compatible' | 'anthropic-chat';
}

export default function App({ initialPrompt, model, apiKey, baseURL, maxTokens, provider }: AppProps) {
  const { exit } = useApp();
  const [messages, setMessages] = useState<Message[]>([]);
  const [status, setStatus] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [costSummary, setCostSummary] = useState('');
  const [showOnboarding, setShowOnboarding] = useState(() => {
    const config = getGlobalConfig();
    return !config.onboardingCompleted;
  });
  const [pendingPermission, setPendingPermission] = useState<{
    toolCall: ToolCall;
    diff?: { oldContent: string; newContent: string; filePath: string };
    resolve: (ok: boolean, scope: 'once' | 'always' | 'session') => void;
  } | null>(null);
  const [skillRegistry] = useState(() => {
    const registry = new SkillRegistry();
    registry.register(loadSkills());
    return registry;
  });
  const [session] = useState(() => {
    const savedId = getConfigValue('lastSessionId', '') as string;
    if (savedId) {
      const existing = getSessions().find(s => s.id === savedId);
      if (existing) return existing;
    }
    return createSession(initialPrompt ? 'CLI Task' : 'Interactive Session');
  });
  const streamingContent = useRef('');

  // Apply saved theme
  useEffect(() => {
    const theme = getConfigValue('theme', 'dark') as 'dark' | 'light';
    setTheme(theme);
  }, []);

  const systemPrompt = `You are an interactive CLI tool that helps users with software engineering tasks.
Use the instructions below and the tools available to you to assist the user.

IMPORTANT: Refuse to write code or explain code that may be used maliciously.

# Tone and style
You should be concise, direct, and to the point. Keep responses short (1-4 lines) unless user asks for detail.
Avoid introductions, conclusions, and explanations. One word answers are best when appropriate.

# Tool usage policy
- When doing file search, prefer using multiple tools in parallel when possible
- Always verify your changes work by running tests or lint commands
- NEVER assume a library is available without checking first
${skillRegistry.formatSystemPrompt()}`;

  const agent = new Agent({
    llm: { apiKey, model, baseURL, maxTokens, provider },
    systemPrompt,
    session,
  });

  useEffect(() => {
    const prev = loadMessages(session.id);
    if (prev.length > 0) setMessages(prev);
    setConfigValue('lastSessionId', session.id, true);
  }, [session.id]);

  const handleUserInput = useCallback(async (text: string) => {
    if (isProcessing || !text.trim()) return;

    if (text.startsWith('/')) {
      handleSlashCommand(text);
      return;
    }

    setIsProcessing(true);
    setStatus('');
    streamingContent.current = '';

    try {
      for await (const event of agent.run(text)) {
        await handleAgentEvent(event);
      }
    } catch (err: any) {
      setMessages(prev => [...prev, {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: `Error: ${err.message}`,
        isError: true,
        timestamp: Date.now(),
      }]);
    }

    setIsProcessing(false);
    setStatus('');
  }, [isProcessing, agent]);

  const handleAgentEvent = async (event: AgentEvent): Promise<void> => {
    if (event.type === 'text' && event.content) {
      streamingContent.current += event.content;
      setMessages(prev => {
        const last = prev[prev.length - 1];
        if (last?.role === 'assistant' && !last.toolCalls) {
          const updated = [...prev];
          updated[updated.length - 1] = { ...last, content: streamingContent.current };
          return updated;
        }
        const newMsg: Message = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: streamingContent.current,
          timestamp: Date.now(),
        };
        return [...prev, newMsg];
      });
    } else if (event.type === 'tool_use' && event.toolCall) {
      setStatus(`🔧 ${event.toolCall.name}...`);
      const tool = getToolByName(event.toolCall.name);
      if (tool && !new PermissionManager(session).isAllowed(tool, event.toolCall.arguments)) {
        // Compute diff preview for file edits
        const diff = computeEditDiff(tool.name, event.toolCall.arguments);
        const decision = await askPermission(event.toolCall, diff);
        if (decision) {
          const pm = new PermissionManager(session);
          if (decision.scope === 'always') pm.grant(tool, event.toolCall.arguments);
          else if (decision.scope === 'session') {
            if (tool.name === 'Bash') pm.grantSessionBash();
            else if (tool.name === 'FileWrite' || tool.name === 'FileEdit') pm.grantSessionWrite();
            else pm.grant(tool, event.toolCall.arguments);
          }
        }
      }
    } else if (event.type === 'tool_result' && event.toolResult) {
      setStatus('');
      if (event.toolResult.isError) {
        setMessages(prev => [...prev, {
          id: crypto.randomUUID(),
          role: 'tool',
          content: event.toolResult!.content,
          toolCallId: event.toolResult!.toolCallId,
          isError: true,
          timestamp: Date.now(),
        }]);
      }
    } else if (event.type === 'cost_update' && event.costSummary) {
      setCostSummary(event.costSummary);
    } else if (event.type === 'done') {
      streamingContent.current = '';
    } else if (event.type === 'error' && event.content) {
      setMessages(prev => [...prev, {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: `Error: ${event.content}`,
        isError: true,
        timestamp: Date.now(),
      }]);
    } else if (event.type === 'warning' && event.content) {
      setMessages(prev => [...prev, {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: `⚠️ ${event.content}`,
        isError: false,
        timestamp: Date.now(),
      }]);
    } else if (event.type === 'retry' && event.content) {
      setStatus(`🔄 ${event.content}`);
    }
  };

  const askPermission = (
    toolCall: ToolCall,
    diff?: { oldContent: string; newContent: string; filePath: string }
  ): Promise<{ ok: boolean; scope: 'once' | 'always' | 'session' } | null> => {
    return new Promise((resolve) => {
      setPendingPermission({
        toolCall,
        diff,
        resolve: (ok, scope) => {
          resolve(ok ? { ok, scope } : null);
          setPendingPermission(null);
        },
      });
    });
  };

  function computeEditDiff(
    toolName: string,
    args: Record<string, unknown>
  ): { oldContent: string; newContent: string; filePath: string } | undefined {
    try {
      const filePath = String(args.file_path || '');
      if (!filePath) return undefined;
      const fullPath = resolvePathInWorkspace(process.cwd(), filePath);
      const oldContent = existsSync(fullPath) ? readFileSync(fullPath, 'utf-8') : '';

      let newContent = oldContent;
      if (toolName === 'FileEdit') {
        const oldStr = String(args.old_string || '');
        const newStr = String(args.new_string || '');
        newContent = oldContent.split(oldStr).join(newStr);
      } else if (toolName === 'FileWrite') {
        newContent = String(args.content || '');
      } else {
        return undefined;
      }

      return { oldContent, newContent, filePath };
    } catch {
      return undefined;
    }
  }

  const handleSlashCommand = (text: string) => {
    const parts = text.slice(1).split(' ');
    const cmd = parts[0];
    const args = parts.slice(1).join(' ');

    switch (cmd) {
      case 'skills': {
        const skills = skillRegistry.list();
        const invocable = skillRegistry.getInvocableSkills();
        const output = [
          `**All Skills (${skills.length}):**`,
          ...skills.map(s => `• ${s.manifest.name}: ${s.manifest.description.slice(0, 60)}${s.manifest.description.length > 60 ? '...' : ''}`),
          '',
          `**User-invocable (${invocable.length}):** ${invocable.map(s => s.manifest.name).join(', ')}`,
        ].join('\n');
        pushAssistantMessage(output);
        break;
      }
      case 'skill': {
        const content = skillRegistry.formatSkillContent(args);
        pushAssistantMessage(content ? content.slice(0, 3000) : `Skill not found: ${args}`);
        break;
      }
      case 'clear': {
        setMessages([]);
        break;
      }
      case 'cost': {
        pushAssistantMessage(`**Cost Summary**\n${costSummary || 'No API calls yet.'}`);
        break;
      }
      case 'compact': {
        setMessages(prev => {
          const userMsgs = prev.filter(m => m.role === 'user').map(m => m.content);
          return [{
            id: crypto.randomUUID(),
            role: 'assistant',
            content: `Previous conversation (${userMsgs.length} messages) compacted.`,
            timestamp: Date.now(),
          }];
        });
        break;
      }
      case 'config': {
        if (!args) {
          pushAssistantMessage(`**Global Config:**\n${JSON.stringify(getGlobalConfig(), null, 2)}`);
        } else {
          const [key, value] = args.split(' ');
          if (value && key) {
            setConfigValue(key, value, true);
            pushAssistantMessage(`Set global config ${key} = ${value}`);
          } else if (key) {
            const val = getConfigValue(key, '(not set)') as string;
            pushAssistantMessage(`${key} = ${val}`);
          }
        }
        break;
      }
      case 'sessions': {
        const sessions = getSessions().slice(0, 10);
        pushAssistantMessage(`**Recent Sessions:**\n${sessions.map(s => `• ${s.name} (${new Date(s.createdAt).toLocaleString()})`).join('\n')}`);
        break;
      }
      case 'approve': {
        const pm = new PermissionManager(session);
        const allowed = pm.getAllowedTools();
        pushAssistantMessage(`**Approved Tools (${allowed.length}):**\n${allowed.map(a => `• ${a}`).join('\n') || 'None yet.'}`);
        break;
      }
      case 'mcp': {
        if (!args) {
          const servers = listMCPServers();
          pushAssistantMessage(`**MCP Servers:**\n${Object.entries(servers).map(([name, cfg]) => `• ${name} (${cfg.type})`).join('\n') || 'No MCP servers configured.'}`);
        } else if (args.startsWith('add ')) {
          const [name, ...rest] = args.slice(4).split(' ');
          const command = rest.join(' ');
          if (name && command) {
            addMcpServer(name, { type: 'stdio', command, args: [] });
            clearMCPCache();
            pushAssistantMessage(`Added MCP server: ${name}`);
          }
        } else if (args.startsWith('remove ')) {
          const name = args.slice(7);
          removeMcpServer(name);
          clearMCPCache();
          pushAssistantMessage(`Removed MCP server: ${name}`);
        }
        break;
      }
      case 'theme': {
        const theme = args === 'light' ? 'light' : 'dark';
        setTheme(theme);
        setConfigValue('theme', theme, true);
        pushAssistantMessage(`Theme set to ${theme}`);
        break;
      }
      case 'restart': {
        PersistentShell.restart();
        pushAssistantMessage('Shell restarted.');
        break;
      }
      case 'doctor': {
        const checks = [
          `API Key: ${apiKey ? '✓ Set' : '✗ Missing'}`,
          `Model: ${model}`,
          `Base URL: ${baseURL || '(default)'}`,
          `Skills loaded: ${skillRegistry.list().length}`,
          `Tools available: ${ALL_TOOLS.length}`,
          `Session: ${session.name}`,
          `Working dir: ${process.cwd()}`,
          `Shell cwd: ${PersistentShell.getInstance().pwd()}`,
          `Theme: ${getTheme().primary}`,
        ];
        pushAssistantMessage(`**Doctor Report**\n${checks.join('\n')}`);
        break;
      }
      case 'bug': {
        const lastError = messages.filter(m => m.isError).pop();
        pushAssistantMessage(`**Bug Report**\nSession: ${session.id}\nLast error: ${lastError?.content || 'None recorded'}\n\nTo report issues, include the session ID and a description of what went wrong.`);
        break;
      }
      case 'review': {
        pushAssistantMessage(`**Code Review**\nThis command is a placeholder. Use the Agent tool to perform code reviews by asking the agent to analyze specific files or PRs.`);
        break;
      }
      case 'help': {
        pushAssistantMessage(`**Commands:**
/skills - List available skills
/skill <name> - Show skill content
/clear - Clear chat history
/cost - Show cost summary
/compact - Compact conversation history
/config [key] [value] - Manage config
/sessions - List recent sessions
/approve - List approved tools
/mcp [add|remove] - Manage MCP servers
/theme [dark|light] - Switch theme
/restart - Restart persistent shell
/doctor - Run diagnostics
/bug - Report a bug
/review - Code review help
/help - Show this help
/exit - Exit`);
        break;
      }
      case 'exit':
      case 'quit':
      case 'q': {
        exit();
        break;
      }
      default: {
        pushAssistantMessage(`Unknown command: /${cmd}. Type /help for available commands.`);
      }
    }
  };

  const pushAssistantMessage = (content: string) => {
    setMessages(prev => [...prev, {
      id: crypto.randomUUID(),
      role: 'assistant',
      content,
      timestamp: Date.now(),
    }]);
  };

  useInput((input, key) => {
    if (key.ctrl && input === 'c') {
      exit();
    }
  });

  useEffect(() => {
    if (initialPrompt && !showOnboarding) {
      handleUserInput(initialPrompt);
    }
  }, [initialPrompt, showOnboarding]);

  if (showOnboarding) {
    return (
      <Box flexDirection="column" height="100%" padding={2} justifyContent="center">
        <Onboarding onDone={() => {
          setShowOnboarding(false);
          const cfg = getGlobalConfig();
          cfg.onboardingCompleted = true;
          saveGlobalConfig(cfg);
        }} />
      </Box>
    );
  }

  return (
    <Box flexDirection="column" height="100%" padding={1}>
      <Header session={session} model={model} skillsCount={skillRegistry.list().length} />

      <Box flexGrow={1} flexDirection="column" overflow="hidden">
        <Chat messages={messages} status={status} />
      </Box>

      {status && (
        <Box marginTop={1}>
          <Spinner text={status} />
        </Box>
      )}

      <CostBar summary={costSummary} />

      {pendingPermission ? (
        <PermissionPrompt
          toolCall={pendingPermission.toolCall}
          diff={pendingPermission.diff}
          onDecision={(decision) => {
            pendingPermission.resolve(
              decision !== 'deny',
              decision === 'always' ? 'always' : decision === 'session' ? 'session' : 'once'
            );
          }}
        />
      ) : (
        <InputBox onSubmit={handleUserInput} disabled={isProcessing} />
      )}
    </Box>
  );
}
