import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import { PDFDocument, PDFName } from 'pdf-lib';
import { wordFixture, pdfFixture, WORD_BODY } from '../fixtures/documents';
test('inspect, clean, verify and download Word and PDF locally', async ({ page }) => {
  await page.addInitScript(() => {
    const Native = window.Worker;
    class Observed extends Native {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        this.addEventListener('message', (event) => {
          if (event.data?.ok) {
            const state = window as unknown as Record<string, number>;
            state.__documentWorkerSuccess = (state.__documentWorkerSuccess || 0) + 1;
          }
        });
      }
    }
    Object.defineProperty(window, 'Worker', { value: Observed });
  });
  const requests: { url: string; method: string; body: string | null }[] = [];
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (r.url().startsWith('http'))
      requests.push({ url: r.url(), method: r.method(), body: r.postData() });
  });
  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Documents', exact: true })
    .click();
  await page.getByLabel('Upload document files', { exact: true }).setInputFiles([
    {
      name: 'private.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: Buffer.from(await wordFixture()),
    },
    { name: 'private.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdfFixture()) },
  ]);
  await expect(
    page.getByRole('button', { name: 'Inspect document private.pdf', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Inspect document private.docx', exact: true }).click();
  await expect(page.getByText('Private Author', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clean all documents', exact: true }).click();
  await expect(page.getByText('2 processed · Ready to download', { exact: true })).toBeVisible({
    timeout: 60000,
  });
  await expect(page.getByText('Document processed successfully.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'After', exact: true }).click();
  await expect(page.getByText('Private Author', { exact: true })).not.toBeVisible();
  let pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download document private.docx', exact: true }).click();
  let download = await pending;
  expect(download.suggestedFilename()).toBe('private-clean.docx');
  const word = await JSZip.loadAsync(await readFile((await download.path())!));
  expect(word.file('docProps/core.xml')).toBeNull();
  expect(await word.file('word/document.xml')!.async('string')).toBe(WORD_BODY);
  pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download document private.pdf', exact: true }).click();
  download = await pending;
  expect(download.suggestedFilename()).toBe('private-clean.pdf');
  const pdf = await PDFDocument.load(await readFile((await download.path())!), {
    updateMetadata: false,
  });
  expect(pdf.context.trailerInfo.Info).toBeUndefined();
  expect(pdf.catalog.has(PDFName.of('Metadata'))).toBe(false);
  expect(pdf.getPageCount()).toBe(1);
  expect(pdf.getForm().getTextField('public-field').getText()).toBe('Visible form value');
  pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download document ZIP', exact: true }).click();
  download = await pending;
  expect(download.suggestedFilename()).toBe('unmeta-clean-documents.zip');
  const batch = await JSZip.loadAsync(await readFile((await download.path())!));
  expect(Object.keys(batch.files)).toEqual(['private-clean.docx', 'private-clean.pdf']);
  for (const request of requests) {
    const url = new URL(request.url);
    expect(url.origin).toBe('http://127.0.0.1:3100');
    expect(['GET', 'HEAD']).toContain(request.method);
    expect(request.body).toBeNull();
    expect(url.href).not.toMatch(/private\.(pdf|docx)/i);
    expect(decodeURIComponent(url.href)).not.toContain('Private Author');
  }
  expect(errors).toEqual([]);
  expect(
    await page.evaluate(
      () => (window as unknown as Record<string, number>).__documentWorkerSuccess,
    ),
  ).toBeGreaterThanOrEqual(4);
  await page.getByRole('button', { name: 'Clear document workspace', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Choose documents', exact: true })).toBeVisible();
});
test('documents reject unsupported, signed, encrypted and oversized inputs on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#documents');
  const input = page.getByLabel('Upload document files', { exact: true });
  await input.setInputFiles({
    name: 'old.doc',
    mimeType: 'application/msword',
    buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
  });
  await expect(page.getByRole('alert').filter({ hasText: 'Legacy .doc' })).toBeVisible();
  await input.setInputFiles({
    name: 'signed.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdfFixture({ signed: true })),
  });
  await expect(page.getByRole('alert').filter({ hasText: 'signature fields' })).toBeVisible({
    timeout: 30000,
  });
  await input.setInputFiles({
    name: 'encrypted.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdfFixture({ encrypted: true })),
  });
  await expect(page.getByRole('alert').filter({ hasText: 'Encrypted' })).toBeVisible({
    timeout: 30000,
  });
  await input.setInputFiles({
    name: 'large.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.alloc(21 * 1024 * 1024),
  });
  await expect(page.getByRole('alert').filter({ hasText: '20 MB' })).toBeVisible();
  await input.setInputFiles({
    name: 'mobile.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: Buffer.from(await wordFixture()),
  });
  await page.getByRole('button', { name: 'Inspect document mobile.docx', exact: true }).click();
  await page.getByRole('button', { name: 'Clean document', exact: true }).click();
  await expect(page.getByText('Document processed successfully.', { exact: true })).toBeVisible({
    timeout: 60000,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('#documents').screenshot({ path: 'test-results/documents-mobile.png' });
});
test('pending document jobs can be cancelled and retried', async ({ page }) => {
  await page.addInitScript(() => {
    const Native = window.Worker;
    class DelayedWorker extends Native {
      postMessage(message: unknown) {
        setTimeout(() => super.postMessage(message), 500);
      }
    }
    Object.defineProperty(window, 'Worker', { value: DelayedWorker });
  });
  await page.goto('/#documents');
  await page.getByLabel('Upload document files', { exact: true }).setInputFiles([
    {
      name: 'one.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: Buffer.from(await wordFixture()),
    },
    {
      name: 'two.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: Buffer.from(await wordFixture()),
    },
  ]);
  await expect(
    page.getByRole('button', { name: 'Inspect document two.docx', exact: true }),
  ).toBeVisible({ timeout: 30000 });
  await page.getByRole('button', { name: 'Clean all documents', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel pending documents', exact: true }).click();
  await expect(page.getByText('1 processed · Ready to download', { exact: true })).toBeVisible({
    timeout: 30000,
  });
  await page.getByRole('button', { name: 'Clean all documents', exact: true }).click();
  await expect(page.getByText('2 processed · Ready to download', { exact: true })).toBeVisible({
    timeout: 30000,
  });
});
test('document drop and main-thread fallback work without workers', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'Worker', { value: undefined, configurable: true }),
  );
  await page.goto('/#documents');
  await page.evaluate(
    (bytes) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([new Uint8Array(bytes)], 'drop.docx', {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        }),
      );
      document
        .querySelector('.document-dropzone')!
        .dispatchEvent(
          new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }),
        );
    },
    Array.from(await wordFixture()),
  );
  await expect(
    page.getByRole('button', { name: 'Inspect document drop.docx', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Clean document', exact: true }).click();
  await expect(page.getByText('1 processed · Ready to download', { exact: true })).toBeVisible({
    timeout: 30000,
  });
});
