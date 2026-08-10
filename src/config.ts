export interface Config {
  /** FlashID API key, sent as X-API-Key on every request. */
  apiKey?: string;
  /** Base URL of the FlashID Local API. */
  baseUrl: string;
}

export const DEFAULT_PORT = 58931;

/**
 * Resolve configuration. Priority: CLI args > environment > defaults.
 *   --api-key <key> / --api-key=<key>   FLASHID_API_KEY
 *   --port <port>   / --port=<port>     FLASHID_API_PORT (default 58931)
 */
export function loadConfig(argv: string[] = process.argv.slice(2), env: NodeJS.ProcessEnv = process.env): Config {
  const args = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const eq = arg.indexOf('=');
    if (eq !== -1) {
      args.set(arg.slice(2, eq), arg.slice(eq + 1));
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      args.set(arg.slice(2), argv[++i]);
    }
  }

  const apiKey = args.get('api-key') ?? env.FLASHID_API_KEY ?? undefined;
  const rawPort = args.get('port') ?? env.FLASHID_API_PORT;
  const port = rawPort ? Number(rawPort) : DEFAULT_PORT;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid port: ${rawPort}`);
  }

  return { apiKey, baseUrl: `http://127.0.0.1:${port}` };
}
