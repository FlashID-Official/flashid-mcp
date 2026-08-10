import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { LocalApiClient } from '../client.js';
import { defineTool, ToolError } from '../tool-utils.js';
import { page, pageSize } from '../schemas.js';

const targetShape = {
  profile_uuids: z.array(z.string()).min(1).optional().describe('Specific profile UUIDs'),
  all: z.boolean().optional().describe('true = apply to every profile in trash'),
};

function resolveTarget(args: Record<string, any>): { all: boolean; ids: string[] } {
  const all = args.all === true;
  const ids = (args.profile_uuids as string[] | undefined) ?? [];
  if (!all && ids.length === 0) {
    throw new ToolError('Provide profile_uuids, or set all=true to target every profile in trash.');
  }
  if (all && ids.length > 0) {
    throw new ToolError('Use either profile_uuids or all=true, not both.');
  }
  return { all, ids };
}

export function registerTrashTools(server: McpServer, client: LocalApiClient): void {
  defineTool(
    server,
    'list_trash',
    {
      title: 'List trash',
      description: 'List profiles currently in the trash (recycle bin).',
      inputSchema: {
        page,
        page_size: pageSize,
        keyword: z.string().optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (args) =>
      client.request('GET', '/api/trash', {
        query: { page: args.page, page_size: args.page_size, keyword: args.keyword },
      }),
  );

  defineTool(
    server,
    'restore_from_trash',
    {
      title: 'Restore from trash',
      description: 'Restore profiles from trash — specific ones via profile_uuids, or everything via all=true.',
      inputSchema: { ...targetShape },
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    (args) => {
      const target = resolveTarget(args);
      return target.all
        ? client.request('POST', '/api/trash/restore-all')
        : client.request('POST', '/api/trash/restore', { body: { profile_ids: target.ids } });
    },
  );

  defineTool(
    server,
    'permanently_delete',
    {
      title: 'Permanently delete',
      description:
        'PERMANENTLY delete profiles from trash — specific ones via profile_uuids, or empty the whole trash ' +
        'via all=true. This cannot be undone. Only affects profiles already in trash.',
      inputSchema: { ...targetShape },
      annotations: { destructiveHint: true, openWorldHint: false },
    },
    (args) => {
      const target = resolveTarget(args);
      return target.all
        ? client.request('DELETE', '/api/trash/all')
        : client.request('DELETE', '/api/trash', { body: { profile_ids: target.ids } });
    },
  );
}
