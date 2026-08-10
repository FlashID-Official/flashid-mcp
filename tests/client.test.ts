import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ConnectionError, LocalApiClient, LocalApiError, formatToolError } from '../src/client.js';
import { LocalApiStub } from './helpers.js';

describe('LocalApiClient', () => {
  const stub = new LocalApiStub();
  let client: LocalApiClient;

  beforeAll(async () => {
    const baseUrl = await stub.start();
    client = new LocalApiClient({ apiKey: 'test-key', baseUrl });
  });

  afterAll(async () => {
    await stub.stop();
  });

  test('success envelope → returns data', async () => {
    stub.on('GET /api/system/health', { data: { status: 'ok' } });
    await expect(client.request('GET', '/api/system/health')).resolves.toEqual({ status: 'ok' });
  });

  test('sends X-API-Key, x-flashid-client and JSON content type', async () => {
    stub.on('POST /api/browsers/open', { data: {} });
    await client.request('POST', '/api/browsers/open', { body: { id: 'u1' } });
    const req = stub.lastRequest();
    expect(req.headers['x-api-key']).toBe('test-key');
    expect(req.headers['x-flashid-client']).toBe('mcp');
    expect(req.headers['content-type']).toBe('application/json');
    expect(req.body).toEqual({ id: 'u1' });
  });

  test('query params: undefined values are skipped', async () => {
    stub.on('GET /api/profiles', { data: {} });
    await client.request('GET', '/api/profiles', {
      query: { page: 2, keyword: undefined, folder_uuid: 'all' },
    });
    expect(stub.lastRequest().path).toBe('/api/profiles?page=2&folder_uuid=all');
  });

  test('business error envelope → LocalApiError with code and message', async () => {
    stub.on('GET /api/profiles/nope', { code: 5001, message: 'Profile not found' });
    const err = await client.request('GET', '/api/profiles/nope').catch((e) => e);
    expect(err).toBeInstanceOf(LocalApiError);
    expect(err.code).toBe(5001);
    expect(err.message).toBe('Profile not found');
  });

  test('non-envelope JSON (wrong port / not LocalAPI) → ConnectionError', async () => {
    stub.on('GET /weird', () => ({ __raw: { nothing: true } }));
    const err = await client.request('GET', '/weird').catch((e) => e);
    expect(err).toBeInstanceOf(ConnectionError);
    expect(err.message).toContain('Unexpected response shape');
  });

  test('connection refused → ConnectionError with setup guidance', async () => {
    const dead = new LocalApiStub();
    const deadUrl = await dead.start();
    await dead.stop(); // port is now closed
    const offline = new LocalApiClient({ apiKey: 'k', baseUrl: deadUrl });
    const err = await offline.request('GET', '/api/system/health').catch((e) => e);
    expect(err).toBeInstanceOf(ConnectionError);
    expect(err.message).toContain('Local API is enabled');
    expect(err.message).toContain('58931');
  });
});

describe('formatToolError', () => {
  test('adds key guidance for 1002', () => {
    const text = formatToolError(new LocalApiError(1002, 'Invalid API key'));
    expect(text).toContain('FlashID error 1002');
    expect(text).toContain('FLASHID_API_KEY');
  });

  test('adds rate-limit hint for 1003', () => {
    expect(formatToolError(new LocalApiError(1003, 'Too many requests'))).toContain('Rate limited');
  });

  test('plain errors are prefixed as unexpected', () => {
    expect(formatToolError(new Error('boom'))).toBe('Unexpected error: boom');
  });
});
