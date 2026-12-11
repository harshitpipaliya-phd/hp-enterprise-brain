import { useMemo, useState } from 'react';
import { Plug, Save } from 'lucide-react';
import { dbConnectorApi } from '../../../api/dbConnector';
import type { ConnectionInput, DbConnection, DriverInfo, SslMode, TestResult } from '../../../api/dbConnector';
import { ErrorBanner, Field, Notice } from './parts';
import { errorInfo, type ErrorInfo } from './helpers';

interface Props {
  drivers: DriverInfo[];
  connection?: DbConnection | null;
  onSaved: (c: DbConnection) => void;
  onCancel: () => void;
}

export default function ConnectionForm({ drivers, connection, onSaved, onCancel }: Props) {
  const editing = !!connection;
  const firstAvailable = drivers.find((d) => d.available)?.driver ?? drivers[0]?.driver ?? '';
  const [name, setName] = useState(connection?.name ?? '');
  const [driverKey, setDriverKey] = useState(connection?.driver ?? firstAvailable);
  const driver = useMemo(() => drivers.find((d) => d.driver === driverKey), [drivers, driverKey]);
  const [host, setHost] = useState(connection?.host ?? '');
  const [port, setPort] = useState<string>(String(connection?.port ?? driver?.default_port ?? ''));
  const [database, setDatabase] = useState(connection?.database ?? '');
  const [schema, setSchema] = useState(connection?.schema ?? '');
  const [username, setUsername] = useState('');
  // Held only between keystroke and request completion; cleared in every finally.
  const [password, setPassword] = useState('');
  const [sslMode, setSslMode] = useState<SslMode>(connection?.options?.ssl_mode ?? 'preferred');
  const [sslCa, setSslCa] = useState(connection?.options?.ssl_ca ?? '');
  const [timeout, setTimeoutSec] = useState(String(connection?.options?.connect_timeout ?? 10));
  const [busy, setBusy] = useState<'test' | 'save' | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [test, setTest] = useState<TestResult | null>(null);

  const isFile = !!driver?.is_file;
  const changeDriver = (key: string) => {
    setDriverKey(key);
    const d = drivers.find((x) => x.driver === key);
    setPort(d?.default_port ? String(d.default_port) : '');
    setTest(null);
  };

  const options = () => ({
    ...(isFile ? {} : { ssl_mode: sslMode, ...(sslCa.trim() ? { ssl_ca: sslCa.trim() } : {}) }),
    connect_timeout: Number(timeout) || 10,
  });

  const input = (): ConnectionInput => ({
    name: name.trim() || undefined, driver: driverKey, host: isFile ? '' : host.trim(), port: isFile || !port ? null : Number(port),
    database: database.trim(), ...(driver?.uses_schema && schema.trim() ? { schema: schema.trim() } : {}),
    username: isFile ? '' : username.trim(), password: isFile ? '' : password, options: options(),
  });

  const rotating = editing && (password !== '' || username.trim() !== '');
  const missing = !driverKey || !database.trim() || (!isFile && !host.trim()) || (!editing && !isFile && (!username.trim() || !password));

  const runTest = async () => {
    setBusy('test'); setError(null); setTest(null);
    try {
      setTest(editing && !rotating ? await dbConnectorApi.test(connection!.id) : await dbConnectorApi.testInput(input()));
    } catch (e) { setError(errorInfo(e)); } finally { setPassword(''); setBusy(null); }
  };

  const save = async () => {
    setBusy('save'); setError(null);
    try {
      if (editing) {
        const patch: Partial<ConnectionInput> = { name: name.trim(), host: isFile ? '' : host.trim(), port: isFile || !port ? null : Number(port), database: database.trim(), options: options() };
        if (driver?.uses_schema) patch.schema = schema.trim();
        if (rotating) { patch.username = username.trim(); patch.password = password; }
        onSaved((await dbConnectorApi.update(connection!.id, patch)).connection);
      } else {
        onSaved((await dbConnectorApi.create(input())).connection);
      }
    } catch (e) { setError(errorInfo(e)); } finally { setPassword(''); setBusy(null); }
  };

  return (
    <form className="dbc-card" onSubmit={(e) => { e.preventDefault(); if (!missing) void save(); }} autoComplete="off" aria-label={editing ? 'Edit connection' : 'Add connection'}>
      <h3>{editing ? `Edit ${connection!.name}` : 'Add a database connection'}</h3>
      <p className="dbc-muted">Use a read-only database user. Credentials are encrypted on the server and are never shown again.</p>
      <div className="dbc-form">
        <Field label="Connection name"><input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. School ERP (production)" /></Field>
        <Field label="Database type">
          <select value={driverKey} onChange={(e) => changeDriver(e.target.value)} disabled={editing}>
            {drivers.map((d) => <option key={d.driver} value={d.driver} disabled={!d.available}>{d.label}{d.available ? '' : ` — unavailable${d.unavailable_reason ? `: ${d.unavailable_reason}` : ''}`}</option>)}
          </select>
        </Field>
        {!isFile && <Field label="Host"><input type="text" value={host} onChange={(e) => setHost(e.target.value)} placeholder="db.example.com" required /></Field>}
        {!isFile && <Field label="Port"><input type="number" min={1} max={65535} value={port} onChange={(e) => setPort(e.target.value)} /></Field>}
        <Field label={isFile ? 'Database file name' : 'Database name'}><input type="text" value={database} onChange={(e) => setDatabase(e.target.value)} required /></Field>
        {driver?.uses_schema && <Field label="Schema" hint="Optional. Leave blank for the default schema."><input type="text" value={schema} onChange={(e) => setSchema(e.target.value)} /></Field>}
        {!isFile && (
          <>
            <Field label="Username" hint={editing ? (connection!.username_hint ? `Current: ${connection!.username_hint}. Leave blank to keep.` : 'Leave blank to keep the stored username.') : undefined}>
              <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" spellCheck={false} />
            </Field>
            <Field label="Password" hint={editing ? '•••• stored — leave blank to keep' : undefined}>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" placeholder={editing ? '••••••••' : ''} />
            </Field>
            <Field label="SSL mode">
              <select value={sslMode} onChange={(e) => setSslMode(e.target.value as SslMode)}>
                <option value="disabled">Disabled</option><option value="preferred">Preferred</option>
                <option value="required">Required</option><option value="verify">Verify certificate</option>
              </select>
            </Field>
            <Field label="Connect timeout (seconds)"><input type="number" min={1} max={60} value={timeout} onChange={(e) => setTimeoutSec(e.target.value)} /></Field>
            <div className="wide"><Field label="CA certificate (PEM, optional)"><textarea value={sslCa} onChange={(e) => setSslCa(e.target.value)} placeholder="-----BEGIN CERTIFICATE-----" spellCheck={false} /></Field></div>
          </>
        )}
        {editing && rotating && <Notice tone="warn">New credentials will replace the stored ones when you save.</Notice>}
        {error && <ErrorBanner error={error} />}
        <div aria-live="polite" className="wide">
          {test && (test.ok
            ? <Notice tone="good"><strong>Connection works.</strong> {test.table_count != null && <>{test.table_count} tables found. </>}{test.read_only_session === false && 'The session is not read-only. '}
                {!!test.warnings?.length && <ul>{test.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}</Notice>
            : <Notice tone="crit">{test.message ?? 'The connection test failed.'}</Notice>)}
        </div>
        <div className="dbc-actions">
          <button type="button" className="dbc-btn" onClick={runTest} disabled={busy !== null || (missing && !editing)}><Plug size={14} />{busy === 'test' ? 'Testing…' : editing && !rotating ? 'Test saved connection' : 'Test Connection'}</button>
          <button type="submit" className="dbc-btn" data-variant="primary" disabled={busy !== null || (editing ? !database.trim() : missing)}><Save size={14} />{busy === 'save' ? 'Saving…' : editing ? 'Save changes' : 'Save Connection'}</button>
          <button type="button" className="dbc-btn" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </form>
  );
}
