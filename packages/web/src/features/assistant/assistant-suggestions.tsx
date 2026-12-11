import { t } from 'i18next';
import { Sparkles } from 'lucide-react';

import { focusRing } from '@/features/chat/lib/focus-ring';
import { cn } from '@/lib/utils';

import { assistantActions } from './assistant-actions';
import {
  AssistantPageContext,
  useCurrentAssistantContext,
} from './assistant-context';

export function AssistantSuggestions() {
  const context = useCurrentAssistantContext();
  const prompts = promptsFor(context);
  return (
    <div className="flex h-full flex-col justify-end gap-4 px-4 pb-4">
      <div className="flex flex-col gap-1">
        <Sparkles aria-hidden className="size-5 text-gray-11" />
        <h2 className="text-base font-medium text-gray-12">
          {t('What should we do?')}
        </h2>
        <p className="text-sm text-gray-11">
          {context
            ? t('I can see {page}. Ask about it, or tell me what to change.', {
                page: context.label,
              })
            : t('Ask a question, or tell me what to build, fix or find.')}
        </p>
      </div>
      <ul className="flex flex-col items-start gap-2">
        {prompts.map((prompt) => (
          <li key={prompt}>
            <button
              type="button"
              onClick={() => assistantActions.ask({ prompt })}
              className={cn(
                'rounded-lg border border-gray-6 bg-panel px-3 py-1.5 text-left text-sm text-gray-12 transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3',
                focusRing,
              )}
            >
              {prompt}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function promptsFor(context: AssistantPageContext | null): string[] {
  const selected = context?.selection?.ids.length ?? 0;
  switch (context?.kind) {
    case 'run':
      return [t('What happened in this run?'), t('Fix this run')];
    case 'runs':
      return selected > 0
        ? [t('Retry these runs'), t('Why did these fail?')]
        : [
            t('Show me failed runs from this week'),
            t('Fix the latest failure'),
          ];
    case 'flow':
      return [
        t('Add a filter so only US leads go on'),
        t('What does this flow do?'),
      ];
    case 'automations':
      return [
        t('Which automations send email to customers?'),
        t(
          'When someone fills my Typeform, add them to HubSpot and tell #sales in Slack',
        ),
      ];
    case 'settings':
      return [
        t('Make publishing in this space need approval'),
        t('Invite sara@acme.com as an editor'),
      ];
    case 'connections':
      return [t('Which automations use Slack?'), t('Fix the latest failure')];
    case 'tables':
    case 'table':
      return [
        t('Which automations write to this table?'),
        t('Show me failed runs from this week'),
      ];
    default:
      return [
        t(
          'When someone fills my Typeform, add them to HubSpot and tell #sales in Slack',
        ),
        t('Fix the latest failure'),
        t('Which automations send email to customers?'),
        t('Make publishing in this space need approval'),
      ];
  }
}
