import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
async function files(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) =>
      entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
    ),
  );
  return nested.flat();
}
const template = await readFile('scripts/service-worker.js', 'utf8');
const assets = new Map();
for (const path of (await files('out')).sort()) {
  const name = relative('out', path).split(sep).join('/');
  if (
    name === '_headers' ||
    name === 'sw.js' ||
    name.endsWith('.map') ||
    /^(404(?:\/|\.)|_not-found\/)/.test(name)
  )
    continue;
  if (!/\.(html|txt|js|css|woff2?|png|svg|ico|webmanifest|json|xml)$/.test(name)) continue;
  const body = await readFile(path);
  const integrity = `sha256-${createHash('sha256').update(body).digest('base64')}`;
  const url = '/' + name.split('/').map(encodeURIComponent).join('/');
  assets.set(url, { url, integrity });
  if (name === 'index.html' || name.endsWith('/index.html')) {
    const route = url.slice(0, -'index.html'.length);
    assets.set(route, { url: route, integrity });
  }
}
if (!assets.has('/') || !assets.has('/manifest.webmanifest'))
  throw new Error('Static pages or PWA manifest are missing. Run the Next.js build first.');
const list = [...assets.values()].sort((a, b) => a.url.localeCompare(b.url));
const headers = await readFile('out/_headers', 'utf8');
const version = createHash('sha256')
  .update(template)
  .update(headers)
  .update(JSON.stringify(list))
  .digest('hex')
  .slice(0, 20);
const worker = template
  .replace('__BUILD_VERSION__', version)
  .replace("'__PRECACHE_ASSETS__'", JSON.stringify(JSON.stringify(list)));
await writeFile('out/sw.js', worker);
console.log(`Generated PWA worker ${version} with ${list.length} static resources.`);
