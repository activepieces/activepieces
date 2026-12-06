import { Template, flowStructureUtil } from '@activepieces/shared';
import { t } from 'i18next';
import { Clock, Sparkles } from 'lucide-react';
import { memo, useMemo } from 'react';

import { Button } from '@/components/ui/button';

import { ExploreFlowPreview } from './explore-flow-preview';
import { exploreUtils } from './explore-utils';

export const ExploreTemplateTile = memo(function ExploreTemplateTile({
  template,
  onOpen,
  onAskChat,
}: ExploreTemplateTileProps) {
  const trigger = template.flows?.[0]?.trigger;
  const stepCount = useMemo(
    () => (trigger ? flowStructureUtil.getAllSteps(trigger).length : 0),
    [trigger],
  );
  const saved = exploreUtils.timeSaved(template);

  return (
    <div
      data-testid="explore-template-tile"
      className="group/tile relative flex flex-col gap-3 rounded-2xl p-2 transition-colors duration-150 hover:bg-gray-3"
    >
      <ExploreFlowPreview trigger={trigger} />
      <div className="flex min-w-0 flex-col gap-1 px-1.5 pb-1">
        <h3 className="line-clamp-1 text-sm font-medium text-gray-12">
          <button
            type="button"
            onClick={() => onOpen(template)}
            className="text-left after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-[3px] focus-visible:after:ring-gray-8/50"
          >
            {template.name}
          </button>
        </h3>
        <p className="line-clamp-2 text-sm text-gray-11">
          {template.summary || t('No summary')}
        </p>
        <p className="mt-1 flex items-center gap-3 text-xs text-gray-11">
          <span>
            {t('{count, plural, =1 {1 step} other {# steps}}', {
              count: stepCount,
            })}
          </span>
          {saved && (
            <span className="flex items-center gap-1">
              <Clock className="size-3.5" />
              {t('Saves {time}', { time: saved })}
            </span>
          )}
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        onClick={() => onAskChat(template)}
        className="absolute right-4 top-4 z-10 gap-1.5 bg-panel opacity-0 transition-opacity duration-150 group-hover/tile:opacity-100 focus-visible:opacity-100"
      >
        <Sparkles className="size-3.5" />
        {t('Ask chat')}
      </Button>
    </div>
  );
});

type ExploreTemplateTileProps = {
  template: Template;
  onOpen: (template: Template) => void;
  onAskChat: (template: Template) => void;
};
