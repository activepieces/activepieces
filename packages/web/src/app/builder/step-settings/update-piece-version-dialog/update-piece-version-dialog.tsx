import { isNil } from '@activepieces/core-utils';
import { formErrors, PieceAction, PieceTrigger } from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { ArrowUp, ArrowUpDown } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { SearchableSelect } from '@/components/custom/searchable-select';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Form, FormField, FormItem, FormMessage } from '@/components/ui/form';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { piecesHooks } from '@/features/pieces';

import { useBuilderStateContext } from '../../builder-hooks';
import { useStepSettingsContext } from '../step-settings-context';

import {
  changeVersionUtils,
  MinorOrMajorSelectionAlert,
  PatchDowngradeInfoAlert,
  PatchUpgradeInfoAlert,
  UpdateOtherStepsCheckbox,
  useVersionChangePreview,
  VersionChangeIssuesList,
  VersionChangeType,
} from './update-piece-version-utils';
import { UpgradePieceVersionContent } from './upgrade-piece-version-dialog';

type DialogView = 'upgrade' | 'advanced';

const UpdatePieceVersionDialog: React.FC<UpdatePieceVersionDialogProps> = ({
  step,
  currentVersion,
}) => {
  const [view, setView] = useState<DialogView | null>(null);
  const pieceName = step.settings.pieceName;
  const { pieceVersions, isLoading } = piecesHooks.usePieceVersions(pieceName);
  const { pieceModelLoading } = useStepSettingsContext();
  const latestVersion = changeVersionUtils.getLatestVersion({
    currentVersion,
    versions: pieceVersions ?? [],
  });
  const hasNewerVersion = latestVersion !== undefined;
  const isLatestMinorOrMajor =
    latestVersion !== undefined &&
    changeVersionUtils.getVersionChangeType({
      currentVersion,
      selectedVersion: latestVersion,
    }) === VersionChangeType.MINOR_OR_MAJOR;

  const [requestedStepName, setPieceVersionDialogStepName] =
    useBuilderStateContext((state) => [
      state.pieceVersionDialogStepName,
      state.setPieceVersionDialogStepName,
    ]);

  const handleOpen = () => {
    setView(hasNewerVersion ? 'upgrade' : 'advanced');
  };

  useEffect(() => {
    if (requestedStepName !== step.name || isLoading || pieceModelLoading) {
      return;
    }
    setView(hasNewerVersion ? 'upgrade' : 'advanced');
    setPieceVersionDialogStepName(null);
  }, [
    requestedStepName,
    step.name,
    isLoading,
    pieceModelLoading,
    hasNewerVersion,
    setPieceVersionDialogStepName,
  ]);

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={handleOpen}
            loading={isLoading}
          >
            {hasNewerVersion ? (
              <ArrowUp className="size-3.5 text-success-11" />
            ) : (
              <ArrowUpDown className="size-3.5" />
            )}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {hasNewerVersion ? t('New version available') : t('Switch version')}
        </TooltipContent>
      </Tooltip>

      <Dialog
        open={view !== null}
        onOpenChange={(open) => !open && setView(null)}
      >
        <DialogContent>
          <DialogHeader className="mb-0">
            <DialogTitle>
              {view === 'upgrade'
                ? t('New Version Available')
                : t('Update Piece Version')}
            </DialogTitle>
          </DialogHeader>
          {view === 'upgrade' && latestVersion && (
            <UpgradePieceVersionContent
              key="upgrade"
              step={step}
              currentVersion={currentVersion}
              latestVersion={latestVersion}
              isLatestMinorOrMajor={isLatestMinorOrMajor}
              onClose={() => setView(null)}
              onOpenAdvanced={() => setView('advanced')}
            />
          )}
          {view === 'advanced' && (
            <AdvancedForm
              key="advanced"
              step={step}
              currentVersion={currentVersion}
              onClose={() => setView(null)}
              onBack={hasNewerVersion ? () => setView('upgrade') : undefined}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};

export { UpdatePieceVersionDialog };

type UpdatePieceVersionDialogProps = {
  step: PieceAction | PieceTrigger;
  currentVersion: string;
};

const AdvancedForm: React.FC<AdvancedFormProps> = ({
  step,
  currentVersion,
  onClose,
  onBack,
}) => {
  const pieceName = step.settings.pieceName;

  const { pieceVersions, isLoading } = piecesHooks.usePieceVersions(pieceName);
  const { pieceModel } = useStepSettingsContext();
  const [applyOperation, flowVersion, savePendingEdits, setVersionChangeMarks] =
    useBuilderStateContext((state) => [
      state.applyOperation,
      state.flowVersion,
      state.savePendingEdits,
      state.setVersionChangeMarks,
    ]);
  const [showAllVersions, setShowAllVersions] = useState(false);
  const [updateOtherSteps, setUpdateOtherSteps] = useState(false);
  const [versionSelectOpen, setVersionSelectOpen] = useState(false);

  const patchVersions = (pieceVersions ?? []).filter((p) => {
    const changeType = changeVersionUtils.getVersionChangeType({
      currentVersion,
      selectedVersion: p.version,
    });
    return changeType !== VersionChangeType.MINOR_OR_MAJOR;
  });

  const visibleVersions = showAllVersions ? pieceVersions ?? [] : patchVersions;

  const latestVersion = changeVersionUtils.getLatestVersion({
    currentVersion,
    versions: pieceVersions ?? [],
  });
  const latestPatchVersion = patchVersions[0]?.version;

  const versionOptions = visibleVersions.map((p) => {
    const isCurrent = p.version === currentVersion;
    const isLatest =
      latestVersion !== undefined && p.version === latestVersion && !isCurrent;
    const isLatestPatch =
      latestPatchVersion !== undefined &&
      p.version === latestPatchVersion &&
      p.version !== currentVersion &&
      !isLatest;
    return {
      value: p.version,
      label: `${p.version} ${
        isCurrent
          ? `(${t('Current')})`
          : isLatest
          ? `(${t('Latest')})`
          : isLatestPatch
          ? `(${t('Latest patch')})`
          : ''
      }`,
    };
  });

  const form = useForm<FormSchema>({
    resolver: zodResolver(FormSchema),
    defaultValues: { version: currentVersion },
    mode: 'onChange',
  });

  const selectedVersion = form.watch('version');
  const versionChangeType = changeVersionUtils.getVersionChangeType({
    currentVersion,
    selectedVersion,
  });
  const isMinorOrMajor = versionChangeType === VersionChangeType.MINOR_OR_MAJOR;
  const isPatchDowngrade =
    versionChangeType === VersionChangeType.PATCH_DOWNGRADE;
  const isPatchUpgrade =
    versionChangeType === VersionChangeType.PATCH_UPGRADE &&
    selectedVersion !== currentVersion;
  const otherSteps = isPatchUpgrade
    ? changeVersionUtils.getOtherStepsToUpdate({
        flowVersion,
        step,
        targetVersion: selectedVersion,
      })
    : [];
  const otherStepsToUpdate = updateOtherSteps ? otherSteps : [];
  const { targetPiece, isTargetPieceLoading, issues } = useVersionChangePreview(
    {
      step,
      currentPiece: pieceModel,
      currentVersion,
      targetVersion: selectedVersion,
    },
  );

  const { mutate: applyVersionChange, isPending: isApplyPending } = useMutation(
    {
      mutationFn: async ({ version }: FormSchema) => {
        if (isNil(targetPiece)) {
          throw new Error(t('Could not load this version. Please try again.'));
        }
        return changeVersionUtils.applyPieceVersionChange({
          step,
          piece: targetPiece,
          currentPiece: pieceModel,
          targetVersion: version,
          currentVersion,
          applyOperation,
          otherSteps: otherStepsToUpdate,
        });
      },
      onSuccess: (result) => {
        setVersionChangeMarks({
          stepName: step.name,
          issues: result.issues,
        });
        changeVersionUtils.showUpdateResult({ ...result, savePendingEdits });
        onClose();
      },
      onError: (error) => {
        form.setError('root.serverError', {
          type: 'manual',
          message: error.message,
        });
      },
    },
  );

  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit((data) => applyVersionChange(data))}
      >
        <FormField
          control={form.control}
          name="version"
          render={({ field }) => (
            <FormItem className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{t('Version')}</span>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto p-0 text-xs"
                  onClick={() => {
                    setShowAllVersions((v) => !v);
                    setVersionSelectOpen(true);
                  }}
                >
                  {showAllVersions
                    ? t('Patch versions only')
                    : t('Show all versions')}
                </Button>
              </div>
              <SearchableSelect
                options={versionOptions}
                value={field.value}
                loading={isLoading}
                openState={{
                  open: versionSelectOpen,
                  setOpen: setVersionSelectOpen,
                }}
                onChange={(v) => {
                  if (v) {
                    field.onChange(v);
                  }
                }}
                placeholder={t('Search versions...')}
              />
              <FormMessage />
            </FormItem>
          )}
        />

        {isMinorOrMajor && <MinorOrMajorSelectionAlert />}

        <VersionChangeIssuesList issues={issues} />

        {isPatchUpgrade && <PatchUpgradeInfoAlert />}

        <UpdateOtherStepsCheckbox
          steps={otherSteps}
          checked={updateOtherSteps}
          onCheckedChange={setUpdateOtherSteps}
        />

        {isPatchDowngrade && <PatchDowngradeInfoAlert />}

        {form.formState.errors.root?.serverError && (
          <p className="text-sm font-medium text-danger-11">
            {form.formState.errors.root.serverError.message}
          </p>
        )}

        <DialogFooter>
          {onBack && (
            <Button
              type="button"
              variant="outline"
              className="mr-auto"
              onClick={onBack}
            >
              {t('Back')}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button
            type="submit"
            loading={isApplyPending || isTargetPieceLoading}
            disabled={selectedVersion === currentVersion}
          >
            {t('Apply')}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
};

type AdvancedFormProps = {
  step: PieceAction | PieceTrigger;
  currentVersion: string;
  onClose: () => void;
  onBack?: () => void;
};

const FormSchema = z.object({
  version: z.string().min(1, formErrors.required),
});

type FormSchema = z.infer<typeof FormSchema>;
