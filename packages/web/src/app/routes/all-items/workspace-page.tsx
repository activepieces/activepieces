import {
  FlowStatus,
  FolderDto,
  ProjectWithLimits,
  UncategorizedFolderId,
} from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  Bot,
  ClipboardList,
  Folder,
  LayoutGrid,
  List,
  LucideIcon,
  Mail,
  Plus,
  Table2,
  ToggleLeft,
  Upload,
  User,
  Users,
  Workflow,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAgentsNavVisible } from '@/features/agents';
import { AgentCard } from '@/features/agents/agent-card';
import { agentsMutations } from '@/features/agents/hooks/agents-hooks';
import { blankAgentUtils } from '@/features/agents/lib/blank-agent';
import { AutomationsPagination } from '@/features/automations/components/automations-pagination';
import { AutomationsSelectionBar } from '@/features/automations/components/automations-selection-bar';
import { CreateFolderDialog } from '@/features/automations/components/create-folder-dialog';
import { MoveToFolderDialog } from '@/features/automations/components/move-to-folder-dialog';
import { MultiSelectFilter } from '@/features/automations/components/multi-select-filter';
import { RenameDialog } from '@/features/automations/components/rename-dialog';
import { useOwnerOptions } from '@/features/automations/hooks/use-owner-options';
import { flowHooks } from '@/features/flows';
import { ImportFlowDialog } from '@/features/flows/components/import-flow-dialog';
import { ImportTableDialog } from '@/features/tables';
import { tablesApi } from '@/features/tables/api/tables-api';
import { authenticationSession } from '@/lib/authentication-session';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

import { AutomationCard } from './all-automations-page';
import { SegmentedTabs, projectLook } from './all-items-cards';
import {
  AllItemsLayout,
  AllItemsStatus,
  noMatchesText,
} from './all-items-layout';
import { AllItemsIdea, AllItemsPrompt } from './all-items-prompt';
import {
  ALL_PROJECTS,
  AllItemsSort,
  SearchPill,
  SortMenu,
  allItemsSort,
} from './all-items-toolbar';
import { TableCard } from './all-tables-page';
import { ITEMS_KEY, workspaceItemsHooks } from './use-workspace-items';
import { useWorkspaceActions } from './workspace-actions';
import { WorkspaceEntry, workspaceEntries } from './workspace-entries';
import { useWorkspacePins } from './workspace-pins';
import { WorkspaceProjects } from './workspace-projects';
import { WorkspaceTable } from './workspace-table';

export function WorkspacePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const showAgents = useAgentsNavVisible();
  const flows = workspaceItemsHooks.useAllFlows();
  const tables = workspaceItemsHooks.useAllTables();
  const agents = workspaceItemsHooks.useAllAgents(showAgents);
  const foldersByProject = workspaceItemsHooks.useFoldersByProject();
  const ownerOptions = useOwnerOptions();
  const pins = useWorkspacePins(flows.projects.map((project) => project.id));
  const [search, setSearch] = useState('');
  const [projectId, setProjectId] = useState(ALL_PROJECTS);
  const [kind, setKind] = useState<KindTab>('all');
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [ownerFilter, setOwnerFilter] = useState<string[]>([]);
  const [folderFilter, setFolderFilter] = useState<string[]>([]);
  const [sort, setSort] = useState<AllItemsSort>('updated');
  const [view, setView] = useState<'list' | 'grid'>('list');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [renaming, setRenaming] = useState<RenameState | null>(null);
  const [moving, setMoving] = useState<MoveState | null>(null);
  const [folderOpen, setFolderOpen] = useState(false);
  const [importFlowOpen, setImportFlowOpen] = useState(false);
  const [importTableOpen, setImportTableOpen] = useState(false);
  const clearSelection = () => setSelected(new Set());
  const actions = useWorkspaceActions({ onDone: clearSelection });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ITEMS_KEY });
  const resetting =
    <V,>(set: (value: V) => void) =>
    (value: V) => {
      set(value);
      setPage(0);
      clearSelection();
    };

  const { mutate: createFlow, isPending: creatingFlow } =
    flowHooks.useStartFromScratch(UncategorizedFolderId);
  const createAgent = agentsMutations.useCreateAgent({
    onSuccess: (agent) =>
      navigate(`/projects/${agent.projectId}/agents/${agent.id}`),
    onError: () => undefined,
  });
  const createTable = useMutation({
    mutationFn: async () => {
      const currentProjectId = authenticationSession.getProjectId();
      if (!currentProjectId) throw new Error('No current project');
      const table = await tablesApi.create({
        projectId: currentProjectId,
        name: t('New table'),
      });
      return { currentProjectId, table };
    },
    onSuccess: ({ currentProjectId, table }) =>
      navigate(`/projects/${currentProjectId}/tables/${table.id}`),
  });
  const createBlankAgent = () => {
    const currentProjectId = authenticationSession.getProjectId();
    if (!currentProjectId || createAgent.isPending) return;
    createAgent.mutate(
      blankAgentUtils.request({ projectId: currentProjectId }),
    );
  };

  const all: WorkspaceEntry[] = [
    ...flows.items.map((item): WorkspaceEntry => ({ kind: 'flow', item })),
    ...tables.items.map((item): WorkspaceEntry => ({ kind: 'table', item })),
    ...(showAgents ? agents.items : []).map(
      (item): WorkspaceEntry => ({ kind: 'agent', item }),
    ),
  ];
  const counts = all.reduce<Record<string, number>>((acc, entry) => {
    const id = workspaceEntries.project(entry).id;
    return { ...acc, [id]: (acc[id] ?? 0) + 1 };
  }, {});
  const matching = all.filter((entry) =>
    matches({
      entry,
      search,
      projectId,
      statusFilter,
      ownerFilter,
      folderFilter,
    }),
  );
  const byKind = {
    all: matching,
    flow: matching.filter((entry) => entry.kind === 'flow'),
    table: matching.filter((entry) => entry.kind === 'table'),
    agent: matching.filter((entry) => entry.kind === 'agent'),
  };
  const sorted = favoritesFirst({
    items: allItemsSort.sortItems({
      items: byKind[kind],
      sort,
      of: workspaceEntries.facts,
    }),
    rank: pins.rank,
  });
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const shown =
    view === 'list'
      ? sorted.slice(currentPage * pageSize, (currentPage + 1) * pageSize)
      : sorted;
  const selectedEntries = shown.filter((entry) =>
    selected.has(workspaceEntries.key(entry)),
  );
  const selectedMap = workspaceEntries.toSelectedMap(selectedEntries);
  const isLoading = flows.isLoading || tables.isLoading || agents.isLoading;
  const isError = flows.isError || tables.isError || agents.isError;
  const filtersActive =
    statusFilter.length > 0 ||
    ownerFilter.length > 0 ||
    folderFilter.length > 0;
  const folders = folderOptions({
    projects: flows.projects,
    foldersByProject,
    projectId,
  });

  const open = (entry: WorkspaceEntry) => {
    const base = `/projects/${workspaceEntries.project(entry).id}`;
    navigate(
      entry.kind === 'flow'
        ? `${base}/flows/${entry.item.flow.id}`
        : entry.kind === 'table'
        ? `${base}/tables/${entry.item.table.id}`
        : `${base}/agents/${entry.item.agent.id}`,
    );
  };
  const toggle = (key: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const toggleAll = () =>
    setSelected(
      selectedEntries.length === shown.length
        ? new Set()
        : new Set(shown.map((entry) => workspaceEntries.key(entry))),
    );
  const moveProject = moving
    ? workspaceEntries.sharedProjectId(moving.entries)
    : null;

  return (
    <AllItemsLayout
      hero={
        <>
          <AllItemsPrompt
            heading={t('What do you want to build?')}
            description={t(
              'Describe an automation or a table and chat builds it for you.',
            )}
            placeholder={t('Every Monday, email me a summary of new leads')}
            ideas={workspaceIdeas()}
          />
          <WorkspaceProjects
            projects={flows.projects}
            counts={counts}
            total={all.length}
            selected={projectId}
            onSelect={(next) => {
              setFolderFilter([]);
              resetting(setProjectId)(next);
            }}
          />
        </>
      }
      listTitle={selectedTitle({ projects: flows.projects, projectId })}
      count={sorted.length}
      controls={
        <>
          <SearchPill
            value={search}
            onChange={resetting(setSearch)}
            placeholder={t('Search workspace')}
          />
          <SortMenu value={sort} onChange={resetting(setSort)} />
          <ViewToggle view={view} onChange={resetting(setView)} />
        </>
      }
      filters={
        <>
          <SegmentedTabs
            value={kind}
            onChange={resetting(setKind)}
            options={kindTabs({ counts: byKind, showAgents })}
          />
          <MultiSelectFilter
            label={t('Status')}
            icon={<ToggleLeft className="size-4" />}
            options={Object.values(FlowStatus).map((status) => ({
              value: status,
              label: formatUtils.convertEnumToHumanReadable(status),
            }))}
            selectedValues={statusFilter}
            onChange={resetting(setStatusFilter)}
          />
          <MultiSelectFilter
            label={t('Owner')}
            icon={<User className="size-4" />}
            options={ownerOptions}
            selectedValues={ownerFilter}
            onChange={resetting(setOwnerFilter)}
            searchable
          />
          {folders.length > 0 && (
            <MultiSelectFilter
              label={t('Folder')}
              icon={<Folder className="size-4" />}
              options={folders}
              selectedValues={folderFilter}
              onChange={resetting(setFolderFilter)}
              searchable
            />
          )}
          {filtersActive && (
            <Button
              variant="link"
              size="sm"
              className="px-1 text-gray-11"
              onClick={() => {
                setStatusFilter([]);
                setOwnerFilter([]);
                setFolderFilter([]);
                setPage(0);
                clearSelection();
              }}
            >
              {t('Clear all')}
            </Button>
          )}
        </>
      }
      action={
        <NewMenu
          busy={creatingFlow || createTable.isPending || createAgent.isPending}
          showAgents={showAgents}
          onFlow={() => createFlow()}
          onTable={() => createTable.mutate()}
          onAgent={createBlankAgent}
          onFolder={() => setFolderOpen(true)}
          onImportFlow={() => setImportFlowOpen(true)}
          onImportTable={() => setImportTableOpen(true)}
        />
      }
    >
      {isLoading || isError || shown.length === 0 ? (
        <AllItemsStatus
          isLoading={isLoading}
          isError={isError}
          isEmpty={shown.length === 0}
          entity={t('your workspace')}
          emptyTitle={
            all.length === 0 ? t('Nothing here yet') : t('Nothing matches')
          }
          emptyDescription={
            all.length === 0
              ? t('Describe what you need above and chat builds it.')
              : noMatchesText()
          }
          onRetry={refresh}
        />
      ) : view === 'grid' ? (
        <WorkspaceGrid entries={shown} onOpen={open} />
      ) : (
        <div className="flex flex-col gap-4">
          <WorkspaceTable
            entries={shown}
            foldersByProject={foldersByProject}
            selected={selected}
            onToggle={toggle}
            onToggleAll={toggleAll}
            onOpen={open}
            onRename={(entry) =>
              setRenaming({
                entry,
                name: workspaceEntries.facts(entry).name,
              })
            }
            onMove={(entry) => setMoving({ entries: [entry], folderId: '' })}
            actions={actions}
            pins={pins}
          />
          <AutomationsPagination
            currentPage={currentPage}
            totalPages={totalPages}
            pageSize={pageSize}
            onPageSizeChange={resetting(setPageSize)}
            onPrevPage={() => {
              setPage(Math.max(0, currentPage - 1));
              clearSelection();
            }}
            onNextPage={() => {
              setPage(Math.min(totalPages - 1, currentPage + 1));
              clearSelection();
            }}
          />
        </div>
      )}
      <AutomationsSelectionBar
        selectedCount={selectedEntries.length}
        isDeleting={actions.remove.isPending}
        isMoving={actions.move.isPending}
        isExporting={actions.isExporting}
        hasMovableItems={
          selectedEntries.length > 0 &&
          workspaceEntries.sharedProjectId(selectedEntries) !== null
        }
        hasExportableItems={[...selectedMap.values()].some(
          (type) => type === 'flow' || type === 'table',
        )}
        onMoveClick={() =>
          setMoving({ entries: selectedEntries, folderId: '' })
        }
        onDeleteClick={() => actions.remove.mutateAsync(selectedEntries)}
        onExportClick={() => actions.exportEntries(selectedEntries)}
        onClearSelection={clearSelection}
      />
      <MoveToFolderDialog
        open={moving !== null}
        onOpenChange={(next) => !next && setMoving(null)}
        folders={moveProject ? foldersByProject[moveProject] : []}
        selectedFolderId={moving?.folderId ?? ''}
        onFolderChange={(folderId) =>
          setMoving((current) => current && { ...current, folderId })
        }
        onConfirm={() => {
          if (!moving) return;
          actions.move.mutate({
            entries: moving.entries,
            folderId: moving.folderId,
          });
          setMoving(null);
        }}
        isMoving={actions.move.isPending}
      />
      <RenameDialog
        open={renaming !== null}
        onOpenChange={(next) => !next && setRenaming(null)}
        value={renaming?.name ?? ''}
        onChange={(name) =>
          setRenaming((current) => current && { ...current, name })
        }
        onConfirm={() => {
          if (!renaming || renaming.name.trim().length === 0) return;
          actions.rename.mutate({
            entry: renaming.entry,
            name: renaming.name.trim(),
          });
          setRenaming(null);
        }}
        isRenaming={actions.rename.isPending}
      />
      <CreateFolderDialog
        open={folderOpen}
        onOpenChange={setFolderOpen}
        refetchFolders={refresh}
        updateSearchParams={(folderId) =>
          navigate(
            `/projects/${authenticationSession.getProjectId()}/automations${
              folderId ? `?folderId=${folderId}` : ''
            }`,
          )
        }
      />
      <ImportFlowDialog
        insideBuilder={false}
        folderId={UncategorizedFolderId}
        onRefresh={refresh}
      >
        <button
          type="button"
          className="hidden"
          aria-hidden
          tabIndex={-1}
          ref={(el) => {
            if (el && importFlowOpen) {
              el.click();
              setImportFlowOpen(false);
            }
          }}
        />
      </ImportFlowDialog>
      <ImportTableDialog
        open={importTableOpen}
        setIsOpen={setImportTableOpen}
        showTrigger={false}
        onImportSuccess={refresh}
      />
    </AllItemsLayout>
  );
}

function NewMenu({
  busy,
  showAgents,
  onFlow,
  onTable,
  onAgent,
  onFolder,
  onImportFlow,
  onImportTable,
}: {
  busy: boolean;
  showAgents: boolean;
  onFlow: () => void;
  onTable: () => void;
  onAgent: () => void;
  onFolder: () => void;
  onImportFlow: () => void;
  onImportTable: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="px-3.5 text-gray-11"
          disabled={busy}
        >
          <Plus size={15} />
          {t('New')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onFlow}>
          <Workflow className="size-4" />
          {t('Automation')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onTable}>
          <Table2 className="size-4" />
          {t('Table')}
        </DropdownMenuItem>
        {showAgents && (
          <DropdownMenuItem onSelect={onAgent}>
            <Bot className="size-4" />
            {t('Agent')}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={onFolder}>
          <Folder className="size-4" />
          {t('Folder')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onImportFlow}>
          <Upload className="size-4" />
          {t('Import automation')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onImportTable}>
          <Upload className="size-4" />
          {t('Import table')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function WorkspaceGrid({
  entries,
  onOpen,
}: {
  entries: WorkspaceEntry[];
  onOpen: (entry: WorkspaceEntry) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
      {entries.map((entry) => {
        const key = workspaceEntries.key(entry);
        if (entry.kind === 'flow') {
          return (
            <AutomationCard
              key={key}
              item={entry.item}
              onOpen={() => onOpen(entry)}
            />
          );
        }
        if (entry.kind === 'table') {
          return (
            <TableCard
              key={key}
              item={entry.item}
              onOpen={() => onOpen(entry)}
            />
          );
        }
        return (
          <AgentCard
            key={key}
            agent={entry.item.agent}
            projectDotColor={projectLook.color(entry.item.project)}
            onClick={() => onOpen(entry)}
          />
        );
      })}
    </div>
  );
}

function matches({
  entry,
  search,
  projectId,
  statusFilter,
  ownerFilter,
  folderFilter,
}: {
  entry: WorkspaceEntry;
  search: string;
  projectId: string;
  statusFilter: string[];
  ownerFilter: string[];
  folderFilter: string[];
}): boolean {
  const facts = workspaceEntries.facts(entry);
  if (!facts.name.toLowerCase().includes(search.trim().toLowerCase())) {
    return false;
  }
  if (
    projectId !== ALL_PROJECTS &&
    workspaceEntries.project(entry).id !== projectId
  ) {
    return false;
  }
  if (
    statusFilter.length > 0 &&
    (entry.kind !== 'flow' || !statusFilter.includes(entry.item.flow.status))
  ) {
    return false;
  }
  if (
    ownerFilter.length > 0 &&
    (!facts.ownerId || !ownerFilter.includes(facts.ownerId))
  ) {
    return false;
  }
  if (
    folderFilter.length > 0 &&
    (!facts.folderId || !folderFilter.includes(facts.folderId))
  ) {
    return false;
  }
  return true;
}

function favoritesFirst({
  items,
  rank,
}: {
  items: WorkspaceEntry[];
  rank: (entry: WorkspaceEntry) => number;
}): WorkspaceEntry[] {
  const pinned = items
    .filter((entry) => Number.isFinite(rank(entry)))
    .sort((a, b) => rank(a) - rank(b));
  return [...pinned, ...items.filter((entry) => !Number.isFinite(rank(entry)))];
}

function folderOptions({
  projects,
  foldersByProject,
  projectId,
}: {
  projects: ProjectWithLimits[];
  foldersByProject: Record<string, FolderDto[]>;
  projectId: string;
}): { value: string; label: string }[] {
  return projects
    .filter((project) => projectId === ALL_PROJECTS || project.id === projectId)
    .flatMap((project) =>
      (foldersByProject[project.id] ?? []).map((folder) => ({
        value: folder.id,
        label:
          projectId === ALL_PROJECTS
            ? t('{project} / {folder}', {
                project: projectLook.name(project),
                folder: folder.displayName,
              })
            : folder.displayName,
      })),
    );
}

function kindTabs({
  counts,
  showAgents,
}: {
  counts: Record<KindTab, WorkspaceEntry[]>;
  showAgents: boolean;
}): { value: KindTab; label: string; count: number }[] {
  const tabs: { value: KindTab; label: string; count: number }[] = [
    { value: 'all', label: t('All'), count: counts.all.length },
    { value: 'flow', label: t('Automations'), count: counts.flow.length },
    { value: 'table', label: t('Tables'), count: counts.table.length },
  ];
  return showAgents
    ? [
        ...tabs,
        { value: 'agent', label: t('Agents'), count: counts.agent.length },
      ]
    : tabs;
}

function selectedTitle({
  projects,
  projectId,
}: {
  projects: ProjectWithLimits[];
  projectId: string;
}): string {
  const project = projects.find((candidate) => candidate.id === projectId);
  return project ? projectLook.name(project) : t('Everything');
}

function ViewToggle({
  view,
  onChange,
}: {
  view: 'list' | 'grid';
  onChange: (view: 'list' | 'grid') => void;
}) {
  return (
    <div className="flex h-8 items-center gap-[2px] rounded-full border border-gray-6 p-[3px]">
      {VIEWS.map(({ value, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-label={value === 'list' ? t('List view') : t('Grid view')}
          aria-pressed={view === value}
          onClick={() => onChange(value)}
          className={cn(
            'flex h-6 w-8 shrink-0 items-center justify-center rounded-full',
            view === value ? 'bg-gray-3' : 'text-gray-11',
          )}
        >
          <Icon size={15} />
        </button>
      ))}
    </div>
  );
}

function workspaceIdeas(): AllItemsIdea[] {
  return [
    {
      label: t('Email new leads to sales'),
      prompt: t(
        'When a new lead fills out our website form, email it to the sales team',
      ),
      icon: Mail,
    },
    {
      label: t('Track leads'),
      prompt: t(
        'A table to track leads with name, company, source, and status',
      ),
      icon: Users,
    },
    {
      label: t('Save form replies to a table'),
      prompt: t('Save every new form reply as a row in a table'),
      icon: ClipboardList,
    },
  ];
}

const DEFAULT_PAGE_SIZE = 20;
const VIEWS: { value: 'list' | 'grid'; icon: LucideIcon }[] = [
  { value: 'list', icon: List },
  { value: 'grid', icon: LayoutGrid },
];

type KindTab = 'all' | 'flow' | 'table' | 'agent';

type RenameState = { entry: WorkspaceEntry; name: string };

type MoveState = { entries: WorkspaceEntry[]; folderId: string };
