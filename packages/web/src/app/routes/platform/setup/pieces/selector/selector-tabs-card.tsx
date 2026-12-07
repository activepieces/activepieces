import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import {
  apId,
  PieceSelectorTabConfig,
  PieceSelectorTabSection,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  EyeOffIcon,
  GripVerticalIcon,
  PlusIcon,
  PuzzleIcon,
  XIcon,
} from 'lucide-react';
import { ReactNode, useMemo } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Sortable,
  SortableDragHandle,
  SortableItem,
} from '@/components/ui/sortable';
import { Switch } from '@/components/ui/switch';
import {
  PieceIcon,
  pieceSelectorCustomization,
  PIECE_SELECTOR_TAB_ICON_OPTIONS,
} from '@/features/pieces';
import { cn } from '@/lib/utils';

import { PiecePicker } from './piece-picker';

export const SelectorTabsCard = ({
  tabs,
  onTabsChange,
  selectedTab,
  onSelectTab,
  pinnedPieces,
  onPinnedPiecesChange,
  pieces,
  isPieceInPreview,
  previewSetName,
}: SelectorTabsCardProps) => {
  const piecesByName = useMemo(
    () => new Map(pieces.map((piece) => [piece.name, piece])),
    [pieces],
  );

  const addCustomTab = () => {
    const id = apId();
    onTabsChange([
      ...tabs,
      {
        id,
        kind: 'CUSTOM',
        title: t('New tab'),
        icon: 'Folder',
        hidden: false,
        pieceNames: [],
        sections: [],
      },
    ]);
    onSelectTab(id);
  };

  return (
    <section className="grid overflow-hidden rounded-xl border border-(--admin-card-border) bg-(--admin-surface) md:grid-cols-[260px_minmax(0,1fr)]">
      <nav
        aria-label={t('Tabs')}
        className="flex flex-col gap-0.5 border-b bg-gray-2 p-3 md:border-r md:border-b-0"
      >
        <span className="px-2 pt-1 pb-2 text-xs font-medium tracking-wider text-gray-11 uppercase">
          {t('Tabs')}
        </span>
        <Sortable value={tabs} onValueChange={onTabsChange}>
          <div className="flex flex-col gap-0.5">
            {tabs.map((tab) => {
              const selected = tab.id === selectedTab.id;
              return (
                <SortableItem key={tab.id} value={tab.id} asChild>
                  <div
                    className={cn(
                      'flex h-10 items-center gap-1 rounded-md pr-2 pl-1',
                      selected ? 'bg-accent-3' : 'hover:bg-gray-3',
                    )}
                  >
                    <SortableDragHandle
                      variant="ghost"
                      size="icon-xs"
                      className="text-gray-9"
                      aria-label={t('Reorder tab')}
                    >
                      <GripVerticalIcon />
                    </SortableDragHandle>
                    <button
                      type="button"
                      aria-current={selected ? 'true' : undefined}
                      onClick={() => onSelectTab(tab.id)}
                      className={cn(
                        'flex h-full min-w-0 flex-1 items-center gap-2 text-left text-sm text-gray-12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-8/50 [&_svg]:size-4 [&_svg]:shrink-0',
                        selected && 'font-medium',
                        tab.hidden && 'text-gray-11',
                      )}
                    >
                      {getTabIcon(tab)}
                      <span className="min-w-0 flex-1 truncate">
                        {pieceSelectorCustomization.getTabName(tab)}
                      </span>
                      <span className="text-xs font-normal text-gray-11">
                        {getTabMeta({ tab, pinnedPieces })}
                      </span>
                      {tab.hidden && (
                        <EyeOffIcon
                          role="img"
                          aria-label={t('Hidden')}
                          className="text-gray-11"
                        />
                      )}
                    </button>
                  </div>
                </SortableItem>
              );
            })}
          </div>
        </Sortable>
        <Button
          variant="ghost"
          size="sm"
          className="mt-1.5 justify-start text-accent-11 hover:text-accent-11"
          onClick={addCustomTab}
        >
          <PlusIcon />
          {t('Add custom tab')}
        </Button>
      </nav>
      <TabEditor
        tab={selectedTab}
        onChange={(patch) =>
          onTabsChange(
            tabs.map((tab) =>
              tab.id === selectedTab.id ? { ...tab, ...patch } : tab,
            ),
          )
        }
        onRemove={() =>
          onTabsChange(tabs.filter((tab) => tab.id !== selectedTab.id))
        }
        pinnedPieces={pinnedPieces}
        onPinnedPiecesChange={onPinnedPiecesChange}
        pieces={pieces}
        piecesByName={piecesByName}
        isPieceInPreview={isPieceInPreview}
        previewSetName={previewSetName}
      />
    </section>
  );
};

const TabEditor = ({
  tab,
  onChange,
  onRemove,
  pinnedPieces,
  onPinnedPiecesChange,
  pieces,
  piecesByName,
  isPieceInPreview,
  previewSetName,
}: TabEditorProps) => {
  const display = pieceSelectorCustomization.getBuiltinTabDisplay(
    tab.builtinTab,
  );
  const isCustom = tab.kind === 'CUSTOM';
  const isExplore = tab.builtinTab === 'EXPLORE';
  const tabPieceNames = tab.pieceNames ?? [];
  const sections = tab.sections ?? [];
  const listProps = { piecesByName, isPieceInPreview, previewSetName };

  const updateSection = (
    sectionId: string,
    patch: Partial<PieceSelectorTabSection>,
  ) =>
    onChange({
      sections: sections.map((section) =>
        section.id === sectionId ? { ...section, ...patch } : section,
      ),
    });

  return (
    <div className="flex min-w-0 flex-col gap-5 p-5">
      <div className="flex flex-wrap items-center gap-2.5">
        <TabIconPicker
          value={tab.icon}
          iconNode={getTabIcon(tab)}
          onChange={(icon) => onChange({ icon })}
        />
        <Input
          value={tab.title ?? ''}
          placeholder={display ? t(display.defaultLabel) : t('Tab name')}
          aria-label={t('Tab name')}
          onChange={(event) => onChange({ title: event.target.value })}
          className="w-70 max-w-full"
        />
        <label className="ml-auto flex items-center gap-2 text-sm text-gray-11">
          {t('Visible to builders')}
          <Switch
            checked={!tab.hidden}
            onCheckedChange={(checked) => onChange({ hidden: !checked })}
          />
        </label>
        {isCustom && (
          <Button
            variant="ghost"
            size="sm"
            className="text-gray-11"
            onClick={onRemove}
          >
            {t('Delete tab')}
          </Button>
        )}
      </div>

      {isExplore && (
        <>
          <PiecesHeader
            title={t('Pinned pieces')}
            description={t('Pinned pieces show first in Explore.')}
          >
            <PiecePicker
              pieces={pieces}
              selection={{
                mode: 'add',
                excludedPieceNames: pinnedPieces,
                onAdd: (name) => onPinnedPiecesChange([...pinnedPieces, name]),
              }}
            >
              <Button size="sm">
                <PlusIcon />
                {t('Pin a piece')}
              </Button>
            </PiecePicker>
          </PiecesHeader>
          <PieceNameList
            {...listProps}
            pieceNames={pinnedPieces}
            onChange={onPinnedPiecesChange}
            removeLabel={t('Unpin')}
          />
        </>
      )}

      {!isExplore && !isCustom && (
        <p className="text-sm text-gray-11">
          {t(
            'Builders see the default pieces of this tab. You can rename the tab, change its icon or hide it.',
          )}
        </p>
      )}

      {isCustom && (
        <>
          <PiecesHeader
            title={t('Pieces')}
            description={t('Builders see these groups in this order.')}
          >
            <PiecePicker
              pieces={pieces}
              selection={{
                mode: 'add',
                excludedPieceNames: tabPieceNames,
                onAdd: (name) =>
                  onChange({ pieceNames: [...tabPieceNames, name] }),
              }}
            >
              <Button size="sm">
                <PlusIcon />
                {t('Add pieces')}
              </Button>
            </PiecePicker>
          </PiecesHeader>

          {tabPieceNames.length === 0 && sections.length === 0 && (
            <p className="rounded-lg border border-dashed p-6 text-sm text-gray-11">
              {t('No pieces in this tab')}
            </p>
          )}

          {tabPieceNames.length > 0 && (
            <div className="flex flex-col rounded-lg border">
              <div className="flex h-11 items-center gap-2 border-b border-gray-6 px-3.5">
                <span className="text-sm font-medium text-gray-11">
                  {t('Not in a section')}
                </span>
                <span className="text-xs text-gray-11">
                  {t('{count} pieces', { count: tabPieceNames.length })}
                </span>
              </div>
              <div className="p-2.5">
                <PieceNameList
                  {...listProps}
                  pieceNames={tabPieceNames}
                  onChange={(pieceNames) => onChange({ pieceNames })}
                  removeLabel={t('Remove')}
                />
              </div>
            </div>
          )}

          <Sortable
            value={sections}
            onValueChange={(items) => onChange({ sections: items })}
          >
            <div className="flex flex-col gap-3">
              {sections.map((section) => (
                <SortableItem key={section.id} value={section.id} asChild>
                  <div className="flex flex-col rounded-lg border">
                    <div className="flex h-11 items-center gap-1.5 border-b border-gray-6 pr-1.5 pl-1.5">
                      <SortableDragHandle
                        variant="ghost"
                        size="icon-xs"
                        className="text-gray-9"
                        aria-label={t('Reorder section')}
                      >
                        <GripVerticalIcon />
                      </SortableDragHandle>
                      <Input
                        value={section.title}
                        placeholder={t('Section name')}
                        aria-label={t('Section name')}
                        onChange={(event) =>
                          updateSection(section.id, {
                            title: event.target.value,
                          })
                        }
                        className="h-7 min-w-0 flex-1 border-transparent bg-transparent font-medium shadow-none hover:border-gray-6 focus-visible:bg-gray-1 dark:bg-transparent"
                      />
                      <span className="shrink-0 text-xs text-gray-11">
                        {t('{count} pieces', {
                          count: section.pieceNames.length,
                        })}
                      </span>
                      <PiecePicker
                        pieces={pieces}
                        selection={{
                          mode: 'toggle',
                          selectedPieceNames: section.pieceNames,
                          onToggle: (name) =>
                            updateSection(section.id, {
                              pieceNames: toggle(section.pieceNames, name),
                            }),
                        }}
                      >
                        <Button variant="ghost" size="xs">
                          <PlusIcon />
                          {t('Add pieces')}
                        </Button>
                      </PiecePicker>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        className="text-gray-11"
                        onClick={() =>
                          onChange({
                            sections: sections.filter(
                              (item) => item.id !== section.id,
                            ),
                          })
                        }
                        aria-label={t('Delete section')}
                      >
                        <XIcon />
                      </Button>
                    </div>
                    {section.pieceNames.length > 0 && (
                      <div className="p-2.5">
                        <PieceNameList
                          {...listProps}
                          pieceNames={section.pieceNames}
                          onChange={(pieceNames) =>
                            updateSection(section.id, { pieceNames })
                          }
                          removeLabel={t('Remove')}
                        />
                      </div>
                    )}
                  </div>
                </SortableItem>
              ))}
            </div>
          </Sortable>

          <Button
            variant="ghost"
            size="sm"
            className="self-start text-accent-11 hover:text-accent-11"
            onClick={() =>
              onChange({
                sections: [
                  ...sections,
                  { id: apId(), title: '', pieceNames: [] },
                ],
              })
            }
          >
            <PlusIcon />
            {t('Add section')}
          </Button>
        </>
      )}
    </div>
  );
};

const PiecesHeader = ({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) => (
  <div className="flex flex-wrap items-center gap-2.5">
    <div className="flex min-w-50 flex-1 flex-col gap-0.5">
      <h2 className="text-base font-semibold text-gray-12">{title}</h2>
      <p className="text-sm text-gray-11">{description}</p>
    </div>
    {children}
  </div>
);

const PieceNameList = ({
  pieceNames,
  onChange,
  piecesByName,
  isPieceInPreview,
  previewSetName,
  removeLabel,
}: {
  pieceNames: string[];
  onChange: (pieceNames: string[]) => void;
  piecesByName: Map<string, PieceMetadataModelSummary>;
  isPieceInPreview: (pieceName: string) => boolean;
  previewSetName: string | null;
  removeLabel: string;
}) => {
  const knownPieces = pieceNames
    .map((name) => piecesByName.get(name))
    .filter((piece): piece is PieceMetadataModelSummary => !!piece);
  if (knownPieces.length === 0) {
    return null;
  }
  return (
    <Sortable
      value={knownPieces.map((piece) => ({ id: piece.name }))}
      onValueChange={(items) => onChange(items.map((item) => item.id))}
      orientation="mixed"
    >
      <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-1.5">
        {knownPieces.map((piece) => (
          <SortableItem key={piece.name} value={piece.name} asChild>
            <div className="flex h-10 min-w-0 items-center gap-2 rounded-md bg-gray-2 pr-1 pl-1">
              <SortableDragHandle
                variant="ghost"
                size="icon-xs"
                className="text-gray-9"
                aria-label={t('Reorder piece')}
              >
                <GripVerticalIcon />
              </SortableDragHandle>
              <PieceIcon
                logoUrl={piece.logoUrl}
                displayName={piece.displayName}
                showTooltip={false}
                size="xs"
              />
              <span className="min-w-0 flex-1 truncate text-sm text-gray-12">
                {piece.displayName}
              </span>
              {previewSetName && !isPieceInPreview(piece.name) && (
                <span className="shrink-0 text-xs text-gray-11">
                  {t('Not in {setName}', { setName: previewSetName })}
                </span>
              )}
              <Button
                variant="ghost"
                size="icon-xs"
                className="text-gray-11"
                onClick={() => onChange(toggle(pieceNames, piece.name))}
                aria-label={removeLabel}
              >
                <XIcon />
              </Button>
            </div>
          </SortableItem>
        ))}
      </div>
    </Sortable>
  );
};

const TabIconPicker = ({
  value,
  iconNode,
  onChange,
}: {
  value: string | undefined;
  iconNode: ReactNode;
  onChange: (icon: string) => void;
}) => {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label={t('Change icon')}
          className="[&_svg]:size-4"
        >
          {iconNode}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-2" align="start">
        <div className="grid max-h-65 grid-cols-6 gap-1 overflow-x-hidden overflow-y-auto">
          {PIECE_SELECTOR_TAB_ICON_OPTIONS.map(({ key, Icon }) => (
            <Button
              key={key}
              variant="ghost"
              size="icon"
              aria-label={key}
              className={cn(
                value === key &&
                  'bg-gray-5 text-accent-11 hover:bg-gray-5 hover:text-accent-11',
              )}
              onClick={() => onChange(key)}
            >
              <Icon className="size-4" />
            </Button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
};

function getTabIcon(tab: PieceSelectorTabConfig): ReactNode {
  const display = pieceSelectorCustomization.getBuiltinTabDisplay(
    tab.builtinTab,
  );
  return (
    pieceSelectorCustomization.renderIcon(tab.icon) ??
    pieceSelectorCustomization.renderIcon(display?.defaultIconKey) ?? (
      <PuzzleIcon className="size-5" />
    )
  );
}

function getTabMeta({
  tab,
  pinnedPieces,
}: {
  tab: PieceSelectorTabConfig;
  pinnedPieces: string[];
}): string | null {
  const count = pieceSelectorCustomization.getTabPieceNames({
    tab,
    pinnedPieces,
  }).length;
  if (tab.builtinTab === 'EXPLORE') {
    return count > 0 ? t('{count} pinned', { count }) : null;
  }
  return tab.kind === 'CUSTOM' ? String(count) : null;
}

function toggle(list: string[], name: string): string[] {
  return list.includes(name)
    ? list.filter((item) => item !== name)
    : [...list, name];
}

type SelectorTabsCardProps = {
  tabs: PieceSelectorTabConfig[];
  onTabsChange: (tabs: PieceSelectorTabConfig[]) => void;
  selectedTab: PieceSelectorTabConfig;
  onSelectTab: (tabId: string) => void;
  pinnedPieces: string[];
  onPinnedPiecesChange: (pinnedPieces: string[]) => void;
  pieces: PieceMetadataModelSummary[];
  isPieceInPreview: (pieceName: string) => boolean;
  previewSetName: string | null;
};

type TabEditorProps = {
  tab: PieceSelectorTabConfig;
  onChange: (patch: Partial<PieceSelectorTabConfig>) => void;
  onRemove: () => void;
  pinnedPieces: string[];
  onPinnedPiecesChange: (pinnedPieces: string[]) => void;
  pieces: PieceMetadataModelSummary[];
  piecesByName: Map<string, PieceMetadataModelSummary>;
  isPieceInPreview: (pieceName: string) => boolean;
  previewSetName: string | null;
};
