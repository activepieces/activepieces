import {
  FlowStatus,
  PopulatedFlow,
  flowStructureUtil,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Workflow } from 'lucide-react';
import { Fragment, ReactNode } from 'react';

import { LogoPlate } from '@/components/custom/logo-plate';
import { piecesHooks } from '@/features/pieces';
import { formatUtils } from '@/lib/format-utils';

import { FlowItem } from '../hooks/use-all-items';
import { flowStepUtils } from '../lib/flow-steps';
import { projectLook } from '../lib/project-look';

import { Chip, ItemCard, ProjectChip } from './item-card';

export function FlowCard({
  item,
  onOpen,
  menu,
}: {
  item: FlowItem;
  onOpen: () => void;
  menu?: ReactNode;
}) {
  const { flow, project } = item;
  const steps = flowStructureUtil.getAllSteps(flow.version.trigger);
  const { pieces } = piecesHooks.usePieces({ skipProjectFilter: true });
  const logoOf = (pieceName: string) =>
    pieces?.find((piece) => piece.name === pieceName)?.logoUrl;
  const triggerLogo = flowStepUtils.isPieceStep(steps[0])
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
      testId="all-items-card"
      onOpen={onOpen}
      menu={menu}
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
        <div className="flex min-w-0 flex-col gap-1 pe-7">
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
        const logo = flowStepUtils.isPieceStep(step)
          ? logoOf(step.settings.pieceName)
          : flowStepUtils.coreLogoUrl(step);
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

function StatusChip({ flow }: { flow: PopulatedFlow }) {
  if (flow.status === FlowStatus.ENABLED) {
    return <Chip dotColor="var(--success-10)">{t('On')}</Chip>;
  }
  if (!flow.publishedVersionId) {
    return <Chip dotColor="var(--gray-8)">{t('Draft')}</Chip>;
  }
  return <Chip dotColor="var(--gray-9)">{t('Off')}</Chip>;
}

const STRIP_STEPS = 6;
