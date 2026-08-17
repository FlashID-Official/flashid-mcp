import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { LocalApiClient, formatToolError } from '../client.js';
import { defineTool } from '../tool-utils.js';

export function registerSystemTools(server: McpServer, client: LocalApiClient): void {
  defineTool(
    server,
    'check_connection',
    {
      title: 'Check FlashID connection',
      description:
        'Verify that the FlashID desktop client is reachable and that the Local API and API key are set up. ' +
        'Call this first when any other tool fails, to diagnose the setup.',
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const result: Record<string, unknown> = {
        base_url: client.baseUrl,
        api_key_configured: client.hasApiKey,
      };
      // Throws ConnectionError (with setup guidance) when the client is not reachable.
      await client.request('GET', '/api/system/health');
      result.reachable = true;

      // Health only proves that the desktop client is reachable. Validate the
      // configured key through a minimal authenticated request so an invalid or
      // expired key cannot be reported as a successful connection.
      await client.request('GET', '/api/system/auth-check');
      result.api_key_valid = true;

      try {
        const info = await client.request<Record<string, unknown>>('GET', '/api/system/info');
        Object.assign(result, info);
      } catch (err) {
        result.info_error = formatToolError(err);
      }
      return result;
    },
  );
}
