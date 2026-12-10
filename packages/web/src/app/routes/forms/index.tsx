import { isNil } from '@activepieces/core-utils';
import { USE_DRAFT_QUERY_PARAM_NAME } from '@activepieces/shared';
import { t } from 'i18next';
import { FileX } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { useSearchParam } from 'react-use';

import { LoadingScreen } from '@/components/custom/loading-screen';
import { Button } from '@/components/ui/button';
import { ApForm, formsQueries } from '@/features/forms';

import NotFoundPage from '../404-page';

export const FormPage = () => {
  const { flowId } = useParams();
  const useDraft = useSearchParam(USE_DRAFT_QUERY_PARAM_NAME) === 'true';

  const {
    data: form,
    isLoading,
    isError,
    refetch,
  } = formsQueries.useForm(flowId!, useDraft, !isNil(flowId));

  return (
    <>
      {isLoading && <LoadingScreen />}
      {isError && (
        <NotFoundPage
          icon={FileX}
          title={t("This form isn't available")}
          description={t(
            'It may not be published yet, or it was removed. Ask the person who shared it for a new link.',
          )}
          actions={
            <Button size="lg" variant="outline" onClick={() => refetch()}>
              {t('Try again')}
            </Button>
          }
        />
      )}

      {form && !isLoading && <ApForm form={form} useDraft={useDraft} />}
    </>
  );
};
