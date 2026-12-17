/* The cacheable asset list is declared twice — frontend/vite.config.ts for the
 * dev/preview servers, backend/src/app.js for production — because the two
 * packages deploy separately and neither can import the other's list (a root
 * shared file would break backend deploys that copy only backend/). That is
 * exactly how /hearts/ ended up uncached in dev once already, so the two
 * declarations are pinned in step here: editing one without the other fails
 * this test instead of shipping a cache-behaviour drift. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));

/** Pull the string literals out of a `NAME = [ ... ]` declaration. */
function declaredList(source: string, name: string): string[] {
  const match = source.match(new RegExp(`${name}\\s*=\\s*\\[([^\\]]*)\\]`));
  if (!match) throw new Error(`fixture: ${name} not found in the source`);
  return [...match[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
}

/* The two spellings differ on purpose: vite matches URL prefixes ("/botw/"),
 * express mounts directory names ("botw"). Normalize to bare directory names. */
const normalize = (list: string[]) => list.map((s) => s.replace(/^\/+|\/+$/g, '')).sort();

describe('cache policy', () => {
  it('the dev and production stable-asset lists agree', () => {
    const viteSource = readFileSync(here('../vite.config.ts'), 'utf8');
    const backendSource = readFileSync(here('../../backend/src/app.js'), 'utf8');
    const dev = normalize(declaredList(viteSource, 'STABLE_ASSET_PREFIXES'));
    const prod = normalize(declaredList(backendSource, 'STABLE_ASSET_DIRS'));
    expect(dev.length, 'the dev list must not be empty').toBeGreaterThan(0);
    expect(prod.length, 'the production list must not be empty').toBeGreaterThan(0);
    expect(dev).toEqual(prod);
  });
});