import { FolderDto, flowStructureUtil } from '@activepieces/shared';
import { t } from 'i18next';
import {
  Bot,
  Copy,
  CornerUpLeft,
  Download,
  MoreHorizontal,
  Pencil,
  Share2,
  Star,
  Table2,
  Trash2,
  Workflow,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { ApAvatar } from '@/components/custom/ap-avatar';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { LogoPlate } from '@/components/custom/logo-plate';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { AgentToolStack } from '@/features/agents/agent-tool-stack';
import { DeleteAgentDialog } from '@/features/agents/delete-agent-dialog';
import { FlowStatusToggle } from '@/features/flows/components/flow-status-toggle';
import { ShareTemplateDialog } from '@/features/flows/components/share-template-dialog';
import { PieceIconList, piecesHooks } from '@/features/pieces';
import { api } from '@/lib/api';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

import { flowStepUtils } from './all-automations-page';
import { projectLook } from './all-items-cards';
import { useWorkspaceActions } from './workspace-actions';
import { WorkspaceEntry, workspaceEntries } from './workspace-entries';
import { useWorkspacePins } from './workspace-pins';

export function WorkspaceTable({
  entries,
  foldersByProject,
  selected,
  onToggle,
  onToggleAll,
  onOpen,
  onRename,
  onMove,
  actions,
  pins,
}: {
  entries: WorkspaceEntry[];
  foldersByProject: Record<string, FolderDto[]>;
  selected: Set<string>;
  onToggle: (key: string) => void;
  onToggleAll: () => void;
  onOpen: (entry: WorkspaceEntry) => void;
  onRename: (entry: WorkspaceEntry) => void;
  onMove: (entry: WorkspaceEntry) => void;
  actions: ReturnType<typeof useWorkspaceActions>;
  pins: ReturnType<typeof useWorkspacePins>;
}) {
  const picked = entries.filter((entry) =>
    selected.has(workspaceEntries.key(entry)),
  ).length;
  const allState =
    picked === 0 ? false : picked === entries.length ? true : 'indeterminate';
  return (
    <div className="overflow-hidden rounded-xl border border-gray-6">
      <div
        className={cn(
          ROW,
          'h-10 border-b border-gray-6 bg-gray-2 text-xs font-medium text-gray-11',
        )}
      >
        <span className="flex">
          <Checkbox
            checked={allState}
            onCheckedChange={onToggleAll}
            aria-label={t('Select all')}
          />
        </span>
        <span />
        <span>{t('Name')}</span>
        <span>{t('Details')}</span>
        <span>{t('Owner')}</span>
        <span>{t('Status')}</span>
        <span className="text-right">{t('Updated')}</span>
        <span />
      </div>
      {entries.map((entry) => (
        <WorkspaceRow
          key={workspaceEntries.key(entry)}
          entry={entry}
          folder={workspaceEntries.folderName({ entry, foldersByProject })}
          isSelected={selected.has(workspaceEntries.key(entry))}
          onToggle={() => onToggle(workspaceEntries.key(entry))}
          onOpen={() => onOpen(entry)}
          onRename={() => onRename(entry)}
          onMove={() => onMove(entry)}
          isPinned={pins.isPinned(entry)}
          onTogglePin={() => pins.toggle(entry)}
          actions={actions}
        />
      ))}
    </div>
  );
}

function WorkspaceRow({
  entry,
  folder,
  isSelected,
  onToggle,
  onOpen,
  onRename,
  onMove,
  isPinned,
  onTogglePin,
  actions,
}: {
  entry: WorkspaceEntry;
  folder: string | null;
  isSelected: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onRename: () => void;
  onMove: () => void;
  isPinned: boolean;
  onTogglePin: () => void;
  actions: ReturnType<typeof useWorkspaceActions>;
}) {
  const facts = workspaceEntries.facts(entry);
  const project = workspaceEntries.project(entry);
  return (
    <div
      onClick={onOpen}
      className={cn(
        ROW,
        'group h-14 cursor-pointer border-b border-gray-5 transition-colors duration-150 last:border-b-0 hover:bg-gray-2',
        isSelected && 'bg-gray-2',
      )}
    >
      <span className="flex" onClick={(event) => event.stopPropagation()}>
        <Checkbox
          checked={isSelected}
          onCheckedChange={onToggle}
          aria-label={t('Select {name}', { name: facts.name })}
        />
      </span>
      <span className="flex" onClick={(event) => event.stopPropagation()}>
        <button
          type="button"
          onClick={onTogglePin}
          aria-pressed={isPinned}
          aria-label={
            isPinned ? t('Remove from favorites') : t('Add to favorites')
          }
          className={cn(
            'rounded-md p-0.5 transition-colors duration-150 hover:bg-gray-3 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-gray-8/50',
            !isPinned &&
              'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
          )}
        >
          <Star
            className={cn(
              'size-4',
              isPinned
                ? 'fill-swatch-6-mark text-swatch-6-mark'
                : 'text-gray-11',
            )}
          />
        </button>
      </span>
      <span className="flex min-w-0 items-center gap-3">
        <ItemIcon entry={entry} />
        <span className="flex min-w-0 flex-col">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onOpen();
            }}
            className="truncate text-left text-sm font-medium text-gray-12 focus-visible:underline focus-visible:outline-none"
          >
            {facts.name}
          </button>
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-gray-11">
            <span
              className="size-[7px] shrink-0 rounded-xs"
              style={{ backgroundColor: projectLook.color(project) }}
            />
            <span className="truncate">
              {folder
                ? t('{project} / {folder}', {
                    project: projectLook.name(project),
                    folder,
                  })
                : projectLook.name(project)}
            </span>
          </span>
        </span>
      </span>
      <span className="flex min-w-0 items-center">
        <EntryDetails entry={entry} />
      </span>
      <span className="flex min-w-0 items-center overflow-hidden">
        {facts.ownerId ? (
          <ApAvatar id={facts.ownerId} includeAvatar includeName size="small" />
        ) : (
          <span className="text-xs text-gray-10">—</span>
        )}
      </span>
      <span
        className="flex items-center"
        onClick={(event) => event.stopPropagation()}
      >
        <EntryStatus entry={entry} />
      </span>
      <span className="text-right text-xs text-gray-11">
        {formatUtils.formatDateToAgo(new Date(facts.updated))}
      </span>
      <span
        className="flex justify-end"
        onClick={(event) => event.stopPropagation()}
      >
        <RowMenu
          entry={entry}
          onRename={onRename}
          onMove={onMove}
          actions={actions}
        />
      </span>
    </div>
  );
}

function RowMenu({
  entry,
  onRename,
  onMove,
  actions,
}: {
  entry: WorkspaceEntry;
  onRename: () => void;
  onMove: () => void;
  actions: ReturnType<typeof useWorkspaceActions>;
}) {
  const [agentDeleteOpen, setAgentDeleteOpen] = useState(false);
  const name = workspaceEntries.facts(entry).name;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('Actions')}
            className="opacity-60 group-hover:opacity-100 data-[state=open]:opacity-100"
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onRename}>
            <Pencil className="size-4" />
            {t('Rename')}
          </DropdownMenuItem>
          {entry.kind === 'flow' && (
            <DropdownMenuItem
              onSelect={() => actions.duplicate.mutate(entry.item.flow)}
              disabled={actions.duplicate.isPending}
            >
              <Copy className="size-4" />
              {t('Duplicate')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={onMove}>
            <CornerUpLeft className="size-4" />
            {t('Move To')}
          </DropdownMenuItem>
          {entry.kind !== 'agent' && (
            <DropdownMenuItem onSelect={() => actions.exportEntries([entry])}>
              <Download className="size-4" />
              {t('Export')}
            </DropdownMenuItem>
          )}
          {entry.kind === 'flow' && (
            <ShareTemplateDialog
              flowId={entry.item.flow.id}
              flowVersionId={entry.item.flow.version.id}
            >
              <DropdownMenuItem onSelect={(event) => event.preventDefault()}>
                <Share2 className="size-4" />
                {t('Share')}
              </DropdownMenuItem>
            </ShareTemplateDialog>
          )}
          <DropdownMenuSeparator />
          {entry.kind === 'agent' ? (
            <DropdownMenuItem
              onSelect={() => setAgentDeleteOpen(true)}
              className="text-danger-11 focus:text-danger-11"
            >
              <Trash2 className="size-4" />
              {t('Delete')}
            </DropdownMenuItem>
          ) : (
            <ConfirmationDeleteDialog
              title={t('Delete {name}', { name })}
              message={t('Deleting "{name}" cannot be undone.', { name })}
              mutationFn={async () => {
                await actions.remove.mutateAsync([entry]);
              }}
              onError={(error) =>
                toast.error(
                  api.extractServerErrorMessage(
                    error,
                    t('Failed to delete item'),
                  ),
                )
              }
              entityName={entry.kind}
              buttonText={t('Delete')}
            >
              <DropdownMenuItem
                onSelect={(event) => event.preventDefault()}
                className="text-danger-11 focus:text-danger-11"
              >
                <Trash2 className="size-4" />
                {t('Delete')}
              </DropdownMenuItem>
            </ConfirmationDeleteDialog>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {entry.kind === 'agent' && (
        <DeleteAgentDialog
          agent={entry.item.agent}
          open={agentDeleteOpen}
          onOpenChange={setAgentDeleteOpen}
        />
      )}
    </>
  );
}

function EntryDetails({ entry }: { entry: WorkspaceEntry }) {
  if (entry.kind === 'flow') {
    return (
      <PieceIconList
        trigger={entry.item.flow.version.trigger}
        maxNumberOfIconsToShow={3}
        size="xs"
      />
    );
  }
  if (entry.kind === 'agent') {
    return (
      <AgentToolStack
        toolCount={entry.item.agent.toolCount}
        toolPieceNames={entry.item.agent.toolPieceNames}
        toolTypes={entry.item.agent.toolTypes}
      />
    );
  }
  return <span className="text-xs text-gray-11">{t('Table')}</span>;
}

function EntryStatus({ entry }: { entry: WorkspaceEntry }) {
  if (entry.kind === 'flow') {
    return <FlowStatusToggle flow={entry.item.flow} />;
  }
  if (entry.kind === 'agent') {
    return entry.item.agent.isPublished ? (
      <Badge variant="success">{t('Live')}</Badge>
    ) : (
      <Badge variant="outline">{t('Draft')}</Badge>
    );
  }
  return <span className="text-xs text-gray-10">—</span>;
}

export function ItemIcon({ entry }: { entry: WorkspaceEntry }) {
  const { pieces } = piecesHooks.usePieces({});
  if (entry.kind === 'table' || entry.kind === 'agent') {
    const Icon = entry.kind === 'table' ? Table2 : Bot;
    return (
      <span
        className="flex size-8 shrink-0 items-center justify-center rounded-lg"
        style={{
          backgroundColor: projectLook.color(entry.item.project),
          color: projectLook.onColor(entry.item.project),
        }}
      >
        <Icon className="size-4" />
      </span>
    );
  }
  const trigger = flowStructureUtil.getAllSteps(
    entry.item.flow.version.trigger,
  )[0];
  const logo = flowStepUtils.isPieceStep(trigger)
    ? pieces?.find((piece) => piece.name === trigger.settings.pieceName)
        ?.logoUrl
    : undefined;
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-gray-6 bg-gray-1">
      {logo ? (
        <LogoPlate
          src={logo}
          alt=""
          className="size-6 rounded-md"
          innerClassName="p-0.5"
        />
      ) : (
        <Workflow className="size-4 text-gray-11" />
      )}
    </span>
  );
}

const ROW =
  'grid grid-cols-[20px_22px_minmax(0,1fr)_140px_170px_150px_84px_40px] items-center gap-3 px-4';
