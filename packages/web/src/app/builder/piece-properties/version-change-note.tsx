import { isNil } from '@activepieces/core-utils';
import { AlertTriangle } from 'lucide-react';

import { useOptionalBuilderStateContext } from '../builder-hooks';
import { versionChangeIssues } from '../step-settings/update-piece-version-dialog/version-change-issues';

export function VersionChangeNote({ inputName }: VersionChangeNoteProps) {
  const versionChangeIssue = useOptionalBuilderStateContext((state) => {
    const marks = state.versionChangeMarks;
    if (isNil(marks) || marks.stepName !== state.selectedStep) {
      return undefined;
    }
    return marks.issues.find(
      (issue) => `settings.input.${issue.propertyName}` === inputName,
    );
  });
  if (!versionChangeIssue) {
    return null;
  }
  return (
    <p className="flex items-start gap-1.5 text-xs text-warning-11 break-words">
      <AlertTriangle className="size-3.5 shrink-0 mt-px" />
      {versionChangeIssues.getMessage(versionChangeIssue)}
    </p>
  );
}

type VersionChangeNoteProps = {
  inputName: string;
};
