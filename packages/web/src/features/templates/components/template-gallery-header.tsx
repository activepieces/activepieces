import { t } from 'i18next';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function TemplateGalleryHeader({
  active,
  count,
  filters,
  onShowChat,
  onShowGallery,
}: TemplateGalleryHeaderProps) {
  return (
    <div
      className={cn(
        'flex shrink-0 flex-col px-2 transition-[padding] duration-300 ease-expand-out',
        active ? 'pt-4 pb-5' : 'pt-2.5 pb-3',
      )}
    >
      <div className="flex items-center gap-4">
        <h2 className="grid min-w-0 flex-1 items-center font-serif text-base leading-tight font-semibold sm:flex-none sm:text-xl">
          <span
            data-testid="template-gallery-peek"
            aria-hidden={active}
            className={cn(TITLE_LINE, active && 'translate-y-2 opacity-0')}
          >
            {t('Or start from a ready-made workflow')}
          </span>
          <span
            aria-hidden={!active}
            className={cn(TITLE_LINE, !active && '-translate-y-2 opacity-0')}
          >
            {t('Ready-made workflows')}
            {count > 0 && (
              <span className="hidden pl-2 font-sans text-sm font-normal text-gray-11 sm:inline">
                {t('templateCount', { count })}
              </span>
            )}
          </span>
        </h2>
        <span
          aria-hidden
          className="hidden h-px min-w-6 flex-1 bg-gray-6 sm:block"
        />
        {active ? (
          <Button variant="ghost" size="sm" onClick={onShowChat}>
            {t('Back to chat')}
            <ArrowUp />
          </Button>
        ) : (
          <Button variant="ghost" size="sm" onClick={onShowGallery}>
            {t('Browse all')}
            {count > 0 && (
              <span className="hidden text-gray-11 sm:inline">{count}</span>
            )}
            <ArrowDown />
          </Button>
        )}
      </div>
      <div
        inert={!active}
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-300 ease-expand-out',
          active ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="p-1 pt-3">{filters}</div>
        </div>
      </div>
    </div>
  );
}

const TITLE_LINE =
  'sm:truncate [grid-area:1/1] transition-[opacity,translate] duration-300 ease-expand-out';

type TemplateGalleryHeaderProps = {
  active: boolean;
  count: number;
  filters: ReactNode;
  onShowChat: () => void;
  onShowGallery: () => void;
};
