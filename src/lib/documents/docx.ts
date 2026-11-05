import JSZip from 'jszip';
import type { Field, Inspection } from '@/types/image';
import type { DocumentRead, DocumentProcessed } from '@/types/document';
import { validateArchive, MAX_PROPERTIES_BYTES } from './formats';
import { parseXML, serializeXML, packagePath, relationshipOwner } from './xml';
import { readPart } from './archive';
import { MAX_XML_BYTES } from './formats';
const CONTENT_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const MAIN_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
const PROPERTY_TYPES = new Set([
  'application/vnd.openxmlformats-package.core-properties+xml',
  'application/vnd.openxmlformats-officedocument.extended-properties+xml',
  'application/vnd.openxmlformats-officedocument.custom-properties+xml',
]);
const PROPERTY_REL =
  /(?:\/metadata\/core-properties|\/extended-properties|\/custom-properties|\/metadata\/thumbnail)$/;
const FIXED_DATE = new Date('1980-01-01T00:00:00Z');
async function loadPackage(bytes: Uint8Array) {
  const archive = validateArchive(bytes);
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new Error('This Word document could not be opened. Its ZIP structure may be damaged.');
  }
  const content = zip.file('[Content_Types].xml'),
    rootRels = zip.file('_rels/.rels');
  if (!content || !rootRels) throw new Error('This ZIP is not a Word .docx document.');
  const types = parseXML(await readPart(content, MAX_XML_BYTES), 'Content types');
  if (
    types.documentElement?.namespaceURI !== CONTENT_NS ||
    types.documentElement.localName !== 'Types'
  )
    throw new Error('Invalid Word content types.');
  const overrides = Array.from(types.getElementsByTagNameNS(CONTENT_NS, 'Override'));
  if (
    Object.keys(zip.files).some(
      (n) => /^_xmlsignatures\//i.test(n) || /vbaProject\.bin$/i.test(n),
    ) ||
    overrides.some((n) =>
      /macroEnabled|digital-signature/i.test(n.getAttribute('ContentType') ?? ''),
    )
  )
    throw new Error(
      'Signed or macro-enabled Word documents are not supported. Save an unsigned .docx copy first.',
    );
  const main = overrides.filter((n) => n.getAttribute('ContentType') === MAIN_TYPE);
  if (main.length !== 1) throw new Error('This archive is not a supported Word .docx document.');
  const mainPath = packagePath('', main[0].getAttribute('PartName') ?? '');
  const mainFile = zip.file(mainPath);
  if (!mainFile) throw new Error('This Word document is missing its main content.');
  const mainXML = parseXML(await readPart(mainFile, MAX_XML_BYTES), 'Word content');
  if (
    mainXML.documentElement?.localName !== 'document' ||
    ![
      'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
      'http://purl.oclc.org/ooxml/wordprocessingml/main',
    ].includes(mainXML.documentElement.namespaceURI ?? '')
  )
    throw new Error('Invalid Word document content.');
  const removed = new Set<string>();
  for (const n of overrides)
    if (PROPERTY_TYPES.has(n.getAttribute('ContentType') ?? ''))
      removed.add(packagePath('', n.getAttribute('PartName') ?? ''));
  for (const n of Object.keys(zip.files))
    if (/^docProps\/(core|app|custom)\.xml$/i.test(n) || /^docProps\/thumbnail\.[^/]+$/i.test(n))
      removed.add(n);
  const relations = new Map<string, ReturnType<typeof parseXML>>();
  let hasMainRelation = false;
  for (const entry of Object.values(zip.files))
    if (!entry.dir && entry.name.endsWith('.rels')) {
      const xml = parseXML(await readPart(entry, MAX_XML_BYTES), 'Document relationships');
      if (
        xml.documentElement?.namespaceURI !== REL_NS ||
        xml.documentElement.localName !== 'Relationships'
      )
        throw new Error('Invalid Word relationships.');
      const owner = relationshipOwner(entry.name);
      relations.set(entry.name, xml);
      for (const rel of Array.from(xml.getElementsByTagNameNS(REL_NS, 'Relationship'))) {
        const type = rel.getAttribute('Type') ?? '',
          target = rel.getAttribute('Target') ?? '',
          external = rel.getAttribute('TargetMode') === 'External';
        if (/digital-signature/.test(type))
          throw new Error('Signed Word documents are not supported.');
        if (PROPERTY_REL.test(type)) {
          if (!external) removed.add(packagePath(owner, target));
        }
        if (
          entry.name === '_rels/.rels' &&
          /\/officeDocument$/.test(type) &&
          !external &&
          packagePath(owner, target) === mainPath
        )
          hasMainRelation = true;
      }
    }
  if (!hasMainRelation)
    throw new Error('This Word document has no valid main-content relationship.');
  // Related sidecar relationship parts belong to the removed metadata parts.
  for (const part of [...removed]) {
    const slash = part.lastIndexOf('/');
    removed.add(`${part.slice(0, slash + 1)}_rels/${part.slice(slash + 1)}.rels`);
  }
  const fields: Field[] = [];
  const add = (key: string, category: string, value: string, label?: string) => {
    if (fields.length >= 512)
      throw new Error('This document has too many properties to inspect safely.');
    fields.push({ key, category, value: value.slice(0, 4000), label });
  };
  for (const part of removed) {
    const entry = zip.file(part);
    if (!entry || entry.dir || part.endsWith('.rels')) continue;
    if (!part.toLowerCase().endsWith('.xml')) {
      add(`docx:${part}`, 'Document thumbnail', 'Embedded document preview', 'Document thumbnail');
      continue;
    }
    const data = await readPart(entry, MAX_PROPERTIES_BYTES);
    if (data.length > MAX_PROPERTIES_BYTES)
      throw new Error('Document properties exceed the inspection size limit.');
    const xml = parseXML(data, 'Document properties');
    const category = /custom/i.test(part)
      ? 'Custom properties'
      : /app/i.test(part)
        ? 'Application properties'
        : 'Document properties';
    let count = 0;
    for (let child = xml.documentElement?.firstChild; child; child = child.nextSibling) {
      if (child.nodeType !== 1) continue;
      const element = child as import('@xmldom/xmldom').Element;
      const value = (element.textContent ?? '').trim();
      if (value) {
        add(
          `docx:${part}:${element.getAttribute('name') || element.localName}:${count++}`,
          category,
          value,
          element.getAttribute('name') || element.localName || element.nodeName,
        );
      }
    }
    if (!count) add(`docx:${part}:container`, category, 'Document property part present');
  }
  if (archive.comment)
    add('docx:archive-comment', 'Archive properties', archive.comment, 'Archive comment');
  let timestamps = 0;
  for (const entry of Object.values(zip.files)) {
    if (entry.comment)
      add(
        `docx:comment:${entry.name}`,
        'Archive properties',
        entry.comment,
        `Entry comment (${entry.name})`,
      );
    if (entry.date.getTime() !== FIXED_DATE.getTime()) timestamps++;
  }
  if (timestamps)
    add(
      'docx:archive-timestamps',
      'Archive properties',
      `${timestamps} entries contain source timestamps`,
      'Source archive timestamps',
    );
  const inspection: Inspection = {
    fields,
    checked: [
      'Core document properties',
      'Extended application properties',
      'Custom document properties',
      'Document thumbnails',
      'ZIP comments and timestamps',
    ],
    notes: [
      'Comments, tracked changes, revision authors, custom XML, hidden text, hyperlinks, and metadata inside embedded files are not checked or removed.',
      'Document contents and formatting are retained. Word may add document properties again when you save the cleaned file.',
    ],
  };
  return {
    zip,
    types,
    relations,
    removed,
    inspection,
    details: { parts: Object.values(zip.files).filter((e) => !e.dir).length },
  };
}
export async function readDocx(bytes: Uint8Array): Promise<DocumentRead> {
  const p = await loadPackage(bytes);
  return { inspection: p.inspection, details: p.details };
}
export async function cleanDocx(bytes: Uint8Array): Promise<DocumentProcessed> {
  const p = await loadPackage(bytes);
  for (const n of Array.from(p.types.getElementsByTagNameNS(CONTENT_NS, 'Override')))
    if (p.removed.has(packagePath('', n.getAttribute('PartName') ?? '')))
      n.parentNode?.removeChild(n);
  const modified = new Map<string, string>([['[Content_Types].xml', serializeXML(p.types)]]);
  for (const [part, xml] of p.relations) {
    if (p.removed.has(part)) continue;
    const owner = relationshipOwner(part);
    for (const rel of Array.from(xml.getElementsByTagNameNS(REL_NS, 'Relationship'))) {
      const type = rel.getAttribute('Type') ?? '',
        external = rel.getAttribute('TargetMode') === 'External';
      if (
        PROPERTY_REL.test(type) ||
        (!external && p.removed.has(packagePath(owner, rel.getAttribute('Target') ?? '')))
      )
        rel.parentNode?.removeChild(rel);
    }
    modified.set(part, serializeXML(xml));
  }
  const output = new JSZip();
  for (const entry of Object.values(p.zip.files)) {
    if (entry.dir || p.removed.has(entry.name)) continue;
    output.file(
      entry.name,
      modified.get(entry.name) ??
        (await readPart(entry, /\.(xml|rels)$/i.test(entry.name) ? MAX_XML_BYTES : undefined)),
      {
        date: FIXED_DATE,
        comment: '',
        createFolders: false,
      },
    );
  }
  const encoded = await output.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    comment: '',
  });
  const verified = await readDocx(encoded);
  if (verified.inspection.fields.length)
    throw new Error(
      'The cleaned Word document still contains supported metadata. No download was created.',
    );
  return { ...verified, bytes: encoded };
}
