import { createRequire } from 'node:module';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { LocalApiClient } from './client.js';
import { registerSystemTools } from './tools/system.js';
import { registerProfileTools } from './tools/profiles.js';
import { registerBrowserTools } from './tools/browsers.js';
import { registerProxyTools } from './tools/proxies.js';
import { registerFolderTools } from './tools/folders.js';
import { registerTagTools } from './tools/tags.js';
import { registerTrashTools } from './tools/trash.js';

const pkg = createRequire(import.meta.url)('../package.json') as { version: string };

const INSTRUCTIONS =
  'FlashID is an anti-detect browser; these tools drive the FlashID desktop client running on this machine. ' +
  'Typical flow: create_profile (only `system` is required) → open_browser → connect browser-automation tooling ' +
  '(Playwright / Puppeteer / a browser MCP) to the returned ws.puppeteer CDP endpoint to drive pages → ' +
  'close_browser when done. Requires the FlashID app running with Local API enabled; ' +
  'if tools fail, run check_connection to diagnose.';

export function createServer(client: LocalApiClient): McpServer {
  const server = new McpServer(
    { name: 'flashid', version: pkg.version },
    { instructions: INSTRUCTIONS },
  );

  registerSystemTools(server, client);
  registerProfileTools(server, client);
  registerTagTools(server, client);
  registerBrowserTools(server, client);
  registerProxyTools(server, client);
  registerFolderTools(server, client);
  registerTrashTools(server, client);

  return server;
}
