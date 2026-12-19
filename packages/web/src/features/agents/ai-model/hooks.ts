import { isNil } from '@activepieces/core-utils';
import { ModelOptions, ModelOptionsSurface } from '@activepieces/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { aiProviderApi } from '@/features/platform-admin/api/ai-provider-api';

function modelOptionsQuery({
  projectId,
  surface,
  tierId,
}: {
  projectId?: string;
  surface: ModelOptionsSurface;
  tierId?: string;
}) {
  return {
    queryKey: ['ai-model-options', projectId ?? 'platform', surface, tierId],
    queryFn: () =>
      projectId === undefined
        ? aiProviderApi.listPlatformModelOptions({ surface })
        : aiProviderApi.listModelOptions({ projectId, surface, tierId }),
  };
}

function hasAnyModel({ options }: { options: ModelOptions }): boolean {
  return (
    options.tiers.length > 0 ||
    !isNil(options.credits) ||
    options.keys.length > 0
  );
}

export const aiModelHooks = {
  useModelOptions: ({
    projectId,
    surface,
    tierId,
    enabled = true,
  }: {
    projectId?: string;
    surface: ModelOptionsSurface;
    tierId?: string;
    enabled?: boolean;
  }) =>
    useQuery({
      enabled,
      ...modelOptionsQuery({ projectId, surface, tierId }),
      placeholderData: keepPreviousData,
    }),
};

export const aiModelUtils = { modelOptionsQuery, hasAnyModel };
