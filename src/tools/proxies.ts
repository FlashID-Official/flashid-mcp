import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { LocalApiClient } from '../client.js';
import { defineTool, ToolError } from '../tool-utils.js';
import { page, pageSize, portValue, proxyTypeEnum } from '../schemas.js';

const proxyAddItem = z.object({
  proxy_type: proxyTypeEnum,
  proxy_host: z.string().describe('Proxy host or IP'),
  proxy_port: portValue,
  proxy_user: z.string().optional().describe('Only for authenticated proxies'),
  proxy_pass: z.string().optional().describe('Only for authenticated proxies'),
  refresh_url: z.string().optional().describe('IP rotation / refresh URL'),
  ipchecker: z.enum(['ip2location', 'ipapi']).optional(),
  remark: z.string().optional().describe('Note or label'),
});

export function registerProxyTools(server: McpServer, client: LocalApiClient): void {
  defineTool(
    server,
    'list_proxies',
    {
      title: 'List proxies',
      description:
        'List saved proxies. Use the returned proxy_uuid to bind a proxy to a profile ' +
        '(create_profile / quick_update_profile with proxy.mode=static).',
      inputSchema: {
        page,
        page_size: pageSize,
        keyword: z.string().optional(),
        tab: z.enum(['all', 'official', 'personal']).optional().describe('Filter by source (default all)'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (args) =>
      client.request('GET', '/api/proxies', {
        query: { page: args.page, page_size: args.page_size, keyword: args.keyword, tab: args.tab },
      }),
  );

  defineTool(
    server,
    'add_proxies',
    {
      title: 'Add proxies',
      description:
        'Save one or more proxies (max 500 per call). Only proxy_type / proxy_host / proxy_port are required. ' +
        'Duplicates already in the account are detected and skipped.',
      inputSchema: {
        proxies: z.array(proxyAddItem).min(1).max(500),
      },
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    (args) =>
      client.request('POST', '/api/proxies', {
        body: {
          proxies: (args.proxies as Array<Record<string, unknown>>).map((p) => ({
            ...p,
            proxy_port: String(p.proxy_port),
          })),
        },
      }),
  );

  defineTool(
    server,
    'update_proxy',
    {
      title: 'Update proxy',
      description: 'Partial update of a saved proxy — send only the fields to change.',
      inputSchema: {
        proxy_uuid: z.string().describe('Proxy uuid (from list_proxies)'),
        proxy_type: proxyTypeEnum.optional(),
        proxy_host: z.string().optional(),
        proxy_port: portValue.optional(),
        proxy_user: z.string().optional(),
        proxy_pass: z.string().optional(),
        refresh_url: z.string().optional(),
        ipchecker: z.enum(['ip2location', 'ipapi']).optional(),
        remark: z.string().optional(),
      },
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    (args) => {
      const { proxy_uuid, ...fields } = args;
      if (fields.proxy_port !== undefined) fields.proxy_port = String(fields.proxy_port);
      return client.request('PUT', `/api/proxies/${encodeURIComponent(proxy_uuid)}`, { body: fields });
    },
  );

  defineTool(
    server,
    'delete_proxy',
    {
      title: 'Delete proxy',
      description: 'Delete a saved proxy. This cannot be undone.',
      inputSchema: {
        proxy_uuid: z.string().describe('Proxy uuid (from list_proxies)'),
      },
      annotations: { destructiveHint: true, openWorldHint: false },
    },
    (args) => client.request('DELETE', `/api/proxies/${encodeURIComponent(args.proxy_uuid)}`),
  );

  defineTool(
    server,
    'check_proxy',
    {
      title: 'Check proxy',
      description:
        'Test connectivity of a proxy (saved or not) and return its detected exit IP and geo info. ' +
        'May take up to a minute for slow proxies.',
      inputSchema: {
        type: proxyTypeEnum,
        host: z.string(),
        port: portValue,
        username: z.string().optional(),
        password: z.string().optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    (args) =>
      client.request(
        'POST',
        '/api/proxies/check',
        {
          body: {
            proxy: {
              type: args.type,
              host: args.host,
              port: String(args.port),
              username: args.username,
              password: args.password,
            },
          },
          timeoutMs: 60_000,
        },
      ),
  );

  defineTool(
    server,
    'list_proxy_regions',
    {
      title: 'List rotating-proxy regions',
      description:
        'Regions for rotating (dynamic residential) proxies. Without arguments returns countries (name + code); ' +
        'pass `country` to get its states/cities. In create_profile / quick_update_profile use the country `code` ' +
        'as proxy.region and the state/city `value` as proxy.state / proxy.city.',
      inputSchema: {
        country: z
          .string()
          .optional()
          .describe('Country code or name; when set, returns its state/city subtree'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      interface RegionNode {
        name?: string;
        country_code?: string;
        proxy_val?: string;
        children?: RegionNode[];
      }
      const data = await client.request<{ list?: RegionNode[] }>('GET', '/api/proxies/regions');
      const tree = Array.isArray(data?.list) ? data.list : [];
      if (!args.country) {
        return tree.map((c) => ({ name: c.name, code: c.country_code }));
      }
      const wanted = String(args.country).toLowerCase();
      const hit = tree.find(
        (c) => c.country_code?.toLowerCase() === wanted || c.name?.toLowerCase() === wanted,
      );
      if (!hit) {
        throw new ToolError(
          `Country not found: ${args.country}. Call list_proxy_regions without arguments to see valid country codes.`,
        );
      }
      return {
        name: hit.name,
        code: hit.country_code,
        states: (hit.children ?? []).map((s) => ({
          name: s.name,
          value: s.proxy_val,
          cities: (s.children ?? []).map((c) => ({ name: c.name, value: c.proxy_val })),
        })),
      };
    },
  );
}
