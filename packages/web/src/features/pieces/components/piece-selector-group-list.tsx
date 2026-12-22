import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import {
  apId,
  isNil,
  isPieceVisible,
  PieceSelectorTabConfig,
  PieceSet,
} from '@activepieces/shared';
import {
  restrictToFirstScrollableAncestor,
  restrictToVerticalAxis,
} from '@dnd-kit/modifiers';
import { t } from 'i18next';
import {
  EyeOffIcon,
  GripVerticalIcon,
  PinIcon,
  PlusIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react';
import { ComponentProps, ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty';
import {
  Sortable,
  SortableDragHandle,
  SortableItem,
} from '@/components/ui/sortable';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { VirtualizedScrollArea } from '@/components/ui/virtualized-scroll-area';
import { cn } from '@/lib/utils';

import { PieceSelectorTabType } from '../stores/piece-selector-tabs-provider';
import {
  CategorizedStepMetadataWithSuggestions,
  StepMetadataWithSuggestions,
} from '../types';
import { ResolvedPieceSelectorTab } from '../utils/piece-selector-customization';
import { pieceSelectorEditUtils } from '../utils/piece-selector-edit-utils';
import { stepUtils } from '../utils/step-utils';

import { PieceIcon } from './piece-icon';
import { PiecePicker } from './piece-picker';
import {
  PieceSelectorMenuItem,
  PieceSelectorNameMenu,
} from './piece-selector-name-menu';
import { PieceSelectorEdit } from './piece-selector-types';

export const PieceSelectorGroupList = ({
  tab,
  groups,
  edit,
  ...rowProps
}: PieceSelectorGroupListProps) => {
  if (
    edit &&
    (tab?.type === PieceSelectorTabType.EXPLORE ||
      tab?.type === PieceSelectorTabType.APPS)
  ) {
    return (
      <PinnedEditList key={tab.key} groups={groups} edit={edit} {...rowProps} />
    );
  }
  if (edit && tab?.config?.kind === 'CUSTOM') {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-2">
        <CustomTabEditList
          key={tab.key}
          tab={tab.config}
          tabName={tab.name}
          edit={edit}
          {...rowProps}
        />
      </div>
    );
  }
  return (
    <GroupRows
      key={tab?.key ?? 'search'}
      rows={groupedRows({
        groups,
        showSource: !!edit && !!tab,
        pinnable: !!edit && !tab,
        pinnedPieces: edit?.pinnedPieces ?? [],
        startsList: true,
      })}
      edit={edit}
      {...rowProps}
    />
  );
};

export const PieceSelectorEmptyTab = ({
  tab,
  edit,
}: {
  tab: PieceSelectorTabConfig;
  edit: PieceSelectorListEdit;
}) => (
  <Empty>
    <EmptyHeader>
      <EmptyTitle>{t('This tab is empty')}</EmptyTitle>
      <EmptyDescription>
        {t('Add pieces, or group them in sections.')}
      </EmptyDescription>
    </EmptyHeader>
    <EmptyContent className="flex-row justify-center gap-2">
      <AddPiecePicker
        tab={tab}
        groupId={null}
        groupTitle={tab.title ?? ''}
        edit={edit}
      >
        <Button size="sm" data-testid="piece-selector-add-pieces">
          <PlusIcon />
          {t('Add pieces')}
        </Button>
      </AddPiecePicker>
      <Button
        variant="outline"
        size="sm"
        data-testid="piece-selector-add-section"
        onClick={() => edit.onSectionAdded(addSection({ edit, tabId: tab.id }))}
      >
        {t('Add section')}
      </Button>
    </EmptyContent>
  </Empty>
);

const GroupRows = ({
  rows,
  edit,
  ...rowProps
}: RowProps & {
  rows: ListRow[];
  edit?: PieceSelectorListEdit;
}) => (
  <VirtualizedScrollArea
    className="min-h-0 flex-1 p-2"
    items={rows}
    estimateSize={(index) => rowHeight(rows[index])}
    getItemKey={(index) => rows[index].id}
    renderItem={(row) => <ListRowView row={row} edit={edit} {...rowProps} />}
  />
);

const ListRowView = ({
  row,
  edit,
  ...rowProps
}: RowProps & {
  row: ListRow;
  edit?: PieceSelectorListEdit;
}) => {
  switch (row.kind) {
    case 'heading':
      return (
        <div className={cn(!row.first && 'pt-2')}>
          <GroupHeading title={row.title}>
            {row.source && (
              <span className="font-normal">
                {row.source === 'pinned' ? t('Pinned') : t('Read-only')}
              </span>
            )}
          </GroupHeading>
        </div>
      );
    case 'piece':
      return (
        <PieceRow
          step={row.step}
          {...rowProps}
          trailing={
            row.pinnable && edit && 'pieceName' in row.step ? (
              <PinToggle pieceName={row.step.pieceName} edit={edit} />
            ) : undefined
          }
        />
      );
    case 'pinned':
      if (!edit) {
        return null;
      }
      return (
        <SortableItem value={row.pieceName}>
          <PieceRow
            step={row.step}
            {...rowProps}
            trailing={
              <EditControls
                removeLabel={t('Unpin')}
                onRemove={() =>
                  edit.setPinnedPieces((prev) =>
                    prev.filter((item) => item !== row.pieceName),
                  )
                }
              />
            }
          />
        </SortableItem>
      );
    case 'pin-a-piece':
      if (!edit) {
        return null;
      }
      return (
        <PiecePicker
          pieces={edit.pieces}
          placeholder={t('Pin a piece')}
          getStatus={(name) =>
            edit.pinnedPieces.includes(name)
              ? { label: t('Added'), disabled: true }
              : null
          }
          onSelect={(name) => edit.setPinnedPieces((prev) => [...prev, name])}
        >
          <AddRowButton data-testid="piece-selector-pin-piece">
            {t('Pin a piece')}
          </AddRowButton>
        </PiecePicker>
      );
  }
};

const PinnedEditList = ({
  groups,
  edit,
  ...rowProps
}: RowProps & {
  groups: CategorizedStepMetadataWithSuggestions[];
  edit: PieceSelectorListEdit;
}) => (
  <Sortable
    value={edit.pinnedPieces.map((name) => ({ id: name }))}
    modifiers={[restrictToVerticalAxis, restrictToFirstScrollableAncestor]}
    onValueChange={(items) =>
      edit.setPinnedPieces(items.map((item) => item.id))
    }
  >
    <GroupRows
      rows={[
        {
          kind: 'heading',
          id: 'heading:pinned',
          title: t('Pinned'),
          source: null,
          first: true,
        },
        ...pinnedRows(edit),
        { kind: 'pin-a-piece', id: 'pin-a-piece' },
        ...groupedRows({
          groups: withoutPinnedPieces({
            groups,
            pinnedPieces: edit.pinnedPieces,
          }),
          showSource: true,
          pinnable: true,
          pinnedPieces: edit.pinnedPieces,
          startsList: false,
        }),
      ]}
      edit={edit}
      {...rowProps}
    />
  </Sortable>
);

const CustomTabEditList = ({
  tab,
  tabName,
  edit,
  ...rowProps
}: RowProps & {
  tab: PieceSelectorTabConfig;
  tabName: string;
  edit: PieceSelectorListEdit;
}) => {
  const rows = pieceSelectorEditUtils.toRows(tab);
  const sections = tab.sections ?? [];
  const groupTitle = (groupId: string | null) =>
    groupId === null
      ? tabName
      : sections.find((section) => section.id === groupId)?.title ?? '';
  const updateTab = (
    update: (tab: PieceSelectorTabConfig) => PieceSelectorTabConfig,
  ) =>
    edit.setTabs((prev) =>
      prev.map((item) => (item.id === tab.id ? update(item) : item)),
    );
  const addRow = (groupId: string | null) => (
    <AddPiecePicker
      key={`add:${groupId ?? ''}`}
      tab={tab}
      groupId={groupId}
      groupTitle={groupTitle(groupId)}
      edit={edit}
    >
      <AddRowButton
        data-testid={
          groupId === null
            ? 'piece-selector-add-tab-piece'
            : 'piece-selector-add-piece'
        }
      >
        {t('Add piece')}
      </AddRowButton>
    </AddPiecePicker>
  );

  return (
    <div className="flex flex-col">
      {rows[0]?.kind === 'piece' && <GroupHeading title={tabName} />}
      {rows[0]?.kind === 'section' && addRow(null)}
      <Sortable
        value={rows}
        onMove={({ activeIndex, overIndex }) =>
          updateTab((current) =>
            pieceSelectorEditUtils.moveRow({
              tab: current,
              activeIndex,
              overIndex,
            }),
          )
        }
      >
        <div className="flex flex-col">
          {rows.flatMap((row, index) => {
            const next = rows[index + 1];
            const endsGroup = !next || next.kind === 'section';
            const groupId =
              row.kind === 'section' ? row.section.id : row.groupId;
            const step =
              row.kind === 'piece' ? edit.stepsByName.get(row.pieceName) : null;
            const item =
              row.kind === 'section' ? (
                <SortableItem
                  key={row.id}
                  value={row.id}
                  className="not-first:mt-2"
                >
                  <GroupHeading title={row.section.title}>
                    <PieceSelectorNameMenu
                      name={row.section.title}
                      label={t('Section options')}
                      nameLabel={t('Section name')}
                      defaultOpen={row.section.id === edit.newSectionId}
                      onRename={(name) => {
                        const title = name.trim();
                        if (title !== '') {
                          updateTab((current) => ({
                            ...current,
                            sections: (current.sections ?? []).map((section) =>
                              section.id === row.section.id
                                ? { ...section, title }
                                : section,
                            ),
                          }));
                        }
                      }}
                    >
                      {() => (
                        <PieceSelectorMenuItem
                          danger
                          onClick={() =>
                            updateTab((current) => ({
                              ...current,
                              sections: (current.sections ?? []).filter(
                                (section) => section.id !== row.section.id,
                              ),
                            }))
                          }
                        >
                          <Trash2Icon />
                          {t('Delete section')}
                        </PieceSelectorMenuItem>
                      )}
                    </PieceSelectorNameMenu>
                    <DragHandle />
                  </GroupHeading>
                </SortableItem>
              ) : (
                step && (
                  <SortableItem key={row.id} value={row.id}>
                    <PieceRow
                      step={step}
                      {...rowProps}
                      trailing={
                        <EditControls
                          removeLabel={t('Remove from {name}', {
                            name: groupTitle(row.groupId),
                          })}
                          onRemove={() =>
                            updateTab((current) =>
                              pieceSelectorEditUtils.removePiece({
                                tab: current,
                                groupId: row.groupId,
                                pieceName: row.pieceName,
                              }),
                            )
                          }
                        />
                      }
                    />
                  </SortableItem>
                )
              );
            return endsGroup ? [item, addRow(groupId)] : [item];
          })}
        </div>
      </Sortable>
      <AddRowButton
        className="mt-2 font-normal text-gray-11"
        data-testid="piece-selector-add-section"
        onClick={() => edit.onSectionAdded(addSection({ edit, tabId: tab.id }))}
      >
        {t('Add section')}
      </AddRowButton>
    </div>
  );
};

const AddPiecePicker = ({
  tab,
  groupId,
  groupTitle,
  edit,
  children,
}: {
  tab: PieceSelectorTabConfig;
  groupId: string | null;
  groupTitle: string;
  edit: PieceSelectorListEdit;
  children: ReactNode;
}) => (
  <PiecePicker
    pieces={edit.pieces}
    placeholder={t('Add to {name}', { name: groupTitle })}
    getStatus={(name) => {
      const currentGroupId = pieceSelectorEditUtils.findPieceGroupId({
        tab,
        pieceName: name,
      });
      if (currentGroupId === undefined) {
        return null;
      }
      if (currentGroupId === groupId) {
        return { label: t('Added'), disabled: true };
      }
      const otherTitle =
        currentGroupId === null
          ? tab.title ?? ''
          : tab.sections?.find((section) => section.id === currentGroupId)
              ?.title ?? '';
      return { label: t('In {name}', { name: otherTitle }), disabled: false };
    }}
    onSelect={(pieceName) =>
      edit.setTabs((prev) =>
        prev.map((item) =>
          item.id === tab.id
            ? pieceSelectorEditUtils.addPiece({ tab: item, groupId, pieceName })
            : item,
        ),
      )
    }
  >
    {children}
  </PiecePicker>
);

const PieceRow = ({
  step,
  selectedKey,
  onSelectStep,
  previewPieceSet,
  trailing,
}: RowProps & {
  step: StepMetadataWithSuggestions;
  trailing?: ReactNode;
}) => {
  const key = stepUtils.getStepKey(step);
  const blocked =
    !isNil(previewPieceSet) &&
    'pieceName' in step &&
    !isPieceVisible({
      pieces: previewPieceSet.config.pieces,
      name: step.pieceName,
    });
  const blockedMessage = blocked
    ? t('Projects in {setName} can’t use {pieceName}.', {
        setName: previewPieceSet?.name ?? '',
        pieceName: step.displayName,
      })
    : null;
  return (
    <div
      data-testid="piece-selector-piece-row"
      className={cn(
        'flex h-9 items-center gap-2.5 rounded-lg pr-1.5 transition-colors duration-(--dur-micro) ease-(--ease-ap-out)',
        key === selectedKey ? 'bg-gray-3' : 'hover:bg-gray-3',
      )}
    >
      <button
        type="button"
        onClick={() => onSelectStep(key)}
        className="flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-lg pl-2 text-left text-sm text-gray-12 focus-visible:ring-2 focus-visible:ring-gray-8/50 focus-visible:outline-none"
      >
        <span
          className={cn(
            'flex transition-opacity duration-(--dur-fast) ease-(--ease-ap-out)',
            blocked && 'opacity-40',
          )}
        >
          <PieceIcon
            logoUrl={step.logoUrl}
            displayName={step.displayName}
            showTooltip={false}
            size="xs"
          />
        </span>
        <span className={cn('min-w-0 truncate', blocked && 'text-gray-11')}>
          {step.displayName}
        </span>
        {blockedMessage && (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="flex shrink-0">
                <EyeOffIcon
                  role="img"
                  aria-label={blockedMessage}
                  data-testid="piece-selector-piece-blocked"
                  className="size-3.5 text-gray-11"
                />
              </span>
            </TooltipTrigger>
            <TooltipContent side="right">{blockedMessage}</TooltipContent>
          </Tooltip>
        )}
      </button>
      {trailing}
    </div>
  );
};

const EditControls = ({
  removeLabel,
  onRemove,
}: {
  removeLabel: string;
  onRemove: () => void;
}) => (
  <>
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={removeLabel}
          onClick={onRemove}
          className="size-6 rounded-md text-gray-9 hover:bg-gray-4 hover:text-gray-11"
        >
          <XIcon />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{removeLabel}</TooltipContent>
    </Tooltip>
    <DragHandle />
  </>
);

const PinToggle = ({
  pieceName,
  edit,
}: {
  pieceName: string;
  edit: PieceSelectorListEdit;
}) => {
  const pinned = edit.pinnedPieces.includes(pieceName);
  const label = pinned ? t('Unpin') : t('Pin');
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={label}
          onClick={() =>
            edit.setPinnedPieces((prev) =>
              prev.includes(pieceName)
                ? prev.filter((item) => item !== pieceName)
                : [...prev, pieceName],
            )
          }
          className={cn(
            'size-6 rounded-md hover:bg-gray-4',
            pinned
              ? 'text-accent-11 hover:text-accent-11'
              : 'text-gray-9 hover:text-gray-11',
          )}
        >
          <PinIcon className={cn(pinned && 'fill-current')} />
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {pinned
          ? t('Unpin from the {tab} tab', { tab: edit.exploreTabName })
          : t('Pin to the top of the {tab} tab', { tab: edit.exploreTabName })}
      </TooltipContent>
    </Tooltip>
  );
};

const DragHandle = () => (
  <SortableDragHandle
    variant="ghost"
    size="icon-xs"
    aria-label={t('Drag to reorder')}
    className="h-6 w-3.5 shrink-0 text-gray-8 hover:bg-transparent hover:text-gray-11"
  >
    <GripVerticalIcon />
  </SortableDragHandle>
);

const GroupHeading = ({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) => (
  <div
    data-testid="piece-selector-group-heading"
    className="flex h-8 items-center gap-2.5 pr-1.5 pl-2 text-xs font-medium text-gray-11"
  >
    <span className="min-w-0 flex-1 truncate">{title}</span>
    {children}
  </div>
);

const AddRowButton = ({
  className,
  children,
  ...props
}: ComponentProps<'button'>) => (
  <button
    type="button"
    className={cn(
      'flex h-9 w-full items-center gap-2.5 rounded-lg pl-2 text-left text-sm font-medium text-accent-11 transition-colors duration-(--dur-micro) ease-(--ease-ap-out) hover:bg-gray-3 focus-visible:ring-2 focus-visible:ring-gray-8/50 focus-visible:outline-none data-[state=open]:bg-gray-3',
      className,
    )}
    {...props}
  >
    <span className="flex size-6.25 shrink-0 items-center justify-center">
      <PlusIcon className="size-4" />
    </span>
    {children}
  </button>
);

function addSection({
  edit,
  tabId,
}: {
  edit: PieceSelectorListEdit;
  tabId: string;
}): string {
  const id = apId();
  edit.setTabs((prev) =>
    prev.map((item) =>
      item.id === tabId
        ? {
            ...item,
            sections: [
              ...(item.sections ?? []),
              { id, title: t('New section'), pieceNames: [] },
            ],
          }
        : item,
    ),
  );
  return id;
}

function groupedRows({
  groups,
  showSource,
  pinnable,
  pinnedPieces,
  startsList,
}: {
  groups: CategorizedStepMetadataWithSuggestions[];
  showSource: boolean;
  pinnable: boolean;
  pinnedPieces: string[];
  startsList: boolean;
}): ListRow[] {
  return groups.flatMap((group, index): ListRow[] => [
    {
      kind: 'heading',
      id: `heading:${group.title}`,
      title: group.title,
      source: showSource ? groupSource({ group, pinnedPieces }) : null,
      first: startsList && index === 0,
    },
    ...group.metadata.map(
      (step): ListRow => ({
        kind: 'piece',
        id: `${group.title}:${stepUtils.getStepKey(step)}`,
        step,
        pinnable,
      }),
    ),
  ]);
}

function groupSource({
  group,
  pinnedPieces,
}: {
  group: CategorizedStepMetadataWithSuggestions;
  pinnedPieces: string[];
}): GroupSource {
  const onlyPinnedPieces =
    group.metadata.length > 0 &&
    group.metadata.every((step) =>
      pinnedPieces.includes(stepUtils.getStepKey(step)),
    );
  return onlyPinnedPieces ? 'pinned' : 'readOnly';
}

function pinnedRows(edit: PieceSelectorListEdit): ListRow[] {
  return edit.pinnedPieces.flatMap((pieceName): ListRow[] => {
    const step = edit.stepsByName.get(pieceName);
    return step
      ? [{ kind: 'pinned', id: `pinned:${pieceName}`, pieceName, step }]
      : [];
  });
}

function rowHeight(row: ListRow): number {
  if (row.kind === 'heading') {
    return row.first ? HEADING_HEIGHT : HEADING_HEIGHT + GROUP_GAP;
  }
  return ROW_HEIGHT;
}

function withoutPinnedPieces({
  groups,
  pinnedPieces,
}: {
  groups: CategorizedStepMetadataWithSuggestions[];
  pinnedPieces: string[];
}): CategorizedStepMetadataWithSuggestions[] {
  return groups
    .map((group) => ({
      ...group,
      metadata: group.metadata.filter(
        (step) => !pinnedPieces.includes(stepUtils.getStepKey(step)),
      ),
    }))
    .filter((group) => group.metadata.length > 0);
}

const HEADING_HEIGHT = 32;
const GROUP_GAP = 8;
const ROW_HEIGHT = 36;

type ListRow =
  | {
      kind: 'heading';
      id: string;
      title: string;
      source: GroupSource | null;
      first: boolean;
    }
  | {
      kind: 'piece';
      id: string;
      step: StepMetadataWithSuggestions;
      pinnable: boolean;
    }
  | {
      kind: 'pinned';
      id: string;
      pieceName: string;
      step: StepMetadataWithSuggestions;
    }
  | { kind: 'pin-a-piece'; id: string };

type GroupSource = 'pinned' | 'readOnly';

type RowProps = {
  selectedKey: string | null;
  onSelectStep: (key: string) => void;
  previewPieceSet: PieceSet | null;
};

export type PieceSelectorListEdit = PieceSelectorEdit & {
  pinnedPieces: string[];
  exploreTabName: string;
  pieces: PieceMetadataModelSummary[];
  stepsByName: Map<string, StepMetadataWithSuggestions>;
  newSectionId: string | null;
  onSectionAdded: (sectionId: string) => void;
};

type PieceSelectorGroupListProps = RowProps & {
  tab: ResolvedPieceSelectorTab | null;
  groups: CategorizedStepMetadataWithSuggestions[];
  edit?: PieceSelectorListEdit;
};
