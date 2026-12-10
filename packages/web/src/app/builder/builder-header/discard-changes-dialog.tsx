import { t } from 'i18next';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { flowHooks, flowsApi } from '@/features/flows';

import { useBuilderStateContext } from '../builder-hooks';
import { RightSideBarType } from '../types';

import { runDiscard } from './discard-draft';

export const DiscardChangesDialog = ({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const [
    flow,
    setFlow,
    setVersion,
    setRightSidebar,
    savePendingEdits,
    exitStepSettings,
  ] = useBuilderStateContext((state) => [
    state.flow,
    state.setFlow,
    state.setVersion,
    state.setRightSidebar,
    state.savePendingEdits,
    state.exitStepSettings,
  ]);
  const publishedVersionNumber = flowHooks.useGetFlowVersionNumber({
    flowId: flow.id,
    versionId: flow.publishedVersionId ?? '',
  });
  const { mutateAsync: overWriteDraftWithVersion } =
    flowHooks.useOverWriteDraftWithVersion({
      onSuccess: (updatedFlow) => {
        setVersion(updatedFlow.version);
        setRightSidebar(RightSideBarType.NONE);
      },
    });

  return (
    <ConfirmationDeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('Discard unpublished changes?')}
      message={t(
        'The draft goes back to the published version #{number}. Every change since then is lost. This can’t be undone.',
        { number: publishedVersionNumber },
      )}
      buttonText={t('Discard changes')}
      mutationFn={() =>
        runDiscard({
          flow,
          savePendingEdits,
          overWriteDraftWithVersion,
          fetchFlow: flowsApi.get,
          setFlow,
          setVersion: (version) => {
            setVersion(version);
            exitStepSettings();
          },
        })
      }
    />
  );
};
