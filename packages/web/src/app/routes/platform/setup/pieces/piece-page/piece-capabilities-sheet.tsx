import {
  ActionBase,
  PieceMetadataModel,
  TriggerBase,
} from '@activepieces/pieces-framework';
import { t } from 'i18next';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';

import { adminLayout } from '@/app/components/admin';
import { SearchInput } from '@/components/custom/search-input';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Badge } from '@/components/ui/badge';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { PieceIcon } from '@/features/pieces';
import { ACTION_CLASSIFICATION_BADGES } from '@/features/pieces/utils/action-classification';
import { cn } from '@/lib/utils';

export const PieceCapabilitiesSheet = ({
  piece,
  open,
  onOpenChange,
}: {
  piece: PieceMetadataModel;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className={cn(adminLayout.sheet.md, 'flex flex-col p-0')}>
        <SheetHeader className="px-6 py-4 border-b shrink-0 flex-row items-center gap-3 space-y-0">
          <PieceIcon
            size="lg"
            border={true}
            displayName={piece.displayName}
            logoUrl={piece.logoUrl}
            showTooltip={false}
          />
          <div className="flex flex-col gap-0.5 min-w-0">
            <SheetTitle className="text-base">
              {t('What {piece} can do', { piece: piece.displayName })}
            </SheetTitle>
            <SheetDescription>
              {t(
                'Every trigger and action in {piece}, with what each one does',
                {
                  piece: piece.displayName,
                },
              )}
            </SheetDescription>
          </div>
        </SheetHeader>
        <CapabilitiesBody piece={piece} />
      </SheetContent>
    </Sheet>
  );
};

PieceCapabilitiesSheet.displayName = 'PieceCapabilitiesSheet';

function CapabilitiesBody({ piece }: { piece: PieceMetadataModel }) {
  const [query, setQuery] = useState('');
  const normalizedQuery = query.trim().toLowerCase();
  const isSearching = normalizedQuery.length > 0;
  const actions = Object.values(piece.actions);

  const allGroups: CapabilityGroup[] = [
    {
      id: 'triggers',
      title: t('Triggers'),
      description: t('Events that start a flow'),
      items: Object.values(piece.triggers),
      showClassification: false,
    },
    {
      id: 'actions',
      title: t('Actions'),
      description: t('Steps that run in a flow'),
      items: actions.filter(isHumanAction),
      showClassification: true,
    },
    {
      id: 'ai-actions',
      title: t('AI actions'),
      description: t('For agents in Chat and MCP'),
      items: actions.filter(isAiAction),
      showClassification: true,
    },
  ];
  const groups = allGroups.filter(
    (group) => group.id !== 'ai-actions' || group.items.length > 0,
  );

  const visibleGroups = groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        matchesQuery({ item, query: normalizedQuery }),
      ),
    }))
    .filter((group) => !isSearching || group.items.length > 0);

  return (
    <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-6">
      <div className="shrink-0">
        <SearchInput
          placeholder={t('Search {count} triggers and actions', {
            count: groups.reduce((sum, group) => sum + group.items.length, 0),
          })}
          value={query}
          onChange={setQuery}
        />
      </div>
      {visibleGroups.length === 0 ? (
        <div className="py-10 text-center text-sm text-gray-11">
          {t('No triggers or actions match "{query}"', { query: query.trim() })}
        </div>
      ) : (
        <div className="rounded-xl border overflow-hidden">
          {visibleGroups.map((group, index) => (
            <CapabilityGroupSection
              key={group.id}
              group={group}
              forceOpen={isSearching}
              isLast={index === visibleGroups.length - 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function CapabilityGroupSection({
  group,
  forceOpen,
  isLast,
}: {
  group: CapabilityGroup;
  forceOpen: boolean;
  isLast: boolean;
}) {
  const [open, setOpen] = useState(false);
  const isOpen = forceOpen || open;

  return (
    <Collapsible open={isOpen} onOpenChange={setOpen}>
      <CollapsibleTrigger
        className={cn(
          'flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-gray-3/50',
          (!isLast || isOpen) && 'border-b',
        )}
      >
        <div className="flex flex-1 flex-col gap-0.5 min-w-0">
          <span className="text-sm font-medium">{group.title}</span>
          <span className="text-xs text-gray-11">{group.description}</span>
        </div>
        <span className="text-xs text-gray-11 shrink-0">
          {group.items.length}
        </span>
        <ChevronDown
          className={cn(
            'size-4 shrink-0 text-gray-11 transition-transform',
            isOpen && 'rotate-180',
          )}
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        {group.items.map((item, index) => (
          <CapabilityRow
            key={item.name}
            item={item}
            showClassification={group.showClassification}
            hasBorder={!isLast || index < group.items.length - 1}
          />
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

function CapabilityRow({
  item,
  showClassification,
  hasBorder,
}: {
  item: ActionBase | TriggerBase;
  showClassification: boolean;
  hasBorder: boolean;
}) {
  const classification =
    'classification' in item && item.classification
      ? item.classification
      : 'WRITE';
  return (
    <div
      className={cn(
        'flex items-start gap-3 px-5 py-3',
        hasBorder && 'border-b',
      )}
    >
      <div className="min-w-0 flex-1 flex flex-col gap-0.5">
        <TextWithTooltip tooltipMessage={item.displayName}>
          <p className="truncate text-sm">{item.displayName}</p>
        </TextWithTooltip>
        {item.description && (
          <TextWithTooltip tooltipMessage={item.description}>
            <p className="line-clamp-2 text-xs text-gray-11">
              {item.description}
            </p>
          </TextWithTooltip>
        )}
      </div>
      {showClassification && (
        <Badge
          variant={
            classification === 'DESTRUCTIVE' ? 'destructive' : 'secondary'
          }
          className="shrink-0"
        >
          {ACTION_CLASSIFICATION_BADGES[classification].label()}
        </Badge>
      )}
    </div>
  );
}

function isHumanAction(action: ActionBase): boolean {
  return (
    action.audience === undefined ||
    action.audience === 'human' ||
    action.audience === 'both'
  );
}

function isAiAction(action: ActionBase): boolean {
  return action.audience === 'ai';
}

function matchesQuery({
  item,
  query,
}: {
  item: ActionBase | TriggerBase;
  query: string;
}): boolean {
  if (query.length === 0) return true;
  return (
    item.displayName.toLowerCase().includes(query) ||
    (item.description ?? '').toLowerCase().includes(query)
  );
}

function countCapabilities(piece: PieceMetadataModel): CapabilityCounts {
  const actions = Object.values(piece.actions);
  return {
    triggers: Object.keys(piece.triggers).length,
    actions: actions.filter(isHumanAction).length,
    aiActions: actions.filter(isAiAction).length,
  };
}

function formatCounts(counts: CapabilityCounts): string {
  return [
    counts.triggers > 0
      ? t('{count, plural, one {# trigger} other {# triggers}}', {
          count: counts.triggers,
        })
      : null,
    counts.actions > 0
      ? t('{count, plural, one {# action} other {# actions}}', {
          count: counts.actions,
        })
      : null,
    counts.aiActions > 0
      ? t('{count, plural, one {# AI action} other {# AI actions}}', {
          count: counts.aiActions,
        })
      : null,
  ]
    .filter((part): part is string => part !== null)
    .join(' · ');
}

export const pieceCapabilityUtils = {
  countCapabilities,
  formatCounts,
};

type CapabilityGroup = {
  id: 'triggers' | 'actions' | 'ai-actions';
  title: string;
  description: string;
  items: (ActionBase | TriggerBase)[];
  showClassification: boolean;
};

type CapabilityCounts = {
  triggers: number;
  actions: number;
  aiActions: number;
};
