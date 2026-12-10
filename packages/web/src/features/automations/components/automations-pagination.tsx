import { t } from 'i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import { PAGE_SIZE_OPTIONS } from '../lib/utils';

export const AutomationsPagination = ({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) => {
  if (total <= pageSize && page === 0) {
    return null;
  }
  const lastPage = Math.max(Math.ceil(total / pageSize) - 1, 0);
  const from = Math.min(page * pageSize + 1, total);
  const to = Math.min((page + 1) * pageSize, total);
  const format = new Intl.NumberFormat();

  return (
    <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 px-4 py-3 text-sm">
      <div className="flex items-center gap-2">
        <span className="whitespace-nowrap text-gray-11">
          {t('Rows per page')}
        </span>
        <Select
          value={String(pageSize)}
          onValueChange={(value) => onPageSizeChange(Number(value))}
        >
          <SelectTrigger
            size="sm"
            className="w-20"
            aria-label={t('Rows per page')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAGE_SIZE_OPTIONS.map((size) => (
              <SelectItem key={size} value={String(size)}>
                {size}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <span className="text-gray-11 tabular-nums">
        {t('{from}–{to} of {total}', {
          from: format.format(from),
          to: format.format(to),
          total: format.format(total),
        })}
      </span>
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('Previous page')}
          onClick={() => onPageChange(page - 1)}
          disabled={page === 0}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('Next page')}
          onClick={() => onPageChange(page + 1)}
          disabled={page >= lastPage}
          data-testid="automations-next-page"
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
};
