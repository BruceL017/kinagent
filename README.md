# kinagent

A production-grade CLI AI agent that helps with software engineering tasks. Compatible with any OpenAI-compatible LLM API.

## Features

- **Universal Model Support**: Works with OpenAI, Anthropic, DeepSeek, Qwen, GLM, Ollama, vLLM, or any OpenAI-compatible API
- **14 Built-in Tools**: Bash (stateful), FileRead/Write/Edit, Glob, Grep (ripgrep), LS, Think, Notebook, Memory, Agent, Architect
- **MCP Integration**: Connect to Model Context Protocol servers for extended capabilities
- **Persistent Shell**: Maintains cwd and env vars across command executions
- **Smart Permissions**: Command injection detection, diff preview before file edits, 3-tier authorization
- **Context Management**: Automatic token estimation and context compaction for long sessions
- **Resilient API**: Exponential backoff retry (3x), 60s timeout, automatic error classification
- **Skills System**: Auto-loads skills from `~/.claude/skills/` and `~/.kinagent/skills/`
- **Session Persistence**: SQLite-based message and permission storage
- **Structured Logging**: File-based logs with rotation, `DEBUG=1` for verbose output
- **30 Unit Tests**: Core logic fully tested

## Requirements

- [Bun](https://bun.sh) 1.3+
- (Optional) [ripgrep](https://github.com/BurntSushi/ripgrep) — for fast file search
- (Optional) [fd](https://github.com/sharkdp/fd) — for fast file globbing
- An OpenAI-compatible API key

## Installation

```bash
git clone https://github.com/BruceL017/kinagent.git
cd kinagent
bun install
```

## Configuration

### Quick Start (Environment Variables)

```bash
export LLM_MODEL="gpt-4o"
export LLM_API_KEY="sk-..."
# export LLM_BASE_URL="https://..."  # Optional: for custom API endpoints
bun run start
```

### Persistent Config

```bash
# Save model preference
mkdir -p ~/.kinagent
echo '{"model": "claude-3-5-sonnet-latest"}' > ~/.kinagent/config.json

# Or use the agent's built-in command after starting:
# /config model gpt-4o
```

### Supported Models

Any OpenAI-compatible model works. Examples:

| Provider | Model | Base URL (if needed) |
|----------|-------|---------------------|
| OpenAI | `gpt-4o` | (default) |
| Anthropic | `claude-3-5-sonnet-latest` | `https://api.anthropic.com/v1` |
| DeepSeek | `deepseek-chat` | `https://api.deepseek.com/v1` |
| Aliyun | `qwen-max` | `https://dashscope.aliyuncs.com/compatible-mode/v1` |
| Zhipu | `glm-4` | `https://open.bigmodel.cn/api/paas/v4` |
| Ollama | `llama3.2` | `http://localhost:11434/v1` |

## Usage

```bash
# Interactive mode
bun run start

# One-shot task
bun run start "Analyze the project structure"

# Run tests
bun test

# Watch mode
bun run dev
```

## Slash Commands

| Command | Description |
|---------|-------------|
| `/help` | Show all commands |
| `/clear` | Clear chat history |
| `/compact` | Compact conversation context |
| `/cost` | Show cost summary |
| `/config [key] [value]` | Manage configuration |
| `/skills` | List available skills |
| `/skill <name>` | Show skill content |
| `/sessions` | List recent sessions |
| `/approve` | List approved tools |
| `/mcp [add\|remove]` | Manage MCP servers |
| `/theme [dark\|light]` | Switch theme |
| `/restart` | Restart persistent shell |
| `/doctor` | Run diagnostics |
| `/bug` | Show bug report info |
| `/review` | Code review help |
| `/exit` | Exit |

## Project Structure

```
kinagent/
├── src/
│   ├── index.tsx           # Entry point
│   ├── agent.ts            # Core recursive agent loop
│   ├── llm/
│   │   ├── client.ts       # LLM client (streaming, retry, timeout)
│   │   ├── errors.ts       # Error classification
│   │   └── model-config.ts # Universal model configuration
│   ├── token-counter.ts    # Token estimation & context window
│   ├── context.ts          # Auto context gathering (git, files, readme)
│   ├── permissions.ts      # Permission system with injection detection
│   ├── config.ts           # Configuration with Zod validation
│   ├── cost-tracker.ts     # Cost tracking
│   ├── logger.ts           # Structured logging
│   ├── db/store.ts         # SQLite persistence
│   ├── shell/persistent.ts # Stateful bash shell
│   ├── mcp/client.ts       # MCP client integration
│   ├── skills/             # Skills loader & registry
│   ├── tools/              # 14 built-in tools
│   ├── components/         # Ink/React terminal UI
│   └── __tests__/          # 30 unit tests
├── package.json
├── tsconfig.json
└── README.md
```

## Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `LLM_MODEL` | Model name (e.g. `gpt-4o`) | **Yes** |
| `LLM_API_KEY` | API key | **Yes** |
| `LLM_BASE_URL` | Custom API endpoint | No |
| `LLM_MAX_TOKENS` | Max completion tokens | No |
| `LLM_COST_INPUT` | Custom input cost per 1M tokens | No |
| `LLM_COST_OUTPUT` | Custom output cost per 1M tokens | No |
| `KINAGENT_DB` | Custom SQLite DB path | No |
| `DEBUG` / `SKILLS_AGENT_DEBUG` | Enable debug logging | No |

## License

MIT
