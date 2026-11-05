import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const origin = 'https://unmeta.example';
const assets = [
  { url: '/', integrity: 'sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=' },
  { url: '/app.js', integrity: 'sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=' },
];
function worker() {
  const handlers = new Map<string, (event: unknown) => void>();
  const addAll = vi.fn(async (requests: Request[]) => {
      void requests;
    }),
    put = vi.fn(),
    match = vi.fn(
      async () =>
        new Response('cached app', {
          headers: { 'Content-Security-Policy': "default-src 'self'" },
        }),
    );
  const cache = { addAll, put, match },
    open = vi.fn(async () => cache),
    remove = vi.fn(async () => true),
    keys = vi.fn(async () => ['unmeta-static-old', 'unmeta-static-new', 'other-app']);
  const fetch = vi.fn(async () => new Response('network'));
  const claim = vi.fn(async () => {}),
    skipWaiting = vi.fn();
  class RequestWithOrigin extends Request {
    constructor(url: string, options?: RequestInit) {
      super(new URL(url, origin), options);
    }
  }
  const source = readFileSync('scripts/service-worker.js', 'utf8')
    .replace('__BUILD_VERSION__', 'new')
    .replace("'__PRECACHE_ASSETS__'", JSON.stringify(JSON.stringify(assets)));
  vm.runInNewContext(source, {
    self: {
      location: { origin },
      addEventListener: (type: string, fn: (event: unknown) => void) => handlers.set(type, fn),
      clients: { claim },
      skipWaiting,
    },
    caches: { open, delete: remove, keys },
    Request: RequestWithOrigin,
    Response,
    URL,
    fetch,
  });
  async function lifecycle(type: string) {
    let pending: Promise<unknown> | undefined;
    handlers.get(type)!({ waitUntil: (promise: Promise<unknown>) => (pending = promise) });
    await pending;
  }
  async function request(url: string, method = 'GET', mode = 'cors') {
    let pending: Promise<Response> | undefined;
    handlers.get('fetch')!({
      request: { url, method, mode },
      respondWith: (promise: Promise<Response>) => (pending = promise),
    });
    return pending ? await pending : undefined;
  }
  return { addAll, put, match, open, remove, keys, fetch, claim, skipWaiting, lifecycle, request };
}
describe('PWA static cache boundaries', () => {
  it('installs only build assets with integrity and waits for existing windows', async () => {
    const w = worker();
    await w.lifecycle('install');
    const requests = w.addAll.mock.calls[0][0] as Request[];
    expect(requests.map((r) => r.url)).toEqual(assets.map((a) => origin + a.url));
    expect(
      requests.every(
        (r) => r.method === 'GET' && r.cache === 'reload' && r.integrity === assets[0].integrity,
      ),
    ).toBe(true);
    expect(w.skipWaiting).not.toHaveBeenCalled();
    expect(w.put).not.toHaveBeenCalled();
  });
  it('cleans only old Unmeta caches when activation is allowed', async () => {
    const w = worker();
    await w.lifecycle('activate');
    expect(w.remove.mock.calls).toEqual([['unmeta-static-old']]);
    expect(w.claim).toHaveBeenCalledOnce();
  });
  it('serves static GET/HEAD offline without storing query strings', async () => {
    const w = worker();
    expect(await (await w.request(origin + '/?filename=private.pdf'))!.text()).toBe('cached app');
    expect(w.match).toHaveBeenLastCalledWith('/');
    const head = await w.request(origin + '/app.js', 'HEAD');
    expect(await head!.text()).toBe('');
    expect(head!.headers.get('Content-Security-Policy')).toBe("default-src 'self'");
    expect(w.fetch).not.toHaveBeenCalled();
    expect(w.put).not.toHaveBeenCalled();
  });
  it('does not intercept uploaded content, blob URLs or outside origins', async () => {
    const w = worker();
    for (const [url, method] of [
      [origin + '/', 'POST'],
      ['blob:' + origin + '/private', 'GET'],
      ['https://elsewhere.example/app.js', 'GET'],
      [origin + '/private.docx', 'GET'],
    ])
      expect(await w.request(url, method)).toBeUndefined();
    expect(w.open).not.toHaveBeenCalled();
    expect(w.put).not.toHaveBeenCalled();
  });
  it('removes a partial install and keeps the existing cache after a failure', async () => {
    const w = worker();
    w.addAll.mockRejectedValueOnce(new Error('offline'));
    await expect(w.lifecycle('install')).rejects.toThrow('offline');
    expect(w.remove).toHaveBeenCalledWith('unmeta-static-new');
    expect(w.skipWaiting).not.toHaveBeenCalled();
  });
});
