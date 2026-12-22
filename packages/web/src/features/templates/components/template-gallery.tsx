import { unique } from '@activepieces/core-utils';
import {
  Template,
  TemplateTelemetryEventType,
  TemplateType,
} from '@activepieces/shared';
import { t } from 'i18next';
import { MotionValue } from 'motion/react';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { piecesHooks } from '@/features/pieces';

import { templatesTelemetryApi } from '../api/templates-telemetry-api';
import { templatesHooks } from '../hooks/templates-hook';
import {
  templateGallery,
  TemplateGalleryFilter,
} from '../lib/template-gallery';
import { templateSkies, TemplateSky } from '../lib/template-skies';

import { TemplateGalleryEmpty } from './template-gallery-empty';
import { TemplateGalleryFilters } from './template-gallery-filters';
import {
  TEMPLATE_GALLERY_GRID,
  TemplateGalleryGrid,
} from './template-gallery-grid';
import { TemplateGalleryHeader } from './template-gallery-header';

export function TemplateGallery({
  active,
  revealProgress,
  onShowChat,
  onShowGallery,
  onAskChat,
}: TemplateGalleryProps) {
  const {
    templates,
    usage,
    preferredOrder,
    isLoading,
    isLoadingError,
    refetch,
  } = templatesHooks.useTemplateGallery();
  const [query, setQuery] = useState(EVERYTHING);
  const { search, filter, limit } = query;
  const view = useMemo(
    () =>
      templateGallery.view({
        templates,
        usage,
        preferredOrder,
        search,
        filter,
      }),
    [templates, usage, preferredOrder, search, filter],
  );
  const skies = useMemo(() => dealSkies(templates), [templates]);
  const logos = useTemplateLogos(templates);
  const navigate = useNavigate();
  const openTemplate = useCallback(
    (template: Template) => {
      navigate(`/templates/${template.id}`);
      if (template.type === TemplateType.OFFICIAL) {
        templatesTelemetryApi
          .sendEvent({
            eventType: TemplateTelemetryEventType.VIEW,
            templateId: template.id,
          })
          .catch(() => undefined);
      }
    },
    [navigate],
  );
  const askAbout = useCallback(
    (template: Template) =>
      onAskChat(
        t('Help me set up the "{name}" template. {summary}', {
          name: template.name,
          summary: template.summary,
        }),
      ),
    [onAskChat],
  );
  const showMore = useCallback(
    () => setQuery((current) => ({ ...current, limit: current.limit + BATCH })),
    [],
  );
  const showAll = () => setQuery(EVERYTHING);
  const isFiltered = filter.kind !== 'all' || search.trim().length > 0;

  return (
    <div className="flex flex-1 flex-col px-6 md:px-15">
      <TemplateGalleryHeader
        active={active}
        count={templates.length}
        onShowChat={onShowChat}
        onShowGallery={onShowGallery}
        filters={
          <TemplateGalleryFilters
            chips={view.chips}
            filter={filter}
            search={search}
            onFilterChange={(next) =>
              setQuery((current) => ({
                ...current,
                filter: next,
                limit: BATCH,
              }))
            }
            onSearchChange={(next) =>
              setQuery((current) => ({
                ...current,
                search: next,
                limit: BATCH,
              }))
            }
          />
        }
      />
      <div className="flex-1 pb-16">
        {isLoading && <GallerySkeleton />}
        {isLoadingError && (
          <DataFetchErrorState entity={t('templates')} onRetry={refetch} />
        )}
        {!isLoading && !isLoadingError && view.templates.length === 0 && (
          <TemplateGalleryEmpty
            search={search}
            onReset={isFiltered && templates.length > 0 ? showAll : undefined}
            onAskChat={onAskChat}
          />
        )}
        {view.templates.length > 0 && (
          <TemplateGalleryGrid
            templates={view.templates}
            limit={limit}
            onNearEnd={showMore}
            skies={skies}
            logos={logos}
            revealProgress={revealProgress}
            onOpen={openTemplate}
            onAskChat={askAbout}
          />
        )}
        {isFiltered &&
          view.templates.length > 0 &&
          limit >= view.templates.length && (
            <div className="flex justify-center pt-8">
              <Button variant="outline" size="sm" onClick={showAll}>
                {t('Show all {count} templates', { count: templates.length })}
              </Button>
            </div>
          )}
      </div>
    </div>
  );
}

function dealSkies(templates: Template[]): ReadonlyMap<string, TemplateSky> {
  const inDefaultOrder = templateGallery.view({
    ...EVERYTHING,
    templates,
    usage: [],
    preferredOrder: [],
  }).templates;
  return templateSkies.deal({
    templateIds: inDefaultOrder.map(({ id }) => id),
    random: Math.random,
  });
}

function useTemplateLogos(templates: Template[]): ReadonlyMap<string, string> {
  const names = useMemo(
    () => unique(templates.flatMap(({ pieces }) => pieces)),
    [templates],
  );
  const { summaries } = piecesHooks.usePieceSummariesByNames({ names });
  return useMemo(
    () => new Map(summaries.map(({ name, logoUrl }) => [name, logoUrl])),
    [summaries],
  );
}

function GallerySkeleton() {
  return (
    <div
      data-testid="template-gallery-skeleton"
      className={TEMPLATE_GALLERY_GRID}
    >
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="flex flex-col gap-3 p-2">
          <Skeleton className="h-40 rounded-lg" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ))}
    </div>
  );
}

const BATCH = 24;
const EVERYTHING: GalleryQuery = {
  search: '',
  filter: { kind: 'all' },
  limit: BATCH,
};

type GalleryQuery = {
  search: string;
  filter: TemplateGalleryFilter;
  limit: number;
};

type TemplateGalleryProps = {
  active: boolean;
  revealProgress: MotionValue<number>;
  onShowChat: () => void;
  onShowGallery: () => void;
  onAskChat: (prompt: string) => void;
};
