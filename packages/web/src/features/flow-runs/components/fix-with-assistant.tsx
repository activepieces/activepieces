import { FlowRun, isFailedState } from '@activepieces/shared';
import { t } from 'i18next';
import { Sparkles } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import {
  assistantBridge,
  useAssistantAvailable,
} from '@/features/assistant-shim/assistant-bridge';

export function useCanFixWithAssistant(run: FlowRun | null): boolean {
  const available = useAssistantAvailable();
  return available && run !== null && isFailedState(run.status);
}

export function fixRunWithAssistant(run: FlowRun): void {
  const flowName = run.flowVersion?.displayName || t('Untitled');
  assistantBridge.send({
    prompt: t('Fix this run'),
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
  if (!canFix) {
    return null;
  }
  return (
    <Button
      variant="outline"
      size={size}
      aria-label={t('Fix with Assistant')}
      onClick={() => {
        onClick?.();
        fixRunWithAssistant(run);
      }}
    >
      <Sparkles />
      {size === 'sm' && t('Fix with Assistant')}
    </Button>
  );
}

export function FixWithAssistantMenuItem({ run }: { run: FlowRun }) {
  const canFix = useCanFixWithAssistant(run);
  if (!canFix) {
    return null;
  }
  return (
    <DropdownMenuItem onSelect={() => fixRunWithAssistant(run)}>
      <Sparkles />
      {t('Fix with Assistant')}
    </DropdownMenuItem>
  );
}
