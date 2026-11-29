import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import {
  apId,
  PieceSelectorTabConfig,
  PieceSelectorTabSection,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  ChevronDownIcon,
  EyeIcon,
  EyeOffIcon,
  GripVerticalIcon,
  PencilIcon,
  PlusIcon,
  PuzzleIcon,
  XIcon,
} from 'lucide-react';
import { ReactNode, useMemo, useState } from 'react';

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
  pinnedPieces,
  onPinnedPiecesChange,
  pieces,
  isPieceInPreview,
  previewSetName,
  resetAction,
}: SelectorTabsCardProps) => {
  const [expandedId, setExpandedId] = useState<string | null>(
    () => tabs.find((tab) => tab.builtinTab === 'EXPLORE')?.id ?? null,
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const piecesByName = useMemo(
    () => new Map(pieces.map((piece) => [piece.name, piece])),
    [pieces],
  );

  const updateTab = (id: string, patch: Partial<PieceSelectorTabConfig>) =>
    onTabsChange(
      tabs.map((tab) => (tab.id === id ? { ...tab, ...patch } : tab)),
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
    setExpandedId(id);
    setEditingId(id);
  };

  return (
    <section className="flex flex-col rounded-xl border border-(--admin-card-border) bg-(--admin-surface)">
      <div className="flex min-h-16 items-center justify-between gap-2 px-5 py-3">
        <h2 className="text-base font-semibold text-gray-12">{t('Tabs')}</h2>
        {resetAction}
      </div>
      <div className="flex flex-col px-4 pb-4">
        <Sortable value={tabs} onValueChange={onTabsChange}>
          <div className="flex flex-col divide-y divide-gray-6 overflow-hidden rounded-md">
            {tabs.map((tab) => (
              <SortableItem key={tab.id} value={tab.id} asChild>
                <div>
                  <TabRow
                    tab={tab}
                    expanded={expandedId === tab.id}
                    editing={editingId === tab.id}
                    onEditingChange={(editing) =>
                      setEditingId(editing ? tab.id : null)
                    }
                    onToggleExpanded={() =>
                      setExpandedId((prev) => (prev === tab.id ? null : tab.id))
                    }
                    onChange={(patch) => updateTab(tab.id, patch)}
                    onRemove={() =>
                      onTabsChange(tabs.filter((item) => item.id !== tab.id))
                    }
                    pinnedPieces={pinnedPieces}
                    onPinnedPiecesChange={onPinnedPiecesChange}
                    pieces={pieces}
                    piecesByName={piecesByName}
                    isPieceInPreview={isPieceInPreview}
                    previewSetName={previewSetName}
                  />
                </div>
              </SortableItem>
            ))}
            <button
              type="button"
              className="flex h-11 items-center gap-2 bg-gray-2 pr-3 pl-12 text-sm font-medium text-accent-11 transition-colors hover:bg-gray-3 focus-visible:ring-2 focus-visible:ring-gray-8/50 focus-visible:outline-none"
              onClick={addCustomTab}
            >
              <PlusIcon className="size-4" />
              {t('Add custom tab')}
            </button>
          </div>
        </Sortable>
      </div>
    </section>
  );
};

const TabRow = ({
  tab,
  expanded,
  editing,
  onEditingChange,
  onToggleExpanded,
  onChange,
  onRemove,
  pinnedPieces,
  onPinnedPiecesChange,
  pieces,
  piecesByName,
  isPieceInPreview,
  previewSetName,
}: TabRowProps) => {
  const display = pieceSelectorCustomization.getBuiltinTabDisplay(
    tab.builtinTab,
  );
  const iconNode = pieceSelectorCustomization.renderIcon(tab.icon) ??
    pieceSelectorCustomization.renderIcon(display?.defaultIconKey) ?? (
      <PuzzleIcon className="size-5" />
    );
  const isCustom = tab.kind === 'CUSTOM';
  const isExplore = tab.builtinTab === 'EXPLORE';
  const expandable = isCustom || isExplore;
  const sections = tab.sections ?? [];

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
    <div className="flex flex-col">
      <div
        className={cn(
          'flex items-center gap-1.5 rounded-md px-1 py-1.5',
          expanded && 'bg-accent-3',
        )}
      >
        <SortableDragHandle
          variant="ghost"
          size="icon-xs"
          className="text-gray-8"
          aria-label={t('Reorder tab')}
        >
          <GripVerticalIcon className="size-4" />
        </SortableDragHandle>
        <TabIconPicker
          value={tab.icon}
          iconNode={iconNode}
          onChange={(icon) => onChange({ icon })}
          muted={tab.hidden}
          boxed={expanded}
        />
        {editing ? (
          <Input
            value={tab.title ?? ''}
            placeholder={display ? t(display.defaultLabel) : t('Tab name')}
            aria-label={t('Tab name')}
            autoFocus
            onFocus={(event) => event.target.select()}
            onBlur={() => onEditingChange(false)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === 'Escape') {
                onEditingChange(false);
              }
            }}
            onChange={(event) => onChange({ title: event.target.value })}
            className="h-7 min-w-0 flex-1 bg-gray-1 font-medium"
          />
        ) : (
          <div className="group/name flex min-w-0 flex-1 items-center gap-1">
            <button
              type="button"
              onClick={() => onEditingChange(true)}
              className={cn(
                'min-w-0 truncate text-left text-sm text-gray-12',
                expanded && 'font-medium',
                tab.hidden && 'text-gray-9',
              )}
            >
              {tab.title || (display ? t(display.defaultLabel) : t('Tab name'))}
            </button>
            <Button
              variant="ghost"
              size="icon-xs"
              className={cn(
                'text-gray-9 opacity-0 group-hover/name:opacity-100 focus-visible:opacity-100 [&_svg]:size-3.5!',
                expanded && 'opacity-100',
              )}
              onClick={() => onEditingChange(true)}
              aria-label={t('Rename tab')}
            >
              <PencilIcon />
            </Button>
          </div>
        )}
        {tab.hidden && (
          <span className="shrink-0 text-xs text-gray-11">{t('Hidden')}</span>
        )}
        <Button
          variant="ghost"
          size="icon-xs"
          className="text-gray-11"
          onClick={() => onChange({ hidden: !tab.hidden })}
          aria-label={tab.hidden ? t('Show tab') : t('Hide tab')}
        >
          {tab.hidden ? <EyeOffIcon /> : <EyeIcon />}
        </Button>
        {expandable ? (
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-gray-11"
            onClick={onToggleExpanded}
            aria-label={isExplore ? t('Pinned pieces') : t('Pieces & sections')}
            aria-expanded={expanded}
          >
            <ChevronDownIcon
              className={cn('transition-transform', expanded && 'rotate-180')}
            />
          </Button>
        ) : (
          <span className="size-6 shrink-0" />
        )}
      </div>

      {expanded && isExplore && (
        <div className="flex flex-col gap-1 py-2 pl-8">
          <PieceNameList
            pieceNames={pinnedPieces}
            onChange={onPinnedPiecesChange}
            piecesByName={piecesByName}
            isPieceInPreview={isPieceInPreview}
            previewSetName={previewSetName}
            removeLabel={t('Unpin')}
          />
          <PiecePicker
            pieces={pieces}
            selection={{
              mode: 'add',
              excludedPieceNames: pinnedPieces,
              onAdd: (name) => onPinnedPiecesChange([...pinnedPieces, name]),
            }}
            footer={t('Pinned pieces show first in Explore.')}
          >
            <Button
              variant="ghost"
              size="sm"
              className="self-start text-accent-11 hover:text-accent-11"
            >
              <PlusIcon />
              {t('Pin a piece')}
            </Button>
          </PiecePicker>
        </div>
      )}

      {expanded && isCustom && (
        <div className="flex flex-col gap-3 py-2 pl-8">
          <PieceNameList
            pieceNames={tab.pieceNames ?? []}
            onChange={(pieceNames) => onChange({ pieceNames })}
            piecesByName={piecesByName}
            isPieceInPreview={isPieceInPreview}
            previewSetName={previewSetName}
            removeLabel={t('Remove')}
          />

          {sections.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-gray-11">
                {t('Sections')}
              </span>
              {sections.map((section) => (
                <div
                  key={section.id}
                  className="flex items-center gap-1.5 rounded-md border bg-gray-1 py-1 pr-1 pl-2"
                >
                  <Input
                    value={section.title}
                    placeholder={t('Section name')}
                    aria-label={t('Section name')}
                    onChange={(event) =>
                      updateSection(section.id, { title: event.target.value })
                    }
                    className="h-7 min-w-0 flex-1 border-transparent bg-transparent shadow-none hover:border-gray-6 focus-visible:bg-gray-1 dark:bg-transparent"
                  />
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
                    <Button
                      variant="outline"
                      size="sm"
                      className="shrink-0 font-normal"
                    >
                      {t('{count} pieces', {
                        count: section.pieceNames.length,
                      })}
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
              ))}
            </div>
          )}

          <div className="flex items-center gap-1">
            <PiecePicker
              pieces={pieces}
              selection={{
                mode: 'add',
                excludedPieceNames: tab.pieceNames ?? [],
                onAdd: (name) =>
                  onChange({ pieceNames: [...(tab.pieceNames ?? []), name] }),
              }}
            >
              <Button
                variant="ghost"
                size="sm"
                className="text-accent-11 hover:text-accent-11"
              >
                <PlusIcon />
                {t('Pin a piece')}
              </Button>
            </PiecePicker>
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto text-accent-11 hover:text-accent-11"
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
            <Button
              variant="ghost"
              size="sm"
              className="text-gray-11"
              onClick={onRemove}
            >
              {t('Delete tab')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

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
    >
      <div className="flex flex-col">
        {knownPieces.map((piece) => (
          <SortableItem key={piece.name} value={piece.name} asChild>
            <div className="flex h-9 items-center gap-2 pr-1">
              <SortableDragHandle
                variant="ghost"
                size="icon-xs"
                className="text-gray-8"
                aria-label={t('Reorder piece')}
              >
                <GripVerticalIcon className="size-3.5" />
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
  muted,
  boxed,
}: {
  value: string | undefined;
  iconNode: ReactNode;
  onChange: (icon: string) => void;
  muted?: boolean;
  boxed?: boolean;
}) => {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('Change icon')}
          className={cn(
            'text-gray-12 hover:bg-gray-3 [&_svg]:size-4!',
            muted && 'text-gray-9',
            boxed &&
              'mx-0.75 size-6.5 rounded-sm border border-gray-7 bg-gray-1',
          )}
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

function toggle(list: string[], name: string): string[] {
  return list.includes(name)
    ? list.filter((item) => item !== name)
    : [...list, name];
}

type SelectorTabsCardProps = {
  tabs: PieceSelectorTabConfig[];
  onTabsChange: (tabs: PieceSelectorTabConfig[]) => void;
  pinnedPieces: string[];
  onPinnedPiecesChange: (pinnedPieces: string[]) => void;
  pieces: PieceMetadataModelSummary[];
  isPieceInPreview: (pieceName: string) => boolean;
  previewSetName: string | null;
  resetAction: ReactNode;
};

type TabRowProps = {
  tab: PieceSelectorTabConfig;
  expanded: boolean;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  onToggleExpanded: () => void;
  onChange: (patch: Partial<PieceSelectorTabConfig>) => void;
  onRemove: () => void;
  pinnedPieces: string[];
  onPinnedPiecesChange: (pinnedPieces: string[]) => void;
  pieces: PieceMetadataModelSummary[];
  piecesByName: Map<string, PieceMetadataModelSummary>;
  isPieceInPreview: (pieceName: string) => boolean;
  previewSetName: string | null;
};
