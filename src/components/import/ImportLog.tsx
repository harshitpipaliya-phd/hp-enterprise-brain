import './import.css';

interface ImportLogProps {
  logs: any[];
}

export default function ImportLog({ logs }: ImportLogProps) {
  const validLogs = Array.isArray(logs) ? logs : [];

  const getActionClass = (action: string) => {
    switch (action?.toLowerCase()) {
      case 'created':
        return 'imp-stat--ok';
      case 'updated':
        return 'imp-tag--info';
      case 'error':
        return 'imp-stat--bad';
      case 'duplicate':
        return 'imp-stat--warn';
      default:
        return '';
    }
  };

  return (
    <div className="imp-card">
      <h3 className="imp-h3">Import Log</h3>
      {validLogs.length === 0 ? (
        <div className="imp-empty">No logs available</div>
      ) : (
        <div className="imp-scroll">
          <table className="imp-table">
            <thead>
              <tr>
                <th scope="col">Row</th>
                <th scope="col">Action</th>
                <th scope="col">Message</th>
              </tr>
            </thead>
            <tbody>
              {validLogs.map((log, idx) => (
                <tr key={idx}>
                  <td className="imp-nowrap">{log.rowNumber ?? idx + 1}</td>
                  <td>
                    <span className={`imp-tag ${getActionClass(log.action)}`}>{log.action}</span>
                  </td>
                  <td>{log.message || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
