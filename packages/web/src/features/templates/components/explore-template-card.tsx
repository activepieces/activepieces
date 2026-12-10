import { Template } from '@activepieces/shared';
import { t } from 'i18next';
import React from 'react';

import { PieceIconList } from '@/features/pieces';

export const ExploreTemplateCard = React.memo(
  ({ template, onTemplateSelect }: TemplateCardProps) => {
    const trigger = template.flows?.[0]?.trigger;
    const flowCount = template.flows?.length ?? 0;

    return (
      <div
        data-testid="template-card"
        className="relative flex h-full w-full sm:min-h-44 flex-col gap-3 rounded-xl border border-gray-6 bg-panel p-4 transition-colors duration-(--dur-micro) ease-(--ease-ap-out) has-[button:focus-visible]:outline-2 has-[button:focus-visible]:outline-offset-2 has-[button:focus-visible]:outline-gray-9 hover:bg-gray-2"
      >
        <div className="flex h-8 items-center">
          {trigger && (
            <PieceIconList
              trigger={trigger}
              maxNumberOfIconsToShow={4}
              size="sm"
              className="flex gap-1"
              excludeCore={true}
            />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <h3
            className="line-clamp-2 text-sm font-medium text-gray-12"
            title={template.name}
          >
            <button
              type="button"
              onClick={() => onTemplateSelect(template)}
              className="text-left outline-none after:absolute after:inset-0 after:rounded-xl"
            >
              {template.name}
            </button>
          </h3>
          {template.summary && (
            <p
              className="line-clamp-2 text-sm text-gray-11"
              title={template.summary}
            >
              {template.summary}
            </p>
          )}
        </div>
        {flowCount > 1 && (
          <p className="mt-auto text-xs tabular-nums text-gray-11">
            {flowCountLabel(flowCount)}
          </p>
        )}
      </div>
    );
  },
);

ExploreTemplateCard.displayName = 'ExploreTemplateCard';

function flowCountLabel(count: number): string {
  return t('{count, plural, =1 {1 flow} other {# flows}}', { count });
}

type TemplateCardProps = {
  template: Template;
  onTemplateSelect: (template: Template) => void;
};
