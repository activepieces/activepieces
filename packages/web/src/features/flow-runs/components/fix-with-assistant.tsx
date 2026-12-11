import { Permission } from '@activepieces/core-utils';
import { FlowRun, isFailedState } from '@activepieces/shared';
import { t } from 'i18next';
import { Sparkles } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { assistantActions } from '@/features/assistant/assistant-actions';
import { useAssistantAvailable } from '@/features/assistant/use-assistant-available';
import { useAuthorization } from '@/hooks/authorization-hooks';

export function useCanFixWithAssistant(run: FlowRun | null): boolean {
  const available = useAssistantAvailable();
  return available && run !== null && isFailedState(run.status);
}

export function useFixAction(): FixAction {
  const { checkAccess } = useAuthorization();
  const canFix =
    checkAccess(Permission.WRITE_FLOW) && checkAccess(Permission.WRITE_RUN);
  return canFix
    ? { label: t('Fix with Assistant'), prompt: t('Fix this run') }
    : {
        label: t('Explain with Assistant'),
        prompt: t('Why did this run fail?'),
      };
}

export function fixRunWithAssistant({
  run,
  prompt,
}: {
  run: FlowRun;
  prompt: string;
}): void {
  const flowName = run.flowVersion?.displayName || t('Untitled');
  assistantActions.ask({
    prompt,
    context: {
      kind: 'run',
      label: run.failedStep
        ? t('Run of {flow} · Failed at {step}', {
            flow: flowName,
            step: run.failedStep.displayName,
          })
        : t('Run of {flow} · Failed', { flow: flowName }),
      items: [{ id: run.id, name: flowName, type: 'run' }],
    },
  });
}

export function FixWithAssistantButton({
  run,
  size = 'sm',
  onClick,
}: {
  run: FlowRun;
  size?: 'sm' | 'icon-sm';
  onClick?: () => void;
}) {
  const canFix = useCanFixWithAssistant(run);
  const action = useFixAction();
  if (!canFix) {
    return null;
  }
  return (
    <Button
      variant="outline"
      size={size}
      aria-label={action.label}
      onClick={() => {
        onClick?.();
        fixRunWithAssistant({ run, prompt: action.prompt });
      }}
    >
      <Sparkles />
      {size === 'sm' && action.label}
    </Button>
  );
}

export function FixWithAssistantMenuItem({ run }: { run: FlowRun }) {
  const canFix = useCanFixWithAssistant(run);
  const action = useFixAction();
  if (!canFix) {
    return null;
  }
  return (
    <DropdownMenuItem
      onSelect={() => fixRunWithAssistant({ run, prompt: action.prompt })}
    >
      <Sparkles />
      {action.label}
    </DropdownMenuItem>
  );
}

type FixAction = { label: string; prompt: string };
