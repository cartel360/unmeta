import {
  PDFDocument,
  PDFDict,
  PDFArray,
  PDFRef,
  PDFStream,
  PDFName,
  PDFString,
  PDFHexString,
  type PDFObject,
} from 'pdf-lib';
import type { Field, Inspection } from '@/types/image';
import type { DocumentRead, DocumentProcessed } from '@/types/document';
async function loadPDF(bytes: Uint8Array) {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, {
      updateMetadata: false,
      ignoreEncryption: false,
      throwOnInvalidObject: true,
      parseSpeed: 100,
    });
  } catch (e) {
    if (e instanceof Error && /encrypt/i.test(e.message))
      throw new Error('Encrypted PDFs are not supported. Export an unencrypted copy first.');
    throw new Error('This PDF could not be parsed safely. It may be damaged or unsupported.');
  }
  if (doc.isEncrypted) throw new Error('Encrypted PDFs are not supported.');
  let pageCount: number;
  try {
    if (!doc.catalog) throw new Error('Missing catalog');
    pageCount = doc.getPageCount();
  } catch {
    throw new Error('This PDF could not be parsed safely. Its page tree is invalid.');
  }
  const objects = doc.context.enumerateIndirectObjects();
  if (objects.length > 100000 || pageCount > 500 || !pageCount)
    throw new Error('PDFs are limited to 500 pages and 100,000 objects.');
  const fields: Field[] = [];
  const dictionaries = new Set<PDFDict>(),
    seen = new Set<PDFObject>();
  let visited = 0;
  const visit = (object: PDFObject | undefined, depth = 0) => {
    if (!object || seen.has(object)) return;
    if (depth > 100 || ++visited > 500000)
      throw new Error('This PDF is too complex to inspect safely.');
    seen.add(object);
    if (object instanceof PDFRef) return; // Every indirect object is visited separately below.
    if (object instanceof PDFStream) {
      visit(object.dict, depth + 1);
      return;
    }
    if (object instanceof PDFDict) {
      dictionaries.add(object);
      if (
        object.has(PDFName.of('ByteRange')) ||
        object.get(PDFName.of('Type')) === PDFName.of('Sig') ||
        object.get(PDFName.of('FT')) === PDFName.of('Sig')
      )
        throw new Error(
          'PDF signature fields are not supported. Use an unsigned copy without signature fields.',
        );
      for (const [, value] of object.entries()) visit(value, depth + 1);
    }
    if (object instanceof PDFArray)
      for (let i = 0; i < object.size(); i++) visit(object.get(i), depth + 1);
  };
  for (const [, object] of objects) visit(object);
  const info = doc.context.lookup(doc.context.trailerInfo.Info);
  if (info) {
    if (
      !(info instanceof PDFDict) ||
      info === doc.catalog ||
      ['/Page', '/Pages', '/Catalog'].includes(info.get(PDFName.of('Type'))?.toString() ?? '')
    )
      throw new Error('This PDF has an unsupported information dictionary.');
    for (const [key, raw] of info.entries()) {
      const value = doc.context.lookup(raw);
      fields.push({
        key: `pdf:info:${key.decodeText()}`,
        label: key.decodeText(),
        category: 'PDF document properties',
        value: (value instanceof PDFString || value instanceof PDFHexString
          ? value.decodeText()
          : (value?.toString() ?? '')
        ).slice(0, 4000),
      });
      if (fields.length > 512) throw new Error('This PDF has too many document properties.');
    }
  }
  if (doc.context.trailerInfo.ID)
    fields.push({
      key: 'pdf:document-id',
      label: 'Document identifiers',
      category: 'PDF identifiers',
      value: 'Document file identifiers present',
    });
  const metadata = new Set<PDFObject>();
  for (const dict of dictionaries) {
    const raw = dict.get(PDFName.of('Metadata'));
    if (raw) {
      const stream = doc.context.lookup(raw);
      if (!(stream instanceof PDFStream))
        throw new Error('This PDF has a malformed metadata reference.');
      metadata.add(stream);
    }
  }
  for (const [, obj] of objects)
    if (obj instanceof PDFStream && obj.dict.get(PDFName.of('Type')) === PDFName.of('Metadata'))
      metadata.add(obj);
  if (fields.length + metadata.size > 1024)
    throw new Error('This PDF has too many metadata records to inspect safely.');
  let i = 0;
  for (const unused of metadata) {
    void unused;
    fields.push({
      key: `pdf:xmp:${i++}`,
      label: `XMP stream ${i}`,
      category: 'PDF XMP',
      value: 'XMP metadata stream present (individual XMP fields not checked)',
    });
  }
  const inspection: Inspection = {
    fields,
    checked: [
      'PDF document information dictionary',
      'PDF XMP metadata stream indicators',
      'PDF file identifiers',
    ],
    notes: [
      'Individual XMP fields are not parsed. Detected metadata streams are removed as complete objects.',
      'Visible text, annotations and comment authors, form values, attachments and their metadata, and pixel-based watermarks are not checked or removed.',
      'Signed and encrypted PDFs are not supported. Rewriting can change linearization and PDF/A conformance; verify the output before archiving.',
    ],
  };
  return { doc, dictionaries, inspection, details: { pages: pageCount } };
}
export async function readPDF(bytes: Uint8Array): Promise<DocumentRead> {
  const p = await loadPDF(bytes);
  return { inspection: p.inspection, details: p.details };
}
export async function cleanPDF(bytes: Uint8Array): Promise<DocumentProcessed> {
  const { doc, dictionaries } = await loadPDF(bytes);
  delete doc.context.trailerInfo.Info;
  delete doc.context.trailerInfo.ID;
  for (const dict of dictionaries) dict.delete(PDFName.of('Metadata'));
  // Serialize only objects reachable from the catalog. This discards original Info/XMP
  // objects, old object streams, and incremental-history objects instead of hiding pointers.
  const reachable = new Set<PDFRef>(),
    seen = new Set<PDFObject>();
  let visited = 0;
  const mark = (object: PDFObject | undefined, depth = 0) => {
    if (!object || seen.has(object)) return;
    if (depth > 200 || ++visited > 500000)
      throw new Error('This PDF is too complex to rewrite safely.');
    seen.add(object);
    if (object instanceof PDFRef) {
      reachable.add(object);
      mark(doc.context.lookup(object), depth + 1);
    } else if (object instanceof PDFStream) mark(object.dict, depth + 1);
    else if (object instanceof PDFDict)
      for (const [, value] of object.entries()) mark(value, depth + 1);
    else if (object instanceof PDFArray)
      for (let i = 0; i < object.size(); i++) mark(object.get(i), depth + 1);
  };
  mark(doc.context.trailerInfo.Root);
  for (const [ref] of doc.context.enumerateIndirectObjects())
    if (!reachable.has(ref)) doc.context.delete(ref);
  const encoded = await doc.save({
    useObjectStreams: true,
    addDefaultPage: false,
    objectsPerTick: 50,
    updateFieldAppearances: false,
  });
  const verified = await readPDF(encoded);
  if (verified.inspection.fields.length)
    throw new Error('The cleaned PDF still contains supported metadata. No download was created.');
  return { ...verified, bytes: encoded };
}
