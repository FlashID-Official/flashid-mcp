import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { LocalApiClient } from '../client.js';
import { defineTool } from '../tool-utils.js';
import { page, pageSize } from '../schemas.js';

export function registerFolderTools(server: McpServer, client: LocalApiClient): void {
  defineTool(
    server,
    'list_folders',
    {
      title: 'List folders',
      description: 'List profile folders.',
      inputSchema: {
        page,
        page_size: pageSize,
        keyword: z.string().optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (args) =>
      client.request('GET', '/api/folders', {
        query: { page: args.page, page_size: args.page_size, keyword: args.keyword },
      }),
  );

  defineTool(
    server,
    'create_folder',
    {
      title: 'Create folder',
      description: 'Create a profile folder.',
      inputSchema: {
        name: z.string().describe('Folder name'),
      },
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    (args) => client.request('POST', '/api/folders', { body: { name: args.name } }),
  );

  defineTool(
    server,
    'update_folder',
    {
      title: 'Rename folder',
      description: 'Rename a folder.',
      inputSchema: {
        folder_uuid: z.string().describe('Folder UUID'),
        name: z.string().describe('New folder name'),
      },
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    (args) =>
      client.request('PUT', `/api/folders/${encodeURIComponent(args.folder_uuid)}`, {
        body: { name: args.name },
      }),
  );

  defineTool(
    server,
    'delete_folder',
    {
      title: 'Delete folder',
      description: 'Delete a folder.',
      inputSchema: {
        folder_uuid: z.string().describe('Folder UUID'),
      },
      annotations: { destructiveHint: true, openWorldHint: false },
    },
    (args) => client.request('DELETE', `/api/folders/${encodeURIComponent(args.folder_uuid)}`),
  );
}
