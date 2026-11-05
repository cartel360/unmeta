import { readdirSync } from 'node:fs';
import { join } from 'node:path';
function paths(dir: string, prefix = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const name = prefix + entry.name;
    if (entry.isDirectory()) return paths(join(dir, entry.name), name + '/');
    const url = '/' + name.split('/').map(encodeURIComponent).join('/');
    return name === 'index.html' || name.endsWith('/index.html')
      ? [url, url.slice(0, -'index.html'.length)]
      : [url];
  });
}
export const staticPaths = new Set(paths('out'));
