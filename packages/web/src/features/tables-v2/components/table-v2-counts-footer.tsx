import { t } from 'i18next';

export function TableV2CountsFooter({
  recordCount,
  fieldCount,
}: TableV2CountsFooterProps) {
  return (
    <div
      className="flex items-center justify-end gap-2 text-sm text-gray-11"
      data-testid="table-v2-counts-footer"
    >
      <span>{t('recordsCount', { recordsCount: recordCount })}</span>
      <span>|</span>
      <span>{t('fieldsCount', { fieldsCount: fieldCount })}</span>
    </div>
  );
}

type TableV2CountsFooterProps = {
  recordCount: number;
  fieldCount: number;
};
