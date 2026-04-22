/** MCP Tool - dynamically created for each MCP server tool */
import type { ToolDefinition, ToolContext } from './types.ts';
import type { ToolResult } from '../types.ts';
import { callMCPTool, getMCPTools } from '../mcp/client.ts';

export async function createMCPTools(): Promise<ToolDefinition[]> {
  try {
    const tools = await getMCPTools();
    return tools.map(({ client, tool }) => ({
      name: `mcp_${client.name}_${tool.name}`,
      description: tool.description || `MCP tool ${tool.name} from ${client.name}`,
      isReadOnly: false,
      inputSchema: tool.inputSchema as Record<string, unknown>,
      async call(input: Record<string, unknown>, _ctx: ToolContext): Promise<ToolResult> {
        try {
          const result = await callMCPTool(client.name, tool.name, input);
          return { toolCallId: '', name: tool.name, content: result, isError: false };
        } catch (e: any) {
          return { toolCallId: '', name: tool.name, content: `Error: ${e.message}`, isError: true };
        }
      },
    }));
  } catch {
    return [];
  }
}
