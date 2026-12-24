import { useCallback, useState } from 'react';
import { Lightbulb, RefreshCw } from 'lucide-react';
import { Button, Card, CardBody, Field, PageHeader, Select, TextInput } from '../../ui';
import GraphReasoningPanel from './GraphReasoningPanel';
import type { FindingSubjectType } from '../../api/graphReason';

/**
 * Graph Reasoning — the page shell around `GraphReasoningPanel`.
 *
 * The panel itself takes a mandatory subject and was built and verified
 * against the live backend route/tests without any picker UI. This is that
 * picker: defaults to the whole organization (no id needed, same default
 * `reason()` itself falls back to) and lets a manager narrow to one
 * department or person. `key` on the panel forces a clean remount per query
 * rather than relying on its own prop-change effect, so a restricted-access
 * result from a previous subject can never linger on screen under a new one.
 */
export default function GraphReasoningWorkspace({ tenantId }: { tenantId: string }) {
  const [subjectType, setSubjectType] = useState<FindingSubjectType>('organization');
  const [subjectId, setSubjectId] = useState('');
  const [query, setQuery] = useState<{ type: FindingSubjectType; id: string }>({
    type: 'organization',
    id: tenantId,
  });

  const run = useCallback(() => {
    setQuery({
      type: subjectType,
      id: subjectType === 'organization' ? tenantId : subjectId,
    });
  }, [subjectType, subjectId, tenantId]);

  return (
    <div>
      <PageHeader
        variant="intelligence"
        icon={<Lightbulb />}
        eyebrow="Intelligence Loop"
        title="Graph Reasoning"
        description="Pattern, gap and risk findings, run live from the existing Intelligence composer chain — never a stored recommendation."
      />

      <Card>
        <CardBody>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <Field label="Subject">
              <Select
                value={subjectType}
                onChange={(event) => setSubjectType(event.target.value as FindingSubjectType)}
              >
                <option value="organization">Organization (this tenant)</option>
                <option value="department">Department</option>
                <option value="person">Person</option>
              </Select>
            </Field>

            {subjectType !== 'organization' && (
              <Field label={subjectType === 'department' ? 'Department ID' : 'Person ID'}>
                <TextInput
                  value={subjectId}
                  onChange={(event) => setSubjectId(event.target.value)}
                  placeholder="ID"
                />
              </Field>
            )}

            <Button
              icon={<RefreshCw size={14} />}
              disabled={subjectType !== 'organization' && !subjectId}
              onClick={run}
            >
              Run
            </Button>
          </div>
        </CardBody>
      </Card>

      <div style={{ marginTop: 16 }}>
        <GraphReasoningPanel
          key={`${query.type}:${query.id}`}
          tenantId={tenantId}
          subjectType={query.type}
          subjectId={query.id}
        />
      </div>
    </div>
  );
}
