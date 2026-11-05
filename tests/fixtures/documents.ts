import JSZip from 'jszip';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
export const WORD_BODY =
  '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Visible document body</w:t></w:r></w:p><w:ins w:id="1" w:author="Review Author"><w:r><w:t>Tracked content retained</w:t></w:r></w:ins></w:body></w:document>';
export async function wordFixture({
  customPath = false,
  signed = false,
  macro = false,
}: { customPath?: boolean; signed?: boolean; macro?: boolean } = {}) {
  const zip = new JSZip();
  const core = customPath ? 'properties/personal.xml' : 'docProps/core.xml';
  const type = macro
    ? 'application/vnd.ms-word.document.macroEnabled.main+xml'
    : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="${type}"/><Override PartName="/${core}" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/><Override PartName="/docProps/custom.xml" ContentType="application/vnd.openxmlformats-officedocument.custom-properties+xml"/></Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="r2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="${core}"/><Relationship Id="r3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/><Relationship Id="r4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties" Target="docProps/custom.xml"/><Relationship Id="r5" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail" Target="docProps/thumbnail.png"/></Relationships>`,
  );
  zip.file(
    core,
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>Private Author</dc:creator><dc:title>Private Title</dc:title><cp:lastModifiedBy>Private Editor</cp:lastModifiedBy></cp:coreProperties>',
  );
  zip.file(
    'docProps/app.xml',
    '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Private Application</Application><Company>Private Company</Company></Properties>',
  );
  zip.file(
    'docProps/custom.xml',
    '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><property name="PrivateCustom" fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="2"><vt:lpwstr>Private Custom Value</vt:lpwstr></property></Properties>',
  );
  zip.file('docProps/thumbnail.png', new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]));
  zip.file('word/document.xml', WORD_BODY);
  zip.file(
    'word/comments.xml',
    '<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:comment w:author="Review Author" w:id="0"><w:p><w:r><w:t>Review content retained</w:t></w:r></w:p></w:comment></w:comments>',
  );
  zip.file(
    'word/_rels/document.xml.rels',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="comments" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/></Relationships>',
  );
  zip.file('word/document.xml', WORD_BODY, { comment: 'Private entry comment' });
  if (signed) zip.file('_xmlsignatures/sig1.xml', '<Signature/>');
  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    comment: 'Private archive comment',
  });
}
export async function pdfFixture({
  signed = false,
  encrypted = false,
  orphan = true,
}: { signed?: boolean; encrypted?: boolean; orphan?: boolean } = {}) {
  const doc = await PDFDocument.create();
  doc.setAuthor('Private Author');
  doc.setTitle('Private Title');
  doc.setSubject('Private Subject');
  doc.setKeywords(['Private Keyword']);
  doc.setCreator('Private Application');
  doc.setProducer('Private Producer');
  doc.setCreationDate(new Date('2024-01-02T03:04:05Z'));
  doc.setModificationDate(new Date('2025-02-03T04:05:06Z'));
  const page = doc.addPage([400, 300]);
  page.drawText('Visible document body', { x: 30, y: 230, size: 14 });
  const metadata = doc.context.stream(
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">PRIVATE_XMP_VALUE</x:xmpmeta>',
    { Type: 'Metadata', Subtype: 'XML' },
  );
  doc.catalog.set(PDFName.of('Metadata'), doc.context.register(metadata));
  const pageMetadata = doc.context.stream(
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">PRIVATE_PAGE_XMP</x:xmpmeta>',
    { Type: 'Metadata', Subtype: 'XML' },
  );
  page.node.set(PDFName.of('Metadata'), doc.context.register(pageMetadata));
  if (orphan)
    doc.context.register(
      doc.context.stream('PRIVATE_ORPHAN_XMP', { Type: 'Metadata', Subtype: 'XML' }),
    );
  const info = doc.context.lookup(doc.context.trailerInfo.Info);
  if (info && 'set' in info)
    (info as import('pdf-lib').PDFDict).set(
      PDFName.of('PrivateCustom'),
      doc.context.register(PDFString.of('PRIVATE_INDIRECT_INFO')),
    );
  const form = doc.getForm(),
    field = form.createTextField('public-field');
  field.setText('Visible form value');
  field.addToPage(page, { x: 30, y: 150, width: 250, height: 30 });
  if (signed)
    doc.catalog.set(
      PDFName.of('TestSignature'),
      doc.context.register(doc.context.obj({ Type: 'Sig', ByteRange: [0, 10, 100, 20] })),
    );
  if (encrypted)
    doc.context.trailerInfo.Encrypt = doc.context.register(
      doc.context.obj({
        Filter: 'Standard',
        V: 1,
        R: 2,
        P: -4,
        O: PDFString.of('0'.repeat(32)),
        U: PDFString.of('0'.repeat(32)),
      }),
    );
  doc.context.trailerInfo.ID = doc.context.obj([
    PDFString.of('PRIVATE_DOCUMENT_ID'),
    PDFString.of('PRIVATE_DOCUMENT_ID'),
  ]);
  return doc.save({ useObjectStreams: true });
}
