import {
  FlowActionType,
  FlowStatus,
  FlowTriggerType,
  PopulatedFlow,
  UncategorizedFolderId,
  flowStructureUtil,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  ClipboardList,
  Mail,
  MessageSquare,
  Plus,
  Sheet,
  Workflow,
} from 'lucide-react';
import { Fragment, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { LogoPlate } from '@/components/custom/logo-plate';
import { Button } from '@/components/ui/button';
import { flowHooks } from '@/features/flows';
import { piecesHooks } from '@/features/pieces';
import { formatUtils } from '@/lib/format-utils';

import {
  Chip,
  ItemCard,
  ProjectChip,
  ProjectSection,
  SegmentedTabs,
  projectLook,
} from './all-items-cards';
import {
  AllItemsLayout,
  AllItemsStatus,
  noMatchesText,
} from './all-items-layout';
import { AllItemsIdea, AllItemsPrompt } from './all-items-prompt';
import {
  ALL_PROJECTS,
  AllItemsSort,
  ProjectPicker,
  SearchPill,
  SortMenu,
  allItemsSort,
} from './all-items-toolbar';
import { FlowItem, workspaceItemsHooks } from './use-workspace-items';

export function AllAutomationsPage() {
  const navigate = useNavigate();
  const { projects, items, isLoading, isError, refetch } =
    workspaceItemsHooks.useAllFlows();
  const [search, setSearch] = useState('');
  const [projectId, setProjectId] = useState(ALL_PROJECTS);
  const [sort, setSort] = useState<AllItemsSort>('updated');
  const [tab, setTab] = useState<AutomationsTab>('all');
  const { mutate: createFlow, isPending } = flowHooks.useStartFromScratch(
    UncategorizedFolderId,
  );

  const matching = items.filter(({ flow, project }) => {
    const name = flow.version.displayName.toLowerCase();
    return (
      name.includes(search.trim().toLowerCase()) &&
      (projectId === ALL_PROJECTS || projectId === project.id)
    );
  });
  const byTab = {
    all: matching,
    on: matching.filter(({ flow }) => flow.status === FlowStatus.ENABLED),
    drafts: matching.filter(({ flow }) => !flow.publishedVersionId),
  };
  const shown = byTab[tab];
  const sections = projects
    .map((project) => ({
      project,
      items: allItemsSort.sortItems({
        items: shown.filter((item) => item.project.id === project.id),
        sort,
        of: (item) => ({
          name: item.flow.version.displayName,
          created: item.flow.created,
          updated: item.flow.updated,
        }),
      }),
    }))
    .filter((section) => section.items.length > 0);

  return (
    <AllItemsLayout
      hero={
        <AllItemsPrompt
          heading={t('What do you want to automate?')}
          description={t('Describe it and chat builds the automation for you.')}
          placeholder={t('Every Monday, email me a summary of new leads')}
          ideas={automationIdeas()}
        />
      }
      listTitle={t('Your automations')}
      action={
        <Button
          variant="outline"
          size="sm"
          className="px-3.5 text-gray-11"
          onClick={() => createFlow()}
          disabled={isPending}
        >
          <Plus size={15} />
          {t('New automation')}
        </Button>
      }
      count={items.length}
      controls={
        <>
          <SegmentedTabs
            value={tab}
            onChange={setTab}
            options={[
              { value: 'all', label: t('All'), count: byTab.all.length },
              { value: 'on', label: t('On'), count: byTab.on.length },
              {
                value: 'drafts',
                label: t('Drafts'),
                count: byTab.drafts.length,
              },
            ]}
          />
          <SearchPill
            value={search}
            onChange={setSearch}
            placeholder={t('Search automations')}
          />
          <ProjectPicker
            projects={projects}
            value={projectId}
            onChange={setProjectId}
          />
          <SortMenu value={sort} onChange={setSort} />
        </>
      }
    >
      {isLoading || isError || sections.length === 0 ? (
        <AllItemsStatus
          isLoading={isLoading}
          isError={isError}
          isEmpty={sections.length === 0}
          entity={t('automations')}
          emptyTitle={
            items.length === 0
              ? t('No automations yet')
              : t('No automations match')
          }
          emptyDescription={
            items.length === 0
              ? t('Create one, or ask chat to build it for you.')
              : noMatchesText()
          }
          onRetry={refetch}
        />
      ) : (
        sections.map((section) => (
          <ProjectSection
            key={section.project.id}
            project={section.project}
            count={section.items.length}
          >
            {section.items.map((item) => (
              <AutomationCard
                key={item.flow.id}
                item={item}
                onOpen={() =>
                  navigate(`/projects/${item.project.id}/flows/${item.flow.id}`)
                }
              />
            ))}
          </ProjectSection>
        ))
      )}
    </AllItemsLayout>
  );
}

export function AutomationCard({
  item,
  onOpen,
}: {
  item: FlowItem;
  onOpen: () => void;
}) {
  const { flow, project } = item;
  const steps = flowStructureUtil.getAllSteps(flow.version.trigger);
  const { pieces } = piecesHooks.usePieces({});
  const logoOf = (pieceName: string) =>
    pieces?.find((piece) => piece.name === pieceName)?.logoUrl;
  const triggerLogo = isPieceStep(steps[0])
    ? logoOf(steps[0].settings.pieceName)
    : undefined;
  const description = steps
    .slice(0, 2)
    .map((step) => step.displayName)
    .join(' → ');

  return (
    <ItemCard
      project={project}
      label={t('Open {name}', { name: flow.version.displayName })}
      onOpen={onOpen}
    >
      <div className="flex items-center gap-3.5">
        <span
          className="flex size-11 shrink-0 items-center justify-center rounded-xl"
          style={{
            backgroundColor: `color-mix(in oklab, ${projectLook.color(
              project,
            )} 14%, transparent)`,
          }}
        >
          {triggerLogo ? (
            <LogoPlate
              src={triggerLogo}
              alt=""
              className="size-7 rounded-lg"
              innerClassName="p-1"
            />
          ) : (
            <Workflow className="size-5 text-gray-11" />
          )}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="line-clamp-1 text-base font-semibold leading-5">
            {flow.version.displayName}
          </span>
          <span className="line-clamp-2 text-sm leading-4 text-gray-11">
            {description}
          </span>
        </div>
      </div>
      <FlowStrip steps={steps} logoOf={logoOf} />
      <div className="mt-auto flex items-center gap-2">
        <StatusChip flow={flow} />
        <ProjectChip project={project} />
        <span className="ml-auto shrink-0 text-xs text-gray-11">
          {formatUtils.formatDateToAgo(new Date(flow.updated))}
        </span>
      </div>
    </ItemCard>
  );
}

function FlowStrip({
  steps,
  logoOf,
}: {
  steps: ReturnType<typeof flowStructureUtil.getAllSteps>;
  logoOf: (pieceName: string) => string | undefined;
}) {
  const shown = steps.slice(0, STRIP_STEPS);
  const hidden = steps.length - shown.length;
  return (
    <div
      aria-hidden
      className="flex items-center rounded-lg bg-gray-2 bg-[radial-gradient(var(--gray-6)_1px,transparent_1px)] [background-size:12px_12px] px-3 py-2.5"
    >
      {shown.map((step, index) => {
        const logo = isPieceStep(step)
          ? logoOf(step.settings.pieceName)
          : undefined;
        return (
          <Fragment key={step.name}>
            {index > 0 && <span className="h-px w-4 shrink-0 bg-gray-8" />}
            <span className="flex size-7 shrink-0 items-center justify-center rounded-md border bg-panel shadow-xs">
              {logo ? (
                <LogoPlate
                  src={logo}
                  alt=""
                  className="size-5"
                  innerClassName="p-0.5"
                />
              ) : (
                <Workflow className="size-3.5 text-gray-11" />
              )}
            </span>
          </Fragment>
        );
      })}
      {hidden > 0 && (
        <>
          <span className="h-px w-4 shrink-0 bg-gray-8" />
          <span className="rounded-full border bg-panel px-2 py-0.5 text-xs text-gray-11">
            +{hidden}
          </span>
        </>
      )}
    </div>
  );
}

export function StatusChip({ flow }: { flow: PopulatedFlow }) {
  if (flow.status === FlowStatus.ENABLED) {
    return <Chip dotColor="var(--success-10)">{t('On')}</Chip>;
  }
  if (!flow.publishedVersionId) {
    return <Chip dotColor="var(--gray-8)">{t('Draft')}</Chip>;
  }
  return <Chip dotColor="var(--gray-9)">{t('Off')}</Chip>;
}

function automationIdeas(): AllItemsIdea[] {
  return [
    {
      label: t('Email new leads to sales'),
      prompt: t(
        'When a new lead fills out our website form, email it to the sales team',
      ),
      icon: Mail,
    },
    {
      label: t('Post new tickets to Slack'),
      prompt: t(
        'When a new support ticket comes in, post it to our Slack support channel',
      ),
      icon: MessageSquare,
    },
    {
      label: t('Weekly report from a sheet'),
      prompt: t(
        'Every Monday, summarize last week from a Google Sheet and email it to me',
      ),
      icon: Sheet,
    },
    {
      label: t('Save form replies to a table'),
      prompt: t('Save every new form reply as a row in a table'),
      icon: ClipboardList,
    },
  ];
}

function isPieceStep(
  step: ReturnType<typeof flowStructureUtil.getAllSteps>[number] | undefined,
): step is Extract<
  ReturnType<typeof flowStructureUtil.getAllSteps>[number],
  { type: FlowActionType.PIECE | FlowTriggerType.PIECE }
> {
  return (
    step?.type === FlowActionType.PIECE || step?.type === FlowTriggerType.PIECE
  );
}

const STRIP_STEPS = 6;

export const flowStepUtils = { isPieceStep };

type AutomationsTab = 'all' | 'on' | 'drafts';
