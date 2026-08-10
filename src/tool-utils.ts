import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ZodRawShape } from 'zod';
import { formatToolError } from './client.js';

/** Input problem detected before hitting the Local API; message is shown to the agent as-is. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolError';
  }
}

export interface ToolDefinition {
  title: string;
  description: string;
  inputSchema: ZodRawShape;
  annotations: {
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
  };
}

/**
 * Register a tool whose handler returns plain data. The result is serialized
 * as compact JSON; thrown errors become isError results with stable text.
 */
export function defineTool(
  server: McpServer,
  name: string,
  definition: ToolDefinition,
  handler: (args: Record<string, any>) => Promise<unknown>,
): void {
  server.registerTool(name, definition, async (args: Record<string, any>) => {
    try {
      const data = await handler(args ?? {});
      return { content: [{ type: 'text' as const, text: JSON.stringify(data ?? {}) }] };
    } catch (err) {
      const text = err instanceof ToolError ? err.message : formatToolError(err);
      return { isError: true, content: [{ type: 'text' as const, text }] };
    }
  });
}
