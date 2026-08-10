#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadConfig } from './config.js';
import { LocalApiClient } from './client.js';
import { createServer } from './server.js';

async function main(): Promise<void> {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    console.error(`[flashid-mcp] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  if (!config.apiKey) {
    // stderr only — stdout carries the MCP protocol.
    console.error(
      '[flashid-mcp] Warning: FLASHID_API_KEY is not set. Most tools will fail until you configure it.',
    );
  }

  const client = new LocalApiClient(config);
  const server = createServer(client);
  await server.connect(new StdioServerTransport());
  console.error(`[flashid-mcp] ready — FlashID Local API at ${config.baseUrl}`);
}

main().catch((err) => {
  console.error('[flashid-mcp] fatal:', err);
  process.exit(1);
});
