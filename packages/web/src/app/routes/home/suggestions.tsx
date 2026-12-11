import {
  AppConnectionStatus,
  Template,
  TemplateType,
} from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { useNavigate } from 'react-router-dom';

import { Skeleton } from '@/components/ui/skeleton';
import { appConnectionsQueries } from '@/features/connections';
import { PieceIconList } from '@/features/pieces/components/piece-icon-list';
import { templatesApi } from '@/features/templates';
import { platformHooks } from '@/hooks/platform-hooks';
import { cn } from '@/lib/utils';

import { SectionLink } from './home-section';

export function Suggestions({
  projectId,
  title,
  onPick,
}: {
  projectId: string;
  title: string;
  onPick?: (text: string) => void;
}) {
  const navigate = useNavigate();
  const { platform } = platformHooks.useCurrentPlatform();
  const type = platform.plan.manageTemplatesEnabled
    ? TemplateType.CUSTOM
    : TemplateType.OFFICIAL;
  const connections = appConnectionsQueries.useAppConnections({
    request: {
      projectId,
      status: [AppConnectionStatus.ACTIVE],
      limit: CONNECTIONS_LIMIT,
    },
    extraKeys: ['home-suggestions', projectId],
    enabled: true,
  });
  const pieces = [
    ...new Set(
      (connections.data?.data ?? []).map((connection) => connection.pieceName),
    ),
  ].sort();
  const templates = useQuery({
    queryKey: ['home-suggestions', type, pieces],
    queryFn: async () => {
      const popular = await listPopular({ type });
      const mine =
        pieces.length > 0
          ? await templatesApi.list({ type: popular.type, pieces })
          : { data: [] };
      const seen = new Set(mine.data.map((template) => template.id));
      return [
        ...mine.data,
        ...popular.templates.filter((template) => !seen.has(template.id)),
      ].slice(0, COUNT);
    },
    enabled: !connections.isLoading,
    staleTime: 5 * 60_000,
  });

  const isLoading = connections.isLoading || templates.isLoading;
  if (!isLoading && (templates.data ?? []).length === 0) {
    return null;
  }

  const open = (template: Template) => {
    if (onPick) {
      onPick(template.name);
      return;
    }
    navigate(`/templates/${template.id}`);
  };

  return (
    <section className="flex flex-col gap-3 px-4" aria-label={title}>
      <div className="flex min-h-8 items-center justify-between gap-4">
        <h2
          className={cn(
            onPick
              ? 'text-sm font-medium text-gray-11'
              : 'text-base font-semibold text-gray-12',
          )}
        >
          {title}
        </h2>
        {!onPick && (
          <SectionLink to="/templates">{t('All templates')}</SectionLink>
        )}
      </div>
      <div className="grid grid-cols-1 gap-3 @2xl:grid-cols-3">
        {isLoading
          ? Array.from({ length: COUNT }).map((_, index) => (
              <div
                key={index}
                className="flex h-24 flex-col gap-3 rounded-xl border border-gray-6 p-4"
              >
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-4 w-full" />
              </div>
            ))
          : (templates.data ?? []).map((template) => (
              <button
                key={template.id}
                type="button"
                data-testid="home-suggestion"
                onClick={() => open(template)}
                className="flex min-h-24 flex-col gap-3 rounded-xl border border-gray-6 bg-panel p-4 text-left outline-none transition-colors duration-(--dur-micro) ease-(--ease-ap-out) hover:bg-gray-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9"
              >
                {template.flows?.[0]?.trigger && (
                  <PieceIconList
                    trigger={template.flows[0].trigger}
                    maxNumberOfIconsToShow={4}
                    size="sm"
                    className="flex gap-1"
                    excludeCore
                  />
                )}
                <span className="line-clamp-2 text-sm text-gray-12">
                  {template.name}
                </span>
              </button>
            ))}
      </div>
    </section>
  );
}

async function listPopular({
  type,
}: {
  type: TemplateType;
}): Promise<{ type: TemplateType; templates: Template[] }> {
  const own = await templatesApi.list({ type });
  if (own.data.length > 0 || type === TemplateType.OFFICIAL) {
    return { type, templates: own.data };
  }
  const official = await templatesApi.list({ type: TemplateType.OFFICIAL });
  return { type: TemplateType.OFFICIAL, templates: official.data };
}

const COUNT = 3;
const CONNECTIONS_LIMIT = 100;
