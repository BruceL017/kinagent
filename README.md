# kinagent

A production-grade CLI AI agent that helps with software engineering tasks. Compatible with OpenAI-compatible APIs and Anthropic chat API.

一款生产级 CLI AI Agent，帮助完成软件工程任务。兼容 OpenAI-compatible 与 Anthropic chat API。

---

## Features | 功能特性

- **Universal Model Support | 通用模型支持**: Works with OpenAI, Anthropic, DeepSeek, Qwen, GLM, Ollama, vLLM, or any OpenAI-compatible API. 支持 OpenAI、Anthropic、DeepSeek、通义千问、智谱、Ollama、vLLM 等任意兼容 API。
- **14 Built-in Tools | 14 个内置工具**: Bash (stateful), FileRead/Write/Edit, Glob, Grep (ripgrep), LS, Think, Notebook, Memory, Agent, Architect. Bash（有状态）、文件读写编辑、Glob、Grep（ripgrep）、LS、Think、Notebook、Memory、Agent、Architect。
- **MCP Integration | MCP 集成**: Connect to Model Context Protocol servers for extended capabilities. 连接 MCP 服务器扩展能力。
- **Persistent Shell | 持久化 Shell**: Maintains cwd and env vars across command executions. 跨命令保持当前目录和环境变量。
- **Smart Permissions | 智能权限**: Command injection detection, diff preview before file edits, 3-tier authorization. 命令注入检测、文件编辑前 Diff 预览、三级授权。
- **Context Management | 上下文管理**: Automatic token estimation and context compaction for long sessions. 自动 Token 估算和长会话上下文压缩。
- **Resilient API | 高可靠 API**: Exponential backoff retry (3x), 60s timeout, automatic error classification. 指数退避重试（3 次）、60 秒超时、自动错误分类。
- **Skills System | Skills 系统**: Auto-loads skills from `~/.claude/skills/` and `~/.kinagent/skills/`. 自动加载 Skills。
- **Session Persistence | 会话持久化**: SQLite-based message and permission storage. SQLite 存储消息和权限。
- **Structured Logging | 结构化日志**: File-based logs with rotation, `DEBUG=1` for verbose output. 文件日志轮转，`DEBUG=1` 开启详细日志。
- **30 Unit Tests | 30 个单元测试**: Core logic fully tested. 核心逻辑全覆盖测试。

---

## Requirements | 系统要求

- [Bun](https://bun.sh) 1.3+
- (Optional | 可选) [ripgrep](https://github.com/BurntSushi/ripgrep) — for fast file search | 快速文件搜索
- (Optional | 可选) [fd](https://github.com/sharkdp/fd) — for fast file globbing | 快速文件匹配
- An OpenAI-compatible API key | 一个 OpenAI-compatible 的 API Key

---

## Installation | 安装

```bash
git clone https://github.com/BruceL017/kinagent.git
cd kinagent
bun install
```

---

## Configuration | 配置

### Quick Start (Environment Variables) | 快速启动（环境变量）

```bash
# Default provider: OpenAI-compatible
export LLM_MODEL="gpt-4o"
export LLM_API_KEY="sk-..."
# export LLM_BASE_URL="https://..."  # Optional | 可选：自定义 API 端点
bun run start
```

```bash
# Anthropic native chat API
export LLM_PROVIDER="anthropic-chat"
export LLM_MODEL="claude-3-5-sonnet-latest"
export ANTHROPIC_API_KEY="sk-ant-..."
# export ANTHROPIC_BASE_URL="https://api.anthropic.com" # Optional
bun run start
```

### Persistent Config | 持久化配置

```bash
# Save model preference | 保存模型偏好
mkdir -p ~/.kinagent
echo '{"model": "claude-3-5-sonnet-latest"}' > ~/.kinagent/config.json

# Or use the agent's built-in command after starting | 或在启动后用内置命令：
# /config model gpt-4o
# /config autoContextEnabled true   # Optional | 可选：开启自动上下文注入
```

### Supported Models | 支持的模型

OpenAI-compatible models work by default. You can also use Anthropic native chat API by setting `LLM_PROVIDER=anthropic-chat`.
默认支持任意 OpenAI-compatible 模型；设置 `LLM_PROVIDER=anthropic-chat` 可切换到 Anthropic 原生 chat API。

| Provider | 提供商 | Model | 模型 | Base URL (if needed) |
|----------|--------|-------|------|---------------------|
| OpenAI | | `gpt-4o` | | (default | 默认) |
| Anthropic | | `claude-3-5-sonnet-latest` | | `https://api.anthropic.com/v1` |
| DeepSeek | 深度求索 | `deepseek-chat` | | `https://api.deepseek.com/v1` |
| Aliyun | 阿里云 | `qwen-max` | 通义千问 | `https://dashscope.aliyuncs.com/compatible-mode/v1` |
| Zhipu | 智谱 | `glm-4` | | `https://open.bigmodel.cn/api/paas/v4` |
| Ollama | | `llama3.2` | | `http://localhost:11434/v1` |

---

## Usage | 使用方式

```bash
# Interactive mode | 交互模式
bun run start

# One-shot task | 单次任务
bun run start "Analyze the project structure"

# Run tests | 运行测试
bun test

# Watch mode | 监听模式
bun run dev
```

---

## Slash Commands | 斜杠命令

| Command | 命令 | Description | 说明 |
|---------|------|-------------|------|
| `/help` | | Show all commands | 显示所有命令 |
| `/clear` | | Clear chat history | 清空对话历史 |
| `/compact` | | Compact conversation context | 压缩对话上下文 |
| `/cost` | | Show cost summary | 显示费用摘要 |
| `/config [key] [value]` | | Manage configuration | 管理配置 |
| `/skills` | | List available skills | 列出可用 Skills |
| `/skill <name>` | | Show skill content | 显示 Skill 内容 |
| `/sessions` | | List recent sessions | 列出最近会话 |
| `/approve` | | List approved tools | 列出已授权工具 |
| `/mcp [add\|remove]` | | Manage MCP servers | 管理 MCP 服务器 |
| `/theme [dark\|light]` | | Switch theme | 切换主题 |
| `/restart` | | Restart persistent shell | 重启持久化 Shell |
| `/doctor` | | Run diagnostics | 运行诊断 |
| `/bug` | | Show bug report info | 显示 Bug 报告信息 |
| `/review` | | Code review help | 代码审查帮助 |
| `/exit` | | Exit | 退出 |

---

## Project Structure | 项目结构

```
kinagent/
├── src/
│   ├── index.tsx           # Entry point | 入口
│   ├── agent.ts            # Core recursive agent loop | 核心递归 Agent 循环
│   ├── llm/
│   │   ├── client.ts       # LLM client (streaming, retry, timeout) | LLM 客户端
│   │   ├── errors.ts       # Error classification | 错误分类
│   │   └── model-config.ts # Universal model configuration | 通用模型配置
│   ├── token-counter.ts    # Token estimation & context window | Token 估算
│   ├── context.ts          # Auto context gathering | 自动上下文收集
│   ├── permissions.ts      # Permission system | 权限系统
│   ├── config.ts           # Configuration with Zod validation | Zod 配置校验
│   ├── cost-tracker.ts     # Cost tracking | 成本追踪
│   ├── logger.ts           # Structured logging | 结构化日志
│   ├── db/store.ts         # SQLite persistence | SQLite 持久化
│   ├── shell/persistent.ts # Stateful bash shell | 有状态 Bash Shell
│   ├── mcp/client.ts       # MCP client integration | MCP 客户端
│   ├── skills/             # Skills loader & registry | Skills 加载与注册表
│   ├── tools/              # 14 built-in tools | 14 个内置工具
│   ├── components/         # Ink/React terminal UI | 终端 UI
│   └── __tests__/          # 30 unit tests | 30 个单元测试
├── package.json
├── tsconfig.json
└── README.md
```

---

## Environment Variables | 环境变量

| Variable | 变量 | Description | 说明 | Required | 必需 |
|----------|------|-------------|------|----------|------|
| `LLM_MODEL` | | Model name | 模型名称 | **Yes** | **是** |
| `LLM_PROVIDER` | | `openai-compatible` (default) or `anthropic-chat` | 提供商模式 | No | 否 |
| `LLM_API_KEY` | | API key for OpenAI-compatible mode | OpenAI-compatible 模式 API 密钥 | No* | 否* |
| `LLM_BASE_URL` | | Custom API endpoint | 自定义 API 端点 | No | 否 |
| `ANTHROPIC_API_KEY` | | API key for Anthropic chat mode | Anthropic chat 模式 API 密钥 | No* | 否* |
| `ANTHROPIC_BASE_URL` | | Anthropic API root URL | Anthropic API 根地址 | No | 否 |
| `LLM_MAX_TOKENS` | | Max completion tokens | 最大输出 Token | No | 否 |
| `LLM_COST_INPUT` | | Custom input cost per 1M tokens | 自定义输入费率（每 1M） | No | 否 |
| `LLM_COST_OUTPUT` | | Custom output cost per 1M tokens | 自定义输出费率（每 1M） | No | 否 |
| `KINAGENT_DB` | | Custom SQLite DB path | 自定义 SQLite 路径 | No | 否 |
| `DEBUG` / `SKILLS_AGENT_DEBUG` | | Enable debug logging | 开启调试日志 | No | 否 |

\* `LLM_PROVIDER=openai-compatible` 时需要 `LLM_API_KEY`（或 `OPENAI_API_KEY`）；`LLM_PROVIDER=anthropic-chat` 时需要 `ANTHROPIC_API_KEY`（也兼容 `LLM_API_KEY`）。

> Note | 说明: Automatic repository context injection (git status/README/env) is disabled by default for safety.  
> 出于安全考虑，默认不自动注入仓库上下文（git/README/环境信息）。可通过 `/config autoContextEnabled true` 显式开启。

---

## License | 许可证

MIT
