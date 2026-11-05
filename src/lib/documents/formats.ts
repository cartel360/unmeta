import type { DocumentFormat } from '@/types/document';
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;
export const MAX_EXPANDED_BYTES = 100 * 1024 * 1024;
export const MAX_PART_BYTES = 25 * 1024 * 1024;
export const MAX_XML_BYTES = 8 * 1024 * 1024;
export const MAX_PROPERTIES_BYTES = 2 * 1024 * 1024;
export const MAX_ENTRIES = 4096;
export function sniffDocument(bytes: Uint8Array): DocumentFormat {
  if (new TextDecoder('latin1').decode(bytes.subarray(0, 5)) === '%PDF-') return 'pdf';
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4) return 'docx';
  if ([0xd0, 0xcf, 0x11, 0xe0].every((n, i) => bytes[i] === n))
    throw new Error(
      'Legacy .doc and encrypted Office files are not supported. Save an unencrypted .docx copy in Word first.',
    );
  throw new Error('Unsupported document. Choose a PDF or a Word .docx file.');
}
export function validateDocumentSize(size: number) {
  if (!size) throw new Error('This file is empty.');
  if (size > MAX_DOCUMENT_BYTES) throw new Error('This document exceeds the 20 MB file limit.');
}
export function documentName(name: string, format: DocumentFormat) {
  return (
    (name
      .replace(/\.[^.]*$/, '')
      .replace(/[^a-zA-Z0-9_\- .]/g, '_')
      .replace(/^\.+/, '')
      .slice(0, 110) || 'document') + `-clean.${format}`
  );
}
/** Check the central directory before JSZip can inflate any archive entries. */
export function validateArchive(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let p = bytes.length - 22; p >= Math.max(0, bytes.length - 65557); p--) {
    if (
      v.getUint32(p, true) === 0x06054b50 &&
      p + 22 + v.getUint16(p + 20, true) === bytes.length
    ) {
      end = p;
      break;
    }
  }
  if (end < 0) throw new Error('This Word document has an incomplete ZIP directory.');
  if (v.getUint16(end + 4, true) || v.getUint16(end + 6, true))
    throw new Error('Multi-volume Word archives are not supported.');
  const count = v.getUint16(end + 10, true),
    offset = v.getUint32(end + 16, true),
    size = v.getUint32(end + 12, true);
  if (count === 65535 || offset === 0xffffffff || size === 0xffffffff)
    throw new Error('ZIP64 Word archives are not supported.');
  if (!count || count > MAX_ENTRIES || offset + size !== end)
    throw new Error('This Word archive is too complex or malformed.');
  let p = offset,
    total = 0;
  const names = new Set<string>();
  for (let i = 0; i < count; i++) {
    if (p + 46 > end || v.getUint32(p, true) !== 0x02014b50)
      throw new Error('Invalid Word ZIP directory.');
    const flags = v.getUint16(p + 8, true),
      method = v.getUint16(p + 10, true),
      expanded = v.getUint32(p + 24, true),
      nameSize = v.getUint16(p + 28, true),
      extra = v.getUint16(p + 30, true),
      comment = v.getUint16(p + 32, true),
      compressed = v.getUint32(p + 20, true),
      local = v.getUint32(p + 42, true);
    if (
      p + 46 + nameSize + extra + comment > end ||
      !nameSize ||
      local + 30 > offset ||
      compressed === 0xffffffff ||
      expanded === 0xffffffff
    )
      throw new Error('Invalid Word ZIP entry.');
    if (flags & 1) throw new Error('Encrypted Word documents are not supported.');
    if (![0, 8].includes(method)) throw new Error('Unsupported Word ZIP compression.');
    const name = new TextDecoder('utf-8', { fatal: true }).decode(
      bytes.subarray(p + 46, p + 46 + nameSize),
    );
    if (
      name.startsWith('/') ||
      name.includes('\\') ||
      name.includes('\0') ||
      name.includes(':') ||
      name.split('/').some((s) => s === '.' || s === '..') ||
      names.has(name.toLowerCase())
    )
      throw new Error('This Word archive contains ambiguous or unsafe part names.');
    names.add(name.toLowerCase());
    total += expanded;
    if (
      total > MAX_EXPANDED_BYTES ||
      expanded > MAX_PART_BYTES ||
      (/\.(xml|rels)$/i.test(name) && expanded > MAX_XML_BYTES)
    )
      throw new Error('This Word document exceeds the safe expanded-size limit.');
    if (
      v.getUint32(local, true) !== 0x04034b50 ||
      v.getUint16(local + 8, true) !== method ||
      v.getUint16(local + 6, true) !== flags
    )
      throw new Error('Conflicting Word ZIP headers.');
    const ln = v.getUint16(local + 26, true),
      le = v.getUint16(local + 28, true);
    if (
      local + 30 + ln + le + compressed > offset ||
      ln !== nameSize ||
      !bytes.subarray(local + 30, local + 30 + ln).every((n, j) => n === bytes[p + 46 + j])
    )
      throw new Error('Conflicting Word ZIP part names or sizes.');
    p += 46 + nameSize + extra + comment;
  }
  if (p !== end) throw new Error('Invalid Word ZIP directory size.');
  return {
    entries: count,
    expandedBytes: total,
    comment: new TextDecoder().decode(bytes.subarray(end + 22)),
  };
}
