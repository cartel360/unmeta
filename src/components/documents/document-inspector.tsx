'use client';
import { useState } from 'react';
import { Check, Info, ScanLine, Download } from 'lucide-react';
import type { DocumentItem } from '@/types/document';
import { bytes } from '@/lib/image/formats';
import { download } from '@/lib/image/download';
import { Button } from '@/components/ui/button';
export function DocumentInspector({ item }: { item: DocumentItem }) {
  const [after, setAfter] = useState(false);
  const inspection = after && item.result ? item.result.inspection : item.inspection;
  const groups = Object.groupBy(inspection.fields, (f) => f.category);
  return (
    <section className="inspector" aria-label={`Metadata for ${item.file.name}`}>
      <div className="inspector-heading">
        <span>
          <ScanLine size={17} /> Document inspector
        </span>
        <span className="mono">{item.format.toUpperCase()}</span>
      </div>
      {item.result && (
        <div className="result-summary">
          <Check size={17} />
          <div>
            <strong>Document processed successfully.</strong>
            <p>
              {item.result.removed} previously detected{' '}
              {item.result.removed === 1 ? 'field' : 'fields'} absent from output ·{' '}
              {(item.result.duration / 1000).toFixed(2)} s<br />
              {bytes(item.file.size)} → {bytes(item.result.blob.size)} ·{' '}
              {item.result.inspection.fields.length} fields detected after cleaning
            </p>
          </div>
          <Button size="sm" onClick={() => download(item.result!.blob, item.result!.name)}>
            <Download size={14} /> Download
          </Button>
        </div>
      )}
      <div className="metadata-toolbar">
        <strong>Document metadata</strong>
        {item.result && (
          <div className="segmented">
            <button aria-pressed={!after} onClick={() => setAfter(false)}>
              Before
            </button>
            <button aria-pressed={after} onClick={() => setAfter(true)}>
              After
            </button>
          </div>
        )}
      </div>
      <div className="metadata-fields" tabIndex={0} aria-label="Detected document metadata">
        {!inspection.fields.length ? (
          <div className="metadata-empty">
            <Check size={20} />
            <div>
              No supported document metadata detected.
              <p>Other document content is outside these checks.</p>
            </div>
          </div>
        ) : (
          Object.entries(groups).map(([name, fields]) => (
            <div key={name} className="metadata-group">
              <h4>{name}</h4>
              <dl>
                {fields?.map((f) => (
                  <div key={f.key}>
                    <dt>{(f.label || f.key).replace(/([a-z])([A-Z])/g, '$1 $2')}</dt>
                    <dd>{f.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))
        )}
      </div>
      <div className="inspection-notes">
        <Info size={15} />
        <div>
          <strong>Inspection coverage</strong>
          <p>Checked: {inspection.checked.join(', ')}.</p>
          {inspection.notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      </div>
    </section>
  );
}
