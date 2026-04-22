/** MCP (Model Context Protocol) client integration */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import {
  CallToolResultSchema,
  ListToolsResultSchema,
  type ListToolsResult,
} from '@modelcontextprotocol/sdk/types.js';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { getGlobalConfig, saveGlobalConfig, getProjectConfig, saveProjectConfig } from '../config.ts';
import { logger } from '../logger.ts';

export interface McpServerConfig {
  type: 'stdio' | 'sse';
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
}

interface ConnectedClient {
  client: Client;
  name: string;
}

type WrappedClient = { type: 'connected'; client: Client; name: string } | { type: 'failed'; name: string; error: string };

function getMcprcConfig(): Record<string, McpServerConfig> | null {
  const mcprcPath = join(process.cwd(), '.mcprc');
  if (!existsSync(mcprcPath)) return null;
  try {
    return JSON.parse(readFileSync(mcprcPath, 'utf-8'));
  } catch {
    return null;
  }
}

export function listMCPServers(): Record<string, McpServerConfig> {
  const global = getGlobalConfig().mcpServers as Record<string, McpServerConfig> | undefined;
  const mcprc = getMcprcConfig();
  const project = getProjectConfig().mcpServers as Record<string, McpServerConfig> | undefined;
  return { ...global, ...mcprc, ...project };
}

export function addMcpServer(name: string, config: McpServerConfig, scope: 'global' | 'project' = 'project'): void {
  if (scope === 'global') {
    const cfg = getGlobalConfig();
    if (!cfg.mcpServers) cfg.mcpServers = {};
    (cfg.mcpServers as Record<string, McpServerConfig>)[name] = config;
    saveGlobalConfig(cfg);
  } else {
    const cfg = getProjectConfig();
    if (!cfg.mcpServers) cfg.mcpServers = {};
    (cfg.mcpServers as Record<string, McpServerConfig>)[name] = config;
    saveProjectConfig(cfg);
  }
}

export function removeMcpServer(name: string, scope: 'global' | 'project' = 'project'): void {
  if (scope === 'global') {
    const cfg = getGlobalConfig();
    if (cfg.mcpServers) {
      delete (cfg.mcpServers as Record<string, McpServerConfig>)[name];
      saveGlobalConfig(cfg);
    }
  } else {
    const cfg = getProjectConfig();
    if (cfg.mcpServers) {
      delete (cfg.mcpServers as Record<string, McpServerConfig>)[name];
      saveProjectConfig(cfg);
    }
  }
}

async function connectToServer(name: string, serverRef: McpServerConfig): Promise<Client> {
  logger.debug('Connecting to MCP server', { name, type: serverRef.type });
  const transport = serverRef.type === 'sse'
    ? new SSEClientTransport(new URL(serverRef.url!))
    : new StdioClientTransport({
        command: serverRef.command!,
        args: serverRef.args,
        env: { ...process.env, ...serverRef.env } as Record<string, string>,
        stderr: 'pipe',
      });

  const client = new Client({ name: 'kinagent', version: '1.0.0' }, { capabilities: {} });

  const timeout = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error(`MCP server "${name}" connection timed out`)), 5000);
  });

  await Promise.race([client.connect(transport), timeout]);
  logger.info('MCP server connected', { name, type: serverRef.type });
  return client;
}

let cachedClients: WrappedClient[] | null = null;

export async function getMCPClients(): Promise<WrappedClient[]> {
  if (cachedClients) return cachedClients;
  const servers = listMCPServers();
  logger.debug('Discovering MCP servers', { count: Object.keys(servers).length });
  const results = await Promise.all(
    Object.entries(servers).map(async ([name, config]) => {
      try {
        const client = await connectToServer(name, config);
        return { type: 'connected' as const, client, name };
      } catch (error: any) {
        logger.warn('MCP server connection failed', { name, error: error.message });
        return { type: 'failed' as const, name, error: error.message };
      }
    })
  );
  cachedClients = results;
  return results;
}

export async function getMCPTools(): Promise<Array<{ client: ConnectedClient; tool: ListToolsResult['tools'][number] }>> {
  logger.debug('Listing MCP tools');
  const clients = await getMCPClients();
  const connected = clients.filter((c): c is WrappedClient & { type: 'connected' } => c.type === 'connected');

  const results = await Promise.all(
    connected.map(async ({ client, name }) => {
      try {
        const capabilities = await client.getServerCapabilities();
        if (!capabilities?.tools) return [];
        const result = await client.request({ method: 'tools/list' }, ListToolsResultSchema);
        return result.tools.map(t => ({ client: { client, name }, tool: t }));
      } catch {
        return [];
      }
    })
  );

  return results.flat();
}

export async function callMCPTool(clientName: string, toolName: string, args: Record<string, unknown>): Promise<string> {
  const clients = await getMCPClients();
  const connected = clients.find((c): c is WrappedClient & { type: 'connected' } => c.type === 'connected' && c.name === clientName);
  if (!connected) throw new Error(`MCP server ${clientName} not connected`);

  const result = await connected.client.callTool({ name: toolName, arguments: args }, CallToolResultSchema);

  if ('isError' in result && result.isError) {
    throw new Error(`MCP tool error: ${result.error}`);
  }

  if ('content' in result && Array.isArray(result.content)) {
    return result.content.map((item: any) => item.text || String(item)).join('\n');
  }

  if ('toolResult' in result) {
    return String(result.toolResult);
  }

  return JSON.stringify(result);
}

export function clearMCPCache(): void {
  cachedClients = null;
}
