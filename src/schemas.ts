import { z } from 'zod';

/** Pagination query params shared by list tools. */
export const page = z.number().int().min(1).optional().describe('Page number, starts at 1');
export const pageSize = z.number().int().min(1).max(200).optional().describe('Items per page');

export const systemInput = z
  .object({
    os: z.enum(['Windows', 'Mac OS X']),
    version: z
      .enum(['11', '10', '26', '15', '14', '13'])
      .describe('OS version. Windows: 11 | 10 — Mac OS X: 26 | 15 | 14 | 13'),
  })
  .describe('Operating system the browser fingerprint emulates');

export const proxyInput = z
  .object({
    mode: z
      .enum(['none', 'static', 'rotating'])
      .describe('none = no proxy; static = bind a saved proxy; rotating = dynamic residential proxy'),
    proxy_uuid: z
      .string()
      .optional()
      .describe('Required when mode=static — uuid of a saved proxy (from list_proxies)'),
    type: z
      .enum(['residential'])
      .optional()
      .describe('mode=rotating only. Only residential is supported'),
    region: z
      .string()
      .optional()
      .describe('mode=rotating — country/region code from list_proxy_regions'),
    state: z.string().optional().describe('mode=rotating — optional sub-region'),
    city: z.string().optional().describe('mode=rotating — optional city'),
    session_sticky_ttl: z
      .union([z.literal(30), z.literal(60), z.literal(90), z.literal(120)])
      .optional()
      .describe(
        'mode=rotating residential only — sticky session duration in minutes. ' +
          'Omit on create for the default 30 minutes; omit on update to preserve the current value',
      ),
    ipchecker: z.enum(['ip2location', 'ipapi']).optional().describe('Optional IP lookup service'),
  })
  .superRefine((proxy, ctx) => {
    if (proxy.session_sticky_ttl !== undefined && proxy.mode !== 'rotating') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['session_sticky_ttl'],
        message: 'session_sticky_ttl is only supported when mode=rotating',
      });
    }
  })
  .describe('Proxy binding. Omit entirely for no proxy');

const ADVANCED_FIELDS =
  'user_agent, webrtc, timezone, geo_location, language, webgl_info, webgl, canvas, audio_context, ' +
  'client_rects, speech_voices, screen, fonts, cpu, ram, media_devices, device_name, mac_address, ' +
  'do_not_track, webgpu';

export const advancedFingerprint = z
  .record(z.any())
  .optional()
  .describe(
    `Advanced fingerprint overrides, merged into the request body at top level. ` +
      `Same shape as the FlashID Local API create-profile body: each field is {"mode": ..., <values>} ` +
      `(fields: ${ADVANCED_FIELDS}). Omitted random/noise fields are auto-generated, so this is rarely needed. ` +
      `Full reference: https://docs.flashid.app`,
  );

/** Shared profile fields for create/update (everything optional except what callers mark). */
export const profileBaseShape = {
  profile_name: z.string().optional().describe('Display name'),
  note: z.string().optional().describe('Free-text note'),
  folder_uuid: z.string().optional().describe('Folder to place the profile in ("0" = root)'),
  tag_uuids: z
    .array(z.string())
    .optional()
    .describe('Workspace tag UUIDs to associate with the profile'),
  cookie: z.string().optional().describe('Cookies as a plaintext JSON string'),
  launch_arguments: z
    .array(z.string())
    .optional()
    .describe('Custom Chromium launch arguments, one argument per item'),
  proxy: proxyInput.optional(),
  advanced: advancedFingerprint,
};

export const proxyTypeEnum = z.enum(['http', 'https', 'socks5']);
export const portValue = z
  .union([z.string(), z.number()])
  .describe('Proxy port (number or numeric string)');
