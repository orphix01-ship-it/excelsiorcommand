/**
 * EXCELSIOR · the grid inside COMMAND — the light/dark handshake.
 *
 * COMMAND frames the grid. Until the grid had a light map of its own, COMMAND's
 * white theme showed the frame through a CSS inversion: the dark map turned
 * pale grey, land and water came out within a few shades of each other, and
 * the roads and borders all but vanished — whole regions read as blank.
 *
 * COMMAND already speaks a protocol for the day the grid could do better:
 *   · it loads the frame with ?theme=light or ?theme=dark,
 *   · it posts { type: 'excelsior:theme', theme } whenever its theme changes,
 *   · and it drops its inversion for good once the frame posts back
 *     { type: 'osiris:theme-supported' }.
 * This module is the grid's half: it answers only the origins allowed to frame
 * it (the same list as frame-ancestors in next.config.ts — a test pins the two
 * together), and turns COMMAND's theme into the grid's own light or dark map.
 */

export type EmbedTheme = 'light' | 'dark';

/** Exact origins allowed to frame the grid, and the one wildcard family (Cloudflare Pages previews). */
export const EMBED_PARENTS = ['https://command.excelsiorcomms.com', 'https://excelsior-command.pages.dev'] as const;
export const EMBED_PARENT_SUFFIX = '.excelsior-command.pages.dev';

export const THEME_SUPPORTED_MESSAGE = { type: 'osiris:theme-supported' } as const;

export function isEmbedParent(origin: string | null | undefined): boolean {
  if (!origin) return false;
  if ((EMBED_PARENTS as readonly string[]).includes(origin)) return true;
  try {
    const u = new URL(origin);
    return u.protocol === 'https:' && u.port === '' && u.origin === origin && u.hostname.endsWith(EMBED_PARENT_SUFFIX)
      && /^[a-z0-9-]+$/i.test(u.hostname.slice(0, -EMBED_PARENT_SUFFIX.length));
  } catch {
    return false;
  }
}

/** ?theme=light|dark in the grid's own address. */
export function themeFromQuery(search: string): EmbedTheme | null {
  const t = new URLSearchParams(search).get('theme');
  return t === 'light' || t === 'dark' ? t : null;
}

/** COMMAND's theme message, or null for anything else. */
export function themeFromMessage(data: unknown): EmbedTheme | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as { type?: unknown; theme?: unknown };
  if (d.type !== 'excelsior:theme') return null;
  return d.theme === 'light' || d.theme === 'dark' ? d.theme : null;
}

/**
 * The look the map should take when COMMAND's theme changes. Satellite stays
 * satellite: imagery is the operator's explicit choice and reads the same in
 * either theme.
 */
export function lookForTheme(current: 'dark' | 'light' | 'satellite', theme: EmbedTheme): 'dark' | 'light' | 'satellite' {
  return current === 'satellite' ? 'satellite' : theme;
}

/**
 * The framing page's origin, when it is one allowed to frame the grid.
 * ancestorOrigins where the browser has it; otherwise the referrer, which a
 * framed document receives as at least the parent's origin.
 */
export function embedParentOrigin(win: { location: { ancestorOrigins?: { length: number; [i: number]: string } }; document: { referrer: string } }): string | null {
  const anc = win.location.ancestorOrigins;
  let origin: string | null = anc && anc.length ? anc[0] : null;
  if (!origin && win.document.referrer) {
    try { origin = new URL(win.document.referrer).origin; } catch { origin = null; }
  }
  return isEmbedParent(origin) ? origin : null;
}
