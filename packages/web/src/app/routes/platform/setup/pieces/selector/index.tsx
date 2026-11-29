import {
  isPieceVisible,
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
} from '@/app/components/admin';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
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
import { pieceSetQueries } from '@/features/piece-sets';
import {
  pieceSelectorCustomization,
  PieceSelectorPreview,
  piecesHooks,
} from '@/features/pieces';
import { platformPiecesMutations } from '@/features/platform-admin';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';

import { SelectorTabsCard } from './selector-tabs-card';

export const PieceSelectorPage = () => {
  const [draftVersion, setDraftVersion] = useState(0);
  return (
    <PieceSelectorEditor
      key={draftVersion}
      onDraftReset={() => setDraftVersion((prev) => prev + 1)}
    />
  );
};

const PieceSelectorEditor = ({
  onDraftReset,
}: {
  onDraftReset: () => void;
}) => {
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

  const { pieces } = piecesHooks.usePieces({
    includeHidden: true,
    skipProjectFilter: true,
  });
  const { data: pieceSetsPage } = pieceSetQueries.usePieceSets({ limit: 100 });
  const pieceSets = isEnabled ? pieceSetsPage?.data ?? [] : [];
  const previewSet =
    pieceSets.find((set) => set.id === previewSetId) ??
    pieceSets.find((set) => set.isDefault) ??
    null;

  const saveMutation = platformPiecesMutations.useSavePieceSelector({
    platformId: platform.id,
    refetch,
  });

  const dirty =
    JSON.stringify(tabs) !== JSON.stringify(savedTabs) ||
    JSON.stringify(pinnedPieces) !== JSON.stringify(savedPins);

  const save = () => {
    const normalizedTabs = normalizeTabs(tabs);
    if (normalizedTabs.some((tab) => tab.kind === 'CUSTOM' && !tab.title)) {
      toast.error(t('Custom tabs must have a name'));
      return;
    }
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
        .then(onDraftReset),
    );
  };

  const saveOnCommunity =
    lockedFeature.actionWhenLocked === ActionWhenLocked.SWITCH_EDITION;
  const lockedSave: SaveBarLock | undefined = lockedFeature.locked
    ? {
        message: t(
          'Try the piece selector now. Saving needs the Enterprise plan.',
        ),
        action: saveOnCommunity ? (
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
      controlId={AdminControl.PIECES_SELECTOR_RESET_CONFIRM}
      mutationFn={async () => {
        await saveMutation.mutateAsync({
          pieceSelectorConfig: null,
          pinnedPieces: [],
          successMessage: t('Piece selector reset to default'),
        });
        onDraftReset();
      }}
    >
      {resetButton}
    </ConfirmationDeleteDialog>
  );

  const previewAs =
    !lockedFeature.locked && pieceSets.length > 1 && previewSet ? (
      <PreviewAsSelect
        pieceSets={pieceSets}
        value={previewSet.id}
        onChange={setPreviewSetId}
      />
    ) : null;

  return (
    <AdminPage
      width="wide"
      footer={
        dirty && (
          <SaveBar
            dirty={dirty}
            saving={saveMutation.isPending}
            onSave={save}
            onDiscard={onDraftReset}
            discardLabel={t('Discard')}
            saveControl={AdminControl.PIECES_SELECTOR_SUBMIT}
            locked={lockedSave}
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
                'Try tabs and pins here. Only you see the preview before saving on the Enterprise plan.',
              )
            : t(
                "What builders see when adding a step. Each set shows only the set's pieces.",
              )
        }
        resources={adminPageResources.pieceSelector}
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <PieceSelectorPreview
          config={{ tabs }}
          pinnedPieces={pinnedPieces}
          pieceSetConfig={previewSet?.config ?? null}
          headerAction={previewAs}
        />
        <SelectorTabsCard
          tabs={tabs}
          onTabsChange={setTabs}
          pinnedPieces={pinnedPieces}
          onPinnedPiecesChange={setPinnedPieces}
          pieces={pieces ?? []}
          isPieceInPreview={(pieceName) =>
            !previewSet ||
            isPieceVisible({
              pieces: previewSet.config.pieces,
              name: pieceName,
            })
          }
          previewSetName={previewSet?.name ?? null}
          resetAction={resetAction}
        />
      </div>
    </AdminPage>
  );
};

const PreviewAsSelect = ({
  pieceSets,
  value,
  onChange,
}: {
  pieceSets: PieceSet[];
  value: string;
  onChange: (id: string) => void;
}) => (
  <div className="flex items-center gap-2">
    <span className="text-sm text-gray-11">{t('Preview as')}</span>
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-8 w-48" aria-label={t('Preview as')}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        <SelectGroup>
          <SelectLabel>{t('Preview as a builder in')}</SelectLabel>
          {pieceSets.map((set) => (
            <SelectItem key={set.id} value={set.id}>
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate">{set.name}</span>
                {set.isDefault && set.name !== DEFAULT_SET_NAME && (
                  <Badge variant="secondary">{t('Default')}</Badge>
                )}
              </span>
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  </div>
);

function getSavedTabs(
  tabs: PieceSelectorTabConfig[] | undefined,
): PieceSelectorTabConfig[] {
  return tabs?.length
    ? tabs
    : pieceSelectorCustomization.getDefaultTabConfigs();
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

const DEFAULT_SET_NAME = 'Default';
