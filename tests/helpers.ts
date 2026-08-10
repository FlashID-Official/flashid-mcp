import http from 'node:http';
import type { AddressInfo } from 'node:net';

export interface RecordedRequest {
  method: string;
  path: string;
  headers: http.IncomingHttpHeaders;
  body: unknown;
}

export type RouteHandler = (req: RecordedRequest) => { code: number; message?: string; data?: unknown } | object;

/**
 * Minimal stub of the FlashID Local API: replies with the {success, code, message, data}
 * envelope and records every request for assertions.
 */
export class LocalApiStub {
  readonly requests: RecordedRequest[] = [];
  private routes = new Map<string, RouteHandler>();
  private server?: http.Server;
  baseUrl = '';

  /** Register a handler for "METHOD /path" (query string is ignored for matching). */
  on(route: string, handler: RouteHandler | object): this {
    this.routes.set(route, typeof handler === 'function' ? (handler as RouteHandler) : () => handler);
    return this;
  }

  async start(): Promise<string> {
    this.server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        const url = new URL(req.url ?? '/', 'http://localhost');
        const recorded: RecordedRequest = {
          method: req.method ?? 'GET',
          path: url.pathname + (url.search ? url.search : ''),
          headers: req.headers,
          body: raw ? JSON.parse(raw) : undefined,
        };
        this.requests.push(recorded);

        const handler = this.routes.get(`${recorded.method} ${url.pathname}`);
        res.setHeader('content-type', 'application/json');
        if (!handler) {
          res.end(JSON.stringify({ success: false, code: 9001, message: `No stub for ${recorded.method} ${url.pathname}` }));
          return;
        }
        const out = handler(recorded) as { code?: number; message?: string; data?: unknown; __raw?: unknown };
        if (out.__raw !== undefined) {
          res.end(JSON.stringify(out.__raw)); // escape hatch: send a non-envelope body as-is
          return;
        }
        const code = out.code ?? 0;
        res.end(
          JSON.stringify(
            code === 0
              ? { success: true, code: 0, data: out.data ?? {} }
              : { success: false, code, message: out.message ?? 'error' },
          ),
        );
      });
    });
    await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve));
    const { port } = this.server!.address() as AddressInfo;
    this.baseUrl = `http://127.0.0.1:${port}`;
    return this.baseUrl;
  }

  lastRequest(): RecordedRequest {
    if (this.requests.length === 0) throw new Error('No requests recorded');
    return this.requests[this.requests.length - 1];
  }

  async stop(): Promise<void> {
    if (this.server) await new Promise<void>((resolve, reject) => this.server!.close((e) => (e ? reject(e) : resolve())));
  }
}
