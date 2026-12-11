import './import.css';

interface ImportProgressProps {
  job: any;
}

export default function ImportProgress({ job }: ImportProgressProps) {
  const total = Number(job.totalRows ?? 0);
  const processed = Number(job.processedRows ?? 0);
  const success = Number(job.successCount ?? 0);
  const errors = Number(job.errorCount ?? 0);
  const duplicates = Number(job.duplicateCount ?? 0);
  const progress = total > 0 ? Math.round((processed / total) * 100) : 0;

  return (
    <div className="imp-card">
      <h3 className="imp-h3">Import Progress</h3>

      <div>
        <div className="imp-row-between">
          <span>{processed} / {total} rows</span>
          <span>{progress}%</span>
        </div>
        <div className="imp-bar-lg" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Import progress">
          <div style={{ width: `${progress}%` }} />
        </div>
      </div>

      <div className="imp-stats">
        <div className="imp-stat imp-stat--ok"><b>{success}</b>Success</div>
        <div className="imp-stat imp-stat--bad"><b>{errors}</b>Errors</div>
        <div className="imp-stat imp-stat--warn"><b>{duplicates}</b>Duplicates</div>
      </div>
    </div>
  );
}
