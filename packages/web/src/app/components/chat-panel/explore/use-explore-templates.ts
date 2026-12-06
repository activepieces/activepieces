import { Template, TemplateType } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';

import { templatesApi } from '@/features/templates';
import { platformHooks } from '@/hooks/platform-hooks';

export function useExploreTemplates() {
  const { platform } = platformHooks.useCurrentPlatform();
  const type = platform.plan.manageTemplatesEnabled
    ? TemplateType.CUSTOM
    : TemplateType.OFFICIAL;
  const query = useQuery({
    queryKey: ['templates', 'explore', type],
    queryFn: async () => (await templatesApi.list({ type })).data,
    staleTime: 5 * 60 * 1000,
  });
  return {
    templates: query.data ?? EMPTY,
    type,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  };
}

const EMPTY: Template[] = [];
