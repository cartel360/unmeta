import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import { PDFDocument, PDFName } from 'pdf-lib';
import { metadataPNG } from '../fixtures/images';
import { wordFixture, pdfFixture, WORD_BODY } from '../fixtures/documents';
async function offlineReady(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Available offline', { exact: true })).toBeVisible({
    timeout: 60000,
  });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
          once: true,
        }),
      );
  });
}
test('manifest, icons and service worker are served for installation', async ({
  page,
  request,
}) => {
  await offlineReady(page);
  const manifestResponse = await request.get('/manifest.webmanifest');
  expect(manifestResponse.headers()['content-type']).toContain('application/manifest+json');
  const manifest = await manifestResponse.json();
  expect(manifest.name).toBe('Unmeta');
  expect(manifest.display).toBe('standalone');
  expect(manifest.start_url).toBe('/');
  expect(manifest.scope).toBe('/');
  expect(manifest.icons.some((icon: { purpose: string }) => icon.purpose === 'maskable')).toBe(
    true,
  );
  for (const icon of manifest.icons) {
    const response = await request.get(icon.src);
    expect(response.ok()).toBe(true);
    const png = await response.body();
    expect(png.readUInt32BE(16)).toBe(Number(icon.sizes.split('x')[0]));
    expect(png.readUInt32BE(20)).toBe(Number(icon.sizes.split('x')[1]));
  }
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    'href',
    '/icons/apple-touch-icon.png',
  );
  const worker = await request.get('/sw.js');
  expect(worker.headers()['content-type']).toContain('javascript');
  expect(worker.headers()['cache-control']).toContain('no-cache');
  expect(worker.headers()['service-worker-allowed']).toBe('/');
  expect(await worker.text()).not.toContain('__PRECACHE_ASSETS__');
  const registration = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return { scope: reg.scope, script: reg.active?.scriptURL };
  });
  expect(registration.scope).toBe('http://127.0.0.1:3100/');
  expect(registration.script).toBe('http://127.0.0.1:3100/sw.js');
});
test('fresh offline reload cleans images, Word and PDFs without persisting user files', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await offlineReady(page);
  const before = await page.evaluate(async () => {
    const keys = await caches.keys();
    const entries = await Promise.all(
      keys.map(async (name) =>
        (await (await caches.open(name)).keys()).map((request) => request.url),
      ),
    );
    return entries.flat().sort();
  });
  // No tool has been used before going offline: lazy processing chunks must be precached.
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Offline mode', { exact: true })).toBeVisible({ timeout: 30000 });
  await page
    .getByLabel('Upload image files', { exact: true })
    .setInputFiles({ name: 'private.png', mimeType: 'image/png', buffer: metadataPNG() });
  await page.getByRole('button', { name: 'Inspect private.png', exact: true }).click();
  await expect(page.getByText('Private Author', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clean image', exact: true }).click();
  await expect(page.getByText('Image processed successfully.', { exact: true })).toBeVisible({
    timeout: 30000,
  });
  let pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download private.png', exact: true }).click();
  let download = await pending;
  expect((await readFile((await download.path())!)).includes(Buffer.from('Private Author'))).toBe(
    false,
  );
  await page.getByLabel('Upload document files', { exact: true }).setInputFiles([
    {
      name: 'offline.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: Buffer.from(await wordFixture()),
    },
    { name: 'offline.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdfFixture()) },
  ]);
  await expect(
    page.getByRole('button', { name: 'Inspect document offline.pdf', exact: true }),
  ).toBeVisible({ timeout: 30000 });
  await page.getByRole('button', { name: 'Clean all documents', exact: true }).click();
  await expect(page.getByText('2 processed · Ready to download', { exact: true })).toBeVisible({
    timeout: 60000,
  });
  pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download document offline.docx', exact: true }).click();
  download = await pending;
  const zip = await JSZip.loadAsync(await readFile((await download.path())!));
  expect(zip.file('docProps/core.xml')).toBeNull();
  expect(await zip.file('word/document.xml')!.async('string')).toBe(WORD_BODY);
  pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download document offline.pdf', exact: true }).click();
  download = await pending;
  const pdf = await PDFDocument.load(await readFile((await download.path())!), {
    updateMetadata: false,
  });
  expect(pdf.context.trailerInfo.Info).toBeUndefined();
  expect(pdf.catalog.has(PDFName.of('Metadata'))).toBe(false);
  expect(pdf.getForm().getTextField('public-field').getText()).toBe('Visible form value');
  const after = await page.evaluate(async () => {
    const keys = await caches.keys();
    const entries = await Promise.all(
      keys.map(async (name) =>
        (await (await caches.open(name)).keys()).map((request) => request.url),
      ),
    );
    return entries.flat().sort();
  });
  expect(after).toEqual(before);
  expect(after.every((url) => url.startsWith('http://127.0.0.1:3100/'))).toBe(true);
  expect(after.some((url) => /private|offline\.(pdf|docx)|blob:/.test(url))).toBe(false);
  const stored = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    databases: (await indexedDB.databases()).map((d) => d.name),
  }));
  expect(stored).toEqual({ local: 0, session: 0, databases: [] });
  // Reloading from the offline cache starts an empty session.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Choose images', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose documents', exact: true })).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Footer navigation' })
    .getByRole('link', { name: 'Privacy', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Privacy, by design.', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Installation and offline use', exact: true }),
  ).toBeVisible();
  await page.goto('/terms/');
  await expect(page.getByRole('heading', { name: 'Terms of use.', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
test('installation controls support native prompts and manual instructions', async ({ page }) => {
  await page.addInitScript(() =>
    window.addEventListener('beforeinstallprompt', (event) => {
      if (event.isTrusted) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }),
  );
  await offlineReady(page);
  await page.getByRole('button', { name: 'Install app', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Install Unmeta', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close install instructions', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    Object.assign(event, {
      prompt: async () => {
        (window as unknown as Record<string, boolean>).__installPromptCalled = true;
      },
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(event);
  });
  await page.getByRole('button', { name: 'Install app', exact: true }).click();
  expect(
    await page.evaluate(() => (window as unknown as Record<string, boolean>).__installPromptCalled),
  ).toBe(true);
  await expect(page.getByRole('button', { name: 'Install app', exact: true })).toHaveCount(0);
});
test('standalone windows hide the install action', async ({ page }) => {
  await page.addInitScript(() => {
    const native = window.matchMedia.bind(window);
    window.matchMedia = (query) => {
      const match = native(query);
      if (query === '(display-mode: standalone)')
        Object.defineProperty(match, 'matches', { value: true });
      return match;
    };
  });
  await offlineReady(page);
  await expect(page.getByRole('button', { name: 'Install app', exact: true })).toHaveCount(0);
});
