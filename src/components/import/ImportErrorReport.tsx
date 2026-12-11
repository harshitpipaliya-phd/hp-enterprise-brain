import './import.css';

interface ImportErrorReportProps {
  errors: any[];
}

export default function ImportErrorReport({ errors }: ImportErrorReportProps) {
  const validErrors = Array.isArray(errors) ? errors : [];

  return (
    <div className="imp-card">
      <h3 className="imp-h3">Error Report</h3>
      {validErrors.length === 0 ? (
        <div className="imp-empty">No errors reported</div>
      ) : (
        <div className="imp-scroll">
          <table className="imp-table">
            <thead>
              <tr>
                <th scope="col">Row</th>
                <th scope="col">Message</th>
              </tr>
            </thead>
            <tbody>
              {validErrors.map((err, idx) => (
                <tr key={idx}>
                  <td className="imp-nowrap" style={{ color: 'var(--feedback-error-content)' }}>{err.rowNumber ?? idx + 1}</td>
                  <td>{err.message || JSON.stringify(err)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
