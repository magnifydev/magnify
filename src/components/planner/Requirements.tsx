import {
  CourseTarget,
  getGroupTarget,
  getRuleTarget,
  GroupProgress,
} from '../../utils/gradProgress';
import { CheckIcon, ChevronDownIcon } from '../Icons';
import { FC, useState } from 'react';

export interface RequirementActions {
  gradYear: number;
  gradYears: readonly number[];
  onChangeGradYear: (year: number) => void;
  onToggleRule: (ruleId: string) => void;
  onFindCourses: (target: CourseTarget) => void;
}

/** Credits for most groups, and finished items for the group without credits. */
const getAmounts = ({ group, planned, needed, rules }: GroupProgress) =>
  group.id === 'other'
    ? [rules.filter((r) => r.met).length, rules.length]
    : [planned, needed];

export const getGroupCount = (progress: GroupProgress): string =>
  getAmounts(progress).join('/');

export const getGroupPercent = (progress: GroupProgress): number => {
  const [value, total] = getAmounts(progress);
  return total === 0 ? 100 : Math.min(100, (value / total) * 100);
};

/** Class year, and the reminder that this is only a planning aid. */
export const RequirementSettings: FC<RequirementActions> = ({
  gradYear,
  gradYears,
  onChangeGradYear,
}) => (
  <div className="grad-settings">
    <label className="grad-year">
      <span>Class of</span>
      <select
        className="field-input planner-dept-select"
        value={gradYear}
        onChange={(e) => onChangeGradYear(Number(e.target.value))}
      >
        {gradYears.map((year) => (
          <option key={year} value={year}>
            {year}
          </option>
        ))}
      </select>
    </label>
    <p className="field-hint">
      Planning aid. Your counselor confirms graduation status.
    </p>
  </div>
);

interface RequirementRowProps {
  label: string;
  status: string;
  note?: string;
  met: boolean;
  onToggle?: () => void;
  onFind?: () => void;
}

const RequirementRow: FC<RequirementRowProps> = ({
  label,
  status,
  note,
  met,
  onToggle,
  onFind,
}) => (
  <li className="grad-row">
    <input
      type="checkbox"
      className="grad-check"
      checked={met}
      disabled={!onToggle}
      onChange={onToggle}
      aria-label={onToggle ? `Mark ${label} as done` : label}
    />
    <div className="grad-row-text">
      <strong>{label}</strong>
      <span className="grad-row-status" title={status}>
        {status}
      </span>
      {note && <span className="field-hint">{note}</span>}
    </div>
    {onFind && (
      <button
        type="button"
        className={`planner-add-btn ${met ? 'is-hidden' : ''}`}
        onClick={onFind}
        aria-label={`Find courses for ${label}`}
      >
        Find
      </button>
    )}
  </li>
);

interface RequirementRowsProps {
  progress: GroupProgress;
  actions: RequirementActions;
}

/** Every rule in a group, then a row for its remaining credits. */
export const RequirementRows: FC<RequirementRowsProps> = ({
  progress,
  actions,
}) => {
  const { group, rules, otherCourseNames, planned, needed } = progress;
  const ruleCredits = group.rules.reduce(
    (sum, rule) =>
      sum + (rule.options[0]?.reduce((n, part) => n + part.credits, 0) ?? 0),
    0
  );
  const hasOpenCredits = group.id !== 'other' && ruleCredits < group.credits;

  return (
    <ul className="grad-rows">
      {rules.map(({ rule, met, markedDone, courseNames }) => (
        <RequirementRow
          key={rule.id}
          label={rule.label}
          status={
            markedDone ? 'Marked done' : courseNames.join(', ') || 'Not planned'
          }
          note={rule.note}
          met={met}
          onToggle={
            met && !markedDone ? undefined : () => actions.onToggleRule(rule.id)
          }
          onFind={
            rule.options.length > 0
              ? () => actions.onFindCourses(getRuleTarget(rule))
              : undefined
          }
        />
      ))}
      {hasOpenCredits && (
        <RequirementRow
          label={rules.length > 0 ? 'Remaining credits' : 'Any course'}
          status={otherCourseNames.join(', ') || 'Not planned'}
          met={planned >= needed}
          onFind={() =>
            actions.onFindCourses(getGroupTarget(group, actions.gradYear))
          }
        />
      )}
    </ul>
  );
};

interface RequirementListProps {
  groups: GroupProgress[];
  actions: RequirementActions;
}

/** All groups as expandable sections. */
export const RequirementList: FC<RequirementListProps> = ({
  groups,
  actions,
}) => {
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(
    () => new Set(['english'])
  );
  const toggle = (id: string) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div className="grad-list">
      <RequirementSettings {...actions} />
      {groups.map((progress) => {
        const { group, met } = progress;
        const isOpen = openIds.has(group.id);
        return (
          <section key={group.id} className="grad-group">
            <button
              type="button"
              className="grad-group-head"
              aria-expanded={isOpen}
              onClick={() => toggle(group.id)}
            >
              <span className="grad-group-label">{group.label}</span>
              <CheckIcon className={`grad-met ${met ? '' : 'is-hidden'}`} />
              <span className="grad-count">{getGroupCount(progress)}</span>
              <ChevronDownIcon
                className={`grad-chevron ${isOpen ? 'is-open' : ''}`}
              />
              <span className="grad-bar" aria-hidden="true">
                <span style={{ width: `${getGroupPercent(progress)}%` }} />
              </span>
            </button>
            {isOpen && (
              <RequirementRows progress={progress} actions={actions} />
            )}
          </section>
        );
      })}
    </div>
  );
};
