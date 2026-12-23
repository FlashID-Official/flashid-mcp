import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { LocalApiClient } from '../src/client.js';
import { createServer } from '../src/server.js';
import { LocalApiStub } from './helpers.js';

const EXPECTED_TOOLS = [
  'check_connection',
  'list_profiles',
  'get_profile',
  'create_profile',
  'update_profile',
  'quick_update_profile',
  'delete_profile',
  'star_profile',
  'get_fingerprint_options',
  'generate_random_fingerprint',
  'list_tags',
  'create_tag',
  'update_tag',
  'delete_tag',
  'attach_profile_tag',
  'detach_profile_tag',
  'open_browser',
  'close_browser',
  'list_running_browsers',
  'list_proxies',
  'add_proxies',
  'update_proxy',
  'delete_proxy',
  'check_proxy',
  'list_proxy_regions',
  'list_folders',
  'create_folder',
  'update_folder',
  'delete_folder',
  'list_trash',
  'restore_from_trash',
  'permanently_delete',
];

describe('flashid-mcp tools', () => {
  const stub = new LocalApiStub();
  let mcp: Client;

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const res = (await mcp.callTool({ name, arguments: args })) as {
      isError?: boolean;
      content: Array<{ type: string; text: string }>;
    };
    return { ...res, text: res.content[0]?.text ?? '' };
  };

  beforeAll(async () => {
    const baseUrl = await stub.start();
    const server = createServer(new LocalApiClient({ apiKey: 'test-key', baseUrl }));
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    mcp = new Client({ name: 'test-client', version: '0.0.0' });
    await Promise.all([server.connect(serverTransport), mcp.connect(clientTransport)]);
  });

  afterAll(async () => {
    await mcp.close();
    await stub.stop();
  });

  beforeEach(() => {
    stub.requests.length = 0;
  });

  test('exposes exactly the expected tool set', async () => {
    const { tools } = await mcp.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...EXPECTED_TOOLS].sort());
  });

  test('annotations: reads are readOnly, permanent delete is destructive', async () => {
    const { tools } = await mcp.listTools();
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    expect(byName.list_profiles.annotations?.readOnlyHint).toBe(true);
    expect(byName.list_tags.annotations?.readOnlyHint).toBe(true);
    expect(byName.permanently_delete.annotations?.destructiveHint).toBe(true);
    expect(byName.delete_profile.annotations?.destructiveHint).toBe(true);
    expect(byName.delete_tag.annotations?.destructiveHint).toBe(true);
    expect(byName.attach_profile_tag.annotations?.idempotentHint).toBe(true);
    expect(byName.detach_profile_tag.annotations?.idempotentHint).toBe(true);
    expect(byName.create_profile.annotations?.destructiveHint).toBe(false);
  });

  test('list_profiles passes query params through', async () => {
    stub.on('GET /api/profiles', { data: { total: 0, configs: [] } });
    const res = await call('list_profiles', { page: 2, keyword: 'shop', sort_by: 'created_at', sort_order: 'asc' });
    expect(res.isError).toBeFalsy();
    expect(stub.lastRequest().path).toBe('/api/profiles?page=2&keyword=shop&sort_by=created_at&sort_order=asc');
    expect(JSON.parse(res.text)).toEqual({ total: 0, configs: [] });
  });

  test('get_profile strips cookie_data by default, keeps it with include_cookie', async () => {
    stub.on('GET /api/profiles/u-1', {
      data: { profile_uuid: 'u-1', cookie_data: '[{"name":"big"}]', profile_name: 'a' },
    });
    const bare = await call('get_profile', { profile_uuid: 'u-1' });
    expect(JSON.parse(bare.text)).toEqual({ profile_uuid: 'u-1', profile_name: 'a' });
    const full = await call('get_profile', { profile_uuid: 'u-1', include_cookie: true });
    expect(JSON.parse(full.text).cookie_data).toBe('[{"name":"big"}]');
  });

  test('create_profile: explicit fields win over advanced, advanced merges at top level', async () => {
    stub.on('POST /api/profiles', { data: { message: 'success', profile_uuid: 'new-1' } });
    const res = await call('create_profile', {
      system: { os: 'Windows', version: '11' },
      profile_name: 'explicit-name',
      tag_uuids: ['tag-1', 'tag-2'],
      proxy: { mode: 'rotating', type: 'residential', session_sticky_ttl: 120 },
      advanced: {
        profile_name: 'shadowed',
        webrtc: { mode: 'off' },
      },
    });
    expect(res.isError).toBeFalsy();
    const body = stub.lastRequest().body as Record<string, unknown>;
    expect(body.system).toEqual({ os: 'Windows', version: '11' });
    expect(body.tag_uuids).toEqual(['tag-1', 'tag-2']);
    expect(body.profile_name).toBe('explicit-name');
    expect(body.proxy).toEqual({
      mode: 'rotating',
      type: 'residential',
      session_sticky_ttl: 120,
    });
    expect(body.webrtc).toEqual({ mode: 'off' });
    expect(body.advanced).toBeUndefined();
  });

  test('update_profile targets the path id and merges like create', async () => {
    stub.on('PUT /api/profiles/u-9', { data: { message: 'success', profile_uuid: 'u-9' } });
    await call('update_profile', { profile_uuid: 'u-9', note: 'hi' });
    const req = stub.lastRequest();
    expect(req.path).toBe('/api/profiles/u-9');
    expect(req.body).toEqual({ note: 'hi' });
  });

  test('quick_update_profile passes valid rotating Session TTL and rejects invalid usage locally', async () => {
    stub.on('POST /api/profiles/quick-update', { data: { message: 'success', profile_uuid: 'u-9' } });

    const valid = await call('quick_update_profile', {
      profile_uuid: 'u-9',
      proxy: { mode: 'rotating', type: 'residential', session_sticky_ttl: 60 },
    });
    expect(valid.isError).toBeFalsy();
    expect(stub.lastRequest().body).toEqual({
      profile_uuid: 'u-9',
      proxy: { mode: 'rotating', type: 'residential', session_sticky_ttl: 60 },
    });

    stub.requests.length = 0;
    expect((await call('quick_update_profile', {
      profile_uuid: 'u-9',
      proxy: { mode: 'rotating', type: 'residential', session_sticky_ttl: 45 },
    })).isError).toBe(true);
    expect((await call('quick_update_profile', {
      profile_uuid: 'u-9',
      proxy: { mode: 'none', session_sticky_ttl: 60 },
    })).isError).toBe(true);
    expect(stub.requests).toHaveLength(0);
  });

  test('open_browser maps profile_uuid → body.id and forwards optional last_opened_tabs', async () => {
    stub.on('POST /api/browsers/open', { data: { id: 'u-1', ws: { puppeteer: 'ws://x' }, debug_port: 9222 } });
    const res = await call('open_browser', { profile_uuid: 'u-1' });
    expect(stub.lastRequest().body).toEqual({ id: 'u-1' });
    expect(JSON.parse(res.text).ws.puppeteer).toBe('ws://x');

    for (const flag of [0, 1] as const) {
      stub.requests.length = 0;
      const r = await call('open_browser', { profile_uuid: 'u-1', last_opened_tabs: flag });
      expect(r.isError).toBeFalsy();
      expect(stub.lastRequest().body).toEqual({ id: 'u-1', last_opened_tabs: flag });
    }

    for (const bad of [false, '0', 2]) {
      stub.requests.length = 0;
      const r = await call('open_browser', { profile_uuid: 'u-1', last_opened_tabs: bad });
      expect(r.isError).toBe(true);
      expect(stub.requests).toHaveLength(0);
    }
  });

  test('close_browser maps profile_uuids → body.ids', async () => {
    stub.on('POST /api/browsers/close', { data: { ids: ['a', 'b'] } });
    await call('close_browser', { profile_uuids: ['a', 'b'] });
    expect(stub.lastRequest().body).toEqual({ ids: ['a', 'b'] });
  });

  test('create_folder passes through the created folder UUID', async () => {
    stub.on('POST /api/folders', { data: { uuid: 'folder-1' } });

    const res = await call('create_folder', { name: 'Work' });

    expect(res.isError).toBeFalsy();
    expect(stub.lastRequest()).toMatchObject({
      method: 'POST',
      path: '/api/folders',
      body: { name: 'Work' },
    });
    expect(JSON.parse(res.text)).toEqual({ uuid: 'folder-1' });
  });

  test('add_proxies stringifies numeric ports', async () => {
    stub.on('POST /api/proxies', { data: { added: 1, skipped: 0 } });
    await call('add_proxies', { proxies: [{ proxy_type: 'socks5', proxy_host: '1.2.3.4', proxy_port: 1080 }] });
    const body = stub.lastRequest().body as { proxies: Array<Record<string, unknown>> };
    expect(body.proxies[0].proxy_port).toBe('1080');
  });

  test('check_proxy nests the proxy object', async () => {
    stub.on('POST /api/proxies/check', { data: { ip: '9.9.9.9', ip_data: {} } });
    await call('check_proxy', { type: 'http', host: 'p.example.com', port: '8080', username: 'u' });
    expect(stub.lastRequest().body).toEqual({
      proxy: { type: 'http', host: 'p.example.com', port: '8080', username: 'u' },
    });
  });

  test('list_proxy_regions: countries only by default, subtree with country, error when unknown', async () => {
    // Real Local API shape: BE passthrough {list:[{name, country_code, children:[{name, proxy_val, children}]}]}
    stub.on('GET /api/proxies/regions', {
      data: {
        list: [
          {
            name: 'United States',
            country_code: 'US',
            children: [
              { name: 'Florida', proxy_val: 'Florida', children: [{ name: 'Miami', proxy_val: 'Miami' }] },
            ],
          },
          { name: 'Germany', country_code: 'DE' },
        ],
      },
    });
    const countries = await call('list_proxy_regions');
    expect(JSON.parse(countries.text)).toEqual([
      { name: 'United States', code: 'US' },
      { name: 'Germany', code: 'DE' },
    ]);

    const us = await call('list_proxy_regions', { country: 'us' });
    expect(JSON.parse(us.text)).toEqual({
      name: 'United States',
      code: 'US',
      states: [{ name: 'Florida', value: 'Florida', cities: [{ name: 'Miami', value: 'Miami' }] }],
    });

    const missing = await call('list_proxy_regions', { country: 'Atlantis' });
    expect(missing.isError).toBe(true);
    expect(missing.text).toContain('Country not found');
  });

  test('restore_from_trash: requires a target and rejects ambiguous input', async () => {
    const none = await call('restore_from_trash');
    expect(none.isError).toBe(true);
    expect(none.text).toContain('profile_uuids');

    const both = await call('restore_from_trash', { profile_uuids: ['x'], all: true });
    expect(both.isError).toBe(true);
    expect(both.text).toContain('not both');
  });

  test('restore_from_trash routes all=true vs specific ids to different endpoints', async () => {
    stub.on('POST /api/trash/restore-all', { data: { message: 'success' } });
    stub.on('POST /api/trash/restore', { data: { message: 'success' } });

    await call('restore_from_trash', { all: true });
    expect(stub.lastRequest().path).toBe('/api/trash/restore-all');

    await call('restore_from_trash', { profile_uuids: ['a'] });
    const req = stub.lastRequest();
    expect(req.path).toBe('/api/trash/restore');
    expect(req.body).toEqual({ profile_ids: ['a'] });
  });

  test('permanently_delete all=true → DELETE /api/trash/all', async () => {
    stub.on('DELETE /api/trash/all', { data: { message: 'success' } });
    await call('permanently_delete', { all: true });
    expect(stub.lastRequest().path).toBe('/api/trash/all');
    expect(stub.lastRequest().method).toBe('DELETE');
  });

  test('business errors surface as isError with stable text and hint', async () => {
    stub.on('GET /api/profiles/gone', { code: 1002, message: 'Invalid API key' });
    const res = await call('get_profile', { profile_uuid: 'gone' });
    expect(res.isError).toBe(true);
    expect(res.text).toContain('FlashID error 1002: Invalid API key');
    expect(res.text).toContain('FLASHID_API_KEY');
  });

  test('tag tools cover CRUD and profile associations', async () => {
    stub.on('GET /api/tags', { data: { total: 1, page: 2, page_size: 10, tags: [] } });
    const listed = await call('list_tags', { page: 2, page_size: 10, keyword: 'work' });
    expect(listed.isError).toBeFalsy();
    expect(stub.lastRequest().path).toBe('/api/tags?page=2&page_size=10&keyword=work');

    stub.on('POST /api/tags', { data: { tag_uuid: 'tag-1' } });
    await call('create_tag', { name: '  Work  ', color_type: 3 });
    expect(stub.lastRequest().body).toEqual({ name: 'Work', color_type: 3 });

    stub.on('PUT /api/tags/tag-1', { data: { tag_uuid: 'tag-1' } });
    await call('update_tag', { tag_uuid: 'tag-1', name: 'Edited', color_type: 6 });
    expect(stub.lastRequest().body).toEqual({ name: 'Edited', color_type: 6 });

    stub.on('PUT /api/profiles/profile-1/tags/tag-1', { data: { message: 'success' } });
    await call('attach_profile_tag', { profile_uuid: 'profile-1', tag_uuid: 'tag-1' });
    expect(stub.lastRequest()).toMatchObject({
      method: 'PUT',
      path: '/api/profiles/profile-1/tags/tag-1',
      body: {},
    });

    stub.on('DELETE /api/profiles/profile-1/tags/tag-1', { data: { message: 'success' } });
    await call('detach_profile_tag', { profile_uuid: 'profile-1', tag_uuid: 'tag-1' });
    expect(stub.lastRequest()).toMatchObject({
      method: 'DELETE',
      path: '/api/profiles/profile-1/tags/tag-1',
    });

    stub.on('DELETE /api/tags/tag-1', { data: { message: 'success' } });
    await call('delete_tag', { tag_uuid: 'tag-1' });
    expect(stub.lastRequest()).toMatchObject({ method: 'DELETE', path: '/api/tags/tag-1' });

    stub.requests.length = 0;
    expect((await call('create_tag', { name: '   ', color_type: 1 })).isError).toBe(true);
    expect((await call('create_tag', { name: 'Invalid', color_type: 7 })).isError).toBe(true);
    expect(stub.requests).toHaveLength(0);
  });

  test('check_connection reports reachable + info', async () => {
    stub.on('GET /api/system/health', { data: { status: 'ok' } });
    stub.on('GET /api/system/auth-check', { data: { valid: true } });
    stub.on('GET /api/system/info', { data: { version: '0.0.62', platform: 'darwin', arch: 'arm64' } });
    const res = await call('check_connection');
    const parsed = JSON.parse(res.text);
    expect(parsed.reachable).toBe(true);
    expect(parsed.api_key_configured).toBe(true);
    expect(parsed.api_key_valid).toBe(true);
    expect(parsed.version).toBe('0.0.62');
    expect(stub.requests.map((request) => request.path)).toEqual([
      '/api/system/health',
      '/api/system/auth-check',
      '/api/system/info',
    ]);
  });

  test('check_connection rejects an invalid API key', async () => {
    stub.on('GET /api/system/health', { data: { status: 'ok' } });
    stub.on('GET /api/system/auth-check', { code: 1002, message: 'API key is invalid or expired' });

    const res = await call('check_connection');

    expect(res.isError).toBe(true);
    expect(res.text).toContain('FlashID error 1002: API key is invalid or expired');
    expect(res.text).toContain('FLASHID_API_KEY');
    expect(stub.requests.map((request) => request.path)).toEqual([
      '/api/system/health',
      '/api/system/auth-check',
    ]);
  });

  test('check_connection reports a missing API key', async () => {
    const noKeyStub = new LocalApiStub();
    const baseUrl = await noKeyStub.start();
    noKeyStub.on('GET /api/system/health', { data: { status: 'ok' } });
    noKeyStub.on('GET /api/system/auth-check', { code: 1001, message: 'Missing X-API-Key' });
    const server = createServer(new LocalApiClient({ apiKey: undefined, baseUrl }));
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const noKeyMcp = new Client({ name: 'no-key-test', version: '0.0.0' });

    try {
      await Promise.all([server.connect(serverTransport), noKeyMcp.connect(clientTransport)]);
      const res = (await noKeyMcp.callTool({ name: 'check_connection', arguments: {} })) as {
        isError?: boolean;
        content: Array<{ text: string }>;
      };
      expect(res.isError).toBe(true);
      expect(res.content[0].text).toContain('FlashID error 1001: Missing X-API-Key');
      expect(res.content[0].text).toContain('FLASHID_API_KEY');
      expect(noKeyStub.requests.map((request) => request.path)).toEqual([
        '/api/system/health',
        '/api/system/auth-check',
      ]);
    } finally {
      await noKeyMcp.close();
      await noKeyStub.stop();
    }
  });

  test('check_connection surfaces setup guidance when client is unreachable', async () => {
    const dead = new LocalApiStub();
    const deadUrl = await dead.start();
    await dead.stop();
    const server = createServer(new LocalApiClient({ apiKey: undefined, baseUrl: deadUrl }));
    const [ct, st] = InMemoryTransport.createLinkedPair();
    const offlineMcp = new Client({ name: 't2', version: '0.0.0' });
    await Promise.all([server.connect(st), offlineMcp.connect(ct)]);
    const res = (await offlineMcp.callTool({ name: 'check_connection', arguments: {} })) as {
      isError?: boolean;
      content: Array<{ text: string }>;
    };
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('Local API is enabled');
    await offlineMcp.close();
  });
});
