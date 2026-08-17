import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { LocalApiClient } from '../client.js';
import { defineTool } from '../tool-utils.js';
import { page, pageSize } from '../schemas.js';

const tagName = z.string().trim().min(1).max(100).describe('Tag name (1-100 characters)');
const colorType = z.number().int().min(1).max(6).describe('Tag color preset (1-6)');

export function registerTagTools(server: McpServer, client: LocalApiClient): void {
  defineTool(
    server,
    'list_tags',
    {
      title: 'List tags',
      description: 'List workspace tags with pagination and optional name search.',
      inputSchema: {
        page,
        page_size: pageSize,
        keyword: z.string().optional().describe('Search by tag name'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (args) =>
      client.request('GET', '/api/tags', {
        query: { page: args.page, page_size: args.page_size, keyword: args.keyword },
      }),
  );

  defineTool(
    server,
    'create_tag',
    {
      title: 'Create tag',
      description: 'Create a workspace tag that can be attached to browser profiles.',
      inputSchema: { name: tagName, color_type: colorType },
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    (args) => client.request('POST', '/api/tags', { body: args }),
  );

  defineTool(
    server,
    'update_tag',
    {
      title: 'Update tag',
      description: 'Update the name and color of an existing workspace tag.',
      inputSchema: {
        tag_uuid: z.string().describe('Tag UUID'),
        name: tagName,
        color_type: colorType,
      },
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    (args) => {
      const { tag_uuid, ...body } = args;
      return client.request('PUT', `/api/tags/${encodeURIComponent(tag_uuid)}`, { body });
    },
  );

  defineTool(
    server,
    'delete_tag',
    {
      title: 'Delete tag',
      description: 'Delete a workspace tag. This cannot be undone.',
      inputSchema: { tag_uuid: z.string().describe('Tag UUID') },
      annotations: { destructiveHint: true, openWorldHint: false },
    },
    (args) => client.request('DELETE', `/api/tags/${encodeURIComponent(args.tag_uuid)}`),
  );

  defineTool(
    server,
    'attach_profile_tag',
    {
      title: 'Attach tag to profile',
      description: 'Attach an existing workspace tag to a browser profile.',
      inputSchema: {
        profile_uuid: z.string().describe('Profile UUID'),
        tag_uuid: z.string().describe('Tag UUID'),
      },
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    (args) =>
      client.request(
        'PUT',
        `/api/profiles/${encodeURIComponent(args.profile_uuid)}/tags/${encodeURIComponent(args.tag_uuid)}`,
        { body: {} },
      ),
  );

  defineTool(
    server,
    'detach_profile_tag',
    {
      title: 'Detach tag from profile',
      description: 'Remove a workspace tag association from a browser profile.',
      inputSchema: {
        profile_uuid: z.string().describe('Profile UUID'),
        tag_uuid: z.string().describe('Tag UUID'),
      },
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    (args) =>
      client.request(
        'DELETE',
        `/api/profiles/${encodeURIComponent(args.profile_uuid)}/tags/${encodeURIComponent(args.tag_uuid)}`,
      ),
  );
}
