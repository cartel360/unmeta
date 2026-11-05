import { DOMParser, XMLSerializer, type Document } from '@xmldom/xmldom';
import { MAX_XML_BYTES } from './formats';
export function parseXML(bytes: Uint8Array, label: string): Document {
  if (bytes.length > MAX_XML_BYTES) throw new Error(`${label} exceeds the XML size limit.`);
  let encoding = 'utf-8';
  if ((bytes[0] === 255 && bytes[1] === 254) || (bytes[0] === 60 && bytes[1] === 0))
    encoding = 'utf-16le';
  else if ((bytes[0] === 254 && bytes[1] === 255) || (bytes[0] === 0 && bytes[1] === 60))
    encoding = 'utf-16be';
  let text: string;
  try {
    text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`${label} uses an unsupported XML encoding.`);
  }
  if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(text))
    throw new Error(`${label} contains unsupported XML declarations.`);
  const declared = text.match(/^\s*<\?xml[^>]*encoding\s*=\s*["']([^"']+)/i)?.[1];
  if (declared && !/^utf-?(8|16|16le|16be)$/i.test(declared))
    throw new Error(`${label} uses an unsupported XML encoding.`);
  try {
    const doc = new DOMParser({
      onError: () => {
        throw new Error('Invalid XML');
      },
    }).parseFromString(text, 'application/xml');
    if (!doc.documentElement) throw new Error('Missing root');
    return doc;
  } catch {
    throw new Error(`${label} contains malformed XML.`);
  }
}
export function serializeXML(doc: Document) {
  const xml = new XMLSerializer().serializeToString(doc);
  return xml.replace(/^(\s*<\?xml[^>]*encoding\s*=\s*["'])[^"']+(["'])/i, '$1UTF-8$2');
}
export function packagePath(owner: string, target: string) {
  let decoded: string;
  try {
    decoded = decodeURIComponent(target.split('#')[0]);
  } catch {
    throw new Error('Invalid document relationship target.');
  }
  if (/[\\\0]/.test(decoded) || /^[a-z][a-z\d+.-]*:/i.test(decoded) || decoded.includes('?'))
    throw new Error('Unsupported document relationship target.');
  const segments = (
      decoded.startsWith('/') ? decoded : owner.slice(0, owner.lastIndexOf('/') + 1) + decoded
    ).split('/'),
    out: string[] = [];
  for (const segment of segments) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      if (!out.length) throw new Error('Document relationship escapes its package.');
      out.pop();
    } else out.push(segment);
  }
  return out.join('/');
}
export function relationshipOwner(part: string) {
  if (part === '_rels/.rels') return '';
  const match = part.match(/^(.*\/)?_rels\/([^/]+)\.rels$/);
  if (!match) throw new Error('Invalid document relationship location.');
  return (match[1] ?? '') + match[2];
}
