import { apId, PieceSelectorTabConfig } from '@activepieces/shared';
import { PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { arrayMove, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { t } from 'i18next';
import {
  EyeIcon,
  EyeOffIcon,
  GripVerticalIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react';
import { ReactNode, useState } from 'react';

import EditableText from '@/components/custom/editable-text';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Sortable } from '@/components/ui/sortable';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

import {
  PIECE_SELECTOR_TAB_ICON_OPTIONS,
  ResolvedPieceSelectorTab,
} from '../utils/piece-selector-customization';

import {
  PieceSelectorMenuItem,
  PieceSelectorNameMenu,
} from './piece-selector-name-menu';
import {
  PIECE_SELECTOR_NAME_MAX_LENGTH,
  PieceSelectorEdit,
} from './piece-selector-types';

export const PieceSelectorTabStrip = ({
  tabs,
  activeKey,
  onSelect,
  edit,
}: PieceSelectorTabStripProps) => {
  const [renamingTabId, setRenamingTabId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );

  if (!edit) {
    return (
      <div role="tablist" className="flex items-center gap-1 overflow-x-auto">
        {tabs.map((tab) => (
          <div key={tab.key} className={tabClass(tab.key === activeKey)}>
            <TabButton
              tab={tab}
              active={tab.key === activeKey}
              onClick={() => onSelect(tab.key)}
            />
          </div>
        ))}
      </div>
    );
  }

  const editableTabs = tabs.filter(
    (tab): tab is EditableTab => tab.config !== undefined,
  );
  const sortableTabs = editableTabs.map((tab) => ({ id: tab.config.id }));

  const addTab = () => {
    const id = apId();
    edit.setTabs((prev) => [
      ...prev,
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
    onSelect(id);
    setRenamingTabId(id);
  };

  return (
    <div role="tablist" className="flex items-center gap-1 overflow-x-auto">
      <Sortable
        value={sortableTabs}
        orientation="horizontal"
        sensors={sensors}
        onMove={({ activeIndex, overIndex }) => {
          const activeId = sortableTabs[activeIndex].id;
          const overId = sortableTabs[overIndex].id;
          edit.setTabs((prev) =>
            arrayMove(
              prev,
              prev.findIndex((tab) => tab.id === activeId),
              prev.findIndex((tab) => tab.id === overId),
            ),
          );
        }}
      >
        {editableTabs.map((tab) => (
          <EditableTabItem
            key={tab.key}
            tab={tab}
            active={tab.key === activeKey}
            renaming={tab.config.id === renamingTabId}
            onSelect={() => onSelect(tab.key)}
            onRenameDone={() => setRenamingTabId(null)}
            edit={edit}
          />
        ))}
      </Sortable>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="shrink-0 text-gray-11"
            aria-label={t('New tab')}
            data-testid="piece-selector-new-tab"
            onClick={addTab}
          >
            <PlusIcon />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t('New tab')}</TooltipContent>
      </Tooltip>
    </div>
  );
};

const EditableTabItem = ({
  tab,
  active,
  renaming,
  onSelect,
  onRenameDone,
  edit,
}: {
  tab: EditableTab;
  active: boolean;
  renaming: boolean;
  onSelect: () => void;
  onRenameDone: () => void;
  edit: PieceSelectorEdit;
}) => {
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({ id: tab.config.id });
  const isCustom = tab.config.kind === 'CUSTOM';
  const updateTab = (patch: Partial<PieceSelectorTabConfig>) =>
    edit.setTabs((prev) =>
      prev.map((item) =>
        item.id === tab.config.id ? { ...item, ...patch } : item,
      ),
    );
  const rename = (name: string) => {
    const title = name.trim().slice(0, PIECE_SELECTOR_NAME_MAX_LENGTH);
    if (title === '' && isCustom) {
      return;
    }
    updateTab({ title: title === '' ? undefined : title });
  };

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(tabClass(active || renaming), active && 'pr-1')}
    >
      {renaming ? (
        <div
          data-testid="piece-selector-tab-rename"
          className="flex h-full items-center gap-1.5 pr-1 pl-2.5 [&_svg]:size-4 [&_svg]:shrink-0"
        >
          {tab.icon}
          <EditableText
            value={tab.name}
            readonly={false}
            isEditing
            setIsEditing={(editing) => {
              if (!editing) {
                onRenameDone();
              }
            }}
            onValueChange={rename}
            ariaLabel={t('Tab name')}
            className="flex h-6 max-w-40 min-w-16 items-center overflow-hidden rounded-md border px-1.5 text-sm whitespace-nowrap text-gray-12"
          />
        </div>
      ) : (
        <TabButton
          tab={tab}
          active={active}
          onClick={onSelect}
          dragProps={{ ...attributes, ...listeners }}
        />
      )}
      {active && !renaming && (
        <PieceSelectorNameMenu
          name={tab.name}
          label={t('Tab options')}
          nameLabel={t('Tab name')}
          onRename={rename}
          leading={
            <TabIconPicker
              value={tab.config.icon}
              iconNode={tab.icon}
              onChange={(icon) => updateTab({ icon })}
            />
          }
        >
          {(close) => (
            <>
              <PieceSelectorMenuItem
                onClick={() => {
                  updateTab({ hidden: !tab.hidden });
                  close();
                }}
              >
                {tab.hidden ? <EyeIcon /> : <EyeOffIcon />}
                {tab.hidden ? t('Show to builders') : t('Hide from builders')}
              </PieceSelectorMenuItem>
              {isCustom && (
                <PieceSelectorMenuItem
                  danger
                  onClick={() =>
                    edit.setTabs((prev) =>
                      prev.filter((item) => item.id !== tab.config.id),
                    )
                  }
                >
                  <Trash2Icon />
                  {t('Delete tab')}
                </PieceSelectorMenuItem>
              )}
            </>
          )}
        </PieceSelectorNameMenu>
      )}
    </div>
  );
};

const TabButton = ({
  tab,
  active,
  onClick,
  dragProps,
}: {
  tab: ResolvedPieceSelectorTab;
  active: boolean;
  onClick: () => void;
  dragProps?: object;
}) => (
  <button
    type="button"
    {...dragProps}
    role="tab"
    aria-selected={active}
    data-testid="piece-selector-tab"
    onClick={onClick}
    className={cn(
      'group flex h-full items-center gap-1.5 rounded-lg px-2.5 text-sm text-gray-11 focus-visible:ring-2 focus-visible:ring-gray-8/50 focus-visible:outline-none [&_svg]:size-4 [&_svg]:shrink-0',
      active && 'font-medium text-gray-12',
      tab.hidden && 'text-gray-11',
    )}
  >
    {dragProps ? (
      <>
        <span className="contents group-hover:hidden">{tab.icon}</span>
        <GripVerticalIcon
          aria-hidden="true"
          className="hidden text-gray-9 group-hover:block"
        />
      </>
    ) : (
      tab.icon
    )}
    <span className="max-w-40 truncate">{tab.name}</span>
    {tab.hidden && (
      <EyeOffIcon role="img" aria-label={t('Hidden from builders')} />
    )}
  </button>
);

const TabIconPicker = ({
  value,
  iconNode,
  onChange,
}: {
  value: string | undefined;
  iconNode: ReactNode;
  onChange: (icon: string) => void;
}) => (
  <Popover>
    <PopoverTrigger asChild>
      <Button
        variant="outline"
        size="icon"
        aria-label={t('Change icon')}
        className="shrink-0 [&_svg]:size-4"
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
            className={cn(value === key && 'bg-gray-3 font-medium')}
            onClick={() => onChange(key)}
          >
            <Icon className="size-4" />
          </Button>
        ))}
      </div>
    </PopoverContent>
  </Popover>
);

function tabClass(active: boolean): string {
  return cn(
    'flex h-8 shrink-0 items-center rounded-lg transition-colors duration-(--dur-micro) ease-(--ease-ap-out) hover:bg-gray-4',
    active && 'bg-gray-3 hover:bg-gray-3',
  );
}

type EditableTab = ResolvedPieceSelectorTab & {
  config: PieceSelectorTabConfig;
};

type PieceSelectorTabStripProps = {
  tabs: ResolvedPieceSelectorTab[];
  activeKey: string | null;
  onSelect: (key: string) => void;
  edit?: PieceSelectorEdit;
};
