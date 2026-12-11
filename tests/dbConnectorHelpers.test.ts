import { describe, expect, it } from 'vitest';
import { cleanMapping, emptyMapping, errorInfo, relationshipsFor, scopeIssue } from '../src/components/workspace/DatabaseConnector/helpers';
import { ApiError } from '../src/api/client';
import type { SchemaTable } from '../src/api/dbConnector';

const t = (name: string, fks: SchemaTable['foreign_keys'] = []): SchemaTable => ({ name, type: 'table', columns: [], primary_key: ['id'], foreign_keys: fks, tenant_columns: [], sensitive_columns: [] });

describe('db connector helpers', () => {
  it('maps known error codes to hints', () => {
    const e = new ApiError('x', { status: 422, statusText: '', url: '', method: 'POST', responseText: '', responseJson: { error: 'auth_failed', message: 'Bad login' } });
    expect(errorInfo(e)).toMatchObject({ message: 'Bad login', code: 'auth_failed' });
    expect(errorInfo(e).hint).toMatch(/rotate/);
  });

  it('never defaults a table to unfiltered', () => {
    const m = emptyMapping();
    const tm = { enabled: true, domain: 'generic' as const, key_columns: [], columns: ['a'], fields: {} };
    expect(scopeIssue('x', tm, m, [])).toBe('Needs scope');
  });

  it('requires confirmation for a differing column value and approval for reference', () => {
    const m = { ...emptyMapping(), source_organization: { table: 'o', pk_column: 'id', value: '7', name_column: 'n' } };
    const base = { enabled: true, domain: 'generic' as const, key_columns: [], columns: ['a'], fields: {} };
    expect(scopeIssue('x', { ...base, scope: { type: 'column', column: 'org', value: '8' } }, m, [])).toMatch(/Confirm/);
    expect(scopeIssue('x', { ...base, scope: { type: 'column', column: 'org', value: '8', value_confirmed: true } }, m, [])).toBeNull();
    expect(scopeIssue('x', { ...base, scope: { type: 'reference' } }, m, [])).toMatch(/Approve/);
  });

  it('parent scope needs a real FK or confirmed relationship', () => {
    const tables = [t('child', [{ name: 'fk', columns: ['pid'], ref_table: 'parent', ref_columns: ['id'] }]), t('parent')];
    expect(relationshipsFor('child', tables, [])).toHaveLength(1);
    const m = {
      ...emptyMapping(), source_organization: { table: 'o', pk_column: 'id', value: '7', name_column: 'n' },
      tables: {
        parent: { enabled: true, domain: 'generic' as const, key_columns: [], columns: [], fields: {}, scope: { type: 'column' as const, column: 'org' } },
        child: { enabled: true, domain: 'generic' as const, key_columns: [], columns: [], fields: {}, scope: { type: 'parent' as const, parent_table: 'parent', child_columns: ['pid'], parent_columns: ['id'] } },
      },
    };
    expect(scopeIssue('child', m.tables.child, m, tables)).toBeNull();
    expect(scopeIssue('child', { ...m.tables.child, scope: { type: 'parent', parent_table: 'parent', child_columns: ['zz'], parent_columns: ['id'] } }, m, tables)).toMatch(/not a foreign key/);
  });

  it('cleanMapping drops stray alias keys and stringifies the org value', () => {
    const m: any = { ...emptyMapping(), singleTenantConfirmed: false, source_organization: { table: 'o', pk_column: 'id', value: 7, name_column: 'n' } };
    const out: any = cleanMapping(m);
    expect(out.singleTenantConfirmed).toBeUndefined();
    expect(out.source_organization.value).toBe('7');
  });
});
