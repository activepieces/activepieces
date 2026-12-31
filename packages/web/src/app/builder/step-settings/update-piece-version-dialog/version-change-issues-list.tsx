import { isNil } from '@activepieces/core-utils';
import { t } from 'i18next';

import { Badge } from '@/components/ui/badge';

import { changeVersionUtils } from './update-piece-version-utils';
import {
  VersionChangeIssue,
  versionChangeIssues,
} from './version-change-issues';

export function VersionChangeIssuesList({
  issues,
  missingActionOrTrigger,
}: VersionChangeIssuesListProps) {
  if (missingActionOrTrigger) {
    return (
      <p className="text-sm font-medium text-danger-11">
        {changeVersionUtils.getMissingActionOrTriggerMessage()}
      </p>
    );
  }
  if (issues.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-1.5 rounded-md border p-3 text-sm">
      <span className="font-medium">{t('Check these fields')}</span>
      <ul className="flex flex-col gap-2">
        {versionChangeIssues.groupIssues(issues).map((group) => (
          <li key={group.reason} className="flex flex-col gap-1">
            {isNil(group.heading) ? (
              group.issues.map((issue) => (
                <span key={issue.propertyName}>
                  <span className="font-medium">{issue.displayName}</span>
                  {': '}
                  <span className="text-gray-11">
                    {versionChangeIssues.getMessage(issue)}
                  </span>
                </span>
              ))
            ) : (
              <>
                <span className="text-gray-11">{group.heading}</span>
                <span className="flex flex-wrap gap-1">
                  {group.issues.map((issue) => (
                    <Badge key={issue.propertyName} variant="secondary">
                      {issue.displayName}
                    </Badge>
                  ))}
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

type VersionChangeIssuesListProps = {
  issues: VersionChangeIssue[];
  missingActionOrTrigger: boolean;
};
