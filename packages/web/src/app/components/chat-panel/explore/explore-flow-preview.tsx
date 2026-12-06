import {
  FlowActionType,
  FlowTrigger,
  FlowTriggerType,
  flowStructureUtil,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Workflow } from 'lucide-react';
import { Fragment, memo, useMemo } from 'react';

import { LogoPlate } from '@/components/custom/logo-plate';
import { piecesHooks } from '@/features/pieces';

export const ExploreFlowPreview = memo(function ExploreFlowPreview({
  trigger,
}: {
  trigger: FlowTrigger | undefined;
}) {
  const { pieces } = piecesHooks.usePieces({});
  const steps = useMemo(
    () => (trigger ? flowStructureUtil.getAllSteps(trigger) : []),
    [trigger],
  );
  const logos = useMemo(
    () => new Map((pieces ?? []).map((piece) => [piece.name, piece.logoUrl])),
    [pieces],
  );
  const shown = steps.slice(0, VISIBLE_STEPS);
  const hidden = steps.length - shown.length;

  return (
    <div
      aria-hidden
      className="flex aspect-[16/10] flex-col items-center justify-center overflow-hidden rounded-xl border bg-gray-2 bg-[radial-gradient(var(--gray-7)_1px,transparent_1px)] [background-size:16px_16px] px-6"
    >
      {shown.map((step, index) => (
        <Fragment key={step.name}>
          {index > 0 && <span className="h-3 w-px shrink-0 bg-gray-8" />}
          <span className="flex w-full max-w-56 items-center gap-2 rounded-lg border bg-panel px-2 py-1.5 shadow-xs">
            {isPieceStep(step) && logos.get(step.settings.pieceName) ? (
              <LogoPlate
                src={logos.get(step.settings.pieceName)}
                alt=""
                className="size-5 rounded-md"
                innerClassName="p-0.5"
              />
            ) : (
              <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-gray-3 text-gray-11">
                <Workflow className="size-3" />
              </span>
            )}
            <span className="truncate text-xs text-gray-12">
              {step.displayName}
            </span>
          </span>
        </Fragment>
      ))}
      {hidden > 0 && (
        <>
          <span className="h-3 w-px shrink-0 bg-gray-8" />
          <span className="rounded-full border bg-panel px-2 py-0.5 text-xs text-gray-11">
            {t('{count, plural, =1 {+1 more step} other {+# more steps}}', {
              count: hidden,
            })}
          </span>
        </>
      )}
    </div>
  );
});

function isPieceStep(
  step: ReturnType<typeof flowStructureUtil.getAllSteps>[number],
): step is Extract<
  ReturnType<typeof flowStructureUtil.getAllSteps>[number],
  { type: FlowActionType.PIECE | FlowTriggerType.PIECE }
> {
  return (
    step.type === FlowActionType.PIECE || step.type === FlowTriggerType.PIECE
  );
}

const VISIBLE_STEPS = 3;
