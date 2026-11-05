import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { PDFDocument, PDFName, PDFRawStream, PDFArray, PDFString, PDFHexString } from 'pdf-lib';
import { wordFixture, pdfFixture, WORD_BODY } from './fixtures/documents';
import { readDocx, cleanDocx } from '../src/lib/documents/docx';
import { readPDF, cleanPDF } from '../src/lib/documents/pdf';
import {
  sniffDocument,
  validateDocumentSize,
  validateArchive,
  documentName,
} from '../src/lib/documents/formats';
import { parseXML, packagePath } from '../src/lib/documents/xml';
import { readPart } from '../src/lib/documents/archive';
describe('document validation', () => {
  it('checks signatures, limits and legacy Office files', () => {
    expect(sniffDocument(new TextEncoder().encode('%PDF-1.7'))).toBe('pdf');
    expect(() => sniffDocument(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).toThrow('Legacy .doc');
    expect(() => sniffDocument(new TextEncoder().encode('not a PDF'))).toThrow('Unsupported');
    expect(() => validateDocumentSize(0)).toThrow('empty');
    expect(() => validateDocumentSize(21 * 1024 * 1024)).toThrow('20 MB');
    expect(documentName('../../a?.pdf', 'docx')).toBe('_.._a_-clean.docx');
  });
  it('rejects external entities and package traversal', () => {
    expect(() =>
      parseXML(
        new TextEncoder().encode(
          '<!DOCTYPE x [<!ENTITY x SYSTEM "file:///etc/passwd">]><x>&x;</x>',
        ),
        'Properties',
      ),
    ).toThrow('declarations');
    expect(() => parseXML(new TextEncoder().encode('<x><broken></x>'), 'Properties')).toThrow(
      'malformed',
    );
    expect(() => packagePath('', '../../secret')).toThrow('escapes');
    expect(packagePath('word/document.xml', '../docProps/core.xml')).toBe('docProps/core.xml');
  });
  it('rejects forged expanded sizes before decompressing', async () => {
    const input = await wordFixture(),
      bad = input.slice(),
      view = new DataView(bad.buffer);
    let offset = -1;
    for (let i = 0; i < bad.length - 46; i++)
      if (view.getUint32(i, true) === 0x02014b50) {
        offset = i;
        break;
      }
    view.setUint32(offset + 24, 200 * 1024 * 1024, true);
    expect(() => validateArchive(bad)).toThrow('expanded-size');
    expect(() => validateArchive(input.slice(0, -8))).toThrow('incomplete');
  });
});
describe('bounded document decompression', () => {
  it('stops expansion at the actual byte budget', async () => {
    const zip = new JSZip();
    zip.file('expanded.txt', 'a'.repeat(100000));
    const loaded = await JSZip.loadAsync(
      await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }),
    );
    await expect(readPart(loaded.file('expanded.txt')!, 1024)).rejects.toThrow('expanded-size');
  });
});
describe('Word metadata removal', () => {
  it('removes properties, thumbnails, timestamps, comments and references while preserving content', async () => {
    const input = await wordFixture(),
      before = await readDocx(input);
    expect(before.inspection.fields.some((f) => f.value === 'Private Author')).toBe(true);
    expect(before.inspection.fields.some((f) => f.value === 'Private Custom Value')).toBe(true);
    const result = await cleanDocx(input);
    expect(result.inspection.fields).toEqual([]);
    const zip = await JSZip.loadAsync(result.bytes);
    expect(zip.file('docProps/core.xml')).toBeNull();
    expect(zip.file('docProps/app.xml')).toBeNull();
    expect(zip.file('docProps/custom.xml')).toBeNull();
    expect(zip.file('docProps/thumbnail.png')).toBeNull();
    expect(await zip.file('word/document.xml')!.async('string')).toBe(WORD_BODY);
    expect(await zip.file('word/comments.xml')!.async('string')).toContain('Review Author');
    expect(await zip.file('_rels/.rels')!.async('string')).not.toContain('docProps');
    expect(await zip.file('[Content_Types].xml')!.async('string')).not.toContain('/docProps/');
    expect(validateArchive(result.bytes).comment).toBe('');
    for (const entry of Object.values(zip.files)) {
      expect(entry.date.toISOString()).toBe('1980-01-01T00:00:00.000Z');
      expect(entry.comment ?? '').toBe('');
    }
  });
  it('finds property parts outside the usual docProps folder', async () => {
    const result = await cleanDocx(await wordFixture({ customPath: true }));
    const zip = await JSZip.loadAsync(result.bytes);
    expect(zip.file('properties/personal.xml')).toBeNull();
    expect(result.inspection.fields).toEqual([]);
  });
  it('rejects generic ZIPs, macros and signed documents', async () => {
    const zip = new JSZip();
    zip.file('hello.txt', 'not Word');
    await expect(readDocx(await zip.generateAsync({ type: 'uint8array' }))).rejects.toThrow(
      'not a Word',
    );
    await expect(readDocx(await wordFixture({ macro: true }))).rejects.toThrow('macro-enabled');
    await expect(readDocx(await wordFixture({ signed: true }))).rejects.toThrow('Signed');
  });
});
function contentStreams(doc: PDFDocument) {
  const contents = doc.context.lookup(doc.getPage(0).node.get(PDFName.of('Contents')));
  const refs = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
  return refs.map((r) => Array.from((doc.context.lookup(r) as PDFRawStream).getContents()));
}
describe('PDF metadata removal', () => {
  it('removes Info, XMP, identifiers and orphan objects while retaining page content and forms', async () => {
    const input = await pdfFixture(),
      before = await readPDF(input);
    expect(before.inspection.fields.some((f) => f.value === 'Private Author')).toBe(true);
    expect(before.inspection.fields.filter((f) => f.category === 'PDF XMP')).toHaveLength(3);
    const result = await cleanPDF(input);
    expect(result.inspection.fields).toEqual([]);
    const original = await PDFDocument.load(input, { updateMetadata: false }),
      clean = await PDFDocument.load(result.bytes, { updateMetadata: false });
    expect(clean.context.trailerInfo.Info).toBeUndefined();
    expect(clean.getAuthor()).toBeUndefined();
    expect(clean.getTitle()).toBeUndefined();
    expect(clean.context.trailerInfo.ID).toBeUndefined();
    expect(clean.catalog.has(PDFName.of('Metadata'))).toBe(false);
    expect(clean.getPage(0).getSize()).toEqual(original.getPage(0).getSize());
    expect(contentStreams(clean)).toEqual(contentStreams(original));
    expect(clean.getForm().getTextField('public-field').getText()).toBe('Visible form value');
    for (const [, obj] of clean.context.enumerateIndirectObjects()) {
      if (obj instanceof PDFRawStream)
        expect(new TextDecoder().decode(obj.getContents())).not.toContain('PRIVATE_');
      if (obj instanceof PDFString || obj instanceof PDFHexString)
        expect(obj.decodeText()).not.toContain('PRIVATE_');
    }
  });
  it('rejects signed, encrypted and malformed PDFs', async () => {
    await expect(readPDF(await pdfFixture({ signed: true }))).rejects.toThrow('signature');
    await expect(readPDF(await pdfFixture({ encrypted: true }))).rejects.toThrow('Encrypted');
    await expect(readPDF(new TextEncoder().encode('%PDF-1.7\nnot a valid file'))).rejects.toThrow(
      'parsed safely',
    );
  });
});
