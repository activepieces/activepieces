import { useState } from 'react';

import { AutomationsPagination } from '@/features/automations/components/automations-pagination';

import { AllItemsEntry } from '../lib/all-items-entries';

import { AllItemsTable } from './all-items-table';

export function AllItemsList({
  entries,
  onOpen,
}: {
  entries: AllItemsEntry[];
  onOpen: (entry: AllItemsEntry) => void;
}) {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const totalPages = Math.max(1, Math.ceil(entries.length / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const shown = entries.slice(
    currentPage * pageSize,
    (currentPage + 1) * pageSize,
  );

  return (
    <div className="flex flex-col gap-4">
      <AllItemsTable entries={shown} onOpen={onOpen} />
      <AutomationsPagination
        currentPage={currentPage}
        totalPages={totalPages}
        pageSize={pageSize}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(0);
        }}
        onPrevPage={() => setPage(Math.max(0, currentPage - 1))}
        onNextPage={() => setPage(Math.min(totalPages - 1, currentPage + 1))}
      />
    </div>
  );
}

const DEFAULT_PAGE_SIZE = 20;
