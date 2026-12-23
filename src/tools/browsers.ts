import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { LocalApiClient } from '../client.js';
import { defineTool } from '../tool-utils.js';

/** Browser launch is synchronous on the Local API side (up to ~400s incl. kernel download). */
const OPEN_TIMEOUT_MS = 420_000;

export function registerBrowserTools(server: McpServer, client: LocalApiClient): void {
  defineTool(
    server,
    'open_browser',
    {
      title: 'Open browser',
      description:
        'Launch the browser for a profile and wait until it is ready. Returns automation endpoints: ' +
        'ws.puppeteer (CDP WebSocket — connect Playwright/Puppeteer or a browser-automation MCP to drive pages), ' +
        'ws.selenium (host:port) and debug_port. ' +
        'Usually takes a few seconds; the first launch can take minutes while the browser kernel downloads.',
      inputSchema: {
        profile_uuid: z.string().describe('Profile UUID to open'),
        last_opened_tabs: z
          .union([z.literal(0), z.literal(1)])
          .optional()
          .describe(
            'Whether to restore previously opened tabs on launch: 1 = restore (default when omitted), ' +
              '0 = do not restore (opens about:blank unless a startup URL is configured and preserves saved historical tabs on close)',
          ),
      },
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    (args) => {
      const body: Record<string, unknown> = { id: args.profile_uuid };
      if (args.last_opened_tabs !== undefined) {
        body.last_opened_tabs = args.last_opened_tabs;
      }
      return client.request('POST', '/api/browsers/open', {
        body,
        timeoutMs: OPEN_TIMEOUT_MS,
      });
    },
  );

  defineTool(
    server,
    'close_browser',
    {
      title: 'Close browsers',
      description: 'Close one or more running browsers by profile UUID.',
      inputSchema: {
        profile_uuids: z.array(z.string()).min(1).describe('Profile UUIDs to close'),
      },
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    (args) => client.request('POST', '/api/browsers/close', { body: { ids: args.profile_uuids } }),
  );

  defineTool(
    server,
    'list_running_browsers',
    {
      title: 'List running browsers',
      description:
        'List currently running browsers with their automation endpoints (ws.puppeteer / ws.selenium / debug_port).',
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => client.request('GET', '/api/browsers/running'),
  );
}
