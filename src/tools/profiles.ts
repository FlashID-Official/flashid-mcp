import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { LocalApiClient } from '../client.js';
import { defineTool } from '../tool-utils.js';
import { page, pageSize, profileBaseShape, proxyInput, systemInput } from '../schemas.js';

export function registerProfileTools(server: McpServer, client: LocalApiClient): void {
  defineTool(
    server,
    'list_profiles',
    {
      title: 'List profiles',
      description:
        'List browser profiles (environments) with pagination and search. ' +
        'Note: running state is not part of this list — use list_running_browsers for that.',
      inputSchema: {
        page,
        page_size: pageSize,
        keyword: z.string().optional().describe('Search keyword (name / note)'),
        folder_uuid: z
          .string()
          .optional()
          .describe('Filter by folder UUID, or a built-in id: "all" | "starred"'),
        sort_by: z.enum(['profile_name', 'created_at', 'updated_at']).optional(),
        sort_order: z.enum(['asc', 'desc']).optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (args) =>
      client.request('GET', '/api/profiles', {
        query: {
          page: args.page,
          page_size: args.page_size,
          keyword: args.keyword,
          folder_uuid: args.folder_uuid,
          sort_by: args.sort_by,
          sort_order: args.sort_order,
        },
      }),
  );

  defineTool(
    server,
    'get_profile',
    {
      title: 'Get profile detail',
      description:
        'Get the full configuration of a profile, including its fingerprint (browser_config), proxy and folder. ' +
        'cookie_data is omitted unless include_cookie is true (cookies can be very large).',
      inputSchema: {
        profile_uuid: z.string().describe('Profile UUID'),
        include_cookie: z.boolean().optional().describe('Include cookie_data in the result (default false)'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      const detail = await client.request<Record<string, unknown>>(
        'GET',
        `/api/profiles/${encodeURIComponent(args.profile_uuid)}`,
      );
      if (!args.include_cookie) delete detail.cookie_data;
      return detail;
    },
  );

  defineTool(
    server,
    'create_profile',
    {
      title: 'Create profile',
      description:
        'Create a browser profile. Only `system` is required — everything else has sensible defaults and ' +
        'omitted fingerprint fields are auto-generated as a coherent random fingerprint. ' +
        'Bind a proxy via `proxy` (static = saved proxy from list_proxies; rotating = dynamic residential). ' +
        'For rotating residential, session_sticky_ttl accepts 30/60/90/120 and defaults to 30 when omitted. ' +
        'Fine-grained fingerprint control goes in `advanced`. Returns the new profile_uuid.',
      inputSchema: {
        system: systemInput,
        ...profileBaseShape,
      },
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    (args) => {
      const { advanced, ...explicit } = args;
      return client.request('POST', '/api/profiles', { body: { ...(advanced ?? {}), ...explicit } });
    },
  );

  defineTool(
    server,
    'update_profile',
    {
      title: 'Update profile',
      description:
        'Partial update of a profile — send only the fields to change; omitted fields keep their current value ' +
        '(fingerprint, proxy, name, everything). For just name / note / folder / proxy prefer quick_update_profile.',
      inputSchema: {
        profile_uuid: z.string().describe('Profile UUID'),
        system: systemInput.optional(),
        ...profileBaseShape,
      },
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    (args) => {
      const { profile_uuid, advanced, ...explicit } = args;
      return client.request('PUT', `/api/profiles/${encodeURIComponent(profile_uuid)}`, {
        body: { ...(advanced ?? {}), ...explicit },
      });
    },
  );

  defineTool(
    server,
    'quick_update_profile',
    {
      title: 'Quick update profile',
      description:
        'Lightweight partial update of non-fingerprint info: name, note, folder and/or proxy. ' +
        'Send only the fields to change; omit proxy.session_sticky_ttl to preserve its current duration. ' +
        'folder_uuid "0" moves the profile out of its folder (root).',
      inputSchema: {
        profile_uuid: z.string().describe('Profile UUID'),
        profile_name: z.string().optional(),
        note: z.string().optional(),
        folder_uuid: z.string().optional().describe('"0" = move to root (no folder)'),
        proxy: proxyInput.optional(),
      },
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    (args) => client.request('POST', '/api/profiles/quick-update', { body: args }),
  );

  defineTool(
    server,
    'delete_profile',
    {
      title: 'Delete profile',
      description: 'Move a profile to Trash. Recoverable with restore_from_trash.',
      inputSchema: {
        profile_uuid: z.string().describe('Profile UUID'),
      },
      annotations: { destructiveHint: true, openWorldHint: false },
    },
    (args) => client.request('DELETE', `/api/profiles/${encodeURIComponent(args.profile_uuid)}`),
  );

  defineTool(
    server,
    'star_profile',
    {
      title: 'Toggle star',
      description: 'Toggle the star (favorite) flag of a profile. Returns the new stars_status (1 = starred).',
      inputSchema: {
        profile_uuid: z.string().describe('Profile UUID'),
      },
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    (args) => client.request('POST', `/api/profiles/${encodeURIComponent(args.profile_uuid)}/star`),
  );

  defineTool(
    server,
    'get_fingerprint_options',
    {
      title: 'Get fingerprint options',
      description:
        'List the selectable values for a fingerprint field (for manual fingerprint configuration). ' +
        'For type=webgl both `system` and `gpu_vendor` are required.',
      inputSchema: {
        type: z.enum(['language', 'screen', 'timezone', 'fonts', 'webgl']),
        system: z
          .enum(['Windows', 'Mac OS X'])
          .optional()
          .describe('Optional for fonts; required for webgl'),
        gpu_vendor: z
          .string()
          .optional()
          .describe('Required for webgl. Windows: intel | amd | nvidia — Mac OS X: intel | apple'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (args) =>
      client.request('GET', `/api/profiles/fingerprint/options/${encodeURIComponent(args.type)}`, {
        query: { system: args.system, gpu_vendor: args.gpu_vendor },
      }),
  );

  defineTool(
    server,
    'generate_random_fingerprint',
    {
      title: 'Generate random fingerprint',
      description:
        'Generate a coherent set of random fingerprint values for an OS. Rarely needed — create_profile ' +
        'auto-generates omitted fingerprint fields already. Useful to preview values or fill `advanced` manually.',
      inputSchema: {
        system_os: z.enum(['Windows', 'Mac OS X']),
        system_version: z.string().describe('Full OS string, e.g. "Windows 11" or "Mac OS X 15"'),
        required_types: z
          .array(
            z.enum([
              'user_agent',
              'webgl_info',
              'cpu',
              'device_memory',
              'mac_address',
              'fonts',
              'device_name',
              'audio_context',
              'client_rects',
              'canvas_id',
              'webgl_id',
            ]),
          )
          .optional()
          .describe('Limit generation to these fields; omit for a full set'),
        gpu_adapterinfo_vendor: z.string().optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (args) => client.request('POST', '/api/profiles/fingerprint/random', { body: args }),
  );
}
