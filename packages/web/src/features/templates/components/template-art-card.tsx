import { flowStructureUtil, Template } from '@activepieces/shared';
import { t } from 'i18next';
import { Clock, Sparkles } from 'lucide-react';
import { MotionValue } from 'motion/react';
import { memo } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

import { TemplateSky } from '../lib/template-skies';

import { TemplateArt } from './template-art';

export const TemplateArtCard = memo(function TemplateArtCard({
  template,
  sky,
  logos,
  settle,
  onOpen,
  onAskChat,
}: TemplateArtCardProps) {
  const trigger = template.flows?.[0]?.trigger;
  const stepCount = trigger ? flowStructureUtil.getAllSteps(trigger).length : 0;
  const timeSaved = template.tags.find((tag) =>
    /hour|minute/i.test(tag.title),
  )?.title;

  return (
    <Card
      variant="interactive"
      data-testid="template-art-card"
      className="group/card relative justify-start gap-3 p-2"
    >
      <TemplateArt trigger={trigger} sky={sky} logos={logos} settle={settle} />
      <div className="flex min-w-0 flex-col gap-1 px-1.5 pb-1">
        <h3 className="text-sm font-medium">
          <TextWithTooltip tooltipMessage={template.name}>
            <button
              type="button"
              onClick={() => onOpen(template)}
              className="line-clamp-1 cursor-pointer text-left outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-[3px] focus-visible:after:ring-gray-8/50"
            >
              {template.name}
            </button>
          </TextWithTooltip>
        </h3>
        <TextWithTooltip tooltipMessage={template.summary}>
          <p
            onClick={() => onOpen(template)}
            className="relative line-clamp-2 cursor-pointer text-sm text-gray-11"
          >
            {template.summary || t('No summary')}
          </p>
        </TextWithTooltip>
        <p className="flex items-center gap-3 pt-1 text-xs text-gray-11">
          {stepCount > 0 && (
            <span>
              {t('{count, plural, =1 {1 step} other {# steps}}', {
                count: stepCount,
              })}
            </span>
          )}
          {timeSaved && (
            <span className="flex items-center gap-1">
              <Clock className="size-3.5" />
              {t('Saves {time}', { time: timeSaved })}
            </span>
          )}
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        aria-label={t('Ask chat about {name}', { name: template.name })}
        onClick={() => onAskChat(template)}
        className="absolute top-4 right-4 opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:top-auto [@media(hover:none)]:right-1.5 [@media(hover:none)]:bottom-1 [@media(hover:none)]:opacity-100"
      >
        <Sparkles />
        {t('Ask chat')}
      </Button>
    </Card>
  );
});

type TemplateArtCardProps = {
  template: Template;
  sky: TemplateSky;
  logos: ReadonlyMap<string, string>;
  settle: MotionValue<number>;
  onOpen: (template: Template) => void;
  onAskChat: (template: Template) => void;
};
