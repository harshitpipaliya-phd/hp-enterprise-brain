import React, { useState, useEffect } from 'react';
import { api } from '../../api/imports';
import ImportPreview from './ImportPreview';
import './import.css';

interface ImportCenterProps {
  entityType: string;
  orgId: string;
}

export default function ImportCenter({ entityType, orgId }: ImportCenterProps) {
  const [file, setFile] = useState<File | null>(null);
  const [importType, setImportType] = useState<string>('csv');
  const [activeImports, setActiveImports] = useState<any[]>([]);
  const [previewData, setPreviewData] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadActiveImports();
  }, [orgId]);

  const loadActiveImports = async () => {
    try {
      const data = await api.getActiveImports(orgId);
      setActiveImports(data);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      setPreviewData(null);
    }
  };

  const handlePreview = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.previewImport(orgId, {
        entityType,
        importType,
        fileName: file.name,
      });
      setPreviewData(data);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    setLoading(true);
    setError(null);
    try {
      await api.startImport(orgId, {
        entityType,
        importType,
        fileName: file?.name,
        preview: previewData,
      });
      setFile(null);
      setPreviewData(null);
      loadActiveImports();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="imp-page">
      <h2 className="imp-title">Import Center</h2>

      <div className="imp-card">
        <h3 className="imp-h3">New Import</h3>

        <label className="imp-field">
          File
          <input type="file" onChange={handleFileChange} />
          {file && <span className="imp-hint">{file.name}</span>}
        </label>

        <label className="imp-field">
          Import Type
          <select value={importType} onChange={(e) => setImportType(e.target.value)}>
            <option value="csv">CSV</option>
            <option value="json">JSON</option>
            <option value="xlsx">Excel</option>
          </select>
        </label>

        <button type="button" className="u-btn u-btn-primary" onClick={handlePreview} disabled={!file || loading}>
          {loading ? 'Loading...' : 'Start Import'}
        </button>
      </div>

      {error && <div className="imp-error" role="alert">{error}</div>}

      {previewData && (
        <ImportPreview
          previewData={previewData}
          onConfirm={handleConfirm}
          onCancel={() => setPreviewData(null)}
        />
      )}

      <div>
        <h3 className="imp-h3">Active Imports</h3>
        {activeImports.length === 0 ? (
          <div className="imp-empty">No active imports</div>
        ) : (
          <div className="imp-scroll">
            <table className="imp-table">
              <thead>
                <tr>
                  <th scope="col">File</th>
                  <th scope="col">Type</th>
                  <th scope="col">Status</th>
                  <th scope="col">Progress</th>
                </tr>
              </thead>
              <tbody>
                {activeImports.map((imp) => (
                  <tr key={imp.id}>
                    <td>{imp.fileName}</td>
                    <td>{imp.entityType}</td>
                    <td><ImportStatus status={imp.status} /></td>
                    <td>
                      <ImportProgress status={imp.status} processed={Number(imp.processedRows ?? 0)} total={Number(imp.totalRows ?? 0)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * An import's status, said in words rather than shown as a raw enum.
 *
 * WHY THIS IS NOT COSMETIC. `queued` and `completed` rendered as bare lowercase
 * strings in the same column look equally final, and a queued job whose worker
 * is not running looks exactly like a finished one — which is how this
 * installation came to have a 388,401-row import sitting at 308,000 with nobody
 * aware it had stopped. Each state now says what it means for the DATA:
 * whether anything has been written yet, and whether more is coming.
 */
function ImportStatus({ status }: { status: string }) {
  const key = String(status ?? '').toLowerCase();

  const meta: Record<string, { label: string; detail: string; tone: string }> = {
    previewed: { label: 'Previewed', detail: 'Read and mapped. Nothing written yet.', tone: 'var(--content-secondary)' },
    queued: { label: 'Queued', detail: 'Accepted, not started. Needs a queue worker running.', tone: 'var(--content-secondary)' },
    processing: { label: 'Processing', detail: 'Writing rows now.', tone: 'var(--accent-intelligence-deep)' },
    completed: { label: 'Completed', detail: 'Every row written.', tone: 'var(--feedback-success-content, green)' },
    completed_with_errors: { label: 'Completed with errors', detail: 'Some rows were rejected — see the import log.', tone: 'var(--feedback-warning-content, darkorange)' },
    failed: { label: 'Failed', detail: 'Nothing usable was written.', tone: 'var(--feedback-error-content, crimson)' },
    cancelled: { label: 'Cancelled', detail: 'Stopped before completing.', tone: 'var(--content-tertiary)' },
  };

  const info = meta[key] ?? { label: status || 'Unknown', detail: '', tone: 'var(--content-secondary)' };

  return (
    <span className="imp-status" title={info.detail}>
      <strong style={{ color: info.tone }}>{info.label}</strong>
      {info.detail && <small>{info.detail}</small>}
    </span>
  );
}

/**
 * Progress that cannot be mistaken for completion.
 *
 * A queued job has processed zero rows, and "0 / 388,401" beside a bar at zero
 * is honest. A finished job shows its own total. The percentage is only drawn
 * when there is a total to divide by.
 */
function ImportProgress({ status, processed, total }: { status: string; processed: number; total: number }) {
  const pct = total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : null;
  const running = ['processing', 'queued'].includes(String(status).toLowerCase());

  return (
    <span>
      <span className="imp-progress-fig">
        {processed.toLocaleString()} / {total.toLocaleString()}
        {pct !== null && <> · {pct}%</>}
      </span>
      {pct !== null && (
        <span className={`imp-bar${running ? ' imp-bar--run' : ''}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Rows processed">
          <span style={{ width: `${pct}%` }} />
        </span>
      )}
    </span>
  );
}
