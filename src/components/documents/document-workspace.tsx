'use client';
import { useRef, useState } from 'react';
import {
  FileText,
  Upload,
  Plus,
  Trash2,
  X,
  ScanLine,
  Download,
  Check,
  LoaderCircle,
  Square,
  LockKeyhole,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';
import { useDocumentWorkspace } from '@/hooks/use-document-workspace';
import { bytes } from '@/lib/image/formats';
import { download, downloadZip } from '@/lib/image/download';
import { Button } from '@/components/ui/button';
import { DocumentInspector } from './document-inspector';
export function DocumentWorkspace() {
  const ws = useDocumentWorkspace(),
    input = useRef<HTMLInputElement>(null),
    depth = useRef(0);
  const [drag, setDrag] = useState(false),
    [selected, setSelected] = useState<string>(),
    [zip, setZip] = useState<number | null>(null);
  const completed = ws.items.filter((i) => i.result),
    item = ws.items.find((i) => i.id === selected),
    locked = ws.busy || ws.adding || zip !== null;
  const choose = () => input.current?.click();
  async function zipAll() {
    setZip(0);
    try {
      await downloadZip(ws.items, setZip, 'unmeta-clean-documents.zip');
    } catch {
      ws.setErrors([
        'Unable to create the ZIP. Download documents individually or try a smaller batch.',
      ]);
    } finally {
      setZip(null);
    }
  }
  return (
    <div className="tool-shell document-shell">
      <div className="tool-top">
        <span>
          <span className="status-dot" /> YOUR DOCUMENT WORKSPACE
        </span>
        <span className="local-label">
          <LockKeyhole size={12} /> Local only
        </span>
      </div>
      <input
        ref={input}
        hidden
        type="file"
        multiple
        accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        aria-label="Upload document files"
        onChange={(e) => {
          void ws.add(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      {!ws.items.length ? (
        <div className="upload-wrap">
          <div
            className={`dropzone document-dropzone ${drag ? 'dragging' : ''}`}
            onDragEnter={(e) => {
              e.preventDefault();
              depth.current++;
              setDrag(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              if (--depth.current <= 0) setDrag(false);
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              depth.current = 0;
              setDrag(false);
              void ws.add(Array.from(e.dataTransfer.files));
            }}
          >
            <div className="document-upload-icon">
              <FileText size={34} />
            </div>
            <h3>
              {ws.adding
                ? 'Inspecting your documents…'
                : drag
                  ? 'Drop your documents here.'
                  : 'The document. Without the details.'}
            </h3>
            <p>Remove supported author, application, date, and custom properties.</p>
            <Button onClick={choose} disabled={locked}>
              <Upload size={16} />
              {ws.adding ? 'Inspecting…' : 'Choose documents'}
            </Button>
            <div className="file-types">
              <span>DOCX</span>
              <span>PDF</span>
              <i />
              Up to 20 MB per document
            </div>
          </div>
          <div className="upload-bottom">
            <span>
              <LockKeyhole size={13} /> Processed entirely in this browser.
            </span>
            <span>Originals stay unchanged.</span>
          </div>
        </div>
      ) : (
        <div className="workspace-content">
          <div className="workspace-toolbar">
            <div>
              <h3>
                Your documents <span>{ws.items.length}</span>
              </h3>
              <p>
                {completed.length
                  ? `${completed.length} processed · Ready to download`
                  : 'Inspect the properties, then create a cleaned copy.'}
              </p>
            </div>
            <div>
              <Button variant="secondary" size="sm" disabled={locked} onClick={choose}>
                <Plus size={14} /> Add documents
              </Button>
              <Button
                variant="ghost"
                size="icon"
                disabled={locked}
                aria-label="Clear document workspace"
                onClick={() => {
                  ws.clear();
                  setSelected(undefined);
                }}
              >
                <Trash2 size={16} />
              </Button>
            </div>
          </div>
          <div className="image-list">
            {ws.items.map((i) => (
              <div key={i.id} className={`image-row ${selected === i.id ? 'selected' : ''}`}>
                <button
                  className="image-select"
                  aria-label={`Inspect document ${i.file.name}`}
                  aria-expanded={selected === i.id}
                  onClick={() => setSelected(selected === i.id ? undefined : i.id)}
                >
                  <span className="document-file-icon">
                    <FileText size={24} />
                  </span>
                  <span>
                    <strong>{i.file.name}</strong>
                    <small>
                      {i.format.toUpperCase()} <span>·</span> {bytes(i.file.size)} <span>·</span>{' '}
                      {i.details.pages
                        ? `${i.details.pages} ${i.details.pages === 1 ? 'page' : 'pages'}`
                        : `${i.details.parts} parts`}
                    </small>
                    <span className={`file-status ${i.status === 'error' ? 'error-text' : ''}`}>
                      {i.status === 'done' ? (
                        <>
                          <Check size={12} />
                          Processed · {bytes(i.result!.blob.size)}
                        </>
                      ) : i.status === 'processing' ? (
                        <>
                          <LoaderCircle className="spin" size={12} />
                          Cleaning…
                        </>
                      ) : i.status === 'queued' ? (
                        'Waiting…'
                      ) : i.status === 'error' ? (
                        i.error
                      ) : (
                        `${i.inspection.fields.length} supported metadata ${i.inspection.fields.length === 1 ? 'field' : 'fields'} detected`
                      )}
                    </span>
                  </span>
                </button>
                <div className="row-actions">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`View document metadata for ${i.file.name}`}
                    onClick={() => setSelected(selected === i.id ? undefined : i.id)}
                  >
                    <ScanLine size={16} />
                  </Button>
                  {i.result ? (
                    <Button
                      variant="secondary"
                      size="icon"
                      aria-label={`Download document ${i.file.name}`}
                      onClick={() => download(i.result!.blob, i.result!.name)}
                    >
                      <Download size={16} />
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={locked}
                      onClick={() => void ws.run(undefined, i.id)}
                    >
                      {i.status === 'error' ? 'Retry' : 'Clean'}
                      <ArrowRight size={13} />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={locked}
                    aria-label={`Remove document ${i.file.name}`}
                    onClick={() => ws.remove(i.id)}
                  >
                    <X size={15} />
                  </Button>
                </div>
              </div>
            ))}
          </div>
          {item && <DocumentInspector key={item.id} item={item} />}
          {ws.busy && (
            <div className="batch-progress" role="status">
              <progress
                aria-label="Documents processed"
                max={ws.items.length}
                value={ws.items.filter((i) => i.status === 'done' || i.status === 'error').length}
              />
              <span>
                Cleaning documents — cancellation stops pending files after the current document
                finishes.
              </span>
            </div>
          )}
          <div className="workspace-bottom">
            <span>
              <LockKeyhole size={13} /> Original format preserved
            </span>
            <div>
              {ws.busy ? (
                <Button variant="secondary" size="sm" onClick={ws.cancel}>
                  <Square size={12} />
                  Cancel pending documents
                </Button>
              ) : (
                <>
                  {completed.length > 0 && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={locked}
                      onClick={() => void zipAll()}
                    >
                      <Download size={14} />
                      {zip !== null ? `Creating ZIP ${Math.round(zip)}%` : 'Download document ZIP'}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    disabled={locked || completed.length === ws.items.length}
                    onClick={() => void ws.run(undefined)}
                  >
                    <ScanLine size={14} />
                    {ws.items.length > 1 ? 'Clean all documents' : 'Clean document'}
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {ws.errors.length > 0 && (
        <div className="upload-errors" role="alert">
          <AlertCircle size={17} />
          <div>
            {ws.errors.map((e, i) => (
              <p key={i}>{e}</p>
            ))}
          </div>
          <button aria-label="Dismiss document errors" onClick={() => ws.setErrors([])}>
            <X size={16} />
          </button>
        </div>
      )}
      <div className="tool-footnote">
        <span>
          <Check size={12} /> No uploads. No accounts. No saved documents.
        </span>
        <span>DOCX + PDF</span>
      </div>
      <div className="sr-only" aria-live="polite">
        {ws.adding
          ? 'Inspecting documents.'
          : ws.busy
            ? 'Cleaning documents.'
            : `${ws.items.length} documents. ${completed.length} processed. ${ws.items.filter((i) => i.status === 'error').length} failed.`}
      </div>
    </div>
  );
}
