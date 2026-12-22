import { deepEquals, prune } from '@activepieces/core-utils';
import {
  PieceSelectorTabConfig,
  PieceSet,
  SalesLinkLocationInWebApp,
} from '@activepieces/shared';
import { t } from 'i18next';
import { useState } from 'react';
import { toast } from 'sonner';

import {
  AdminPage,
  AdminPageHeader,
  adminPageResources,
  SaveBar,
  SaveBarLock,
  useSaveBarGuard,
} from '@/app/components/admin';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  ActionWhenLocked,
  LockedGem,
  PlanBadge,
  SelfServeTrialSalesLink,
  useLockedFeature,
  usePlanThatHasFeature,
} from '@/features/billing';
import { pieceSetQueries, pieceSetUtils } from '@/features/piece-sets';
import {
  pieceSelectorCustomization,
  PieceSelectorEditor,
} from '@/features/pieces';
import { platformPiecesMutations } from '@/features/platform-admin';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';

import { piecesV5Queries } from '../pieces-v5-api';

export const PieceSelectorPage = () => {
  const { platform, refetch } = platformHooks.useCurrentPlatform();
  const isEnabled = platform.plan.managePiecesEnabled;
  const lockedFeature = useLockedFeature({
    unlocked: isEnabled,
    featureKey: 'PIECES',
  });
  const plan = usePlanThatHasFeature('PIECES');
  const savedTabs = getSavedTabs(platform.pieceSelectorConfig?.tabs);
  const savedPins = platform.pinnedPieces ?? [];
  const isSavedDefault =
    !platform.pieceSelectorConfig?.tabs.length && savedPins.length === 0;

  const [tabs, setTabs] = useState<PieceSelectorTabConfig[]>(savedTabs);
  const [pinnedPieces, setPinnedPieces] = useState<string[]>(savedPins);
  const [previewSetId, setPreviewSetId] = useState<string | null>(null);

  const { data: allPieceSets } = piecesV5Queries.useAllPieceSets();
  const pieceSets = isEnabled ? allPieceSets ?? [] : [];
  const { projects } = pieceSetQueries.usePlatformProjects();
  const previewSet = pieceSets.find((set) => set.id === previewSetId) ?? null;

  const saveMutation = platformPiecesMutations.useSavePieceSelector({
    platformId: platform.id,
    refetch,
  });
  const resetMutation = platformPiecesMutations.useSavePieceSelector({
    platformId: platform.id,
    refetch,
    meta: {
      inlineError: true,
      success: { verb: 'cleared', name: t('Piece selector') },
    },
  });

  const dirty =
    !deepEquals({ a: prune(tabs), b: prune(savedTabs) }) ||
    !deepEquals({ a: pinnedPieces, b: savedPins });
  const leaveGuard = useSaveBarGuard({
    dirty,
    saving: saveMutation.isPending,
  });

  const discard = () => {
    setTabs(savedTabs);
    setPinnedPieces(savedPins);
  };

  const save = () => {
    const normalizedTabs = normalizeTabs(tabs);
    if (
      normalizedTabs.some((tab) =>
        (tab.sections ?? []).some((section) => section.title === ''),
      )
    ) {
      toast.error(t('Sections must have a name'));
      return;
    }
    lockedFeature.runOrShowLockedDialog(() =>
      saveMutation
        .mutateAsync({
          pieceSelectorConfig: { tabs: normalizedTabs },
          pinnedPieces,
        })
        .then(() => setTabs(normalizedTabs)),
    );
  };

  const isCommunityEdition =
    lockedFeature.actionWhenLocked === ActionWhenLocked.SWITCH_EDITION;
  const lockedSave: SaveBarLock | undefined = lockedFeature.locked
    ? {
        message: t(
          'Try the piece selector now. Saving needs the Enterprise plan.',
        ),
        action: isCommunityEdition ? (
          <SelfServeTrialSalesLink
            locationInWebApp={SalesLinkLocationInWebApp.LOCKED_FEATURE}
            variant="default"
            featureKey="PIECES"
          />
        ) : (
          <Button
            {...adminControl(AdminControl.PIECES_SELECTOR_SUBMIT)}
            type="button"
            onClick={save}
          >
            <LockedGem />
            {t('Save')}
          </Button>
        ),
      }
    : undefined;

  const resetButton = (
    <Button
      {...adminControl(AdminControl.PIECES_SELECTOR_RESET_OPEN)}
      variant="ghost"
      size="sm"
      className="text-gray-11"
      disabled={lockedFeature.locked || isSavedDefault}
    >
      {t('Reset to default')}
    </Button>
  );

  const resetAction = lockedFeature.locked ? (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0}>{resetButton}</span>
      </TooltipTrigger>
      <TooltipContent side="top">{plan.label}</TooltipContent>
    </Tooltip>
  ) : isSavedDefault ? (
    resetButton
  ) : (
    <ConfirmationDeleteDialog
      title={t('Reset to default?')}
      message={t(
        'Your custom tabs and pins will be removed. Builders see the default tabs again.',
      )}
      buttonText={t('Reset')}
      entityName={t('customization')}
      errorTitle={t("Couldn't reset piece selector")}
      controlId={AdminControl.PIECES_SELECTOR_RESET_CONFIRM}
      mutationFn={async () => {
        await resetMutation.mutateAsync({
          pieceSelectorConfig: null,
          pinnedPieces: [],
        });
        setTabs(pieceSelectorCustomization.getDefaultTabConfigs());
        setPinnedPieces([]);
      }}
    >
      {resetButton}
    </ConfirmationDeleteDialog>
  );

  return (
    <AdminPage
      width="wide"
      fill
      footer={
        dirty && (
          <SaveBar
            dirty={dirty}
            saving={saveMutation.isPending}
            onSave={save}
            onDiscard={discard}
            discardLabel={t('Discard')}
            saveControl={AdminControl.PIECES_SELECTOR_SUBMIT}
            locked={lockedSave}
            leaveGuard={leaveGuard}
            width="wide"
          />
        )
      }
    >
      <AdminPageHeader
        title={t('Piece selector')}
        badge={lockedFeature.locked && <PlanBadge featureKey="PIECES" />}
        description={
          lockedFeature.locked
            ? t(
                'Try tabs and pins here. Only you see them. Saving needs the Enterprise plan.',
              )
            : t('What builders see when adding a step.')
        }
        resources={adminPageResources.pieceSelector}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="flex h-8 items-center gap-2">
          {pieceSets.length > 1 && (
            <PreviewPieceSetSelect
              pieceSets={pieceSets}
              value={previewSet}
              onChange={setPreviewSetId}
              getProjectCount={(pieceSet) =>
                projects.filter((project) =>
                  pieceSetUtils.isProjectInSet({ pieceSet, project }),
                ).length
              }
            />
          )}
          <div className="ml-auto">{resetAction}</div>
        </div>
        <PieceSelectorEditor
          config={{ tabs }}
          pinnedPieces={pinnedPieces}
          previewPieceSet={previewSet}
          edit={{ setTabs, setPinnedPieces }}
          className="min-h-130 flex-1"
        />
      </div>
    </AdminPage>
  );
};

const PreviewPieceSetSelect = ({
  pieceSets,
  value,
  onChange,
  getProjectCount,
}: {
  pieceSets: PieceSet[];
  value: PieceSet | null;
  onChange: (id: string | null) => void;
  getProjectCount: (pieceSet: PieceSet) => number;
}) => (
  <div className="flex items-center gap-2">
    <span className="text-sm text-gray-11">{t('Preview piece set')}</span>
    <Select
      value={value?.id ?? NO_PREVIEW_SET}
      onValueChange={(id) => onChange(id === NO_PREVIEW_SET ? null : id)}
    >
      <SelectTrigger
        className="h-8 w-auto"
        aria-label={t('Preview piece set')}
        data-testid="piece-selector-preview-set"
      >
        <SelectValue>{value?.name ?? t('None')}</SelectValue>
      </SelectTrigger>
      <SelectContent className="max-h-72 min-w-70">
        <SelectItem value={NO_PREVIEW_SET} className={SET_ITEM_CLASS}>
          <span>{t('None')}</span>
          <span className="ml-auto text-xs font-normal text-gray-11">
            {t('Show every piece')}
          </span>
        </SelectItem>
        <SelectSeparator />
        {pieceSets.map((set) => (
          <SelectItem key={set.id} value={set.id} className={SET_ITEM_CLASS}>
            <span className="truncate">{set.name}</span>
            <span className="ml-auto shrink-0 text-xs font-normal text-gray-11">
              {t('{count, plural, =1 {1 project} other {# projects}}', {
                count: getProjectCount(set),
              })}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </div>
);

function getSavedTabs(
  tabs: PieceSelectorTabConfig[] | undefined,
): PieceSelectorTabConfig[] {
  const defaults = pieceSelectorCustomization.getDefaultTabConfigs();
  if (!tabs?.length) {
    return defaults;
  }
  return [
    ...tabs,
    ...defaults.filter(
      (builtin) => !tabs.some((tab) => tab.builtinTab === builtin.builtinTab),
    ),
  ];
}

function normalizeTabs(
  tabs: PieceSelectorTabConfig[],
): PieceSelectorTabConfig[] {
  return tabs.map((tab) => {
    const trimmedTitle = (tab.title ?? '').trim();
    const sections = (tab.sections ?? [])
      .map((section) => ({ ...section, title: section.title.trim() }))
      .filter(
        (section) => section.title !== '' || section.pieceNames.length > 0,
      );
    return {
      ...tab,
      title: trimmedTitle === '' ? undefined : trimmedTitle,
      ...(tab.kind === 'CUSTOM' ? { sections } : {}),
    };
  });
}

const NO_PREVIEW_SET = 'none';
const SET_ITEM_CLASS =
  'pr-2 data-[state=checked]:bg-gray-3 data-[state=checked]:font-medium *:[span]:last:flex-1 *:data-[slot=select-item-indicator]:hidden';
