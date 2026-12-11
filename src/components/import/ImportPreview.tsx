import './import.css';

interface ImportPreviewProps {
  previewData: any;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ImportPreview({ previewData, onConfirm, onCancel }: ImportPreviewProps) {
  const rows = Array.isArray(previewData?.rows) ? previewData.rows : [];

  const validCount = rows.filter((r: any) => r.status === 'valid').length;
  const invalidCount = rows.filter((r: any) => r.status === 'invalid').length;
  const duplicateCount = rows.filter((r: any) => r.status === 'duplicate').length;

  const statusClass = (status: string) => {
    switch (status) {
      case 'valid':
        return 'imp-stat--ok';
      case 'invalid':
        return 'imp-stat--bad';
      case 'duplicate':
        return 'imp-stat--warn';
      default:
        return '';
    }
  };

  return (
    <div className="imp-card">
      <h3 className="imp-h3">Preview</h3>

      <div className="imp-chips">
        <div className="imp-chip"><strong>Total:</strong> {rows.length}</div>
        <div className="imp-chip imp-stat--ok"><strong>Valid:</strong> {validCount}</div>
        <div className="imp-chip imp-stat--bad"><strong>Invalid:</strong> {invalidCount}</div>
        <div className="imp-chip imp-stat--warn"><strong>Duplicates:</strong> {duplicateCount}</div>
      </div>

      {rows.length === 0 ? (
        <div className="imp-empty">No rows to preview</div>
      ) : (
        <div className="imp-scroll" style={{ marginBottom: 'var(--space-4)' }}>
          <table className="imp-table">
            <thead>
              <tr>
                <th scope="col">Row</th>
                <th scope="col">Data</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row: any, idx: number) => {
                const status = row.status || 'valid';
                return (
                  <tr key={idx}>
                    <td className="imp-nowrap">{row.rowNumber ?? idx + 1}</td>
                    <td>
                      <div className="imp-data">{JSON.stringify(row.data || row)}</div>
                      {row.errorMessage && <div className="imp-row-err">{row.errorMessage}</div>}
                    </td>
                    <td>
                      <span className={`imp-tag ${statusClass(status)}`}>{status}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="imp-actions">
        <button type="button" className="u-btn u-btn-secondary" onClick={onCancel}>Cancel</button>
        <button type="button" className="u-btn u-btn-primary" onClick={onConfirm}>Confirm Import</button>
      </div>
    </div>
  );
}
