import { DocumentWorkspace } from './document-workspace';
export function DocumentsSection() {
  return (
    <section
      className="section container documents-section"
      id="documents"
      aria-labelledby="documents-heading"
    >
      <div className="section-heading">
        <h2 id="documents-heading">Your documents. Less attached.</h2>
        <p>
          Clean supported metadata from Word documents and PDFs.
          <br />
          Keep your content and original format, with all processing on your device.
        </p>
      </div>
      <DocumentWorkspace />
      <p className="document-scope">
        Supports Word .docx and PDF. Removes document properties and supported PDF metadata,
        including author names and dates. Comments, tracked changes, visible content, and embedded
        files are not sanitized. Legacy .doc, macro-enabled, signed, and encrypted files are
        unsupported.
      </p>
    </section>
  );
}
