import {
  PieceUpgradeIssueKind,
  PieceUpgradeStepIssue,
} from '@activepieces/shared';
import { t } from 'i18next';

export function UpgradeReasons({ reasons, error }: UpgradeReasonsProps) {
  return (
    <>
      {reasons.map((reason) => (
        <span
          key={`${reason.stepName}:${reason.kind}`}
          className="text-xs text-gray-11 whitespace-normal break-words"
        >
          <span className="font-medium text-gray-12">
            {reason.stepDisplayName}
          </span>
          : {issueText(reason)}
        </span>
      ))}
      {error && (
        <span className="text-xs text-gray-11 whitespace-normal break-words">
          {error}
        </span>
      )}
    </>
  );
}

function issueText(issue: PieceUpgradeStepIssue): string {
  const fields = issue.fields.map((field) => `"${field}"`).join(', ');
  switch (issue.kind) {
    case PieceUpgradeIssueKind.ACTION_REMOVED:
      return t("This action isn't in this version");
    case PieceUpgradeIssueKind.TRIGGER_REMOVED:
      return t("This trigger isn't in this version");
    case PieceUpgradeIssueKind.CONNECTION_REQUIRED:
      return t('Needs a connection');
    case PieceUpgradeIssueKind.REQUIRED_FIELDS_EMPTY:
      return t('Required field is empty: {fields}', { fields });
    case PieceUpgradeIssueKind.INVALID_FIELDS:
      return t('Invalid value in {fields}', { fields });
    case PieceUpgradeIssueKind.INVALID_SETTINGS:
      return t("Settings aren't valid in this version");
  }
}

type UpgradeReasonsProps = {
  reasons: PieceUpgradeStepIssue[];
  error?: string | null;
};
