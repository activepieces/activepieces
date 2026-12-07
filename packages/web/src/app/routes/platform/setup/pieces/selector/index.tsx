import {
  isPieceVisible,
  PieceSelectorTabConfig,
  PieceSet,
  SalesLinkLocationInWebApp,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronUpIcon, EyeIcon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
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
  const [view, setView] = useState<EditorView>({
    selectedTabId: null,
    previewOpen: true,
    previewSetId: null,
  });
  return (
    <PieceSelectorEditor
      key={draftVersion}
      onDraftReset={() => setDraftVersion((prev) => prev + 1)}
      view={view}
      onViewChange={(patch) => setView((prev) => ({ ...prev, ...patch }))}
    />
  );
};

const PieceSelectorEditor = ({
  onDraftReset,
  view,
  onViewChange,
}: {
  onDraftReset: () => void;
  view: EditorView;
  onViewChange: (patch: Partial<EditorView>) => void;
}) => {
  const { selectedTabId, previewOpen, previewSetId } = view;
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
  const selectedTab =
    tabs.find((tab) => tab.id === selectedTabId) ??
    tabs.find((tab) => tab.builtinTab === 'EXPLORE') ??
    tabs[0];
  const isPieceInPreview = (pieceName: string) =>
    !previewSet ||
    isPieceVisible({ pieces: previewSet.config.pieces, name: pieceName });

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
        onChange={(id) => onViewChange({ previewSetId: id })}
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
      >
        {resetAction}
      </AdminPageHeader>
      {previewOpen ? (
        <section
          aria-label={t('What builders see')}
          className="flex flex-col gap-4 rounded-xl border border-accent-6 bg-accent-2 p-5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-w-55 flex-1 flex-col gap-0.5">
              <h2 className="text-base font-semibold text-gray-12">
                {t('What builders see')}
              </h2>
              <p className="text-sm text-gray-11">
                {t(
                  'Real size. Your unsaved changes show here as you edit below.',
                )}
              </p>
            </div>
            {previewAs}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onViewChange({ previewOpen: false })}
            >
              <ChevronUpIcon />
              {t('Hide preview')}
            </Button>
          </div>
          <div className="flex flex-wrap items-start gap-5">
            <PieceSelectorPreview
              key={getPreviewTabKey(selectedTab)}
              initialTabKey={getPreviewTabKey(selectedTab)}
              config={{ tabs }}
              pinnedPieces={pinnedPieces}
              pieceSetConfig={previewSet?.config ?? null}
              className="w-full max-w-150 shadow-lg"
            />
            <PreviewNotes
              tab={selectedTab}
              hiddenPieceNames={pieceSelectorCustomization
                .getTabPieceNames({ tab: selectedTab, pinnedPieces })
                .filter((name) => !isPieceInPreview(name))
                .map(
                  (name) =>
                    pieces?.find((piece) => piece.name === name)?.displayName ??
                    name,
                )}
              previewSet={previewSet}
            />
          </div>
        </section>
      ) : (
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-dashed border-gray-7 bg-(--admin-surface) px-3.5 py-2.5 text-sm text-gray-11">
          <span className="min-w-50 flex-1">
            {t(
              'Preview is hidden. Show it to check what builders see while you edit.',
            )}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onViewChange({ previewOpen: true })}
          >
            <EyeIcon />
            {t('Show preview')}
          </Button>
        </div>
      )}
      <SelectorTabsCard
        tabs={tabs}
        onTabsChange={setTabs}
        selectedTab={selectedTab}
        onSelectTab={(id) => onViewChange({ selectedTabId: id })}
        pinnedPieces={pinnedPieces}
        onPinnedPiecesChange={setPinnedPieces}
        pieces={pieces ?? []}
        isPieceInPreview={isPieceInPreview}
        previewSetName={previewSet?.name ?? null}
      />
    </AdminPage>
  );
};

const PreviewNotes = ({
  tab,
  hiddenPieceNames,
  previewSet,
}: {
  tab: PieceSelectorTabConfig;
  hiddenPieceNames: string[];
  previewSet: PieceSet | null;
}) => {
  const tabName = pieceSelectorCustomization.getTabName(tab);
  return (
    <div className="flex min-w-60 flex-1 flex-col gap-3 text-sm text-gray-11">
      <div className="flex flex-col gap-1 rounded-lg border bg-(--admin-surface) p-3">
        <span className="font-semibold text-gray-12">
          {tab.hidden
            ? t('{tabName} is hidden', { tabName })
            : t('Showing: {tabName}', { tabName })}
        </span>
        <span>
          {tab.hidden
            ? t(
                'Builders do not see this tab, so the preview shows the first tab.',
              )
            : t('The preview follows the tab you pick in the editor.')}
        </span>
      </div>
      {previewSet && hiddenPieceNames.length > 0 && (
        <div className="flex flex-col gap-1 rounded-lg border bg-(--admin-surface) p-3">
          <span className="font-semibold text-gray-12">
            {t('{count} pieces hidden in {setName}', {
              count: hiddenPieceNames.length,
              setName: previewSet.name,
            })}
          </span>
          <span>
            {t('Builders in {setName} do not see {names}.', {
              setName: previewSet.name,
              names: hiddenPieceNames.join(', '),
            })}
          </span>
          <Link
            to={`/platform/pieces/piece-sets/${previewSet.id}`}
            className="self-start text-accent-11 hover:underline"
          >
            {t('Open the {setName} piece set', { setName: previewSet.name })}
          </Link>
        </div>
      )}
    </div>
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

function getPreviewTabKey(tab: PieceSelectorTabConfig): string {
  return tab.kind === 'BUILTIN' && tab.builtinTab ? tab.builtinTab : tab.id;
}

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

type EditorView = {
  selectedTabId: string | null;
  previewOpen: boolean;
  previewSetId: string | null;
};
