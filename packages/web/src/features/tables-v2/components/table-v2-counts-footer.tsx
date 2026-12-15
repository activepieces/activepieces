import { isNil } from '@activepieces/shared';
import { t } from 'i18next';

import { tablesV2RecordHooks } from '../hooks/tables-v2-record-hooks';

export function TableV2CountsFooter({ fieldCount }: TableV2CountsFooterProps) {
  const recordCount = tablesV2RecordHooks.useViewRecordCount();
  if (isNil(recordCount)) {
    return null;
  }
  return (
    <span
      className="text-xs whitespace-nowrap text-gray-11 tabular-nums"
      data-testid="table-v2-counts-footer"
    >
      {t(
        '{recordCount, plural, =1 {1 record} other {# records}} · {fieldCount, plural, =1 {1 field} other {# fields}}',
        { recordCount, fieldCount },
      )}
    </span>
  );
}

type TableV2CountsFooterProps = {
  fieldCount: number;
};
