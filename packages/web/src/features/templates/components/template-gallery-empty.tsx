import { t } from 'i18next';
import { SearchX, Sparkles } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';

export function TemplateGalleryEmpty({
  search,
  onReset,
  onAskChat,
}: TemplateGalleryEmptyProps) {
  const query = search.trim();
  return (
    <Empty data-testid="template-gallery-empty" className="min-h-80">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SearchX />
        </EmptyMedia>
        <EmptyTitle>
          {query
            ? t('No templates match "{search}"', { search: query })
            : t('No templates here yet')}
        </EmptyTitle>
        <EmptyDescription>
          {t('Describe what you want to automate and chat builds it for you.')}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="flex-row justify-center gap-2">
        <Button
          onClick={() =>
            onAskChat(
              query
                ? t('Build me a workflow for: {search}', { search: query })
                : t('What can I automate for my team?'),
            )
          }
        >
          <Sparkles />
          {t('Ask chat to build it')}
        </Button>
        {onReset && (
          <Button variant="outline" onClick={onReset}>
            {t('Show all templates')}
          </Button>
        )}
      </EmptyContent>
    </Empty>
  );
}

type TemplateGalleryEmptyProps = {
  search: string;
  onReset: (() => void) | undefined;
  onAskChat: (prompt: string) => void;
};
