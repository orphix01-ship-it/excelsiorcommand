import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EMBED_PARENTS, EMBED_PARENT_SUFFIX, embedParentOrigin, isEmbedParent, lookForTheme, themeFromMessage, themeFromQuery,
} from './embed-theme';

describe('COMMAND theme handshake', () => {
  it('trusts exactly the origins allowed to frame the grid', () => {
    expect(isEmbedParent('https://command.excelsiorcomms.com')).toBe(true);
    expect(isEmbedParent('https://excelsior-command.pages.dev')).toBe(true);
    expect(isEmbedParent('https://master.excelsior-command.pages.dev')).toBe(true);
    for (const bad of [
      'http://master.excelsior-command.pages.dev',
      'https://evil.example',
      'https://excelsior-command.pages.dev.evil.example',
      'https://evilexcelsior-command.pages.dev',
      'https://a.b.excelsior-command.pages.dev',
      'https://master.excelsior-command.pages.dev:8443',
      null, '', 'null',
    ]) expect(isEmbedParent(bad), String(bad)).toBe(false);
  });

  it('keeps the same list as frame-ancestors in next.config.ts', () => {
    const config = readFileSync(join(__dirname, '../../next.config.ts'), 'utf8');
    const ancestors = config.match(/frame-ancestors ([^;"]+)/)?.[1].trim().split(/\s+/) ?? [];
    expect(ancestors).toEqual(["'self'", ...EMBED_PARENTS, `https://*${EMBED_PARENT_SUFFIX}`]);
  });

  it('reads the theme from the address and from COMMAND’s message, and nothing else', () => {
    expect(themeFromQuery('?theme=light&layers=cctv')).toBe('light');
    expect(themeFromQuery('?theme=dark')).toBe('dark');
    expect(themeFromQuery('?theme=sepia')).toBeNull();
    expect(themeFromQuery('?layers=cctv')).toBeNull();
    expect(themeFromMessage({ type: 'excelsior:theme', theme: 'light' })).toBe('light');
    expect(themeFromMessage({ type: 'excelsior:theme', theme: 'mauve' })).toBeNull();
    expect(themeFromMessage({ type: 'something-else', theme: 'light' })).toBeNull();
    expect(themeFromMessage('light')).toBeNull();
  });

  it('follows COMMAND between light and dark, but leaves satellite alone', () => {
    expect(lookForTheme('dark', 'light')).toBe('light');
    expect(lookForTheme('light', 'dark')).toBe('dark');
    expect(lookForTheme('satellite', 'light')).toBe('satellite');
  });

  it('finds the framing page’s origin, and only when it may frame the grid', () => {
    const win = (anc: string[] | undefined, referrer: string) => ({
      location: { ancestorOrigins: anc ? Object.assign([...anc], { length: anc.length }) : undefined },
      document: { referrer },
    });
    expect(embedParentOrigin(win(['https://master.excelsior-command.pages.dev'], ''))).toBe('https://master.excelsior-command.pages.dev');
    expect(embedParentOrigin(win(undefined, 'https://command.excelsiorcomms.com/#command'))).toBe('https://command.excelsiorcomms.com');
    expect(embedParentOrigin(win(['https://evil.example'], 'https://command.excelsiorcomms.com/'))).toBeNull();
    expect(embedParentOrigin(win(undefined, ''))).toBeNull();
  });
});
