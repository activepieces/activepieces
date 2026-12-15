import { t } from 'i18next';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { LoadingSpinner } from '@/components/custom/spinner';

import { MemberPicker } from '../hooks/project-members-hooks';

export const MemberListFooter = ({ picker }: { picker: MemberPicker }) => (
  <>
    <div ref={picker.sentinelRef} />
    {picker.isLoadingMore && <MemberListSpinner />}
    {(picker.loadMoreFailed || picker.refreshFailed) && (
      <DataFetchErrorState
        entity={picker.loadMoreFailed ? t('more members') : t('members')}
        onRetry={picker.retry}
        variant="inline"
        className="justify-center px-2"
      />
    )}
  </>
);

export function memberListOverride(picker: MemberPicker) {
  if (picker.isError) {
    return (
      <DataFetchErrorState
        entity={t('members')}
        onRetry={picker.retry}
        variant="inline"
        className="justify-center p-2"
      />
    );
  }
  if (picker.isLoading) {
    return <MemberListSpinner />;
  }
  return undefined;
}

const MemberListSpinner = () => (
  <div className="flex justify-center py-3">
    <LoadingSpinner className="size-4" />
  </div>
);
