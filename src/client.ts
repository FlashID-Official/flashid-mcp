import type { Config } from './config.js';

/** Business error returned by the FlashID Local API envelope (code !== 0). */
export class LocalApiError extends Error {
  constructor(
    public readonly code: number,
    message: string,
  ) {
    super(message);
    this.name = 'LocalApiError';
  }
}

/** The Local API could not be reached at all (not running / wrong port / timeout). */
export class ConnectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConnectionError';
  }
}

export interface RequestOptions {
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 30_000;

export class LocalApiClient {
  constructor(private readonly config: Config) {}

  get baseUrl(): string {
    return this.config.baseUrl;
  }

  get hasApiKey(): boolean {
    return Boolean(this.config.apiKey);
  }

  connectionHint(): string {
    return (
      `Cannot reach the FlashID client at ${this.config.baseUrl}. ` +
      `Make sure the FlashID desktop app is running and Local API is enabled ` +
      `(FlashID → Settings → Local API), and that the port matches your MCP config ` +
      `(FLASHID_API_PORT, default 58931).`
    );
  }

  async request<T = unknown>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
    const url = new URL(path, this.config.baseUrl);
    for (const [key, value] of Object.entries(opts.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'x-flashid-client': 'mcp',
    };
    if (this.config.apiKey) headers['x-api-key'] = this.config.apiKey;

    const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
        throw new ConnectionError(
          `Request to the FlashID client timed out after ${Math.round(timeoutMs / 1000)}s (${method} ${path}).`,
        );
      }
      throw new ConnectionError(this.connectionHint());
    }

    let envelope: { code?: unknown; message?: unknown; data?: unknown };
    try {
      envelope = (await res.json()) as typeof envelope;
    } catch {
      throw new ConnectionError(
        `Unexpected non-JSON response (HTTP ${res.status}) from ${this.config.baseUrl} — is this really the FlashID Local API port?`,
      );
    }

    if (typeof envelope.code !== 'number') {
      throw new ConnectionError(
        `Unexpected response shape (HTTP ${res.status}) from ${this.config.baseUrl} — is this really the FlashID Local API port?`,
      );
    }
    if (envelope.code !== 0) {
      throw new LocalApiError(envelope.code, typeof envelope.message === 'string' ? envelope.message : 'Unknown error');
    }
    return envelope.data as T;
  }
}

/** Extra guidance appended to specific business error codes. */
const ERROR_HINTS: Record<number, string> = {
  1001: 'API key not configured. Set FLASHID_API_KEY in your MCP server config (get your key in FlashID → Settings → API Access).',
  1002: 'The API key is invalid or expired. Check FLASHID_API_KEY in your MCP server config (FlashID → Settings → API Access).',
  1003: 'Rate limited by your FlashID plan. Wait a moment and retry.',
};

/** Format any error into the text returned to the agent. */
export function formatToolError(err: unknown): string {
  if (err instanceof LocalApiError) {
    const hint = ERROR_HINTS[err.code];
    return `FlashID error ${err.code}: ${err.message}${hint ? `\n${hint}` : ''}`;
  }
  if (err instanceof ConnectionError) {
    return err.message;
  }
  return `Unexpected error: ${err instanceof Error ? err.message : String(err)}`;
}
