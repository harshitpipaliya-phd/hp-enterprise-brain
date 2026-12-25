import { Button } from '../../../ui';
import { Pill } from '../../intelligence/parts';
import type { Recommendation, StateTask } from '../../../api/departmentIntelligence';

/**
 * WHAT TO DO NOW — at most three things, straight under the verdict.
 *
 * The first is the server's recommendation. The other two are the server's own
 * open tasks, in the server's order. Nothing is scored or re-ranked here.
 *
 * Tasks that only ask for missing data ("Make … measurable") are left to the
 * data-gaps section: they are not work this unit can act on today, and listing
 * them here would push real work off the list.
 *
 * No owner and no deadline are shown because no source records either.
 */

const DATA_GAP = /^Make .+ measurable$/;

export function priorityTasks(recommendation: Recommendation, tasks: StateTask[]): StateTask[] {
  return tasks
    .filter((t) => t.status === 'todo' && !DATA_GAP.test(t.title) && t.title !== recommendation.title)
    .slice(0, 2);
}

export function ActionPlan({
  recommendation,
  tasks,
  onOpenCase,
  opening = false,
}: {
  recommendation: Recommendation;
  tasks: StateTask[];
  onOpenCase?: () => void;
  opening?: boolean;
}) {
  const gate = recommendation.sufficiencyGate;
  const unanswered = gate.questions.filter((q) => !q.answered);

  return (
    <ol className="dv-plan">
      <li className="dv-step dv-step--first">
        <span className="dv-step__n" aria-hidden="true">1</span>
        <div className="dv-step__main">
          <h3>{recommendation.title}</h3>
          <p>{recommendation.body}</p>

          <div className="dv-step__facts">
            <Pill tone={recommendation.confidence === 'moderate' ? 'warn' : 'neutral'}>
              Confidence: {recommendation.confidence}
            </Pill>
            <Pill>
              {gate.answered} of {gate.total} questions answered
            </Pill>
            <Pill>
              {recommendation.rootCause === 'UNDETERMINED' ? 'Cause not yet known' : 'Cause identified'}
            </Pill>
          </div>

          <details className="dv-more">
            <summary>How sure are we?</summary>
            <p>{recommendation.confidenceReason}</p>
            {recommendation.rootCause === 'UNDETERMINED' && <p>{recommendation.rootCauseMissing}</p>}
            {recommendation.alternative && <p>{recommendation.alternative}</p>}
            {unanswered.length > 0 && (
              <p>Still unanswered: {unanswered.map((q) => q.question).join(' ')}</p>
            )}
          </details>
        </div>

        {onOpenCase && (
          <Button variant="primary" loading={opening} disabled={opening} onClick={onOpenCase}>
            Open as case
          </Button>
        )}
      </li>

      {tasks.map((task, i) => (
        <li className="dv-step" key={task.title}>
          <span className="dv-step__n" aria-hidden="true">{i + 2}</span>
          <div className="dv-step__main">
            <h3>{task.title}</h3>
            <p>{task.meta}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
